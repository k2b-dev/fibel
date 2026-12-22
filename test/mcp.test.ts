import { describe, expect, test } from "bun:test";
import { createMemoryRateLimiter } from "../src/plugins/rate-limit";
import config from "./fixture-config";
import { createFibelApp, defaultPlugins, type FibelConfig } from "../src";
import { mcpPlugin } from "../src/plugins";

function mcpConfig(overrides: Partial<FibelConfig> = {}): FibelConfig {
  return {
    ...config,
    ...overrides,
    plugins: [
      ...defaultPlugins(),
      testMcpPlugin(),
    ],
  };
}

function testMcpPlugin() {
  return mcpPlugin({
    rateLimiter: createMemoryRateLimiter(1_000, 60_000),
  });
}

async function mcpRequest(
  app: Awaited<ReturnType<typeof createFibelApp>>,
  endpoint: string,
  method: string,
  params?: Record<string, unknown>,
) {
  const response = await app.fetch(
    new Request(`http://localhost${endpoint}`, {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        ...(params ? { params } : {}),
      }),
    }),
  );
  return {
    response,
    body: (await response.json()) as {
      result?: {
        tools?: { name: string }[];
        content?: { type: string; text: string }[];
        isError?: boolean;
      };
      error?: { code: number; message: string };
    },
  };
}

