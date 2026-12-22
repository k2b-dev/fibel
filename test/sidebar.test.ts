import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFibelApp, defaultPlugins, type FibelCustomPage } from "../src";

const root = mkdtempSync(join(tmpdir(), "fibel-sidebar-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
mkdirSync(join(root, "docs/en/notes"), { recursive: true });
writeFileSync(join(root, "docs/en/notes.md"), `---
section: Work
navTitle: Notes
navIcon: ti ti-notebook
navOverview: Overview
---
# Notes
`);
writeFileSync(join(root, "docs/en/notes/guide.md"), `---
section: Work
navTitle: User guide
---
# Writing notes
`);

const page = (path: string, title: string, section: string, navParent?: string): FibelCustomPage => ({
  path, title, section, navParent, description: title, content: title, render: () => `<p>${title}</p>`,
});
const pages = [
  page("/notes/api", "API", "HTTP APIs"),
  page("/chart", "Charts", "Charts"),
  page("/plots/line", "Line chart", "Components", "/chart"),
  page("/forms", "Forms", "Components"),
  page("/forms/examples", "Examples", "Components"),
  page("/recipe/form", "New customer", "Components", "/forms/examples"),
  page("/gallery", "All charts", "Gallery"),
];
const config = {
  title: "Docs", root, pages,
  locales: [{ code: "en", label: "English" }],
  routing: { basePath: "/docs" },
  header: { logo: ({ basePath }: { basePath: string }) => basePath + "/logo.svg" },
  plugins: defaultPlugins({ layout: { reader: true, collapsedSections: ["Gallery"] } }),
};

test("Markdown and custom pages share one branch. The current URL opens it without client code", async () => {
  const app = await createFibelApp(config);
  const read = async (slug: string) => {
    const response = await app.fetch(new Request("https://example.test/docs/en/" + slug));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('src="/docs/logo.svg"');
    expect(html.match(/<header class="fibel-topbar/g)).toHaveLength(1);
    expect(html.match(/<footer/g)).toHaveLength(1);
    const sidebar = html.split("<aside ")[1]!.split("</aside>")[0]!;
    expect(sidebar.match(/<nav class="fibel-subnav"/g)).toHaveLength(1);
    expect(sidebar).not.toContain("HTTP APIs");
    expect(sidebar).not.toContain("Toggle ");
    return sidebar;
  };
  for (const slug of ["notes", "notes/guide", "notes/api"]) {
    const aside = await read(slug);
    expect(aside).toContain('class="ti ti-notebook" aria-hidden="true"');
    expect(aside).toContain('aria-label="Notes"');
    expect(aside).toContain(">Overview</a>");
    expect(aside).toContain(">User guide</a>");
    expect(aside).toContain(">API</a>");
    expect(aside).toContain(`href="/docs/en/${slug}" aria-current="page"`);
    expect(aside.match(/aria-current="page"/g)).toHaveLength(1);
    expect(aside).not.toContain("Line chart");
    expect(aside).not.toContain("New customer");
  }
  const chart = await read("plots/line");
  expect(chart).toContain('class="fibel-section-link is-active"');
  expect(chart).toContain('href="/docs/en/plots/line" aria-current="page"');
  expect(chart).not.toContain("User guide");
  expect(chart).not.toMatch(/<details[^>]*>[^]*?<summary[^>]*>\s*Charts\b/);
  const example = await read("recipe/form");
  expect(example).toContain('href="/docs/en/forms/examples" aria-current="location"');
  expect(example).not.toContain("Line chart");
  expect(example).not.toContain("New customer");
  expect(app.context.searchIndex.some((entry) => entry.title === "New customer")).toBe(true);
});

test("navigation never crosses a locale or collection and rejects missing and circular parents", async () => {
  for (const entries of [
    [page("/first", "First", "Group", "/missing")],
    [page("/first", "First", "Group", "/second"), page("/second", "Second", "Group", "/first")],
  ]) {
    await expect(createFibelApp({ ...config, pages: entries })).rejects.toThrow(/navParent/);
  }
  await expect(createFibelApp({
    ...config,
    collections: [{ id: "notes", label: "Notes", content: "docs" }, { id: "articles", label: "Articles", content: "articles" }],
    pages: [{ ...page("/other", "Other", "Work", "/notes"), collection: "articles" }],
  })).rejects.toThrow(/navParent/);
});

test("the shell carries a shared accent across modes and rejects non-color CSS", async () => {
  for (const [accent, expected] of [
    ["#13579b", "#13579b,#13579b"],
    [{ light: "#2468ab", dark: "#98badc" }, "#2468ab,#98badc"],
  ] as const) {
    const app = await createFibelApp({ ...config, theme: { accent } });
    const html = await (await app.fetch(new Request("https://example.test/docs/en/notes"))).text();
    expect(html).toContain(`--fibel-accent:light-dark(${expected})`);
  }
  await expect(createFibelApp({ ...config, theme: { accent: '#124aa4";' } })).rejects.toThrow("theme.accent");
});
