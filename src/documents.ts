import { Lexer, type Token, type Tokens } from "marked";
import type { FibelContext, FibelPage, Heading } from "./types";
import { slugify, trimSlashes, withoutBasePath } from "./utils";

type Section = {
  /** Missing for the text above the first heading. */
  heading?: Heading;
  /** Plain text up to the next heading. */
  text: string;
  /** Markdown range of the heading with everything below it. */
  start: number;
  end: number;
};

type ParsedPage = { body: string; markdown: string; sections: Section[] };

export type DocumentHit = {
  page: FibelPage;
  /** Best matching heading, or null when the text above the first heading fits best. */
  heading: { id: string; title: string } | null;
  snippet: string;
};

const snippetChars = 240;
const parsed = new WeakMap<FibelPage, ParsedPage>();

/** Ids for the headings of one page, in document order. A repeated title gets a number. */
export function headingIds() {
  const used = new Set<string>();
  return (text: string) => {
    const base = slugify(text) || "section";
    let id = base;
    for (let count = 2; used.has(id); count++) id = `${base}-${count}`;
    used.add(id);
    return id;
  };
}

/** Parsed once per page and again only when a plugin changes the body. */
function parsePage(page: FibelPage): ParsedPage {
  const known = parsed.get(page);
  if (known?.body === page.body) return known;
  const result = { body: page.body, ...parseMarkdown(page.body) };
  parsed.set(page, result);
  return result;
}

function parseMarkdown(body: string) {
  // The block pass finds the same headings as the renderer and never reads fenced code as one.
  const markdown = body.replace(/\r\n|\r/g, "\n");
  const tokens = new Lexer({ gfm: true, breaks: false }).blockTokens(markdown, []);
  const nextId = headingIds();
  const sections: Section[] = [{ text: "", start: 0, end: markdown.length }];
  const texts: string[][] = [[]];
  let skippedFirstH1 = false;
  let offset = 0;

  // Headings inside a quote or a list use up an id as well but do not start a section.
  const idFor = (token: Tokens.Heading) => {
    if (token.depth === 1 && !skippedFirstH1) {
      skippedFirstH1 = true;
      return undefined;
    }
    return nextId(token.text);
  };
  const countNested = (nested: Token[] = []) => {
    for (const token of nested) {
      if (token.type === "heading") idFor(token as Tokens.Heading);
      else if (token.type === "list") countNested((token as Tokens.List).items);
      else if (token.type === "list_item" || token.type === "blockquote") countNested(token.tokens);
    }
  };

  for (const token of tokens) {
    if (token.type === "heading") {
      const { depth, text } = token as Tokens.Heading;
      const id = idFor(token as Tokens.Heading);
      if (id) {
        for (const section of sections) {
          if (section.end === markdown.length && (!section.heading || section.heading.depth >= depth)) section.end = offset;
        }
        sections.push({ heading: { id, depth, text: text.trim() }, text: "", start: offset, end: markdown.length });
        texts.push([]);
      }
    } else {
      countNested([token]);
      texts.at(-1)!.push(tokenText(token));
    }
    offset += token.raw.length;
  }
  sections.forEach((section, index) => {
    section.text = texts[index]!.join(" ").replace(/\s+/g, " ").trim();
  });
  return { markdown, sections };
}

function tokenText(token: Token) {
  if (token.type === "code") return (token as Tokens.Code).text;
  if (token.type === "html") return token.raw.replace(/<[^>]*>/g, " ");
  if (token.type === "space" || token.type === "hr" || token.type === "def") return "";
  return plainText(token.raw);
}

