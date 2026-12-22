import { highlight } from "@k2b/stdlib";
import { headingCopy } from "../plugins/markdown";
import { escapeHtml as escape } from "../utils";
import { type Api, type ApiOperation, entries, record, resolveRef, text } from "./catalog";
import { requestExamples } from "./examples";

const icons = {
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  download: '<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M12 3v12m-5-5 5 5 5-5"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/>',
  braces: '<path d="M9 3H7a2 2 0 0 0-2 2v5l-2 2 2 2v5a2 2 0 0 0 2 2h2M15 3h2a2 2 0 0 1 2 2v5l2 2-2 2v5a2 2 0 0 1-2 2h-2"/>',
};

export const icon = (name: keyof typeof icons) =>
  `<svg class="api-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

type Schema = Record<string, unknown>;
function typeName(schema: Schema): string {
  const type = Array.isArray(schema.type) ? schema.type.join(" | ") : text(schema.type);
  if (type === "array" && record(schema.items)) return `${typeName(schema.items)}[]`;
  return text(schema.$ref).split("/").pop() || type || (schema.properties ? "object" : schema.oneOf || schema.anyOf ? "union" : "any");
}

const constraints = ["const", "default", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minItems", "maxItems", "pattern", "example"];
function lengthHint(schema: Schema) {
  const { minLength: min, maxLength: max } = schema;
  if (typeof min === "number" && typeof max === "number") return `${min === max ? min : `${min}–${max}`} characters`;
  if (typeof min === "number") return `At least ${min} characters`;
  if (typeof max === "number") return `Up to ${max} characters`;
  return "";
}

const required = (schema: Schema, name: string) => Array.isArray(schema.required) && schema.required.includes(name);
const mandatory = "<strong>Required</strong>";

// Follow references only along the current branch. Two sibling fields may use the same schema.
function field(api: Api, name: string, value: unknown, isRequired = false, note = "", ancestors: Schema[] = []): string {
  const schema = resolveRef(api.document, value);
  const children = entries(schema.properties);
  if (record(schema.items)) children.push(["items", schema.items]);
  if (record(schema.additionalProperties)) children.push(["[key]", schema.additionalProperties]);
  for (const group of ["oneOf", "anyOf", "allOf"]) {
    const choices = schema[group];
    if (Array.isArray(choices)) choices.forEach((v, i) => children.push([`${group} · ${i + 1}`, v]));
  }
  const description = note || text(schema.description);
  const type = [typeName(schema), text(schema.format)].filter(Boolean).join(" · ") + (schema.nullable ? " | null" : "");
  const length = lengthHint(schema);
  const limits = constraints.filter((key) => Object.hasOwn(schema, key))
    .map((key) => `<span>${key} <code>${escape(JSON.stringify(schema[key]))}</code></span>`).join("");
  const values = Array.isArray(schema.enum)
    ? schema.enum.map((v) => `<code>${escape(typeof v === "string" ? v : JSON.stringify(v))}</code>`).join("")
    : "";
  let nested = "";
  if (ancestors.includes(schema)) {
    nested = `<code>${escape(record(value) ? text(value.$ref) : name)}</code>`;
  } else if (children.length) {
    const branch = [...ancestors, schema];
    const fields = children.map(([key, child]) => field(api, key, child, required(schema, key), "", branch)).join("");
    nested = `<details><summary>Show fields (${children.length})</summary><ul class="api-fields">${fields}</ul></details>`;
  }
  return `<li><div class="api-field"><code>${escape(name)}</code><span>${escape(type)}</span>${isRequired ? mandatory : ""}</div>
    <div class="api-field-note">${description ? `<span>${escape(description)}</span>` : ""}
      <div class="api-constraints">${length ? `<span>${length}</span>` : ""}${limits}</div>
      ${values ? `<div class="api-values">${values}</div>` : ""}
    </div>${nested}</li>`;
}

function content(api: Api, value: Schema) {
  return entries(value.content).map(([mime, media]) => {
    const schema = resolveRef(api.document, record(media) ? media.schema : undefined);
    const fields = entries(schema.properties).map(([name, child]) => field(api, name, child, required(schema, name), "", [schema])).join("");
    return `<div class="api-media"><code>${escape(mime)}</code>${value.required === true ? mandatory : ""}</div>
      <ul class="api-fields">${fields || field(api, "Body", schema)}</ul>`;
  }).join("");
}

const heading = (id: string, label: string) =>
  `<h3 id="${id}" class="heading-anchor">${label}${headingCopy(id, label)}</h3>`;
const copy = (label: string) =>
  `<button type="button" class="api-copy" aria-label="Copy ${label}" title="Copy ${label}">${icon("copy")}</button>`;

function examples(api: Api, op: ApiOperation) {
  const snippets = requestExamples(api, op);
  const samples = (["ts", "curl"] as const).map((language) => {
    const label = language === "ts" ? "TypeScript" : "cURL";
    const format = language === "ts" ? highlight.presets.code : highlight.presets.shell;
    return `<div class="api-sample" data-language="${language}">${copy(label)}
      <pre role="region" tabindex="0" aria-label="${label} example"><code>${format(snippets[language])}</code></pre></div>`;
  });
  return `<div class="api-code"><p>Replace <code>${escape(new URL(api.origin).host)}</code> and the example values.${
    snippets.bearer ? ` Set <code>${escape(api.tokenVariable)}</code> in your environment.` : ""
  }</p>${samples.join("")}</div>`;
}

export function operation(api: Api, op: ApiOperation, download: string) {
  const request = resolveRef(api.document, op.requestBody);
  const parameters = op.parameters.map((p) =>
    field(api, `${text(p.name)} · ${text(p.in)}`, p.schema, p.required === true, text(p.description))
  ).join("");
  const responses = entries(op.responses).map(([status, value]) => {
    const response = resolveRef(api.document, value);
    const label = `<code data-status="${escape(status)}">${escape(status)}</code><span>${escape(text(response.description))}</span>`;
    return entries(response.content).length
      ? `<details class="api-response"><summary>${label}</summary>${content(api, response)}</details>`
      : `<div class="api-response">${label}</div>`;
  }).join("");
  return `<h2 id="operation" class="heading-anchor">${escape(op.summary || op.operationId || op.effectivePath)}${headingCopy("operation", "operation")}</h2>
    ${op.description ? `<p>${escape(op.description)}</p>` : ""}
    <div class="api-route"><span data-method="${op.method}">${op.method}</span><code>${escape(op.effectivePath)}</code>${copy("path")}</div>
    <div class="api-tabs" role="radiogroup" aria-label="Operation view">
      <label><input class="sr-only" type="radio" name="api-view" value="reference" checked>Reference</label>
      <label><input class="sr-only" type="radio" name="api-view" value="ts">TypeScript</label>
      <label><input class="sr-only" type="radio" name="api-view" value="curl">cURL</label>
    </div>
    ${examples(api, op)}
    <div class="api-reference">
      <dl class="api-meta">
        ${op.operationId ? `<dt>Operation ID</dt><dd><code>${escape(op.operationId)}</code></dd>` : ""}
        <dt>${icon("lock")}<span class="sr-only">Security</span></dt><dd>${escape(op.security.label)}</dd>
      </dl>
      ${parameters ? `${heading("parameters", "Parameters")}<ul class="api-fields">${parameters}</ul>` : ""}
      ${op.requestBody == null ? "" : `<section class="api-request">${heading("request-body", "Request body")}
        ${text(request.description) ? `<p>${escape(text(request.description))}</p>` : ""}${content(api, request)}</section>`}
      ${responses ? heading("responses", "Responses") + responses : ""}
      <details class="api-response api-source">
        <summary>${icon("braces")} OpenAPI source</summary>
        <pre tabindex="0"><code>${escape(JSON.stringify(op.operation, null, 2))}</code></pre>
      </details>
    </div>
    <a class="api-download" href="${escape(download)}" download="${api.id}.json">${icon("download")} ${escape(api.name)} OpenAPI JSON</a>`;
}
