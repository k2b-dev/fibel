import { expect, test } from "bun:test";
import { highlightCode } from "../src/highlight";

const tokens = (code: string, language: string) =>
  [...highlightCode(code, language).matchAll(/<span class="hl-(\w+)">(.*?)<\/span>/g)].map(([, kind, text]) => `${kind} ${text}`);

test("JSON tells keys, strings and constants apart", () => {
  expect(tokens('{"a:b": "x: y", "on": true, "n": 2}', "json")).toEqual([
    "tag &quot;a:b&quot;", "string &quot;x: y&quot;", "tag &quot;on&quot;", "constant true", "tag &quot;n&quot;", "number 2",
  ]);
});

test("TypeScript colours calls and tags, but no punctuation, types or keys", () => {
  expect(tokens("const m = new Map<string>();", "ts")).toEqual(["keyword const", "operator =", "keyword new"]);
  expect(tokens("app.use(run(1), { type: null, ...rest });", "ts")).toEqual([
    "function use", "function run", "number 1", "constant null", "operator ...",
  ]);
  expect(tokens("return <Page title={a ?? b} />", "tsx")).toEqual(["keyword return", "tag Page", "operator =", "operator ??"]);
});

test("SQL punctuation stays plain", () => {
  expect(tokens("SELECT a, count(b) FROM t WHERE id = $1;", "sql")).toEqual([
    "keyword SELECT", "function count", "keyword FROM", "keyword WHERE", "operator =", "parameter $1",
  ]);
});

test("unknown languages are escaped", () => {
  expect(highlightCode("<b>", "txt")).toBe("&lt;b&gt;");
});
