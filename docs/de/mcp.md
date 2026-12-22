---
title: MCP für Coding-Agenten
navTitle: MCP
section: Integrierte Plugins
order: 29
navIcon: icon icon-robot
description: Stellt sichtbare Fibel-Dokumentation über einen öffentlichen, schreibgeschützten MCP-Endpunkt für Coding-Agenten bereit.
tags: [mcp, coding-agenten, plugin]
updated: 2026-12-22
---

# MCP für Coding-Agenten

Das optionale MCP-Plugin ermöglicht Coding-Agenten, die Dokumentation einer Fibel-Instanz zu durchsuchen und zu lesen. Es läuft innerhalb der vorhandenen Fibel-Fetch-App und benötigt keinen zusätzlichen Prozess, Provider, Datenbankdienst oder Zugangsdaten.

## Endpunkt aktivieren

`mcpPlugin()` wird nach den Standard-Plugins ergänzt:

```ts
import { defaultPlugins, defineFibel } from "@k2b/fibel";
import { mcpPlugin } from "@k2b/fibel/plugins";

export default defineFibel({
  title: "Product Docs",
  plugins: [
    ...defaultPlugins(),
    mcpPlugin(),
  ],
});
```

Mit dem Standard-Routing liegt der Streamable-HTTP-Endpunkt unter `/_fibel/mcp`. Eine unter `/docs` eingebundene Website stellt ihn unter `/docs/_fibel/mcp` bereit.

Der Dialog **Agenten** im Footer zeigt dann den Endpunkt und den Befehl für Codex, Claude Code und OpenCode. Auch `llms.txt` nennt den Endpunkt.

Agenten, die nur gelegentlich etwas nachschlagen, brauchen keine MCP-Verbindung. Sie können die [HTTP-API](/de/docs/http-api) verwenden. Sie liefert dieselben Ergebnisse.

## Verfügbare Tools

Jeder Server stellt bereit:

- `search_docs({ query, locale?, collection? })` findet sichtbare Seiten. Jeder Treffer nennt den passendsten Abschnitt und zeigt den Text um die Fundstelle. Ohne `locale` gilt die Standardsprache, ohne `collection` die gesamte Website.
- `read_doc({ href, section? })` liefert das Markdown einer Seite aus dem Suchergebnis. Mit der ID eines Abschnitts liefert das Tool nur diese Überschrift und alles darunter. Bei mehr als 20.000 Zeichen steht die Liste der Abschnitts-IDs am Anfang.

Bei konfigurierten Collections ergänzt der Server `list_collections()`. Das Tool liefert ID, Label und Beschreibung jeder Collection, damit ein Agent vor der Suche einen Scope wählen kann.

Die Tools und die HTTP-API verwenden dieselbe Suche und dieselben Seiten. Markdown-Dateien und das explizite `content`-Markdown von [Custom Pages](/de/docs/custom-pages) stehen damit zur Verfügung, ohne gerendertes HTML zu indexieren.

Seiten mit `hidden: true` sind ausgeschlossen. Der Endpunkt kann keine beliebigen Dateien oder Pfade lesen.

## Coding-Agent verbinden

Die angezeigte URL wird im Coding-Agent als entfernter Streamable-HTTP-MCP-Server eingetragen. Ein Name wie `product-docs` beschreibt den Dokumentationsbereich. Authentifizierungs-Header sind nicht erforderlich.

Nach der Verbindung kann der Agent `search_docs` und `read_doc` erkennen und bei Fragen mit Dokumentationsbezug aufrufen. Für Clients ohne eigenen Befehl im Dialog wählst du **Andere** und kopierst den Endpunkt.

## Collections oder mehrere Fibel-Instanzen

Eine Fibel-Instanz mit Collections verwendet einen MCP-Endpunkt für alle Bereiche:

```txt
cloud  https://product.example/docs/_fibel/mcp
```

Der Agent kann Collections auflisten und `search_docs` beispielsweise auf `docs` oder `ui` begrenzen. Das eignet sich für zusammengehörige Bereiche mit gemeinsamer Suche, gemeinsamem Assistenten, MCP-Server und Deployment.

Unabhängig eingebundene Fibel-Websites bleiben getrennte MCP-Server:

```txt
product-docs  https://product.example/docs/_fibel/mcp
product-ui    https://product.example/ui/_fibel/mcp
```

Jeder Endpunkt verwendet ausschließlich den Kontext seiner Fibel-Instanz. Navigation, Locales, sichtbare Seiten, Custom-Page-Kontext und Suchergebnisse bleiben getrennt. Das eignet sich für Bereiche mit unabhängiger Suche, getrennten Assistant-Sitzungen, Plugins oder Betriebsgrenzen.

## Grenzen des öffentlichen Endpunkts

Das Plugin implementiert keine Authentifizierung und sollte nur Dokumentation bereitstellen, die für öffentlichen Zugriff bestimmt ist. Feste Grenzen gelten für Request-Größe, Dokumentgröße, parallele Requests und die Request-Rate pro Prozess. Der standardmäßige Rate-Limiter liegt im Speicher und benötigt keine zusätzliche Infrastruktur.

Deployments mit mehreren Replikas können einen bereits vorhandenen gemeinsamen Rate-Limiter übergeben:

```ts
import type { RateLimiter } from "@k2b/fibel/plugins";
import { mcpPlugin } from "@k2b/fibel/plugins";

declare const sharedMcpRateLimiter: RateLimiter;

mcpPlugin({
  rateLimiter: sharedMcpRateLimiter,
});
```

`check(identifier)` muss Requests über alle Replikas hinweg atomar zählen und prüfen und `{ limited, resetIn }` zurückgeben, mit `resetIn` in Millisekunden. MCP verwendet den gemeinsamen Schlüssel `"public"`.

Der MCP-Endpunkt führt keine Modellaufrufe aus. Die Grenzen schützen daher Serverarbeit und Antwortbandbreite und nicht das Budget eines KI-Providers.
