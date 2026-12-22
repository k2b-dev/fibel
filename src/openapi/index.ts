import { pageRoute } from "../collections";
import { headingCopy } from "../plugins/markdown";
import type { FibelCustomPage, FibelCustomPageRenderContext } from "../types";
import { escapeHtml as escape, joinUrl } from "../utils";
import { type Api, type ApiOperation, type OpenApiOptions, keyFor, nameFor, readApi } from "./catalog";
import { openApiScript } from "./client";
import { icon, operation } from "./operation";

export type { OpenApiOptions, OpenApiSource } from "./catalog";

const count = (n: number) => `${n.toLocaleString("en")} operation${n === 1 ? "" : "s"}`;
const query = (op: ApiOperation) => new URLSearchParams({ op: keyFor(op) });
const intro = "Find a route, inspect its inputs and responses, or download a contract.";
const downloadFor = (api: Api, href: string, basePath: string) =>
  api.source.download ? joinUrl(basePath, api.source.download) : href + "?format=openapi";

// Source routes use Markdown. Keep specification text in its own line, never as raw HTML.
const plain = (value: string) => value.replace(/\s+/g, " ").replace(/[\\`*_[\]<>]/g, "\\$&");

export function openApiPages(options: OpenApiOptions): FibelCustomPage[] {
  const { collection, index } = options;
  const catalog = options.apis.map((source) => readApi(source, options));
  const sources = new Map<string, Api>();
  for (const api of catalog) {
    if (sources.has(api.id)) throw new Error(`Duplicate OpenAPI source "${api.id}".`);
    sources.set(api.id, api);
  }
  const all = catalog.flatMap((api) => api.operations);
  const methods = new Set(all.map(({ method }) => method));

  function render(context: FibelCustomPageRenderContext, source?: Api) {
    const { page, request, fibel } = context;
    const basePath = fibel.config.routing.basePath;
    const hrefFor = (path: string) => pageRoute(basePath, page.locale.code, path, page.collection);
    const href = (api: Api) => hrefFor(api.source.path);
    const download = (api: Api) => downloadFor(api, href(api), basePath);
    const params = new URL(request.url).searchParams;
    if (source && params.get("format") === "openapi") {
      return Response.json(source.document, { headers: {
        "Content-Disposition": `attachment; filename="${source.id}.json"`,
        "X-Content-Type-Options": "nosniff",
      } });
    }
    const key = params.get("op");
    const q = params.get("q")?.trim() ?? "";
    const selection = params.get("method")?.toUpperCase() ?? "";
    // Only an uppercase prefix narrows the method. “Delete contacts” can name a POST route.
    const words = q.split(/\s+/);
    const method = methods.has(selection) ? selection : methods.has(words[0]) ? words.shift() : undefined;
    const terms = words.map((term) => term.toLowerCase()).filter(Boolean);
    const filtered = Boolean(q || method);
    const owner = source ?? sources.get(params.get("app") ?? "");
    const api = source ?? (key && !filtered ? owner : undefined);
    const base = api ? href(api) : page.href;
    const filters = new URLSearchParams(q ? { q } : {});
    if (methods.has(selection)) filters.set("method", selection);
    const close = filters.size ? `${base}?${filters}` : base;

    const list = (api?.operations ?? all).filter((op) => {
      if (method && op.method !== method) return false;
      if (!terms.length) return true;
      const label = [op.app.name, op.method, op.effectivePath, op.operationId, op.summary, ...op.tags].join(" ").toLowerCase();
      return terms.every((term) => label.includes(term));
    });
    const selected = key && list.find((op) => op.app.id === owner?.id && keyFor(op) === key);
    const detail = selected && owner ? operation(owner, selected, download(owner)) : "";
    if (params.get("detail") === "1") {
      if (!detail) return new Response("Operation not found", { status: 404 });
      return new Response(detail, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Fibel-Fragment": "operation" } });
    }

    const panel = `<div class="api-pane"${selected ? "" : " hidden"}>
      <article class="api-detail" id="api-detail" aria-label="Operation details" tabindex="0">
        <a class="api-close" href="${escape(close)}"><span class="sr-only">Close details</span>${icon("close")}</a>
        <div class="api-content">${detail}</div>
      </article>
    </div>`;
    function row(op: ApiOperation) {
      const search = new URLSearchParams(filters);
      if (!api) search.set("app", op.app.id);
      search.set("op", keyFor(op));
      return `<a class="api-row" href="${escape(base + "?" + search)}" data-app="${op.app.id}" aria-expanded="${op === selected}" aria-controls="api-detail">
        <span data-method="${op.method}">${op.method}</span><code>${escape(op.effectivePath)}</code>
        <span>${escape(nameFor(op))}${op.operation.deprecated === true ? " · Deprecated" : ""}</span></a>${op === selected ? panel : ""}`;
    }

    function results() {
      if (!api && !filtered) {
        return `<div class="api-directory">${catalog.map((item) =>
          `<a href="${escape(href(item))}"><span class="api-name">${escape(item.name)} <span aria-hidden="true">→</span></span>
           <span>${escape(item.description)}</span>
           <small><code>${escape(item.url)}</code> · ${count(item.operations.length)}</small></a>`
        ).join("")}</div>`;
      }
      const groups = Map.groupBy(list, (op) => api ? op.tags[0] || "Endpoints" : op.app.name);
      const summary = filtered ? `<div class="api-filtered"><span>${count(list.length)}</span><a href="${escape(base)}">Clear search</a></div>` : "";
      if (!list.length) return summary + "<p>No matching operations. Try a shorter path or a different method.</p>";
      return summary + Array.from(groups, ([label, operations]) => {
        const id = "group-" + label.replaceAll(" ", "-");
        return `<div class="api-section">
          <div class="heading-anchor">${headingCopy(id, label)}</div>
          <details open class="api-group"><summary>
            <h2 id="${escape(id)}">${escape(label.replaceAll(":", " / "))} <span>${operations.length}<span class="sr-only">${operations.length === 1 ? " operation" : " operations"}</span></span></h2>
          </summary>${operations.map(row).join("")}</details>
        </div>`;
      }).join("");
    }

    const title = api ? `${api.name} API` : "API reference";
    const directory = index ? `<a class="api-all" href="${escape(hrefFor(index.path))}">All APIs</a>` : "";
    const links = api
      ? `${directory}<a href="${escape(download(api))}" download="${api.id}.json">${icon("download")} OpenAPI JSON</a>`
      : `<span>${catalog.length} APIs · ${count(all.length)}</span>`;
    const about = api ? escape(api.description) : escape(index?.description ?? intro) + (index?.link
      ? ` <a href="${escape(hrefFor(index.link.path))}">${escape(index.link.label)}</a>` : "");
    const choices = [...methods].sort().map((name) =>
      `<option value="${name}"${name === selection ? " selected" : ""}>${name}</option>`).join("");
    const body = `<div class="api-ref"><div class="api-browser"><div class="api-list"${api ? ` data-app="${api.id}"` : ""}>
      <span class="sr-only api-status" role="status"></span>
      <div class="api-top"><h1 class="heading-anchor" id="api">${escape(title)}${headingCopy("api", title)}</h1>${links}</div>
      <p>${about}</p>
      <form method="get" role="search" class="api-search">
        <button type="submit" aria-label="Search">${icon("search")}</button>
        <input type="search" name="q" value="${escape(q)}" aria-label="Search operations" placeholder="Filter operations…">
        <select name="method" aria-label="HTTP method"><option value="">All methods</option>${choices}</select>
      </form>
      ${key && !selected ? `<p role="status">Operation not found. <a href="${escape(close)}">Back to results</a></p>` : ""}
      ${results()}${selected ? "" : panel}
    </div></div></div>`;
    return { body, scripts: `<script>${openApiScript}</script>` };
  }

  const pages = catalog.map((api): FibelCustomPage => {
    const { path, section, order, navTitle, navParent, navIcon } = api.source;
    return {
      collection, path, section, order, navTitle, navParent, navIcon, layout: "full",
      title: `${api.name} API`, description: api.description,
      content: ({ href, basePath }) => [
        `# ${plain(api.name)} API`, "", plain(api.description), "",
        `[OpenAPI JSON](${downloadFor(api, href, basePath)})`, "",
        ...api.operations.map((op) => `- [\`${op.method} ${plain(op.effectivePath)}\`](${href}?${query(op)}) — ${plain(nameFor(op))}`),
      ].join("\n"),
      render: (context) => render(context, api),
    };
  });
  if (index) {
    const { path, section, order, navTitle, navParent, navIcon } = index;
    pages.unshift({
      collection, path, section, order, navTitle, navParent, navIcon, layout: "full",
      title: "API reference", description: index.description ?? intro,
      content: ({ hrefFor }) => [
        "# API reference", "", ...catalog.map((api) => `- [${plain(api.name)}](${hrefFor(api.source.path)}) — ${plain(api.description)}`),
      ].join("\n"),
      render: (context) => render(context),
    });
  }
  return pages;
}
