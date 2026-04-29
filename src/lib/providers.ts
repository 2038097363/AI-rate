import { ApiProvider } from "@prisma/client";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type ModelCallResult = {
  content: string;
  usage: TokenUsage;
};

export type ProviderConfig = {
  id: ApiProvider;
  label: string;
  defaultBaseUrl: string;
  envBaseUrlKey: string;
  defaultModel: string;
  models: string[];
  docsUrl: string;
  mode: "openai-compatible" | "anthropic";
};

export const PROVIDERS: Record<ApiProvider, ProviderConfig> = {
  OPENAI: {
    id: "OPENAI",
    label: "OpenAI",
    defaultBaseUrl: "https://api.openai.com/v1",
    envBaseUrlKey: "OPENAI_BASE_URL",
    defaultModel: "gpt-4.1-mini",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4.1-nano", "gpt-4o", "gpt-4o-mini"],
    docsUrl: "https://platform.openai.com/docs/api-reference/chat/create",
    mode: "openai-compatible",
  },
  ANTHROPIC: {
    id: "ANTHROPIC",
    label: "Claude",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    envBaseUrlKey: "ANTHROPIC_BASE_URL",
    defaultModel: "claude-3-5-haiku-20241022",
    models: [
      "claude-3-5-haiku-20241022",
      "claude-sonnet-4-20250514",
      "claude-opus-4-1-20250805",
      "claude-3-7-sonnet-20250219",
      "claude-3-5-sonnet-20241022",
    ],
    docsUrl: "https://docs.anthropic.com/en/api/messages",
    mode: "anthropic",
  },
  DASHSCOPE: {
    id: "DASHSCOPE",
    label: "阿里百炼",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    envBaseUrlKey: "DASHSCOPE_BASE_URL",
    defaultModel: "qwen-plus",
    models: [
      "qwen-plus",
      "qwen-plus-latest",
      "qwen-turbo",
      "qwen-turbo-latest",
      "qwen-max",
      "qwen-max-latest",
      "qwen-long",
      "qwen-long-latest",
    ],
    docsUrl:
      "https://www.alibabacloud.com/help/en/model-studio/use-qwen-by-calling-api",
    mode: "openai-compatible",
  },
  MINIMAX: {
    id: "MINIMAX",
    label: "MiniMax",
    defaultBaseUrl: "https://api.minimaxi.com/v1",
    envBaseUrlKey: "MINIMAX_BASE_URL",
    defaultModel: "MiniMax-M2.7",
    models: [
      "MiniMax-M2.7",
      "MiniMax-M2.7-highspeed",
      "MiniMax-M2.5",
      "MiniMax-M2.5-highspeed",
      "MiniMax-M2.1",
      "MiniMax-M2.1-highspeed",
      "MiniMax-M2",
    ],
    docsUrl: "https://platform.minimaxi.com/docs/api-reference/text-openai-api",
    mode: "openai-compatible",
  },
  DEEPSEEK: {
    id: "DEEPSEEK",
    label: "DeepSeek",
    defaultBaseUrl: "https://api.deepseek.com",
    envBaseUrlKey: "DEEPSEEK_BASE_URL",
    defaultModel: "deepseek-v4-flash",
    models: [
      "deepseek-v4-flash",
      "deepseek-v4-pro",
      "deepseek-chat",
      "deepseek-reasoner",
    ],
    docsUrl: "https://api-docs.deepseek.com/",
    mode: "openai-compatible",
  },
};

export const PUBLIC_PROVIDERS = Object.values(PROVIDERS).map((provider) => ({
  id: provider.id,
  label: provider.label,
  defaultBaseUrl: resolveProviderBaseUrl(provider),
  defaultModel: provider.defaultModel,
  models: provider.models,
  docsUrl: provider.docsUrl,
}));

export function isApiProvider(value: string): value is ApiProvider {
  return Object.values(ApiProvider).includes(value as ApiProvider);
}

export function isProviderModel(provider: ApiProvider, model: string) {
  return PROVIDERS[provider].models.includes(model);
}

type CallModelInput = {
  provider: ApiProvider;
  apiKey: string;
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
};

export async function callModel({
  provider,
  apiKey,
  model,
  messages,
  temperature = 0.2,
  maxTokens = 2400,
}: CallModelInput) {
  const config = PROVIDERS[provider];
  const selectedModel = model?.trim() || config.defaultModel;
  const baseUrl = resolveProviderBaseUrl(config);

  if (config.mode === "anthropic") {
    return callAnthropic({
      providerLabel: config.label,
      envBaseUrlKey: config.envBaseUrlKey,
      apiKey,
      baseUrl,
      model: selectedModel,
      messages,
      temperature,
      maxTokens,
    });
  }

  return callOpenAICompatible({
    providerLabel: config.label,
    envBaseUrlKey: config.envBaseUrlKey,
    apiKey,
    baseUrl,
    model: selectedModel,
    messages,
    temperature,
    maxTokens,
  });
}

async function callOpenAICompatible({
  providerLabel,
  envBaseUrlKey,
  apiKey,
  baseUrl,
  model,
  messages,
  temperature,
  maxTokens,
}: {
  providerLabel: string;
  envBaseUrlKey: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
}): Promise<ModelCallResult> {
  const endpoint = `${trimTrailingSlash(baseUrl)}/chat/completions`;
  const response = await fetchProviderEndpoint({
    providerLabel,
    envBaseUrlKey,
    endpoint,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
    },
  });

  const payload = await readJson(response);

  if (!response.ok) {
    throw new Error(makeProviderError(payload, response.status, providerLabel));
  }

  const content = payload?.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("模型没有返回可读取的文本。");
  }

  return {
    content,
    usage: parseOpenAICompatibleUsage(payload),
  };
}

