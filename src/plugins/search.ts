import { fuzzy } from "@k2b/stdlib";
import { pageHeadings, pageText, queryTerms, termMatch } from "../documents";
import type { FibelContext, FibelPlugin, SearchEntry } from "../types";
import { json } from "../utils";

const maxQueryChars = 200;
const defaultResults = 12;

type Fields = { title: string; titleWeight: number; headings: string; description: string; text: string };

// Lowercase copies for the ranking. Entries that a plugin adds later are prepared on first use.
const prepared = new WeakMap<SearchEntry, Fields>();

export function searchPlugin(): FibelPlugin {
  return {
    name: "search",
    afterContent(context) {
      context.searchIndex = context.pages
        .filter((page) => !page.meta.hidden)
        .map((page) => {
          const entry = {
            id: page.id,
            locale: page.locale.code,
            collection: page.collection?.id,
            collectionLabel: page.collection?.label,
            title: page.meta.title,
            description: page.meta.description,
            href: page.href,
            section: page.meta.section,
            text: pageText(page),
          };
          prepare(entry, pageHeadings(page).map(({ text }) => text).join("\n"));
          return entry;
        });
    },
    setup(context) {
      context.services.search = search;
    },
    routes() {
      return [
        {
          path: "/search",
          handler: (request, context) => {
            const url = new URL(request.url);
            const query = (url.searchParams.get("q") ?? "").slice(0, maxQueryChars);
            const locale = url.searchParams.get("locale") ?? context.config.defaultLocale;
            const collection = url.searchParams.get("collection") || undefined;
            if (
              collection &&
              !context.config.collections.some(
                (candidate) => candidate.id === collection,
              )
            ) {
              return json({ error: `Unknown collection "${collection}".` }, 400);
            }
            return json({
              query,
              locale,
              collection,
              // The dialog never shows the full text, which would dominate every response.
              results: context.services
                .search(query, locale, context, collection)
                .map(({ text: _, ...entry }) => entry),
            });
          },
        },
      ];
    },
  };
}

function prepare(entry: SearchEntry, headings = "") {
  const fields = {
    title: entry.title.toLowerCase(),
    // A word says more about a page when the title has few others.
    titleWeight: 12 / Math.sqrt(entry.title.trim().split(/\s+/).length),
    headings: headings.toLowerCase(),
    description: `${entry.description} ${entry.section}`.toLowerCase(),
    text: entry.text.toLowerCase(),
  };
  prepared.set(entry, fields);
  return fields;
}

/** Rank pages by the words they contain. Rare words and words in titles count most. */
function search(
  query: string,
  locale: string,
  context: FibelContext,
  collection?: string,
  limit = defaultResults,
): SearchEntry[] {
  const entries = context.searchIndex.filter(
    (entry) =>
      entry.locale === locale &&
      (!collection || entry.collection === collection),
  );
  const terms = queryTerms(query);
  if (!terms.length) return entries.slice(0, 8);

  const phrase = query.trim().toLowerCase();
  const ranked = entries.map((entry) => ({ entry, fields: prepared.get(entry) ?? prepare(entry), score: 0, found: 0 }));
  let total = 0;
  for (const term of terms) {
    const scores = ranked.map(({ fields }) => {
      const title = termMatch(fields.title, term);
      const headings = termMatch(fields.headings, term);
      const description = termMatch(fields.description, term);
      const text = termMatch(fields.text, term);
      return { score: fields.titleWeight * title + 3 * headings + 2 * description + text, best: Math.max(title, headings, description, text) };
    });
    const rarity = Math.log((ranked.length + 1) / (Math.max(1, scores.filter(({ best }) => best > 0).length) + 0.5));
    total += rarity;
    ranked.forEach((item, index) => {
      item.score += rarity * scores[index]!.score;
      item.found += rarity * scores[index]!.best;
    });
  }
  const hits = ranked
    // A page that only shares the common words of a question is not a result.
    .filter(({ found }) => found > total * 0.2)
    .map((item) => {
      const exact = item.fields.title === phrase ? 3 : item.fields.title.includes(phrase) || item.fields.headings.includes(phrase) ? 1.5 : item.fields.text.includes(phrase) ? 1.2 : 1;
      return { entry: item.entry, score: item.score * (item.found / total) * exact };
    })
    .sort((left, right) => right.score - left.score)
    .map(({ entry }) => entry);
  // Forgive a typo in a title when no word matches.
  return hits.length
    ? hits.slice(0, limit)
    : fuzzy.filter(query.trim(), entries, { key: (entry) => entry.title, limit }).map(({ item }) => item);
}
