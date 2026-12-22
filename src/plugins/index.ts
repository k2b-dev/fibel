import { assetsPlugin } from "./assets";
import { apiPlugin } from "./api";
import { assistantPlugin } from "./assistant";
import { blogPlugin } from "./blog";
import { i18nPlugin } from "./i18n";
import { imprintPlugin } from "./imprint";
import { layoutPlugin, type LayoutOptions } from "./layout";
import { llmsPlugin } from "./llms";
import { markdownPlugin } from "./markdown";
import { mcpPlugin } from "./mcp";
import { poweredByPlugin } from "./powered-by";
import { searchPlugin } from "./search";
import { seoPlugin } from "./seo";
import { themePlugin } from "./theme";
import type { FibelPlugin } from "../types";

export { providerFromEnv } from "./assistant-provider";
export { apiDocument } from "./api";
export { apiPlugin, assistantPlugin, assetsPlugin, blogPlugin, i18nPlugin, imprintPlugin, layoutPlugin, llmsPlugin, markdownPlugin, mcpPlugin, poweredByPlugin, searchPlugin, seoPlugin, themePlugin };
export type {
  AssistantLimits,
  AssistantOptions,
  AssistantRateLimiters,
  AssistantSystemPrompt,
  AssistantSystemPromptContext,
  AssistantUsageEvent,
} from "./assistant";
export type { ApiExample, ApiOptions } from "./api";
export type { BlogOptions } from "./blog";
export type { AssistantProviderEnv, AssistantProviderName } from "./assistant-provider";
export type { ImprintOptions } from "./imprint";
export type { LayoutOptions } from "./layout";
export type { RateLimiter, RateLimitResult } from "./rate-limit";
export type { McpOptions } from "./mcp";

export function defaultPlugins(options: { layout?: LayoutOptions } = {}): FibelPlugin[] {
  return [markdownPlugin(), themePlugin(), i18nPlugin(), seoPlugin(), llmsPlugin(), assetsPlugin(), searchPlugin(), apiPlugin(), poweredByPlugin(), layoutPlugin(options.layout)];
}
