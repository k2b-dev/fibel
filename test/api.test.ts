import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import site from "../fibel.config";
import { createFibelApp, defaultPlugins, type FibelApp, type FibelConfig, type FibelPlugin } from "../src";
import { readApi } from "../src/openapi/catalog";
import { apiPlugin, mcpPlugin } from "../src/plugins";
import { createMemoryRateLimiter } from "../src/plugins/rate-limit";

const root = mkdtempSync(join(tmpdir(), "fibel-api-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const guide = `# Guide

Welcome to the lighthouse.

## Setup

Common words before the parts.

### Linux

Install the \`quartz_driver\` package.

\`\`\`sh
# Setup
## not-a-heading
quartzctl --enable
\`\`\`

### macOS

Nothing to do.

> ## Setup

## Setup

The second one mentions a pelican.

## Привет

Cyrillic titles have no Latin letters.
`;
const files = {
  "en/guide.md": `---\ntitle: Guide\ndescription: How to start.\nsection: Start\n---\n${guide}`,
  "en/nested/tips.md": "# Tips & tricks\n\nShort page about a walrus.\n",
  "en/secret.md": "---\nhidden: true\n---\n# Secret\n\n## Vault\n\nA narwhal lives here.\n",
  "de/guide.md": "---\ntitle: Anleitung\ndescription: So geht es los.\n---\n# Anleitung\n\n## Einrichtung\n\nEin Pelikan hilft.\n",
};
for (const [path, body] of Object.entries(files)) {
  mkdirSync(join(root, "docs", path, ".."), { recursive: true });
  writeFileSync(join(root, "docs", path), body);
}
const base: FibelConfig = {
  root,
  title: "Library",
  siteUrl: "https://docs.example",
  locales: [{ code: "en", label: "English" }, { code: "de", label: "Deutsch" }],
};
const collections = [{ id: "manual", label: "Manual", description: "The manual.", content: "docs" }];

const get = async (app: FibelApp, path: string, init?: RequestInit) => app.fetch(new Request(`http://localhost${path}`, init));
const json = async (app: FibelApp, path: string) => (await get(app, path)).json();
const without = (name: string) => defaultPlugins().filter((plugin) => plugin.name !== name);

describe("HTTP API", () => {
  test("lists languages, collections and visible pages", async () => {
    const plain = await createFibelApp(base);
    expect(await json(plain, "/api/collections")).toEqual({
      title: "Library",
      description: "Library documentation",
      locales: [
        { code: "en", label: "English", default: true },
        { code: "de", label: "Deutsch", default: false },
      ],
      collections: [],
    });
    const all = (await json(plain, "/api/pages")).pages;
    expect(all.map(({ path }: { path: string }) => path)).toEqual(["de/guide", "en/guide", "en/nested/tips"]);
    expect(all[1]).toEqual({
      path: "en/guide",
      title: "Guide",
      description: "How to start.",
      section: "Start",
      collection: null,
      locale: "en",
      href: "/en/guide",
    });

    const app = await createFibelApp({ ...base, collections, routing: { basePath: "/docs" } });
    expect((await json(app, "/docs/api/collections")).collections).toEqual([
      { id: "manual", label: "Manual", description: "The manual." },
    ]);
    const [page, ...more] = (await json(app, "/docs/api/pages?locale=de&collection=manual")).pages;
    expect(more).toEqual([]);
    expect(page).toMatchObject({ path: "de/manual/guide", collection: "manual", href: "/docs/de/manual/guide" });
    expect((await get(app, "/api/pages")).status).toBe(404);
  });

  test("reads a page as JSON or Markdown", async () => {
    const app = await createFibelApp(base);
    const page = await json(app, "/api/pages/en/guide");
    expect(page).toMatchObject({ path: "en/guide", title: "Guide", locale: "en", markdown: guide });
    expect(page.headings).toEqual([
      { id: "setup", title: "Setup", depth: 2 },
      { id: "linux", title: "Linux", depth: 3 },
      { id: "macos", title: "macOS", depth: 3 },
      // The quoted heading in between owns "setup-2".
      { id: "setup-3", title: "Setup", depth: 2 },
      { id: "section", title: "Привет", depth: 2 },
    ]);
    expect((await json(app, "/api/pages/en%2Fnested%2Ftips/")).title).toBe("Tips & tricks");

    const read = (accept: string) => get(app, "/api/pages/en/guide?section=macos", { headers: { Accept: accept } });
    const markdown = await read("text/markdown, text/html, */*");
    expect(markdown.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(markdown.headers.get("vary")).toBe("Accept");
    expect(await markdown.text()).toBe("### macOS\n\nNothing to do.\n\n> ## Setup");
    expect((await read("application/json, text/markdown;q=0.5")).headers.get("content-type")).toContain("application/json");
    expect((await read("*/*")).headers.get("content-type")).toContain("application/json");
  });

  test("heading ids match the page and a section holds everything below its heading", async () => {
    const app = await createFibelApp(base);
    const html = await (await get(app, "/en/guide")).text();
    const rendered = [...html.matchAll(/<h[2-6] id="([^"]+)" class="heading-anchor/g)].map(([, id]) => id);
    expect(rendered).toEqual(["setup", "linux", "macos", "setup-2", "setup-3", "section"]);

    const section = async (id: string) => (await json(app, `/api/pages/en/guide?section=${id}`));
    const setup = await section("setup");
    expect(setup.headings.map(({ id }: { id: string }) => id)).toEqual(["setup", "linux", "macos"]);
    expect(setup.markdown).toStartWith("## Setup\n\nCommon words");
    expect(setup.markdown).toContain("## not-a-heading");
    expect(setup.markdown).not.toContain("pelican");
    expect((await section("linux")).markdown).not.toContain("macOS");
    expect((await section("setup-3")).markdown).toBe("## Setup\n\nThe second one mentions a pelican.");
    expect(await section("not-a-heading")).toMatchObject({ error: "section_not_found" });
  });

  test("search names the matching section and shows the text around the match", async () => {
    const app = await createFibelApp(base);
    const first = async (query: string) => (await json(app, `/api/search?${query}`)).results[0];
    expect(await first("q=pelican")).toEqual({
      path: "en/guide",
      title: "Guide",
      description: "How to start.",
      collection: null,
      href: "/en/guide",
      heading: { id: "setup-3", title: "Setup" },
      snippet: "The second one mentions a pelican.",
    });
    expect(await first("q=quartz_driver")).toMatchObject({ heading: { id: "linux" }, snippet: expect.stringContaining("Install the quartz_driver package.") });
    expect(await first("q=quartzctl")).toMatchObject({ heading: { id: "linux" } });
    expect(await first("q=lighthouse")).toMatchObject({ heading: null, snippet: "Welcome to the lighthouse." });
    expect(await first("q=guide")).toMatchObject({ path: "en/guide", heading: null });
    expect(await first("q=where%20is%20the%20walrus%3F")).toMatchObject({ path: "en/nested/tips" });
    expect(await first("q=Pelikan&locale=de")).toMatchObject({ path: "de/guide", heading: { id: "einrichtung" } });
    expect(await first("q=giude")).toBeUndefined();
    expect(await first("q=gide")).toMatchObject({ path: "en/guide" });
    expect((await json(app, "/api/search?q=page%20guide&limit=1")).results).toHaveLength(1);
    expect((await json(app, "/api/search?q=zzzz")).results).toEqual([]);
  });

  test("hidden pages never appear", async () => {
    const app = await createFibelApp(base);
    expect((await get(app, "/en/secret")).status).toBe(200);
    expect(JSON.stringify(await json(app, "/api/pages"))).not.toContain("secret");
    expect((await json(app, "/api/search?q=narwhal")).results).toEqual([]);
    expect((await get(app, "/api/pages/en/secret")).status).toBe(404);
    expect((await get(app, "/api/pages/en/secret?section=vault")).status).toBe(404);

    // A replaced search may know more than it should.
    const leaky: FibelPlugin = {
      name: "leaky-search",
      setup: ({ services }) => {
        services.search = (_query, locale, context) =>
          context.pages.map((page) => ({ id: page.id, locale, title: "", description: "", href: page.href, section: "", text: page.body }));
      },
    };
    const replaced = await createFibelApp({ ...base, plugins: [...defaultPlugins(), leaky] });
    const { results } = await json(replaced, "/api/search?q=narwhal");
    expect(results.map(({ path }: { path: string }) => path)).toEqual(["en/guide", "en/nested/tips"]);
  });

  test("answers wrong requests with a status and one error shape", async () => {
    const app = await createFibelApp({ ...base, collections });
    const failure = async (path: string, init?: RequestInit) => {
      const response = await get(app, path, init);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = await response.json();
      expect(Object.keys(body)).toEqual(["error", "message"]);
      return [response.status, body.error];
    };
    expect(await failure("/api/search")).toEqual([400, "missing_query"]);
    expect(await failure(`/api/search?q=${"x".repeat(201)}`)).toEqual([400, "query_too_long"]);
    for (const limit of ["0", "21", "1.5", "many", ""]) {
      expect(await failure(`/api/search?q=guide&limit=${limit}`)).toEqual([400, "invalid_limit"]);
    }
    expect(await failure("/api/search?q=guide&locale=fr")).toEqual([400, "unknown_locale"]);
    expect(await failure("/api/pages?collection=missing")).toEqual([400, "unknown_collection"]);
    expect(await failure("/api/pages/en/missing")).toEqual([404, "page_not_found"]);
    expect(await failure("/api/pages/%E0%A4%A")).toEqual([400, "invalid_path"]);
    expect(await failure("/api/pages", { method: "POST" })).toEqual([405, "method_not_allowed"]);
    expect((await get(app, "/api/pages", { method: "DELETE" })).headers.get("allow")).toBe("GET, HEAD");
  });

  test("supports HEAD, revalidation and requests from other origins", async () => {
    const app = await createFibelApp(base);
    const response = await get(app, "/api/pages/en/guide");
    const etag = response.headers.get("etag")!;
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();

    const head = await get(app, "/api/pages/en/guide", { method: "HEAD" });
    expect([head.status, await head.text(), head.headers.get("etag")]).toEqual([200, "", etag]);
    const cached = await get(app, "/api/pages/en/guide", { headers: { "If-None-Match": `"other", W/${etag}` } });
    expect([cached.status, await cached.text()]).toEqual([304, ""]);
  });

  test("limits requests", async () => {
    const plugins = [...without("api"), apiPlugin({ rateLimiter: createMemoryRateLimiter(1, 60_000) })];
    const app = await createFibelApp({ ...base, plugins });
    expect((await get(app, "/api/collections")).status).toBe(200);
    const limited = await get(app, "/api/collections");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await limited.json()).error).toBe("rate_limited");

    const broken = apiPlugin({ rateLimiter: { check: () => Promise.reject(new Error("offline")) } });
    const offline = await createFibelApp({ ...base, plugins: [...without("api"), broken] });
    expect((await get(offline, "/api/collections")).status).toBe(503);
  });

  test("describes exactly its routes for the mounted address", async () => {
    const app = await createFibelApp({ ...base, collections, routing: { basePath: "/docs" } });
    const document = await json(app, "/docs/api/openapi.json");
    expect(document.openapi).toBe("3.1.0");
    expect(document.servers).toEqual([{ url: "https://docs.example/docs" }]);
    const routes = app.context.routes.filter(({ path }) => path.startsWith("/api/")).map(({ path }) => path.replace("*", "{path}"));
    expect(Object.keys(document.paths).sort()).toEqual(routes.sort());

    // The examples in the document have to work on this site.
    const { example: path } = document.paths["/api/pages/{path}"].get.parameters[0].schema;
    const { example: section } = document.paths["/api/pages/{path}"].get.parameters[1].schema;
    const { example: query } = document.paths["/api/search"].get.parameters[0].schema;
    expect((await get(app, `/docs/api/pages/${path}?section=${section}`)).status).toBe(200);
    expect((await json(app, `/docs/api/search?q=${query}`)).results).not.toEqual([]);

    const fields = (name: string) => document.components.schemas[name].required;
    expect(Object.keys(await json(app, `/docs/api/pages/${path}`))).toEqual(fields("Document"));
    expect(Object.keys((await json(app, "/docs/api/pages")).pages[0])).toEqual(fields("Page"));
    expect(Object.keys(await json(app, "/docs/api/collections"))).toEqual(fields("Site"));
    expect(Object.keys(await json(app, `/docs/api/search?q=${query}`))).toEqual(fields("SearchResults"));

    const local = await createFibelApp({ ...base, siteUrl: undefined });
    expect((await json(local, "/api/openapi.json")).servers).toEqual([{ url: "/" }]);
    expect(readApi({ id: "own", path: "/", document }).operations.map(({ effectivePath }) => effectivePath)).toContain("/docs/api/search");
  });

  test("never hides a page or a route in silence", async () => {
    const api = [{ id: "api", label: "API", content: "docs" }];
    await expect(createFibelApp({ ...base, collections: api })).rejects.toThrow(/Collection path "\/api" conflicts/);
    const off = await createFibelApp({ ...base, collections: api, plugins: without("api") });
    expect((await get(off, "/api/guide")).headers.get("location")).toContain("/en/api/guide");
    expect((await get(off, "/en/api/guide")).status).toBe(200);

    const own = (path: string): FibelPlugin => ({ name: "own", routes: () => [{ path, handler: () => new Response("own") }] });
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const warnings = () => warn.mock.calls.map(([message]) => String(message)).filter((message) => message.includes("/api/"));
    try {
      const other = await createFibelApp({ ...base, plugins: [...defaultPlugins(), own("/api/status")] });
      expect(await (await get(other, "/api/status")).text()).toBe("own");
      expect(warnings()).toEqual([]);
      await createFibelApp({ ...base, plugins: [...defaultPlugins(), own("/api/search")] });
      expect(warnings()).toHaveLength(1);
      expect(warnings()[0]).toContain("own");
      const first = await createFibelApp({ ...base, plugins: [own("/api/search"), ...without("api")] });
      expect(await (await get(first, "/api/search")).text()).toBe("own");
    } finally {
      warn.mockRestore();
    }
  });
});

