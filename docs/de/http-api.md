---
title: HTTP-API
navTitle: HTTP-API
navOverview: Überblick
section: Integrierte Plugins
order: 27
navIcon: icon icon-api
description: Agenten und Skripte durchsuchen und lesen jede sichtbare Seite mit einfachen GET-Anfragen. Ohne Schlüssel und ohne Einrichtung.
tags: [api, http, coding-agenten]
updated: 2026-12-22
---

# HTTP-API

Jede Fibel-Website beantwortet Such- und Leseanfragen unter `/api`. Die API ist von Anfang an eingeschaltet und kann nur lesen.

Damit ein Agent deine Dokumentation nutzt, gib ihm die Adresse von `llms.txt`, zum Beispiel `https://fibel.dev/llms.txt`. Am Anfang der Datei stehen die Adressen zum Suchen und Lesen. Leser finden dieselbe Adresse im Footer unter **Agenten**.

Die [API-Referenz](/de/docs/http-api/reference) nennt alle Parameter und Felder. Sie ist auf Englisch.

## Suchen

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

`heading` ist der Abschnitt, der am besten passt. Der Wert ist `null`, wenn der Text vor der ersten Überschrift am besten passt. `snippet` ist reiner Text aus diesem Abschnitt.

Die Suche gilt für die Standardsprache. Mit `locale=de` suchst du auf Deutsch, mit `collection=blog` in einer einzelnen Collection.

## Einen Abschnitt lesen

Lange Seiten kosten einen Agenten Zeit und Kontext. Sende die ID der Überschrift aus dem Suchergebnis als `section`:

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

Du erhältst die Überschrift und alles darunter. `headings` nennt die Überschriften im gelieferten Text. Ohne `section` kommt die ganze Seite mit allen Überschriften.

Die IDs sind dieselben wie in Links auf eine Überschrift, zum Beispiel `/en/docs/search#markdown-sources`. Kommt ein Titel auf einer Seite zweimal vor, endet die zweite ID auf `-2`.

## Nur das Markdown lesen

```sh
curl -H "Accept: text/markdown" \
  "https://fibel.dev/api/pages/en/docs/search?section=markdown-sources"
```

```txt
## Markdown sources

Every page is also available as Markdown, for example `/en/search.md`. The Copy Markdown button copies that URL. This is useful for LLMs, support workflows, and review processes.
```

Ohne `section` kommt das Markdown der ganzen Seite.

## Den passenden Weg wählen

| Aufgabe | Weg |
| --- | --- |
| Ein Agent oder Skript schlägt etwas nach | HTTP-API |
| Ein Agent nutzt die Dokumentation täglich und soll sie als Tools sehen | [MCP](/de/docs/mcp) |
| Ein Programm braucht einmal den gesamten Text | `/llms-full.txt` |
| Eine eigene Seite zeigt Suchergebnisse | HTTP-API, von jeder Domain aus |

## Grenzen und Fehler

- Eine Suchanfrage hat höchstens 200 Zeichen.
- Eine Suche liefert 8 Seiten, mit `limit` bis zu 20.
- Der Server beantwortet 1.200 Anfragen pro Minute. Danach sendet er den Status 429 und in `Retry-After` die Wartezeit in Sekunden.
- Seiten mit `hidden: true` erscheinen nirgends. Ein direkter Abruf ergibt 404.

Jeder Fehler hat dieselbe Form. `error` ist ein fester Code, `message` erklärt ihn auf Englisch:

```json
{
  "error": "invalid_limit",
  "message": "limit is a whole number from 1 to 20."
}
```

Erfolgreiche Antworten tragen ein `ETag` und dürfen fünf Minuten zwischengespeichert werden.

Der Server zählt die Anfragen je Prozess. Mehrere Replikas können sich einen Zähler teilen:

```ts
import { defaultPlugins } from "@k2b/fibel";
import { apiPlugin } from "@k2b/fibel/plugins";

const plugins = [
  ...defaultPlugins().filter(({ name }) => name !== "api"),
  apiPlugin({ rateLimiter: sharedRateLimiter }),
];
```

Was ein gemeinsamer Zähler leisten muss, steht unter [MCP](/de/docs/mcp#grenzen-des-offentlichen-endpunkts).

## Adressen unter einem Base Path

Die API liegt unter `routing.basePath`. Eine Website unter `/docs` antwortet auf `/docs/api/search`. Das `/api` des Hosts bleibt frei.

Seiten beginnen immer mit einer Sprache. Deshalb kann keine Seite mit `/api` kollidieren. Drei Fälle brauchen Aufmerksamkeit:

- Eine Collection mit dem Pfad `/api` bricht den Start mit einer Fehlermeldung ab. Gib ihr einen anderen Pfad oder schalte die API ab.
- Behandelt der Host `/docs/api` selbst, behält er diese Route. Fibel sieht die Anfragen nicht. Schalte die API dann ab, damit `llms.txt` sie nicht nennt.
- Bedient ein eigenes Plugin eine der fünf API-Routen, setze es vor `defaultPlugins()`. Sonst warnt Fibel beim Start, dass deine Route nie erreicht wird. Alle anderen Routen unter `/api` gehören dir.

## Abschalten

```ts
import { defaultPlugins, defineFibel } from "@k2b/fibel";

export default defineFibel({
  title: "Product Docs",
  plugins: defaultPlugins().filter(({ name }) => name !== "api"),
});
```

`llms.txt` und der Dialog **Agenten** nennen die API dann nicht mehr.

## Eine Referenz veröffentlichen

`apiDocument()` baut das OpenAPI-Dokument, das auch `/api/openapi.json` ausliefert. Übergib es an `openApiPages()`, um es wie auf dieser Website als Seite zu zeigen:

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

Das zweite Argument füllt die Beispiele. Nimm eine Seite und eine Überschrift, die es auf deiner Website gibt.
