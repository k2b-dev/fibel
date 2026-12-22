---
title: Konfiguration
navTitle: Konfiguration
section: Start
order: 2
navIcon: icon icon-settings
description: Konfiguriere Content-Ordner, Routen, Locales, Assets, Header, eigene Seiten, Frontmatter, Theme und Plugins.
tags: [config, referenz]
updated: 2026-12-22
---

# Konfiguration

`fibel.config.ts` beschreibt das Verhalten der gesamten Dokumentationsseite. Seitenspezifische Angaben gehören in das Frontmatter der jeweiligen Markdown-Datei.

## Minimale Config

```ts
import { defineFibel } from "@k2b/fibel";

export default defineFibel({
  title: "Meine Docs",
  description: "Dokumentation für mein Projekt.",
  siteUrl: "https://example.com",
  locales: [{ code: "de", label: "Deutsch" }],
  defaultLocale: "de",
});
```

`title` wird für Branding und Metadaten verwendet. `description` ist die Standardbeschreibung der Website. `siteUrl` wird für Canonical URLs und SEO-Dateien genutzt.

## Lange Anleitungen lesen

Mit `defaultPlugins({ layout: { reader: true } })` öffnet sich in der Seitenleiste nur der aktuelle Bereich. Die Textspalte wird schmaler. Ab drei verlinkten Überschriften der zweiten Ebene erscheint in Markdown-Artikeln eine Gliederung. Auf großen Bildschirmen markiert sie den aktuellen Abschnitt. Auf kleinen Bildschirmen kannst du sie über dem Text aufklappen. Seiten in voller Breite behalten ihr eigenes Layout.

Wenn der Kopf bereits zu allen Bereichen führt, kannst du in `layout` zusätzlich `collectionNavigation: "mobile"` setzen. Dann zeigt die Seitenleiste diese Links nur auf kleinen Bildschirmen. Bei abgeschaltetem Kopf bleiben sie immer sichtbar.

## Content und Assets

```ts
export default defineFibel({
  title: "Meine Docs",
  content: "docs",
  assets: "assets",
});
```

Beide Schlüssel sind optional. `content` steht standardmäßig auf `docs` und zeigt auf den Ordner mit Markdown-Dateien. `assets` steht standardmäßig auf `assets` und zeigt auf Dateien, die zusammen mit der Dokumentation ausgeliefert werden, zum Beispiel Bilder, PDFs oder Downloads. Beide werden relativ zu `root` aufgelöst. `root` ist standardmäßig das aktuelle Arbeitsverzeichnis und muss nur gesetzt werden, wenn die Config-Datei nicht im Projektwurzelverzeichnis liegt.

Links in Markdown-Dateien bleiben stabil und relativ zur Dokumentation. Das erleichtert den Betrieb unter einem Base Path.

## Collections

`collections` ersetzt den übergeordneten `content`-Ordner, wenn mehrere Dokumentationsbereiche eine Fibel-Instanz gemeinsam verwenden:

```ts
export default defineFibel({
  title: "Cloud",
  collections: [
    {
      id: "docs",
      label: "Docs",
      description: "Produktdokumentation.",
      content: "content/docs",
    },
    {
      id: "ui",
      label: "UI",
      description: "Komponentenreferenz.",
      content: "content/ui",
    },
  ],
  defaultCollection: "docs",
});
```

`path` ändert optional den öffentlichen Pfad einer Collection und verwendet ansonsten deren ID. Benutzerdefinierte Seiten wählen ihre Collection über `collection`; ohne Angabe gilt `defaultCollection`. Der [Collection-Leitfaden](/de/docs/collections) beschreibt URL-Aufbau, Locale-Weiterleitungen, Such-Scopes, Solid-Seiten, Assistent, MCP und Discovery-Routen.

## Routing

```ts
export default defineFibel({
  title: "Meine Docs",
  routing: {
    basePath: "/docs",
    internalPath: "/_fibel",
    assetsPath: "/assets",
  },
});
```