describe("agent access", () => {
  const skills = "github.com/example/library";
  const variants = {
    everything: { plugins: [...defaultPlugins(), mcpPlugin()], skills },
    api: { plugins: defaultPlugins() },
    mcp: { plugins: [...without("api"), mcpPlugin()] },
    skill: { plugins: without("api"), skills },
    nothing: { plugins: without("api") },
  };

  test("llms.txt starts with what is switched on", async () => {
    const intro = async (config: Partial<FibelConfig>, path = "/llms.txt") => {
      const app = await createFibelApp({ ...base, ...config });
      return (await (await get(app, path)).text()).split("This index covers")[0]!;
    };
    const everything = await intro(variants.everything);
    expect(everything).toContain("`https://docs.example/api/search?q=WORDS&locale=en`");
    expect(everything).toContain("`https://docs.example/api/pages/PATH`");
    expect(everything).toContain("https://docs.example/api/openapi.json");
    expect(everything).toContain("https://docs.example/_fibel/mcp");
    expect(everything).toContain("`bunx skills add github.com/example/library`");

    const mcp = await intro(variants.mcp);
    expect(mcp).toContain("/_fibel/mcp");
    expect(mcp).not.toContain("/api/");
    expect(mcp).not.toContain("skills add");
    expect(await intro(variants.nothing)).toBe("# Library\n\n> Library documentation\n\n");
    expect(await intro({ collections, routing: { basePath: "/docs" } }, "/docs/de/manual/llms.txt")).toContain(
      "https://docs.example/docs/api/search?q=WORDS&locale=de&collection=manual",
    );
  });

  test("the dialog has one block for each thing that is switched on", async () => {
    const dialog = async (config: Partial<FibelConfig>, path = "/en/guide") => {
      const app = await createFibelApp({ ...base, ...config });
      const html = await (await get(app, path)).text();
      expect(html.split("data-agents-dialog")).toHaveLength(html.split("data-agents-open").length);
      return html.match(/<dialog[^]*<\/dialog>/)?.[0] ?? "";
    };
    const blocks = (html: string) => [...html.matchAll(/<h3[^>]*>([^<]+)/g)].map(([, title]) => title!.trim());
    const everything = await dialog(variants.everything);
    expect(blocks(everything)).toEqual(["Documentation address", "Skill", "MCP"]);
    expect(everything).toContain('data-template="{origin}/llms.txt"');
    expect(everything).toContain(">https://docs.example/llms.txt</code>");
    expect(everything).toContain(">bunx skills add github.com/example/library</code>");
    expect([...everything.matchAll(/type="radio"[^>]*value="([^"]+)"/g)].map(([, command]) => command)).toEqual([
      "codex mcp add library --url {origin}/_fibel/mcp",
      "claude mcp add --transport http library {origin}/_fibel/mcp",
      "opencode mcp add library --url {origin}/_fibel/mcp",
      "{origin}/_fibel/mcp",
    ]);
    expect(blocks(await dialog(variants.api))).toEqual(["Documentation address"]);
    expect(blocks(await dialog(variants.mcp))).toEqual(["Documentation address", "MCP"]);
    expect(blocks(await dialog(variants.skill))).toEqual(["Documentation address", "Skill"]);
    expect(await dialog(variants.nothing)).toBe("");
    expect(await dialog({ plugins: without("llms") })).toContain('data-template="{origin}/api/openapi.json"');

    const german = await dialog({ ...variants.everything, routing: { basePath: "/docs" } }, "/docs/de/guide");
    expect(blocks(german)).toEqual(["Adresse der Dokumentation", "Skill", "MCP"]);
    expect(german).toContain('data-template="{origin}/docs/de/llms.txt"');
    expect(german).toContain("codex mcp add library-docs --url {origin}/docs/_fibel/mcp");
  });

  test("skills accepts only a repository address", async () => {
    for (const value of ["k2b-dev/fibel", "github.com/k2b-dev/fibel", "https://github.com/k2b-dev/fibel"]) {
      expect((await createFibelApp({ ...base, skills: value })).context.config.skills).toBe(value);
    }
    for (const value of ["", "skills", "./skills", "-g/x", "a/b; rm x", "a/$(b)", "a/b --all", "http://a/b", "a/b/"]) {
      await expect(createFibelApp({ ...base, skills: value })).rejects.toThrow(/repository address/);
    }
  });
});

