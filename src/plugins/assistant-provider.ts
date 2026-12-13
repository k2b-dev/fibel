import { openAICompatible, type Provider } from "@k2b/nessi/ai";

export type AssistantProviderName = "anthropic" | "gemini" | "mistral" | "ollama" | "openai" | "openrouter";
export type AssistantProviderEnv = Record<string, string | undefined>;

const providerTimeouts = { firstByteMs: 15_000, idleMs: 30_000 };

export function providerFromEnv(env: AssistantProviderEnv = process.env): Provider {
  const name = (env.FIBEL_AI_PROVIDER?.trim().toLowerCase() || "openrouter") as AssistantProviderName;
  const model = required(env, "FIBEL_AI_MODEL");
  const baseURL = env.FIBEL_AI_BASE_URL?.trim() || undefined;
  const common = { name, model, timeouts: providerTimeouts };
  const root = baseURL?.replace(/\/+$/, "");

  const endpoint = (base: string, suffix: string) => base.endsWith(suffix) ? base : base + suffix;

  switch (name) {
    case "anthropic":
      return openAICompatible({
        ...common,
        baseURL: endpoint(root ?? "https://api.anthropic.com", "/v1"),
        apiKey: required(env, "ANTHROPIC_API_KEY"),
        compat: { maxTokensField: "max_tokens", thinkingFormat: "none" },
      });
    case "gemini":
      return openAICompatible({
        ...common,
        baseURL: endpoint(root?.replace(/\/models$/, "") ?? "https://generativelanguage.googleapis.com/v1beta", "/openai"),
        apiKey: requiredAny(env, ["GEMINI_API_KEY", "GOOGLE_API_KEY"]),
        compat: { toolCallSignatures: "google", maxTokensField: "max_tokens" },
      });
    case "mistral":
      return openAICompatible({
        ...common,
        baseURL: root ?? "https://api.mistral.ai/v1",
        apiKey: required(env, "MISTRAL_API_KEY"),
        compat: {
          toolCallIdPolicy: "strict9",
          requiresToolResultName: true,
          thinkingFormat: "content_chunks",
          supportsUsageInStreaming: false,
          maxTokensField: "max_tokens",
        },
      });
    case "ollama":
      return openAICompatible({ ...common, baseURL: endpoint(root ?? "http://localhost:11434", "/v1"), compat: { maxTokensField: "max_tokens" } });
    case "openai":
      return openAICompatible({
        ...common,
        baseURL: root ?? "https://api.openai.com/v1",
        apiKey: required(env, "OPENAI_API_KEY"),
        compat: { maxTokensField: "max_completion_tokens", thinkingFormat: "none" },
      });
    case "openrouter":
      return openAICompatible({
        ...common,
        baseURL: root ?? "https://openrouter.ai/api/v1",
        apiKey: required(env, "OPENROUTER_API_KEY"),
        compat: { reasoningFormat: "openrouter", thinkingFormat: "reasoning_details", maxTokensField: "max_tokens" },
        reasoningEffort: "none",
      });
    default:
      throw new Error(
        `Unsupported FIBEL_AI_PROVIDER "${name}". Use anthropic, gemini, mistral, ollama, openai, or openrouter.`,
      );
  }
}

function required(env: AssistantProviderEnv, name: string) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the configured Fibel assistant provider.`);
  return value;
}

function requiredAny(env: AssistantProviderEnv, names: string[]) {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`${names.join(" or ")} is required for the configured Fibel assistant provider.`);
}
