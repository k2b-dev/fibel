import { pagePath, readDocument, searchDocuments, visiblePages } from "../documents";
import type { FibelConfig, FibelContext, FibelPage, FibelPlugin, FibelRoute } from "../types";
import { joinUrl } from "../utils";
import { createMemoryRateLimiter, type RateLimiter } from "./rate-limit";

const requestsPerMinute = 1_200;
const maxQueryChars = 200;
const defaultResults = 8;
const maxResults = 20;

export type ApiOptions = {
  /** Shared limiter for several replicas. The default counts 1,200 requests per minute in this process. */
  rateLimiter?: RateLimiter;
};

/** Values for the examples in the OpenAPI document. */
export type ApiExample = { path: string; section: string; query: string };

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Read-only HTTP access to every visible page below `{basePath}/api`. */
export function apiPlugin(options: ApiOptions = {}): FibelPlugin {
  return {
    name: "api",
    setup({ config }) {
      // Without a language in the path, `/api/…` would redirect to this collection and hide the API.
      const collection = config.collections.find(({ path }) => path === "/api" || path.startsWith("/api/"));
      if (!collection && !config.locales.some(({ code }) => code === "api")) return;
      throw new Error(
        `${collection ? `Collection path "${collection.path}"` : 'Locale "api"'} conflicts with the HTTP API at /api. ` +
          "Choose another path or leave apiPlugin() out of the plugin list.",
      );
    },
    routes(context) {
      const rateLimiter = options.rateLimiter ?? createMemoryRateLimiter(requestsPerMinute, 60_000);
      const route = (path: string, read: (url: URL, request: Request) => Response | object): FibelRoute => ({
        path: `/api/${path}`,
        scope: "public",
        handler: (request) => respond(request, rateLimiter, () => read(new URL(request.url), request)),
      });
      const description = apiDocument(context.config, exampleFrom(context));

      return [
        route("collections", () => ({
          title: context.config.title,
          description: context.config.description,
          locales: context.config.locales.map(({ code, label }) => ({
            code,
            label,
            default: code === context.config.defaultLocale,
          })),
          collections: context.config.collections.map(({ id, label, description }) => ({ id, label, description })),
        })),
        route("pages", ({ searchParams }) => ({
          pages: visiblePages(context, localeFrom(searchParams, context), collectionFrom(searchParams, context)).map((page) =>
            describePage(page, context),
          ),
        })),
        route("pages/*", (url, request) => readPage(url, request, context)),
        route("search", ({ searchParams }) => search(searchParams, context)),
        route("openapi.json", () => description),
      ];
    },
  };
}

function describePage(page: FibelPage, context: FibelContext) {
  return {
    path: pagePath(page, context),
    title: page.meta.title,
    description: page.meta.description,
    section: page.meta.section,
    collection: page.collection?.id ?? null,
    locale: page.locale.code,
    href: page.href,
  };
}

