import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFibelApp, defaultPlugins } from "../src";
import { openApiPages } from "../src/openapi";

const root = mkdtempSync(join(tmpdir(), "fibel-openapi-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
for (const locale of ["en", "de"]) {
  mkdirSync(join(root, "docs", locale), { recursive: true });
  writeFileSync(join(root, "docs", locale, "books.md"), "---\nnavOverview: Overview\n---\n# Books\n");
}
const ref = { $ref: "#/components/schemas/Book" };
const document = {
  openapi: "3.1.0",
  info: { title: "Books", version: "1.0", description: "Published books" },
  servers: [{ url: "https://private.example.test///v1///?query=discard" }],
  components: {
    securitySchemes: { login: { type: "http", scheme: "bearer" } },
    schemas: { Book: { type: "object", properties: { title: { type: "string" }, related: ref } } },
  },
  security: [{ login: [] }],
  paths: {
    "/{name}": {
      parameters: [{ name: "name", in: "path", required: true, example: "old" }],
      get: {
        summary: "Find a book <script>alert(1)</script>",
        parameters: [{ name: "name", in: "path", required: true, example: "a/b" }],
        responses: { 200: { description: "Found", content: { "application/json": { schema: ref } } } },
      },
      delete: { summary: "Delete a book", security: [] },
    },
  },
};
const source = { id: "books", path: "/books/api", document, navTitle: "API" };
const config = {
  root, title: "Library", siteUrl: "https://docs.example", routing: { basePath: "/docs" },
  locales: [{ code: "en", label: "English" }, { code: "de", label: "Deutsch" }],
  plugins: defaultPlugins({ layout: { reader: true } }),
};

test("an OpenAPI custom page uses the host shell, source routes and a local download", async () => {
  const app = await createFibelApp({ ...config, pages: openApiPages({ apis: [source] }) });
  const read = (suffix: string) => app.fetch(new Request("https://docs.example/docs/en/books/api" + suffix));
  const html = await (await read("?op=GET+%2F%7Bname%7D")).text();
  expect(html.match(/<header class="fibel-topbar/g)).toHaveLength(1);
  expect(html.match(/<footer/g)).toHaveLength(1);
  expect(html).toContain('href="/docs/en/books/api" aria-current="page">API');
  expect(html).toContain('href="/docs/en/books/api?format=openapi"');
  expect(html).toContain("Find a book &lt;script&gt;");
  expect(html).not.toContain("<script>alert");
  expect(html).not.toContain("private.example.test");
  expect(html.match(/name="api-view"/g)).toHaveLength(3);
  expect(html).toContain("TypeScript");
  expect(html).toContain("cURL");
  expect(html).toContain("Bearer token");
  expect(html).toContain("API_TOKEN");
  expect(html).toContain("https://api.example/v1/a%2Fb");
  expect(html).not.toContain('type="password"');
  expect(html).toContain("related");
  expect(html.length).toBeLessThan(100000);
  const fragment = await read("?op=DELETE+%2F%7Bname%7D&detail=1");
  const content = await fragment.text();
  expect(content).toContain("Public");
  expect(content).not.toContain("<html");
  expect(content).not.toContain("API_TOKEN");
  expect((await read("?op=unknown&detail=1")).status).toBe(404);
  const download = await read("?format=openapi");
  expect(download.headers.get("content-disposition")).toContain("books.json");
  expect(await download.json()).toEqual(document);
  const sourceText = await (await read(".md")).text();
  expect(sourceText).toContain("/docs/en/books/api?op=GET+%2F%7Bname%7D");
  expect(sourceText).toContain("/docs/en/books/api?format=openapi");
});

test("the optional directory keeps the current prefix, collection and locale across filters", async () => {
  const pages = openApiPages({
    collection: "reference",
    index: { path: "/all" },
    apis: [source, { id: "authors", path: "/authors", name: "Authors", document }],
  });
  const app = await createFibelApp({
    ...config, pages,
    collections: [{ id: "reference", content: "docs", label: "Reference", path: "/manual" }],
  });
  const get = async (slug: string) => {
    const response = await app.fetch(new Request("https://docs.example/docs/de/manual/" + slug));
    expect(response.status).toBe(200);
    return response.text();
  };
  expect(await get("all")).toContain('href="/docs/de/manual/books/api"');
  expect(await get("all.md")).toContain("/docs/de/manual/authors");
  const filtered = await get("all?q=GET+Authors");
  expect(filtered.match(/class="api-row"/g)).toHaveLength(1);
  expect(filtered).toContain('href="/docs/de/manual/all?q=GET+Authors&amp;app=authors&amp;op=GET+%2F%7Bname%7D"');
  expect(await get("books/api?op=bad")).toContain("Operation not found");
  expect(await get("all?app=books&op=GET+%2F%7Bname%7D")).toContain('aria-expanded="true"');
});

test("configuration errors identify the source before serving a broken page", () => {
  expect(() => openApiPages({ apis: [source, source] })).toThrow(/books/);
  expect(() => openApiPages({ apis: [{ ...source, document: { paths: {} } }] })).toThrow(/books/);
  expect(() => openApiPages({ apis: [source], tokenVariable: "BAD;command" })).toThrow(/tokenVariable/);
});