test("the reference on this site comes from the real API document", async () => {
  const app = await createFibelApp(site);
  const html = await (await get(app, "/en/docs/http-api/reference")).text();
  expect(html.match(/class="api-row"/g)).toHaveLength(5);
  expect(html).not.toContain("<select");
  const operation = encodeURIComponent("GET /api/pages/{path}");
  expect(await (await get(app, `/en/docs/http-api/reference?op=${operation}`)).text()).toContain("https://fibel.dev/api/pages/en/docs/mcp");
  // The API link wins over the link to all docs.
  expect([...html.matchAll(/class="fibel-header-link is-active"[^>]*>(\w+)/g)].map(([, label]) => label)).toEqual(["API"]);
  // Only the examples differ: the site picks better ones than the generated document.
  const withoutExamples = async (path: string) => JSON.parse(JSON.stringify(await json(app, path), (key, value) => (key === "example" ? undefined : value)));
  expect(await withoutExamples("/en/docs/http-api/reference?format=openapi")).toEqual(await withoutExamples("/api/openapi.json"));
  for (const [from, to] of [["api-demo", "docs/http-api/reference"], ["docs/agent-skills", "docs/configuration#agent-skill"]]) {
    const moved = await get(app, `/de/${from}`);
    expect([moved.status, moved.headers.get("location")]).toEqual([301, `/de/${to}`]);
  }
});

test("the HTTP API guide shows real responses", async () => {
  const app = await createFibelApp(site);
  for (const locale of ["en", "de"]) {
    const body = await (await get(app, `/${locale}/docs/http-api.md`)).text();
    const examples = [...body.matchAll(/```sh\ncurl ([^`]+)```\n\n```(?:json|txt)\n([^]+?)\n```/g)];
    expect(examples).toHaveLength(3);
    for (const [, command, response] of examples) {
      const url = new URL(command!.match(/"(https:[^"]+)"/)![1]!);
      const accept = command!.match(/Accept: ([^"]+)/)?.[1] ?? "*/*";
      const actual = await (await get(app, url.pathname + url.search, { headers: { Accept: accept } })).text();
      expect(accept === "*/*" ? JSON.parse(response!) : response).toEqual(accept === "*/*" ? JSON.parse(actual) : actual);
    }
  }
});
