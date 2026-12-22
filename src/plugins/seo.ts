import type { FibelApp, FibelContext, FibelPage, FibelPlugin } from "../types";
import { pageRoute, sameDocument } from "../collections";
import { absoluteUrl as toAbsoluteUrl, escapeHtml, joinUrl, text } from "../utils";

export function seoPlugin(): FibelPlugin {
  return {
    name: "seo",
    setup(context) {
      context.headTags.push(renderRobotsMeta, renderAlternates, renderSocialTags, renderStructuredData);
    },
    afterContent(context) {
      if (!context.config.siteUrl) {
        console.warn("[fibel:seo] siteUrl is not set. Canonical URLs and sitemap entries stay relative, which crawlers reject.");
      }
    },
    routes(context) {
      return [
        {
          path: "/favicon.ico",
          handler: () => faviconResponse(),
        },
        // Crawlers only read /robots.txt at the root of the domain. A mounted site leaves it to the host.
        ...(context.config.routing.basePath
          ? []
          : [{ path: "/robots.txt", handler: () => text(robotsTxt([{ context }])) }]),
        {
          path: "/sitemap.xml",
          handler: () => text(renderSitemap(context), "application/xml; charset=utf-8"),
        },
        {
          path: "/favicon.svg",
          handler: () => faviconResponse(),
        },
      ];
    },
  };
}

/** The robots.txt for a domain that hosts these Fibel sites, plus the host's own paths. */
export function robotsTxt(apps: Pick<FibelApp, "context">[], options: { disallow?: string[] } = {}) {
  const rules = apps.flatMap(({ context }) => {
    const { basePath, internalPath } = context.config.routing;
    const internal = joinUrl(basePath, internalPath);
    return [
      `Disallow: ${internal}`,
      // Search engines render the page, so they need its styles, scripts and icon. The longer rule wins.
      ...["*.css", "*.js", "favicon.svg"].map((file) => `Allow: ${joinUrl(internal, file)}`),
      ...context.config.seo.disallow.map((path) => `Disallow: ${path.startsWith("/") ? joinUrl(basePath, path) : path}`),
    ];
  });
  const sitemaps = apps.flatMap(({ context }) =>
    context.config.siteUrl ? [`Sitemap: ${absoluteUrl(joinUrl(context.config.routing.basePath, "sitemap.xml"), context)}`] : [],
  );
  const hostRules = (options.disallow ?? []).map((path) => `Disallow: ${path}`);
  return `${["User-agent: *", ...rules, ...hostRules, ...sitemaps].join("\n")}\n`;
}