async function callAnthropic({
  providerLabel,
  envBaseUrlKey,
  apiKey,
  baseUrl,
  model,
  messages,
  temperature,
  maxTokens,
}: {
  providerLabel: string;
  envBaseUrlKey: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
}): Promise<ModelCallResult> {
  const system = messages.find((message) => message.role === "system")?.content;
  const conversation = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "assistant" : "user",
      content: message.content,
    }));

  const endpoint = `${trimTrailingSlash(baseUrl)}/messages`;
  const response = await fetchProviderEndpoint({
    providerLabel,
    envBaseUrlKey,
    endpoint,
    init: {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        system,
        messages: conversation,
        temperature,
        max_tokens: maxTokens,
      }),
    },
  });

  const payload = await readJson(response);

  if (!response.ok) {
    throw new Error(makeProviderError(payload, response.status, providerLabel));
  }

  const content = payload?.content
    ?.map((block: { type?: string; text?: string }) =>
      block.type === "text" ? block.text : "",
    )
    .join("")
    .trim();

  if (typeof content !== "string" || !content) {
    throw new Error("模型没有返回可读取的文本。");
  }

  return {
    content,
    usage: parseAnthropicUsage(payload),
  };
}

function trimTrailingSlash(url: string) {
  return url.replace(/\/+$/, "");
}

function resolveProviderBaseUrl(config: ProviderConfig) {
  const envValue = process.env[config.envBaseUrlKey]?.trim();
  return envValue || config.defaultBaseUrl;
}

async function fetchProviderEndpoint({
  providerLabel,
  envBaseUrlKey,
  endpoint,
  init,
}: {
  providerLabel: string;
  envBaseUrlKey: string;
  endpoint: string;
  init: RequestInit;
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);

  try {
    return await fetch(endpoint, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    throw new Error(
      makeNetworkError({
        error,
        endpoint,
        envBaseUrlKey,
        providerLabel,
      }),
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response: Response) {
  try {
    const text = await response.text();

    if (!text) {
      return null;
    }

    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  } catch {
    return null;
  }
}

function makeProviderError(
  payload: unknown,
  status: number,
  providerLabel: string,
) {
  if (typeof payload === "string" && payload.trim()) {
    return `${providerLabel} 接口返回 ${status}：${payload.trim()}`;
  }

  const record = asRecord(payload);
  const errorRecord = asRecord(record?.error);
  const message =
    stringFromRecord(errorRecord, "message") ||
    stringFromRecord(record, "message") ||
    stringFromRecord(record, "error_msg") ||
    stringFromRecord(record, "msg");
  const code =
    stringFromRecord(errorRecord, "code") ||
    stringFromRecord(record, "code") ||
    stringFromRecord(record, "error_code");
  const type =
    stringFromRecord(errorRecord, "type") || stringFromRecord(record, "type");
  const metadata = [code && `code=${code}`, type && `type=${type}`]
    .filter(Boolean)
    .join("，");

  if (message) {
    return `${providerLabel} 接口返回 ${status}：${message}${
      metadata ? `（${metadata}）` : ""
    }`;
  }

  return `${providerLabel} 接口请求失败，状态码 ${status}。`;
}

function makeNetworkError({
  error,
  endpoint,
  envBaseUrlKey,
  providerLabel,
}: {
  error: unknown;
  endpoint: string;
  envBaseUrlKey: string;
  providerLabel: string;
}) {
  const host = hostFromUrl(endpoint);
  const detail = describeNetworkError(error);

  return `无法连接到 ${providerLabel} 接口（${host}）：${detail}。这通常是当前网络、代理、DNS、厂商域名访问限制或 TLS 连接被重置导致的。可以换网络/代理后重试，或在 .env 中设置 ${envBaseUrlKey} 为可访问的厂商地址或代理地址。`;
}

function describeNetworkError(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") {
    return "请求超过 90 秒未响应";
  }

  const details: string[] = [];

  if (error instanceof Error && error.message) {
    details.push(error.message);
    const causeRecord = asRecord(error.cause);
    const code = stringFromRecord(causeRecord, "code");
    const syscall = stringFromRecord(causeRecord, "syscall");
    const hostname = stringFromRecord(causeRecord, "hostname");

    if (code) {
      details.push(code);
    }

    if (syscall) {
      details.push(syscall);
    }

    if (hostname) {
      details.push(hostname);
    }
  } else if (typeof error === "string") {
    details.push(error);
  }

  return Array.from(new Set(details)).join(" / ") || "网络连接失败";
}

function hostFromUrl(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function parseOpenAICompatibleUsage(payload: unknown): TokenUsage {
  if (!payload || typeof payload !== "object" || !("usage" in payload)) {
    return emptyUsage();
  }

  const usage = payload.usage;

  if (!usage || typeof usage !== "object") {
    return emptyUsage();
  }

  const promptTokens = numberFromRecord(usage, "prompt_tokens");
  const completionTokens = numberFromRecord(usage, "completion_tokens");
  const totalTokens =
    numberFromRecord(usage, "total_tokens") || promptTokens + completionTokens;

  return {
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

function parseAnthropicUsage(payload: unknown): TokenUsage {
  if (!payload || typeof payload !== "object" || !("usage" in payload)) {
    return emptyUsage();
  }

  const usage = payload.usage;

  if (!usage || typeof usage !== "object") {
    return emptyUsage();
  }

  const promptTokens = numberFromRecord(usage, "input_tokens");
  const completionTokens = numberFromRecord(usage, "output_tokens");

  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

function numberFromRecord(record: object, key: string) {
  const value = (record as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : 0;
}

function stringFromRecord(
  record: Record<string, unknown> | null | undefined,
  key: string,
) {
  const value = record?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function emptyUsage(): TokenUsage {
  return {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };
}
