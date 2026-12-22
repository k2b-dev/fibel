import type { FibelCustomPage } from "../types";
import { trimSlashes } from "../utils";

type Json = Record<string, unknown>;
export const record = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const entries = (value: unknown) => Object.entries(record(value) ? value : {});
export const text = (value: unknown) => typeof value === "string" ? value : "";
const compact = (value: unknown) => text(value).replace(/\s+/g, " ").trim();

// Only local JSON pointers. A reference never schedules a network request.
export function resolveRef(document: Json, value: unknown): Json {
  if (!record(value)) return {};
  const ref = text(value.$ref);
  if (!ref.startsWith("#/")) return value;
  let target: unknown = document;
  for (const token of ref.slice(2).split("/")) {
    const key = token.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!record(target) || !Object.hasOwn(target, key)) return value;
    target = target[key];
  }
  return record(target) ? target : value;
}

type PageOptions = Pick<FibelCustomPage, "path" | "section" | "order" | "navTitle" | "navIcon" | "navParent">;
export type OpenApiSource = PageOptions & {
  /** Stable directory key. Routes may share an operationId across documents. */
  id: string;
  document: unknown;
  name?: string;
  /** An existing, site-local JSON asset. Otherwise the page serves its own document. */
  download?: string;
};

export type OpenApiOptions = {
  apis: readonly OpenApiSource[];
  collection?: string;
  index?: PageOptions & { description?: string; link?: { label: string; path: string } };
  /** Origin printed in the examples. Fibel never sends an API request. */
  exampleOrigin?: string;
  /** Environment variable in the snippets for HTTP Bearer authentication. */
  tokenVariable?: string;
};

const methods = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

function security(document: Json, operation: Json) {
  const security = Object.hasOwn(operation, "security") ? operation.security : document.security;
  if (!Array.isArray(security)) return { label: "Not declared in OpenAPI", bearer: false };
  if (!security.length || security.some((rule) => record(rule) && !Object.keys(rule).length)) {
    return { label: "Public", bearer: false };
  }
  const components = resolveRef(document, document.components);
  const schemes = resolveRef(document, components.securitySchemes);
  const names = new Set(security.flatMap((rule) => record(rule) ? Object.keys(rule) : []));
  let bearer = false;
  const labels = [...names].sort().map((name) => {
    const scheme = resolveRef(document, schemes[name]);
    if (text(scheme.scheme).toLowerCase() === "bearer" || (name === "bearerAuth" && !scheme.type)) {
      bearer = true;
      return "Bearer token";
    }
    return scheme.in === "cookie" || name === "cookieAuth" ? "Session cookie" : name;
  });
  return { label: labels.join(" · "), bearer };
}

// Operation parameters override path parameters with the same location and name.
function parameters(document: Json, path: Json, operation: Json) {
  const byKey = new Map<string, Json>();
  for (const owner of [path, operation]) {
    if (!Array.isArray(owner.parameters)) continue;
    for (const value of owner.parameters) {
      const field = resolveRef(document, value);
      const key = field.name ? `${field.in}:${field.name}` : text(field.$ref) || String(byKey.size);
      byKey.set(key, field);
    }
  }
  return [...byKey.values()];
}

// Discard the deployment origin even for absolute server URLs.
function serverPath(value: unknown) {
  const server = Array.isArray(value) ? value.find(record) : undefined;
  const url = text(server?.url).trim();
  if (!url) return "";
  const path = url.replace(/^(?:https?:)?\/\/[^/]+/i, "").split(/[?#]/)[0];
  return trimSlashes(path);
}

export function readApi(source: OpenApiSource, options: Pick<OpenApiOptions, "exampleOrigin" | "tokenVariable"> = {}) {
  const { id, document } = source;
  if (!/^[\w.-]+$/.test(id) || !record(document) || !record(document.paths)) throw new Error(`Invalid OpenAPI source "${id}".`);
  if (source.download && !/^\/(?![\/\\])/.test(source.download)) throw new Error(`Expected a local download path for "${id}".`);
  const info = resolveRef(document, document.info);
  const name = source.name ?? (text(info.title) || id);
  const base = serverPath(document.servers);
  const operations = entries(document.paths).flatMap(([path, value]) => {
    if (!path.startsWith("/")) return [];
    const item = resolveRef(document, value);
    return methods.flatMap((method) => {
      const operation = item[method];
      if (!record(operation)) return [];
      const prefix = serverPath(operation.servers ?? item.servers ?? document.servers);
      return [{
        app: { id, name }, method: method.toUpperCase(), path,
        effectivePath: prefix ? "/" + prefix + path : path,
        operationId: text(operation.operationId),
        summary: compact(operation.summary),
        description: compact(operation.description),
        tags: Array.isArray(operation.tags) ? operation.tags.filter((tag): tag is string => typeof tag === "string") : [],
        security: security(document, operation),
        parameters: parameters(document, item, operation),
        requestBody: operation.requestBody, responses: operation.responses, operation,
      }];
    });
  });
  if (!operations.length) throw new Error(`No operations in OpenAPI source "${id}".`);
  operations.sort((a, b) => a.effectivePath.localeCompare(b.effectivePath) || a.method.localeCompare(b.method));
  const tokenVariable = options.tokenVariable ?? "API_TOKEN";
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tokenVariable)) throw new Error("Invalid tokenVariable.");
  const origin = new URL(options.exampleOrigin ?? "https://api.example");
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("exampleOrigin must be an HTTP(S) origin.");
  }
  return {
    id, name, document, url: "/" + base, description: text(info.description),
    operations, origin: origin.origin, tokenVariable, source,
  };
}

export type Api = ReturnType<typeof readApi>;
export type ApiOperation = Api["operations"][number];
export const keyFor = (op: ApiOperation) => `${op.method} ${op.path}`;
export const nameFor = (op: ApiOperation) => op.summary || op.operationId || op.path;