function plainText(markdown: string) {
  return markdown
    .replace(/^\s*(?:```|~~~).*$/gm, "")
    .replace(/^[ \t]*\|[ \t:|-]+$/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\\([^\w\s])/g, "$1")
    .replace(/`|\*|~~/g, "")
    .replace(/\|/g, " ");
}

export function pageHeadings(page: FibelPage): Heading[] {
  return parsePage(page).sections.flatMap(({ heading }) => (heading ? [heading] : []));
}

/** The page as plain text, including headings and code. */
export function pageText(page: FibelPage) {
  return parsePage(page)
    .sections.map(({ heading, text }) => (heading ? `${plainText(heading.text)} ${text}` : text))
    .join(" ")
    .trim();
}

export function visiblePages(context: FibelContext, locale?: string, collection?: string) {
  return context.pages.filter(
    (page) =>
      !page.meta.hidden &&
      (!locale || page.locale.code === locale) &&
      (!collection || page.collection?.id === collection),
  );
}

/** The page address without the mount and the leading slash, for example `en/docs/mcp`. */
export function pagePath(page: FibelPage, context: FibelContext) {
  return trimSlashes(withoutBasePath(page.href, context.config.routing.basePath) ?? page.href);
}

/** The whole page or one heading with everything below it. Undefined for an unknown heading. */
export function readDocument(page: FibelPage, sectionId?: string) {
  const { markdown, sections } = parsePage(page);
  const section = sectionId ? sections.find(({ heading }) => heading?.id === sectionId) : undefined;
  if (sectionId && !section) return undefined;
  const { start, end } = section ?? { start: 0, end: markdown.length };
  return {
    headings: sections.flatMap(({ heading, start: at }) =>
      heading && at >= start && at < end ? [{ id: heading.id, title: plainText(heading.text), depth: heading.depth }] : [],
    ),
    markdown: section ? markdown.slice(start, end).trimEnd() : markdown,
  };
}

export function searchDocuments(
  context: FibelContext,
  { query, locale, collection, limit }: { query: string; locale: string; collection?: string; limit: number },
): DocumentHit[] {
  const pages = new Map(visiblePages(context, locale, collection).map((page) => [page.href, page]));
  return context.services
    .search(query, locale, context, collection, limit)
    .flatMap(({ href }) => pages.get(href) ?? [])
    .slice(0, limit)
    .map((page) => ({ page, ...bestSection(page, query) }));
}

function bestSection(page: FibelPage, query: string): Omit<DocumentHit, "page"> {
  const terms = queryTerms(query);
  const candidates = parsePage(page).sections.map(({ heading, text }) => ({
    heading,
    text,
    title: (heading ? plainText(heading.text) : page.meta.title).toLowerCase(),
    lower: text.toLowerCase(),
    score: 0,
  }));
  for (const term of terms) {
    const matches = candidates.map(({ title, lower }) => 3 * termMatch(title, term) + termMatch(lower, term));
    const rarity = Math.log((candidates.length + 1) / (matches.filter(Boolean).length + 0.5));
    candidates.forEach((candidate, index) => {
      candidate.score += rarity * matches[index]!;
    });
  }
  const best = candidates.reduce((left, right) => (right.score > left.score ? right : left));
  return {
    heading: best.heading ? { id: best.heading.id, title: plainText(best.heading.text) } : null,
    snippet: excerpt(best.text || page.meta.description, query, snippetChars),
  };
}

/** Lowercase search words. An English plural also finds its singular. */
export function queryTerms(query: string) {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}_@/.-]+|[^\p{L}\p{N}_]+$/gu, ""))
    .filter(Boolean)
    .map((word) => (word.length > 4 && /[^s]s$/.test(word) ? word.slice(0, -1) : word));
  const terms = [...new Set(words)];
  const long = terms.filter((term) => term.length > 1);
  return long.length ? long : terms;
}

/** 1 at the start of a word, less inside one, 0 without a match. Both values are lowercase. */
export function termMatch(text: string, term: string) {
  let at = text.indexOf(term);
  if (at < 0) return 0;
  for (let tries = 0; at >= 0 && tries < 20; tries++) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!)) return 1;
    at = text.indexOf(term, at + 1);
  }
  return 0.3;
}

/** Text around the first match of the whole query, or of its longest matching word. */
export function excerpt(text: string, query: string, maxChars: number) {
  if (text.length <= maxChars) return text;
  const lower = text.toLowerCase();
  const terms = [query.trim().toLowerCase(), ...queryTerms(query).sort((left, right) => right.length - left.length)];
  const match = Math.max(0, terms.map((term) => lower.indexOf(term)).find((at) => at >= 0) ?? 0);
  let start = Math.max(0, Math.min(match - Math.floor(maxChars / 3), text.length - maxChars));
  let end = Math.min(text.length, start + maxChars);
  if (start > 0) start = Math.min(match, text.indexOf(" ", start) + 1 || start);
  if (end < text.length) end = Math.max(match + 1, text.lastIndexOf(" ", end));
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}