function renderSitemap(context: FibelContext) {
  const urls = context.pages
    .filter((page) => !page.meta.hidden)
    .map((page) => {
      const lines = [`    <loc>${xmlEscape(absoluteUrl(page.href, context))}</loc>`];
      const lastmod = lastModified(page);
      if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
      for (const alternate of sitemapAlternates(page, context)) lines.push(alternate);
      return `  <url>\n${lines.join("\n")}\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
}

function sitemapAlternates(page: FibelPage, context: FibelContext) {
  const alternates = translations(page, context);
  if (alternates.length < 2) return [];
  const links = alternates.map(
    (candidate) => `    <xhtml:link rel="alternate" hreflang="${xmlEscape(candidate.locale.code)}" href="${xmlEscape(absoluteUrl(candidate.href, context))}"/>`,
  );
  const fallback = alternates.find((candidate) => candidate.locale.code === context.config.defaultLocale);
  if (fallback) links.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(absoluteUrl(fallback.href, context))}"/>`);
  return links;
}

function lastModified(page: FibelPage) {
  const updated = page.meta.updated ?? "";
  return /^\d{4}-\d{2}-\d{2}/.test(updated) ? updated.slice(0, 10) : undefined;
}

function xmlEscape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function absoluteUrl(href: string, context: FibelContext) {
  return toAbsoluteUrl(href, context.config.siteUrl);
}

function translations(page: FibelPage, context: FibelContext) {
  return context.pages.filter(
    (candidate) => sameDocument(candidate, page) && !candidate.meta.hidden,
  );
}

function renderRobotsMeta(page: FibelPage) {
  return page.meta.hidden ? '<meta name="robots" content="noindex, nofollow">' : "";
}

function renderAlternates(page: FibelPage, context: FibelContext) {
  if (page.meta.hidden) return "";
  const alternates = translations(page, context);
  if (alternates.length < 2) return "";

  const tags = alternates.map(
    (candidate) => `<link rel="alternate" hreflang="${escapeHtml(candidate.locale.code)}" href="${escapeHtml(absoluteUrl(candidate.href, context))}">`,
  );
  const fallback = alternates.find((candidate) => candidate.locale.code === context.config.defaultLocale);
  if (fallback) tags.push(`<link rel="alternate" hreflang="x-default" href="${escapeHtml(absoluteUrl(fallback.href, context))}">`);
  return tags.join("\n    ");
}

function renderSocialTags(page: FibelPage, context: FibelContext) {
  const config = context.config;
  const tags = [`<meta property="og:locale" content="${escapeHtml(page.locale.code)}">`];

  for (const candidate of translations(page, context)) {
    if (candidate.locale.code === page.locale.code) continue;
    tags.push(`<meta property="og:locale:alternate" content="${escapeHtml(candidate.locale.code)}">`);
  }

  if (page.meta.updated) tags.push(`<meta property="article:modified_time" content="${escapeHtml(page.meta.updated)}">`);
  if (page.meta.date) tags.push(`<meta property="article:published_time" content="${escapeHtml(page.meta.date)}">`);

  const image = resolveImage(page, context);
  if (image) {
    tags.push(`<meta property="og:image" content="${escapeHtml(image)}">`);
    tags.push(`<meta name="twitter:image" content="${escapeHtml(image)}">`);
  }

  tags.push(`<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`);
  if (config.seo.twitterSite) tags.push(`<meta name="twitter:site" content="${escapeHtml(config.seo.twitterSite)}">`);
  tags.push(`<meta name="twitter:title" content="${escapeHtml(page.meta.title)}">`);
  tags.push(`<meta name="twitter:description" content="${escapeHtml(page.meta.description)}">`);

  return tags.join("\n    ");
}

function renderStructuredData(page: FibelPage, context: FibelContext) {
  if (page.meta.hidden) return "";
  const config = context.config;
  const defaultCollection = config.collections.find(
    (collection) => collection.id === config.defaultCollection,
  );
  const home = absoluteUrl(
    pageRoute(
      config.routing.basePath,
      page.locale.code,
      "/",
      defaultCollection,
    ),
    context,
  );
  const site = { "@type": "WebSite", name: config.title, url: home, inLanguage: page.locale.code };

  const article: Record<string, unknown> = {
    "@type": "TechArticle",
    headline: page.meta.title,
    description: page.meta.description,
    inLanguage: page.locale.code,
    url: absoluteUrl(page.href, context),
    isPartOf: site,
  };
  const modified = lastModified(page);
  if (modified) article.dateModified = modified;
  if (page.meta.date) article.datePublished = page.meta.date;
  if (page.meta.authors.length > 0) article.author = page.meta.authors.map((name) => ({ "@type": "Person", name }));
  const image = resolveImage(page, context);
  if (image) article.image = image;

  const graph: Record<string, unknown>[] = [article];
  if (page.slug === "/") graph.push(site);
  else graph.push(breadcrumbs(page, context, home));

  return `<script type="application/ld+json">${jsonLd({ "@context": "https://schema.org", "@graph": graph })}</script>`;
}

function breadcrumbs(page: FibelPage, context: FibelContext, home: string) {
  const trail = [
    { name: context.config.title, item: home },
    ...(page.collection
      ? [
          {
            name: page.collection.label,
            item: absoluteUrl(
              pageRoute(
                context.config.routing.basePath,
                page.locale.code,
                "/",
                page.collection,
              ),
              context,
            ),
          },
        ]
      : []),
    { name: page.meta.section },
    { name: page.meta.title, item: absoluteUrl(page.href, context) },
  ];
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.name,
      ...(entry.item ? { item: entry.item } : {}),
    })),
  };
}

function jsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function resolveImage(page: FibelPage, context: FibelContext) {
  const value = page.meta.image ?? context.config.seo.ogImage;
  if (!value) return undefined;
  if (/^https?:/.test(value)) return value;
  return absoluteUrl(joinUrl(context.config.routing.basePath, value), context);
}

function faviconResponse() {
  return new Response(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#b7791f"/><path d="M20 44V18h24v7H29v5h13v7H29v7z" fill="white"/></svg>',
    { headers: { "Content-Type": "image/svg+xml; charset=utf-8" } },
  );
}