`basePath` ist der öffentliche Pfad der Dokumentation und wird gesetzt, wenn Fibel unter einer Sub-Route läuft. `internalPath` ist für generierte Dateien und interne Endpunkte reserviert. `assetsPath` ist der öffentliche Pfad für den Assets-Ordner. Collection-Routen folgen `{basePath}/{locale}/{collectionPath}/{pageSlug}`.

## Locales

```ts
export default defineFibel({
  title: "Meine Docs",
  locales: [
    { code: "en", label: "English" },
    { code: "de", label: "Deutsch" },
  ],
  defaultLocale: "de",
});
```

Jedes Locale entspricht einem Ordner unter `docs`. Übersetzungen sollten denselben Slug verwenden. `docs/en/search.md` und `docs/de/search.md` beschreiben also dieselbe Seite in unterschiedlichen Sprachen. Genau über den Slug werden sie auch für Sprachumschaltung und `hreflang` einander zugeordnet.

Fehlt `locales`, leitet Fibel die Sprachen aus den Ordnernamen im Content-Verzeichnis ab und nutzt den großgeschriebenen Ordnernamen als Label. `defaultLocale` fällt dann auf das erste Locale der Liste zurück. Für eine veröffentlichte Seite sollten beide Werte explizit gesetzt sein, sonst entscheidet die Ordnerreihenfolge über die Standardsprache.

`defaultLocale` muss in `locales` enthalten sein. Andernfalls bricht Fibel beim Start mit einem Fehler ab.

## SEO

```ts
export default defineFibel({
  title: "Meine Docs",
  siteUrl: "https://docs.example.com",
  seo: {
    favicon: "/assets/logo.svg",
    ogImage: "/assets/social.png",
    twitterSite: "@example",
    disallow: ["/de/intern"],
  },
});
```

`siteUrl` ist für Suchmaschinen erforderlich. Damit werden Canonical-URLs, Sprachalternativen und Sitemap-Einträge zu absoluten URLs. Ohne den Wert fällt Fibel auf relative Pfade zurück und die Sitemap ist für Crawler ungültig.

