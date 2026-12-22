import type { FibelContext, FibelPage } from "../types";
import { absoluteUrl, escapeHtml, joinUrl } from "../utils";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--fibel-focus-ring)]";

function hasPlugin(context: FibelContext, name: string) {
  return context.config.plugins.some((plugin) => plugin.name === name);
}

/** What an agent can use on this site. Paths start at the origin; a missing entry is switched off. */
export function agentAccess(context: FibelContext, locale = context.config.defaultLocale) {
  const { config } = context;
  const { basePath, internalPath } = config.routing;
  const language = locale === config.defaultLocale ? undefined : locale;
  return {
    llms: hasPlugin(context, "llms") ? joinUrl(basePath, language, "llms.txt") : undefined,
    api: hasPlugin(context, "api") ? joinUrl(basePath, "api") : undefined,
    mcp: hasPlugin(context, "mcp") ? { endpoint: joinUrl(basePath, internalPath, "mcp"), name: mcpName(context) } : undefined,
    skill: config.skills ? `bunx skills add ${config.skills}` : undefined,
  };
}

/** Name for the MCP server in a client. A mount keeps several instances of one product apart. */
export function mcpName(context: FibelContext) {
  const title = context.config.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const mount = context.config.routing.basePath.split("/").filter(Boolean).at(-1);
  return [title || "fibel", mount].filter((part, index, items) => part && items.indexOf(part) === index).join("-");
}

/** Footer button and dialog. Empty when the site offers agents nothing beyond its pages. */
export function renderAgentSetup(page: FibelPage, context: FibelContext) {
  const { llms, api, mcp, skill } = agentAccess(context, page.locale.code);
  if (!api && !mcp && !skill) return { button: "", dialog: "" };

  const copy = page.locale.code.toLowerCase().startsWith("de") ? german : english;
  // The client script fills in the origin of the current address. Until then siteUrl has to do.
  const field = (template: string, attributes = "") => `<div class="mt-2 flex items-center gap-1 rounded-xl bg-zinc-100 py-1.5 pl-4 pr-1.5 dark:bg-white/[0.07]">
        <code class="${focus} min-w-0 flex-1 overflow-x-auto whitespace-pre rounded-sm py-1 font-mono text-[0.8rem] leading-5 text-zinc-800 dark:text-zinc-200" tabindex="0" data-template="${escapeHtml(template)}"${attributes}>${escapeHtml(template.replace("{origin}", absoluteUrl("", context.config.siteUrl)))}</code>
        <button class="${focus} inline-grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white" type="button" data-copy-text data-copied-label="${copy.copied}" data-error-label="${copy.failed}" aria-label="${copy.copy}" title="${copy.copy}"><span class="copy-feedback-icon">${copyIcon}</span></button>
      </div>`;
  const heading = (label: string, hint = "") =>
    `<h3 class="m-0 text-sm font-semibold">${label}${hint ? ` <span class="inline-block font-normal text-zinc-500 dark:text-zinc-400">${hint}</span>` : ""}</h3>`;

  const blocks: string[] = [];
  const address = llms ?? (api && joinUrl(api, "openapi.json"));
  if (address) blocks.push(`<section>${heading(copy.address, copy.addressHint)}${field(`{origin}${address}`)}</section>`);
  if (skill) blocks.push(`<section>${heading("Skill")}${field(skill)}</section>`);
  if (mcp) {
    const url = `{origin}${mcp.endpoint}`;
    const clients = [
      ["Codex", `codex mcp add ${mcp.name} --url ${url}`],
      ["Claude Code", `claude mcp add --transport http ${mcp.name} ${url}`],
      ["OpenCode", `opencode mcp add ${mcp.name} --url ${url}`],
      [copy.other, url],
    ];
    blocks.push(`<section>
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        ${heading("MCP")}
        <div class="flex gap-4 text-[0.8rem] text-zinc-500 dark:text-zinc-400" role="radiogroup" aria-label="${copy.client}">
          ${clients
            .map(
              ([label, template], index) =>
                `<label class="cursor-pointer border-b-2 border-transparent py-1 hover:text-zinc-900 has-checked:border-current has-checked:text-zinc-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:[outline-color:var(--fibel-focus-ring)] dark:hover:text-white dark:has-checked:text-white"><input class="sr-only" type="radio" name="fibel-mcp-client" autocomplete="off" value="${escapeHtml(template!)}"${index === 0 ? " checked" : ""}>${label}</label>`,
            )
            .join("")}
        </div>
      </div>
      ${field(clients[0]![1]!, " data-mcp-command")}
    </section>`);
  }

  return {
    button: `<button class="fibel-footer-link ${focus} cursor-pointer appearance-none border-0 bg-transparent p-0 font-[inherit] text-[inherit]" type="button" data-agents-open aria-haspopup="dialog">${copy.button}</button>`,
    dialog: `<dialog class="m-auto w-[min(41rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-[0_24px_80px_rgb(24_24_27_/_0.22)] backdrop:bg-zinc-950/40 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50" data-agents-dialog aria-labelledby="fibel-agents-title">
  <div class="p-5 sm:p-6">
    <form class="mb-5 flex items-center justify-between" method="dialog">
      <h2 class="m-0 text-lg font-semibold tracking-[-0.015em]" id="fibel-agents-title">${copy.title}</h2>
      <button class="${focus} -mr-2 inline-grid h-9 w-9 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white" aria-label="${copy.close}">${closeIcon}</button>
    </form>
    <div class="grid grid-cols-1 gap-6 pb-1">
      ${blocks.join("\n      ")}
    </div>
    <span class="sr-only" role="status"></span>
  </div>
</dialog>`,
  };
}

const english = {
  button: "Agents",
  title: "For agents",
  address: "Documentation address",
  addressHint: "Give this to any agent",
  client: "MCP client",
  other: "Other",
  close: "Close",
  copy: "Copy",
  copied: "Copied",
  failed: "Could not copy. The text is selected.",
};

const german: typeof english = {
  button: "Agenten",
  title: "Für Agenten",
  address: "Adresse der Dokumentation",
  addressHint: "Für jeden Agenten",
  client: "MCP-Client",
  other: "Andere",
  close: "Schließen",
  copy: "Kopieren",
  copied: "Kopiert",
  failed: "Kopieren nicht möglich. Der Text ist markiert.",
};

const closeIcon =
  '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';
const copyIcon =
  '<svg viewBox="0 0 24 24" aria-hidden="true" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