function readPage(url: URL, request: Request, context: FibelContext) {
  const encoded = url.pathname.slice(joinUrl(context.config.routing.basePath, "api/pages").length + 1);
  let path: string;
  try {
    path = decodeURIComponent(encoded).replace(/\/$/, "");
  } catch {
    throw new ApiError(400, "invalid_path", "The page path is not a valid URL path.");
  }
  const page = visiblePages(context).find((candidate) => pagePath(candidate, context) === path);
  if (!page) throw new ApiError(404, "page_not_found", `No page at "${path}". List all paths with /api/pages.`);

  const section = url.searchParams.get("section") || undefined;
  const document = readDocument(page, section);
  if (!document) {
    throw new ApiError(404, "section_not_found", `No heading "${section}" on this page. Read the page without section to list its headings.`);
  }
  if (prefersMarkdown(request.headers.get("accept") ?? "")) {
    return new Response(document.markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
  }
  return { ...describePage(page, context), ...document };
}

function search(params: URLSearchParams, context: FibelContext) {
  const query = params.get("q")?.trim() ?? "";
  if (!query) throw new ApiError(400, "missing_query", "Send the search words as q.");
  if (query.length > maxQueryChars) throw new ApiError(400, "query_too_long", `A query has at most ${maxQueryChars} characters.`);
  const limit = Number(params.get("limit") ?? defaultResults);
  if (!Number.isInteger(limit) || limit < 1 || limit > maxResults) {
    throw new ApiError(400, "invalid_limit", `limit is a whole number from 1 to ${maxResults}.`);
  }
  const locale = localeFrom(params, context) ?? context.config.defaultLocale;
  const hits = searchDocuments(context, { query, locale, collection: collectionFrom(params, context), limit });
  return {
    query,
    locale,
    results: hits.map(({ page, heading, snippet }) => {
      const { path, title, description, collection, href } = describePage(page, context);
      return { path, title, description, collection, href, heading, snippet };
    }),
  };
}

function localeFrom(params: URLSearchParams, { config }: FibelContext) {
  const locale = params.get("locale") || undefined;
  if (!locale || config.locales.some(({ code }) => code === locale)) return locale;
  throw new ApiError(400, "unknown_locale", `Unknown locale "${locale}". Use one of: ${config.locales.map(({ code }) => code).join(", ")}.`);
}

function collectionFrom(params: URLSearchParams, { config }: FibelContext) {
  const collection = params.get("collection") || undefined;
  if (!collection || config.collections.some(({ id }) => id === collection)) return collection;
  throw new ApiError(
    400,
    "unknown_collection",
    config.collections.length
      ? `Unknown collection "${collection}". Use one of: ${config.collections.map(({ id }) => id).join(", ")}.`
      : "This site has no collections. Leave collection out.",
  );
}

function prefersMarkdown(accept: string) {
  const quality = (type: string) => {
    const entry = accept.split(",").find((part) => part.split(";")[0]!.trim().toLowerCase() === type);
    return entry ? Number(entry.match(/;\s*q=([\d.]+)/i)?.[1] ?? 1) : 0;
  };
  const markdown = quality("text/markdown");
  return markdown > 0 && markdown >= quality("application/json");
}

async function respond(request: Request, rateLimiter: RateLimiter, read: () => Response | object) {
  let response: Response;
  try {
    if (request.method !== "GET" && request.method !== "HEAD") {
      throw new ApiError(405, "method_not_allowed", "Use GET.", { Allow: "GET, HEAD" });
    }
    const { limited, resetIn } = await rateLimiter.check("public").catch(() => {
      throw new ApiError(503, "limit_unavailable", "The request limit could not be checked.");
    });
    if (limited) {
      const seconds = Math.max(1, Math.ceil(resetIn / 1_000));
      throw new ApiError(429, "rate_limited", `Too many requests. Try again in ${seconds} seconds.`, { "Retry-After": String(seconds) });
    }
    const result = read();
    response = result instanceof Response ? result : Response.json(result);
    response.headers.set("Cache-Control", "public, max-age=300");
    response.headers.set("Vary", "Accept");
  } catch (error) {
    const known = error instanceof ApiError ? error : new ApiError(500, "internal_error", "The request could not be completed.");
    if (known !== error) console.error(error);
    response = Response.json({ error: known.code, message: known.message }, { status: known.status, headers: known.headers });
    response.headers.set("Cache-Control", "no-store");
  }

  const body = await response.text();
  const { headers } = response;
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("X-Content-Type-Options", "nosniff");
  if (response.ok) {
    const tag = `"${Bun.hash(body).toString(36)}"`;
    headers.set("ETag", tag);
    if (request.headers.get("if-none-match")?.split(",").some((value) => value.trim().replace(/^W\//, "") === tag)) {
      headers.delete("Content-Type");
      return new Response(null, { status: 304, headers });
    }
  }
  return new Response(request.method === "HEAD" ? null : body, { status: response.status, headers });
}

function exampleFrom(context: FibelContext): ApiExample {
  const pages = visiblePages(context, context.config.defaultLocale);
  const page = pages.find((candidate) => readDocument(candidate)!.headings.length) ?? pages[0];
  if (!page) return { path: `${context.config.defaultLocale}/start`, section: "install", query: "install" };
  const [heading] = readDocument(page)!.headings;
  return { path: pagePath(page, context), section: heading?.id ?? "install", query: heading?.title ?? page.meta.title };
}

/** The OpenAPI description of the HTTP API of one site. Pass it to `openApiPages()` to publish it as a page. */
export function apiDocument(
  site: Pick<FibelConfig, "title" | "siteUrl" | "routing" | "defaultLocale" | "collections">,
  example: ApiExample,
) {
  const text = (description: string, sample?: unknown) => ({
    type: "string",
    description,
    ...(sample === undefined ? {} : { example: sample }),
  });
  const object = (properties: Record<string, object>, description?: string) => ({
    type: "object",
    ...(description ? { description } : {}),
    required: Object.keys(properties),
    properties,
  });
  const list = (items: object, description?: string) => ({ type: "array", ...(description ? { description } : {}), items });
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const content = (schema: object) => ({ "application/json": { schema } });
  const query = (name: string, description: string, schema: object, required = false) => ({ name, in: "query", description, required, schema });
  const errors = (...statuses: number[]) =>
    Object.fromEntries([...statuses, 429].map((status) => [status, { $ref: `#/components/responses/${status}` }]));
  const problem = (description: string, code: string, message: string, headers?: object) => ({
    description,
    ...(headers ? { headers } : {}),
    content: { "application/json": { schema: ref("Error"), example: { error: code, message } } },
  });

  const locale = site.defaultLocale ?? example.path.split("/")[0]!;
  const collection = site.collections?.[0]?.id ?? "docs";
  const address = {
    path: text("Page address without the mount and the leading slash.", example.path),
    title: text("Page title."),
    description: text("Short summary of the page."),
  };
  const place = {
    collection: { type: ["string", "null"], description: "Collection id. Null on a site without collections.", example: collection },
    href: text("Page address from the root of the host.", joinUrl(site.routing?.basePath, example.path)),
  };
  const page = {
    ...address,
    section: text("Group in the sidebar."),
    collection: place.collection,
    locale: text("Language code.", locale),
    href: place.href,
  };
  const heading = { id: text("Heading id, the same as in the link to it.", example.section), title: text("Heading without Markdown.") };
  const localeFilter = (missing: string) => query("locale", `Language code. ${missing}`, { type: "string", example: locale });
  const collectionFilter = query("collection", "Collection id. Without it, all collections count.", { type: "string", example: collection });

  return {
    openapi: "3.1.0",
    info: {
      title: `${site.title} HTTP API`,
      version: "1",
      description: `Search and read the ${site.title} documentation. Every request is a public GET without a key.`,
    },
    servers: [{ url: `${site.siteUrl?.replace(/\/+$/, "") ?? ""}${joinUrl(site.routing?.basePath)}`.replace(/(?<=.)\/$/, "") }],
    security: [],
    paths: {
      "/api/search": {
        get: {
          operationId: "search",
          summary: "Search pages",
          description: "Returns the best pages first, each with the heading that fits best and the text around the match.",
          parameters: [
            query("q", "Search words.", { type: "string", minLength: 1, maxLength: maxQueryChars, example: example.query }, true),
            localeFilter("Without it, the default language counts."),
            collectionFilter,
            query("limit", "Number of pages.", { type: "integer", minimum: 1, maximum: maxResults, default: defaultResults }),
          ],
          responses: {
            200: { description: "Matching pages. Empty when nothing matches.", content: content(ref("SearchResults")) },
            ...errors(400),
          },
        },
      },
      "/api/pages/{path}": {
        get: {
          operationId: "readPage",
          summary: "Read a page",
          description: "Returns the Markdown with its headings. Send Accept: text/markdown to receive only the Markdown.",
          parameters: [
            {
              name: "path",
              in: "path",
              required: true,
              description: "Page address as in the browser, without the leading slash. Keep its slashes or encode them.",
              // OpenAPI has no path parameter that spans several segments.
              "x-multi-segment": true,
              schema: { type: "string", example: example.path },
            },
            query("section", "Heading id. Returns this heading with everything below it.", { type: "string", example: example.section }),
          ],
          responses: {
            200: {
              description: "The page or one of its headings.",
              content: { ...content(ref("Document")), "text/markdown": { schema: { type: "string" } } },
            },
            ...errors(400, 404),
          },
        },
      },
      "/api/pages": {
        get: {
          operationId: "listPages",
          summary: "List pages",
          description: "Returns every visible page without its text.",
          parameters: [localeFilter("Without it, all languages are listed."), collectionFilter],
          responses: {
            200: { description: "All matching pages.", content: content(object({ pages: list(ref("Page")) })) },
            ...errors(400),
          },
        },
      },
      "/api/collections": {
        get: {
          operationId: "listCollections",
          summary: "List languages and collections",
          description: "Returns the values that locale and collection accept.",
          responses: { 200: { description: "Site overview.", content: content(ref("Site")) }, ...errors() },
        },
      },
      "/api/openapi.json": {
        get: {
          operationId: "describeApi",
          summary: "Get this description",
          description: "Returns this OpenAPI document.",
          responses: { 200: { description: "OpenAPI 3.1 document.", content: content({ type: "object" }) }, ...errors() },
        },
      },
    },
    components: {
      schemas: {
        Site: object({
          title: text("Site title.", site.title),
          description: text("Site summary."),
          locales: list(
            object({
              code: text("Language code.", locale),
              label: text("Name of the language."),
              default: { type: "boolean", description: "True for the default language." },
            }),
          ),
          collections: list(
            object({ id: text("Collection id.", collection), label: text("Name."), description: text("What it covers.") }),
            "Empty on a site without collections.",
          ),
        }),
        Page: object(page),
        Document: object({
          ...page,
          headings: list(
            object({ ...heading, depth: { type: "integer", minimum: 1, maximum: 6, description: "Heading level." } }),
            "Headings in the returned Markdown.",
          ),
          markdown: text("Markdown of the page or of the requested heading."),
        }),
        SearchResults: object({
          query: text("The search words.", example.query),
          locale: text("Searched language.", locale),
          results: list(
            object({
              ...address,
              ...place,
              heading: {
                type: ["object", "null"],
                description: "Best matching heading. Null when the text above the first heading fits best.",
                required: ["id", "title"],
                properties: heading,
              },
              snippet: text("Plain text around the match."),
            }),
          ),
        }),
        Error: object({ error: text("Stable code."), message: text("Explanation in English.") }),
      },
      responses: {
        400: problem("Unknown or invalid value.", "invalid_limit", `limit is a whole number from 1 to ${maxResults}.`),
        404: problem("No visible page or heading with this name.", "page_not_found", `No page at "${example.path}-old". List all paths with /api/pages.`),
        429: problem("Too many requests.", "rate_limited", "Too many requests. Try again in 12 seconds.", {
          "Retry-After": { description: "Seconds to wait.", schema: { type: "integer" } },
        }),
      },
    },
  };
}
