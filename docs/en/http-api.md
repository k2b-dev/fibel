---
title: HTTP API
navTitle: HTTP API
navOverview: Overview
section: Built-in plugins
order: 27
navIcon: icon icon-api
description: Let agents and scripts search and read every visible page with plain GET requests. No key and no setup.
tags: [api, http, coding-agents]
updated: 2026-12-22
---

# HTTP API

Every Fibel site answers search and read requests below `/api`. The API is on by default and read-only.

To let an agent use your documentation, give it the address of `llms.txt`, for example `https://fibel.dev/llms.txt`. The file starts with the search and read addresses. Readers find the same address under **Agents** in the footer.

The [API reference](/en/docs/http-api/reference) lists every parameter and field.

## Search

```sh
curl "https://fibel.dev/api/search?q=copy%20markdown%20button&limit=1"
```

```json
{
  "query": "copy markdown button",
  "locale": "en",
  "results": [
    {
      "path": "en/docs/search",
      "title": "Search",
      "description": "The search plugin builds an index from Markdown content and exposes an endpoint for spotlight search.",
      "collection": "docs",
      "href": "/en/docs/search",
      "heading": {
        "id": "markdown-sources",
        "title": "Markdown sources"
      },
      "snippet": "Every page is also available as Markdown, for example /en/search.md. The Copy Markdown button copies that URL. This is useful for LLMs, support workflows, and review processes."
    }
  ]
}
```

`heading` is the part of the page that fits best. It is `null` when the text above the first heading fits best. `snippet` is plain text from that part.

The search covers the default language. Add `locale=de` for another language and `collection=blog` for one collection.

## Read one section

Long pages cost an agent time and context. Send the heading id from the search result as `section`:

```sh
curl "https://fibel.dev/api/pages/en/docs/search?section=markdown-sources"
```

```json
{
  "path": "en/docs/search",
  "title": "Search",
  "description": "The search plugin builds an index from Markdown content and exposes an endpoint for spotlight search.",
  "section": "Built-in plugins",
  "collection": "docs",
  "locale": "en",
  "href": "/en/docs/search",
  "headings": [
    {
      "id": "markdown-sources",
      "title": "Markdown sources",
      "depth": 2
    }
  ],
  "markdown": "## Markdown sources\n\nEvery page is also available as Markdown, for example `/en/search.md`. The Copy Markdown button copies that URL. This is useful for LLMs, support workflows, and review processes."
}
```

You get the heading with everything below it. `headings` lists the headings in the returned text. Without `section` you get the whole page with all its headings.

The ids are the same as in links to a heading, such as `/en/docs/search#markdown-sources`. When a title occurs twice on a page, the second id ends in `-2`.

## Read plain Markdown

```sh
curl -H "Accept: text/markdown" \
  "https://fibel.dev/api/pages/en/docs/search?section=markdown-sources"
```

```txt
## Markdown sources

Every page is also available as Markdown, for example `/en/search.md`. The Copy Markdown button copies that URL. This is useful for LLMs, support workflows, and review processes.
```

Without `section` you get the Markdown of the whole page.

## Choose the right way

| Task | Use |
| --- | --- |
| An agent or script looks something up | HTTP API |
| An agent uses the documentation every day and should see it as tools | [MCP](/en/docs/mcp) |
| A program needs the complete text once | `/llms-full.txt` |
| Your own page shows search results | HTTP API, from any origin |

## Limits and errors

- A query has at most 200 characters.
- A search returns 8 pages, or up to 20 with `limit`.
- The server answers 1,200 requests per minute. After that it sends status 429 and `Retry-After` with the seconds to wait.
- Pages with `hidden: true` never appear and answer with 404.

Every error has the same form. `error` is a stable code, `message` explains it:

```json
{
  "error": "invalid_limit",
  "message": "limit is a whole number from 1 to 20."
}
```

Successful answers carry an `ETag` and may be cached for five minutes.

The limit counts per process. Several replicas can share one limiter:

```ts
import { defaultPlugins } from "@k2b/fibel";
import { apiPlugin } from "@k2b/fibel/plugins";

const plugins = [
  ...defaultPlugins().filter(({ name }) => name !== "api"),
  apiPlugin({ rateLimiter: sharedRateLimiter }),
];
```

The [MCP guide](/en/docs/mcp#public-endpoint-limits) describes what a shared limiter has to do.

## Addresses below a base path

The API lives below `routing.basePath`. A site mounted at `/docs` answers at `/docs/api/search`. The host's own `/api` stays free.

Pages always start with a language, so no page can collide with `/api`. Three cases need attention:

- A collection with the path `/api` stops the start with an error. Give it another path or turn the API off.
- A host that handles `/docs/api` itself keeps that route. Fibel never sees those requests. Turn the API off so that `llms.txt` does not mention it.
- If a plugin of yours serves one of the five API routes, put it before `defaultPlugins()`. Otherwise Fibel warns at the start that your route is never reached. All other routes below `/api` stay yours.

## Turn it off

```ts
import { defaultPlugins, defineFibel } from "@k2b/fibel";

export default defineFibel({
  title: "Product Docs",
  plugins: defaultPlugins().filter(({ name }) => name !== "api"),
});
```

`llms.txt` and the **Agents** dialog then leave the API out.

## Publish a reference

`apiDocument()` builds the OpenAPI document that `/api/openapi.json` serves. Pass it to `openApiPages()` to show it as a page, as this site does:

```ts
import { defineFibel, type FibelConfig } from "@k2b/fibel";
import { openApiPages } from "@k2b/fibel/openapi";
import { apiDocument } from "@k2b/fibel/plugins";

const site = {
  title: "Product Docs",
  siteUrl: "https://docs.example.com",
} satisfies FibelConfig;

export default defineFibel({
  ...site,
  pages: openApiPages({
    apis: [
      {
        id: "docs",
        name: "HTTP",
        path: "/http-api",
        document: apiDocument(site, { path: "en/install", section: "requirements", query: "install" }),
      },
    ],
    exampleOrigin: site.siteUrl,
  }),
});
```

The second argument fills the examples. Use a page and a heading that exist on your site.
