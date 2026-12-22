---
name: fibel
description: Build, configure, debug, or extend Fibel documentation sites using @k2b/fibel. Use for fibel.config.ts, Markdown collections, custom SSR pages, plugins, search, themes, the documentation assistant, the HTTP API, MCP, agent skills, or mounting Fibel in another Fetch or Hono application.
---

# Fibel

Fibel is a config-first documentation runtime for Bun. It turns localized
Markdown and optional host-rendered pages into a Web-standard Fetch app with
navigation, search, raw Markdown routes, an HTTP API, `llms.txt`, SEO, and
optional AI integrations.

Reply in the user's language unless they request another language. Keep code,
configuration keys, and commit messages in English.

## Establish the current contract

Inspect the project before suggesting changes:

```sh
sed -n '1,240p' package.json
sed -n '1,280p' fibel.config.ts
find docs -maxdepth 3 -type f | sort
```

When working inside Fibel itself, also inspect:

```sh
sed -n '1,280p' src/types.ts
sed -n '1,280p' src/config.ts
sed -n '1,220p' src/plugins/index.ts
```

Prefer local source and installed package types over this overview.

## Look up facts

Look up options, defaults, and behavior before you write them. The public
documentation answers plain GET requests:

```sh
curl "https://fibel.dev/api/search?q=collections%20sidebar"
curl "https://fibel.dev/api/pages/en/docs/collections?section=configure-collections"
```

1. Search. Each result has a `path` and, if one fits best, a `heading` with its `id`.
2. Read `/api/pages/{path}`. Add `?section={id}` to read only that part.
3. Send `Accept: text/markdown` for bare Markdown.

`https://fibel.dev/llms.txt` lists all pages. If a Fibel MCP server is
connected, `search_docs` and `read_doc` return the same results.

The website describes the latest release. If the project uses an older
version, the installed types decide.

## Package and commands

Use `@k2b/fibel` for the root API, `@k2b/fibel/plugins` for plugins,
`@k2b/fibel/layout` for the framework-neutral header renderer, and
`@k2b/fibel/solid` for the optional Solid bridge.

```sh
bunx --bun @k2b/fibel dev
bunx --bun @k2b/fibel build
bun run typecheck
bun test
```

## Minimal configuration

```ts
import { defineFibel } from "@k2b/fibel";

export default defineFibel({
  title: "Product Docs",
  description: "Documentation for Product.",
  siteUrl: "https://docs.example.com",
  content: "docs",
  locales: [
    { code: "en", label: "English" },
    { code: "de", label: "Deutsch" },
  ],
  defaultLocale: "en",
  routing: {
    basePath: "/docs",
    internalPath: "/_fibel",
    assetsPath: "/assets",
  },
});
```

`content` defaults to `docs`, `assets` to `assets`, and `root` to the current
working directory. Keep `routing.basePath` aligned with the host mount path.
Every locale has its own directory, such as `docs/en/index.md`.

## Content and collections

Markdown frontmatter controls navigation and metadata:

```md
---
title: Configuration
navTitle: Configuration
section: Start
order: 20
description: Configure the documentation site.
tags: [config, routing]
---

# Configuration
```

Use collections when related areas should share one deployment, header, search,
assistant, MCP server, and plugin set while keeping separate sidebars:

```ts
collections: [
  {
    id: "docs",
    label: "Docs",
    description: "Product documentation.",
    content: "content/docs",
  },
  {
    id: "ui",
    label: "UI",
    description: "Component reference.",
    content: "content/ui",
  },
],
defaultCollection: "docs",
```

Each collection content directory contains the normal locale directories.
Canonical routes are `{basePath}/{locale}/{collectionPath}/{pageSlug}`.

Turn one Markdown collection into a date-sorted editorial feed with the
optional blog plugin:

```ts
import { blogPlugin } from "@k2b/fibel/plugins";

plugins: [...defaultPlugins(), blogPlugin({ collection: "blog" })],
```

Blog posts require `date` frontmatter and may set `authors`. Content before
`<!-- truncate -->` becomes the feed excerpt; otherwise Fibel uses the
description. Do not add an `index.md` to that collection because the plugin
owns its root. Posts remain available to search, Assistant, MCP, raw Markdown,
and `llms.txt`.