describe("MCP plugin", () => {
  test("exposes two read-only documentation tools", async () => {
    const app = await createFibelApp(mcpConfig());
    const initialize = await mcpRequest(app, "/_fibel/mcp", "initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "fibel-test", version: "1.0.0" },
    });
    expect(initialize.response.status).toBe(200);
    expect(initialize.body.result).toBeDefined();

    const listed = await mcpRequest(app, "/_fibel/mcp", "tools/list");
    expect(listed.response.status).toBe(200);
    expect(listed.body.result?.tools?.map((tool) => tool.name)).toEqual(["search_docs", "read_doc"]);
  });

  test("searches by locale and reads visible Markdown", async () => {
    const app = await createFibelApp(mcpConfig());
    const english = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "theme", locale: "en" },
    });
    expect(english.body.result?.content?.[0]?.text).toContain("/en/theme");
    expect(english.body.result?.content?.[0]?.text).not.toContain("/de/theme");

    const german = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "theme", locale: "de" },
    });
    expect(german.body.result?.content?.[0]?.text).toContain("/de/theme");

    const page = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "read_doc",
      arguments: { href: "/en/theme" },
    });
    expect(page.body.result?.isError).not.toBe(true);
    expect(page.body.result?.content?.[0]?.text).toContain("# Light and dark mode");
  });

  test("searches the explicit Markdown content of custom pages", async () => {
    const app = await createFibelApp(
      mcpConfig({
        pages: [
          {
            path: "/status-card",
            title: "StatusCard",
            description: "Displays the current service state.",
            content: "# StatusCard\n\nUse the `tone` property to select the service state.",
            render: ({ content }) => `<section>${content.html}</section>`,
          },
        ],
      }),
    );

    const search = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "tone property", locale: "en" },
    });
    expect(search.body.result?.content?.[0]?.text).toContain("/en/status-card");

    const page = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "read_doc",
      arguments: { href: "/en/status-card" },
    });
    expect(page.body.result?.content?.[0]?.text).toContain("Use the `tone` property");
  });

  test("finds and reads one section of a long page", async () => {
    const filler = "An ordinary sentence about nothing in particular. ".repeat(500);
    const app = await createFibelApp(
      mcpConfig({
        pages: [
          {
            path: "/operations",
            title: "Operations",
            description: "Run the service.",
            content: `# Operations\n\n${filler}\n\n## Backup\n\nRun the backup.\n\n### Restore\n\nUse the zebra command.\n\n## Upgrade\n\nStop first.`,
            render: ({ content }) => content.html,
          },
        ],
      }),
    );
    const call = async (name: string, args: Record<string, unknown>) =>
      (await mcpRequest(app, "/_fibel/mcp", "tools/call", { name, arguments: args })).body.result!;

    const found = (await call("search_docs", { query: "zebra command" })).content![0]!.text;
    expect(found).toContain("  Section: Restore (restore)\n  Match: Use the zebra command.");

    const section = await call("read_doc", { href: "/en/operations", section: "backup" });
    expect(section.content).toEqual([
      { type: "text", text: "## Backup\n\nRun the backup.\n\n### Restore\n\nUse the zebra command." },
    ]);

    const [outline, page] = (await call("read_doc", { href: "/en/operations" })).content!;
    expect(outline!.text).toEndWith("- Backup (backup)\n  - Restore (restore)\n- Upgrade (upgrade)");
    expect(page!.text).toStartWith("# Operations");

    const unknown = await call("read_doc", { href: "/en/operations", section: "missing" });
    expect(unknown.isError).toBe(true);
    expect(unknown.content![0]!.text).toContain("This page has: backup, restore, upgrade.");
  });

  test("describes and searches configured collections", async () => {
    const app = await createFibelApp(
      mcpConfig({
        content: undefined,
        collections: [
          {
            id: "docs",
            label: "Docs",
            description: "Fibel guides.",
            content: "docs",
          },
          {
            id: "ui",
            label: "UI",
            description: "Fibel component reference.",
            content: "docs",
          },
        ],
        defaultCollection: "docs",
      }),
    );

    const listed = await mcpRequest(app, "/_fibel/mcp", "tools/list");
    expect(listed.body.result?.tools?.map((tool) => tool.name)).toEqual([
      "list_collections",
      "search_docs",
      "read_doc",
    ]);

    const collections = await mcpRequest(
      app,
      "/_fibel/mcp",
      "tools/call",
      {
        name: "list_collections",
        arguments: {},
      },
    );
    expect(collections.body.result?.content?.[0]?.text).toContain(
      "UI (ui): Fibel component reference.",
    );

    const search = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "theme", locale: "en", collection: "ui" },
    });
    expect(search.body.result?.content?.[0]?.text).toContain("/en/ui/theme");
    expect(search.body.result?.content?.[0]?.text).not.toContain(
      "/en/docs/theme",
    );
    expect(search.body.result?.content?.[0]?.text).toContain(
      "Collection: UI (ui)",
    );

    const invalid = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "theme", collection: "missing" },
    });
    expect(invalid.body.result?.isError).toBe(true);
  });

  test("does not expose hidden pages or arbitrary paths", async () => {
    const app = await createFibelApp(mcpConfig());
    const hidden = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "read_doc",
      arguments: { href: "/en/hidden-example" },
    });
    expect(hidden.body.result?.isError).toBe(true);
    expect(hidden.body.result?.content?.[0]?.text).toContain("Visible documentation page not found");

    const file = await mcpRequest(app, "/_fibel/mcp", "tools/call", {
      name: "read_doc",
      arguments: { href: "/etc/passwd" },
    });
    expect(file.body.result?.isError).toBe(true);
  });

  test("keeps mounted Fibel instances independent", async () => {
    const docs = await createFibelApp(mcpConfig({ routing: { ...config.routing, basePath: "/docs" } }));
    const ui = await createFibelApp(mcpConfig({ routing: { ...config.routing, basePath: "/ui" } }));

    const docsSearch = await mcpRequest(docs, "/docs/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "theme" },
    });
    expect(docsSearch.body.result?.content?.[0]?.text).toContain("/docs/en/theme");

    const uiSearch = await mcpRequest(ui, "/ui/_fibel/mcp", "tools/call", {
      name: "search_docs",
      arguments: { query: "theme" },
    });
    expect(uiSearch.body.result?.content?.[0]?.text).toContain("/ui/en/theme");

    expect((await docs.fetch(new Request("http://localhost/ui/_fibel/mcp"))).status).toBe(404);
    expect((await ui.fetch(new Request("http://localhost/docs/_fibel/mcp"))).status).toBe(404);
  });

  test("rejects cross-origin, oversized, and streaming requests", async () => {
    const app = await createFibelApp(mcpConfig());
    const crossOrigin = await app.fetch(
      new Request("http://localhost/_fibel/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://example.com",
        },
        body: "{}",
      }),
    );
    expect(crossOrigin.status).toBe(403);

    const oversized = await app.fetch(
      new Request("http://localhost/_fibel/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: "x".repeat(70_000) }),
      }),
    );
    expect(oversized.status).toBe(413);

    const get = await app.fetch(
      new Request("http://localhost/_fibel/mcp", {
        headers: { Accept: "text/event-stream" },
      }),
    );
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
  });

  test("applies an injected anonymous rate limiter", async () => {
    const app = await createFibelApp({
      ...config,
      plugins: [
        ...defaultPlugins(),
        mcpPlugin({
          rateLimiter: createMemoryRateLimiter(1, 60_000),
        }),
      ],
    });

    const first = await mcpRequest(app, "/_fibel/mcp", "tools/list");
    expect(first.response.status).toBe(200);

    const second = await mcpRequest(app, "/_fibel/mcp", "tools/list");
    expect(second.response.status).toBe(429);
    expect(second.response.headers.get("retry-after")).toBeTruthy();
    expect(second.body.error?.message).toContain("request limit");
  });
});