`favicon` ist eine öffentliche URL, die unverändert in den Document Head geschrieben wird. Ohne den Wert verwendet Fibel das eingebaute Icon unter dem internen Pfad. `ogImage` ist das Social-Preview-Bild für Seiten ohne eigenes Bild. Lokale Bildpfade werden unter dem Base Path aufgelöst und zu absoluten URLs ergänzt. `twitterSite` ist das Handle, das auf Cards genannt wird. `disallow` ergänzt Pfade in der `robots.txt`. Bei einer Website mit `basePath` [liefert der Host diese Datei aus](/de/docs/seo#robots-txt-fur-eine-gemountete-website).

Seiten mit `hidden` erscheinen nicht in der Sitemap und bekommen ein `noindex`-Meta-Tag.

## Header-Links

```ts
export default defineFibel({
  title: "Meine Docs",
  headerLinks: [
    { label: "Überblick", value: "/" },
    { label: "Guide", value: "/runtime" },
    { label: "Changelog", value: "https://github.com/example/docs/releases" },
  ],
});
```

`headerLinks` füllt die Navigation neben dem Seitentitel. Lokale Werte werden gegen Locale und aktuelle Collection der Seite aufgelöst. `/runtime` verweist in einer bisherigen englischen Site auf `/en/runtime` und innerhalb einer gemounteten `ui`-Collection auf `/docs/en/ui/runtime`. Der Wert wird als Slug ohne Locale- oder Collection-Segment angegeben.

Ein Link wird als aktiv markiert, wenn sein Wert dem Slug der aktuellen Seite entspricht. Ist `headerLinks` nicht gesetzt, zeigt der Header keine Navigation.

## Gemeinsamer Header

Die strukturierte `header`-Konfiguration ist für mehrere Fibel-Instanzen gedacht, die wie eine zusammenhängende Website erscheinen:

```ts
export default defineFibel({
  title: "Cloud UI",
  routing: { basePath: "/ui" },
  header: {
    title: "Cloud",
    homeHref: ({ locale }) => `/${locale}`,
    links: [
      {
        label: "Docs",
        href: ({ locale }) => `/docs/${locale}`,
        activeWhen: "/docs",
      },
      {
        label: "UI",
        href: ({ locale }) => `/ui/${locale}`,
        activeWhen: "/ui",
      },
    ],
    searchLabel: "Cloud UI durchsuchen",
    searchPlaceholder: "Komponenten durchsuchen...",
  },
});
```

`title` ist die gemeinsame Marke und bleibt unabhängig vom Instanztitel für Metadaten und Assistent. `homeHref` und der `href` eines Links akzeptieren einen String oder eine synchrone Funktion mit `locale`, `pathname`, `basePath` und der optionalen Collection-ID `collection`. `activeWhen` markiert den exakten Präfix und seine Unterpfade als aktiv. Passen mehrere Links, gewinnt der längste Präfix. Auch hier ist eine Funktion mit demselben Kontext möglich.

`search`, `themeToggle` und `mobileNavigation` sind standardmäßig `true` und lassen sich einzeln deaktivieren. `headerLinks` bleibt die kürzere locale-relative API für Links innerhalb einer einzelnen Fibel-Instanz.

## Footer-Links

```ts
export default defineFibel({
  title: "Meine Docs",
  footerLinks: [
    { label: "Impressum", value: "/imprint" },
    { label: "GitHub", value: "https://github.com/example/docs" },
  ],
});
```

Jeder Link besteht aus `label` und `value`. Lokale Werte werden wie Header-Links gegen Locale und aktuelle Collection der Seite aufgelöst. Absolute `https:`, `mailto:`, `tel:` und Hash-Links werden unverändert verwendet.

## Frontmatter

Fibel unterstützt flaches Frontmatter mit Textwerten, Zahlen, Wahrheitswerten und einfachen Listen von Textwerten.

```yaml
title: Konfiguration
navTitle: Konfiguration
section: Start
order: 2
description: Konfiguriere Content, Routen, Locales, Assets, Theme und Plugins.
hidden: false
tags: [config, routing]
date: 2026-05-21
authors: [Fibel Team]
updated: 2026-06-09
image: /assets/konfiguration.png
```

Alle Felder sind optional. `title` ist der Seitentitel; fehlt er, nutzt Fibel die erste `#`-Überschrift und danach den Slug in Titelschreibweise. `navTitle` ist das Label in der Sidebar und entspricht standardmäßig dem Titel. `section` bestimmt die Sidebar-Gruppe und ist standardmäßig `Guide`. `order` sortiert Seiten innerhalb eines Locales und ist standardmäßig `100`. `description` wird für SEO, Suche und das Intro genutzt; fehlt sie, nimmt Fibel den ersten Absatz auf 180 Zeichen gekürzt und fällt danach auf die Seitenbeschreibung zurück. `hidden` entfernt eine Seite aus Navigation, Pagination, der seiteneigenen Suche, `llms.txt` und der Sitemap und markiert sie als `noindex`. Die Seite bleibt unter ihrer URL erreichbar, genau das macht sie für Seiten nützlich, die nur im Footer verlinkt sind. `tags` werden als Chips angezeigt. `date` ist das Veröffentlichungsdatum und füllt `article:published_time`; `authors` listet die Autorinnen und Autoren. `updated` zeigt ein Aktualisierungsdatum an und füllt `article:modified_time`. `image` überschreibt das Social-Preview-Bild dieser Seite.

## Seitenleiste

Markdown und eigene Seiten haben dieselbe Kopfzeile, Navigation und Fußzeile.
Mit `header.logo` setzt du ein Bild neben den Titel. Du kannst eine URL oder
eine Funktion mit dem aktuellen `basePath` angeben.

Die aktuelle Adresse bestimmt, welche Unterseiten sichtbar sind. Wenn
`/notizen` und `/notizen/hilfe` existieren, ordnet Fibel die Hilfe automatisch
den Notizen zu. Die Startseite der Sammlung bleibt separat. Mit
`navParent: /notizen` ordnest du eine andere Seite dort ein. Die übergeordnete
Seite muss in derselben Sammlung und Sprache sichtbar sein. Bei tieferen
Links bleibt die zugehörige Unterseite markiert. Die Suche und der
Markdown-Export enthalten weiterhin alle sichtbaren Seiten.

`navOverview: Übersicht` setzt die übergeordnete Seite an den Anfang ihrer
eigenen Liste. `navIcon` enthält die CSS-Klassen eines dekorativen Symbols.
Hat eine Gruppe nur eine Seite auf der ersten Ebene und denselben Titel wie
diese Seite, führt ein Link direkt dorthin. Mit `layout.collapsedSections`
in `defaultPlugins` wählst du Gruppen, die zu Beginn geschlossen bleiben.
Die Gruppe mit der aktuellen Seite ist beim Aufruf immer offen.

Mit `theme.accent` legst du die Farbe für Links, Symbole und den Fokusrahmen
fest. Gib einen sechsstelligen Hexwert wie `"#1b5fd9"` an oder wähle für den
Dunkelmodus einen helleren Ton mit
`theme: { accent: { light: "#1b5fd9", dark: "#74abff" } }`.
Eigene Seiten können dieselbe Farbe über `var(--fibel-accent)` verwenden.

## Eigene Seiten

`pages` registriert von einer Anwendung gerenderte Routen neben Markdown-Dateien. Die Seitenmetadaten folgen denselben Regeln für Navigation, Suche, SEO und Sichtbarkeit. Optionales `context` liefert das Markdown für rohe Routen, Suche und Assistent. Im Collection-Modus wählt `collection` den zugehörigen Bereich; ohne Angabe gilt `defaultCollection`.

Der [Guide für eigene Seiten](/de/docs/custom-pages) beschreibt den vollständigen Renderer-Vertrag, gemeinsamen und lokalisierten Kontext, Solid-SSR-Integration und mehrere Instanzen.

## Agent Skill

Ein Skill bringt einem Coding-Agenten bei, mit deinem Produkt zu arbeiten. Er liegt im Ordner `skills/` deines Repositorys, je Skill ein Ordner mit einer `SKILL.md`. In der Konfiguration nennst du das Repository:

```ts
export default defineFibel({
  title: "Product Docs",
  skills: "github.com/example/product",
});
```

Fibel zeigt `bunx skills add github.com/example/product` im Dialog **Agenten** und in `llms.txt`. Auch der Assistent kennt den Befehl. Die [Skills-CLI](https://github.com/vercel-labs/skills) installiert die Dateien aus dem Repository. Fibel liefert sie nicht selbst aus.

### Von 0.9 auf 0.10 umstellen

Version 0.10 entfernt `agentSkillsPlugin()` und die Routen unter `/.well-known/agent-skills/`.

1. Verschiebe deine Skill-Ordner nach `skills/` im Repository.
2. Entferne `agentSkillsPlugin()` aus `plugins` und trage das Repository unter `skills` ein.
3. Entferne im Host die Route für `/.well-known/agent-skills/*`, falls du sie angelegt hast.

Installierte Skills funktionieren weiter. Für Aktualisierungen installierst du sie einmal neu aus dem Repository.

## Plugin-Liste

Wenn `plugins` nicht gesetzt ist, lädt Fibel das Default-Plugin-Set.

```ts
import { defineFibel, defaultPlugins } from "@k2b/fibel";
import { projectPlugin } from "./plugins/project-plugin";

export default defineFibel({
  title: "Meine Docs",
  plugins: [...defaultPlugins(), projectPlugin()],
});
```

Eigene Plugins werden an die Defaults angehängt, wenn die integrierten Funktionen erhalten bleiben sollen. Eine vollständige Ersetzung der Liste ist nur nötig, wenn das Projekt Rendering, Suche, Layout oder Routen selbst steuert.