Use the shared sidebar for Markdown and custom pages. Fibel groups
`/notes/guide` under `/notes` automatically. Set `navParent` to a visible
slug in the same collection and language when paths differ. `navOverview`
adds a label for the parent in its list. `navIcon` takes icon classes
from the site. Select the initial closed groups with
`layout.collapsedSections` and let the current URL open the active branch.
Use `header.logo` and `header.links` for branding and site navigation.

## Custom application pages

Use `pages` when the visible body comes from the host application but search
and agents still need explicit Markdown knowledge:

```ts
pages: [
  {
    path: "/panel-header",
    collection: "ui",
    title: "PanelHeader",
    description: "A consistent heading and action area.",
    content: panelHeaderMarkdown,
    render: ({ content }) => `<section>${content.html}</section>`,
  },
],
```

`content` is the canonical custom-page knowledge field. The deprecated
`context` definition and render aliases still work with migration warnings;
do not use them in new code.

Use `solidPage()` from `@k2b/fibel/solid` for Solid server components or
`@k2b/ssr` islands. The host owns its SSR renderer and route.

Use `openApiPages({ apis: [{ id, path, document }] })` from
`@k2b/fibel/openapi` for an OpenAPI 3 reference. Spread the result into
`pages`. Fibel renders the same shell and supports operation links, TypeScript,
and cURL without live requests. Review the public JSON and examples before
publishing. A custom `content` function can build Markdown links with
`hrefFor(path)` for the current language, collection, and mount.

## Access for agents

`defaultPlugins()` contains `apiPlugin()`. It serves these read-only routes
below `routing.basePath`:

- `/api/search?q=&locale=&collection=&limit=`
- `/api/pages?locale=&collection=`
- `/api/pages/{path}?section=`
- `/api/collections`
- `/api/openapi.json`

Hidden pages never appear. Turn the API off with
`defaultPlugins().filter(({ name }) => name !== "api")`. A collection must not
use the path `/api` while the API is on.

Add the other parts when the site needs them:

```ts
import { defaultPlugins, defineFibel } from "@k2b/fibel";
import { assistantPlugin, mcpPlugin, providerFromEnv } from "@k2b/fibel/plugins";

export default defineFibel({
  title: "Product Docs",
  siteUrl: "https://docs.example.com",
  skills: "github.com/example/product",
  plugins: [
    ...defaultPlugins(),
    mcpPlugin(),
    assistantPlugin({ provider: providerFromEnv() }),
  ],
});
```

- `mcpPlugin()` offers the same search and pages as MCP tools at
  `/_fibel/mcp`.
- `skills` names the repository whose `skills/*/SKILL.md` files belong to the
  product. Fibel shows the install command and does not serve the files.
- `assistantPlugin()` answers from visible documentation and has bounded
  in-memory limits by default. Keep provider credentials server-side.
  Use `resume: true` to keep the conversation and panel size while the reader
  follows links in the same tab. Set `searchScope: "site"` to search all
  visible collections by default. Otherwise, search starts in the current
  collection. A reader can ask about other collections in either mode.

The **Agents** dialog in the footer, `llms.txt`, and the assistant name exactly
what is switched on. Set `siteUrl` so that `llms.txt` contains full addresses.

Version 0.10 removed `agentSkillsPlugin()`. Move its folders to `skills/` in the
repository, set `skills`, and delete a host route for
`/.well-known/agent-skills/*`.

Use `defaultPlugins({ layout: { reader: true } })` for a compact sidebar and an
outline on long Markdown guides. Set `collectionNavigation` to `"mobile"` only
when the header already links to all collections.

To publish the API as a reference page, pass `apiDocument(site, example)` from
`@k2b/fibel/plugins` as `document` to `openApiPages()`.

## Verification

Verify the smallest affected surface first, then the complete package:

```sh
bun run typecheck
bun test
bun run build
```

Check the access for agents on the running site:

```sh
curl "http://localhost:5173/llms.txt"
curl "http://localhost:5173/api/search?q=install"
```

Do not claim a release from a passing local build. A release additionally
requires the requested version change, exact-SHA CI, tag and push, registry
publication, and a fresh consumer check.
