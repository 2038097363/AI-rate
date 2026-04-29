"use client";

import {
  ArrowLeft,
  Bot,
  Check,
  Loader2,
  MessageSquarePlus,
  Send,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";

type ProviderId = "OPENAI" | "ANTHROPIC" | "DASHSCOPE" | "MINIMAX" | "DEEPSEEK";

type ProviderOption = {
  id: ProviderId;
  label: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: string[];
  docsUrl: string;
};

type ApiKeyRecord = {
  provider: ProviderId;
  keyHint: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  createdAt: string;
};

type ChatThread = {
  id: string;
  title: string;
  provider: ProviderId;
  model: string;
  updatedAt: string;
  messages: ChatMessage[];
};

type ChatClientProps = {
  providers: ProviderOption[];
  apiKeys: ApiKeyRecord[];
  initialThreads: ChatThread[];
  user: {
    id: string;
    email: string;
    name: string | null;
  };
};

type ApiResponse<T> = T & {
  error?: string;
};

export default function ChatClient({
  providers,
  apiKeys,
  initialThreads,
  user,
}: ChatClientProps) {
  const providerMap = useMemo(
    () => new Map(providers.map((provider) => [provider.id, provider])),
    [providers],
  );
  const [threads, setThreads] = useState(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState(
    initialThreads[0]?.id ?? "",
  );
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(
    initialThreads[0]?.provider ?? providers[0]?.id ?? "OPENAI",
  );
  const provider =
    providerMap.get(selectedProvider) ?? providers[0] ?? fallbackProvider;
  const [model, setModel] = useState(
    initialThreads[0]?.model ?? provider.defaultModel,
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lastUsage, setLastUsage] = useState<{
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null>(null);

  const activeThread = threads.find((thread) => thread.id === activeThreadId);
  const savedKey = apiKeys.find((apiKey) => apiKey.provider === selectedProvider);

  function selectProvider(providerId: ProviderId) {
    const nextProvider = providerMap.get(providerId);
    setSelectedProvider(providerId);
    setModel(nextProvider?.defaultModel ?? "");
    setActiveThreadId("");
    setLastUsage(null);
  }

  function selectThread(thread: ChatThread) {
    setActiveThreadId(thread.id);
    setSelectedProvider(thread.provider);
    setModel(thread.model);
    setLastUsage(null);
    setError("");
  }

  function startNewThread() {
    setActiveThreadId("");
    setMessage("");
    setLastUsage(null);
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = message.trim();

    if (!trimmed) {
      return;
    }

    setBusy(true);
    setError("");
    setLastUsage(null);
    setMessage("");

    const userMessage: ChatMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const optimisticThreadId = activeThreadId || `draft-${Date.now()}`;
    setThreads((current) => upsertLocalMessage(current, optimisticThreadId, {
      title: makeChatTitle(trimmed),
      provider: selectedProvider,
      model,
      message: userMessage,
    }));
    setActiveThreadId(optimisticThreadId);

    try {
      const data = await apiRequest<{
        thread: {
          id: string;
          title: string;
          provider: ProviderId;
          model: string;
          updatedAt: string;
        };
        message: ChatMessage;
        usage: {
          promptTokens: number;
          completionTokens: number;
          totalTokens: number;
        };
      }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          provider: selectedProvider,
          model,
          threadId: activeThreadId || undefined,
          message: trimmed,
        }),
      });

      setThreads((current) =>
        replaceDraftAndAppendAssistant(current, optimisticThreadId, data),
      );
      setActiveThreadId(data.thread.id);
      setLastUsage(data.usage);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "聊天失败。");
      setMessage(trimmed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f7f2] text-[#161714]">
      <header className="border-b border-[#d7d4c8] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#31554c] text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold">聊天助手</h1>
              <p className="text-sm text-[#6f716a]">{user.name || user.email}</p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#d7d4c8] bg-white px-3 text-sm font-semibold text-[#31554c] transition hover:bg-[#f1f0ea]"
          >
            <ArrowLeft className="h-4 w-4" />
            返回工作台
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:px-8">
        <aside className="space-y-4">
          <section className="rounded-lg border border-[#d7d4c8] bg-white p-4">
            <div className="mb-3 text-sm font-semibold">模型设置</div>
            <div className="grid grid-cols-2 gap-2">
              {providers.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectProvider(item.id)}
                  className={`min-h-10 rounded-md border px-3 text-sm font-medium transition ${
                    selectedProvider === item.id
                      ? "border-[#31554c] bg-[#e6f0ec] text-[#203c35]"
                      : "border-[#d7d4c8] bg-white text-[#555850] hover:bg-[#f1f0ea]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-medium text-[#3f413c]">
                模型
              </span>
              <select
                value={model}
                onChange={(event) => setModel(event.target.value)}
                className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
              >
                {provider.models.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-3 text-xs text-[#31554c]">
              {savedKey ? (
                <span className="inline-flex items-center gap-1">
                  <Check className="h-3.5 w-3.5" />
                  已保存 {savedKey.keyHint}
                </span>
              ) : (
                <span className="text-[#8a6a20]">请先回工作台保存 API Key</span>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-[#d7d4c8] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-semibold">会话</div>
              <button
                type="button"
                onClick={startNewThread}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#d7d4c8] bg-white text-[#31554c]"
                title="新建会话"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              {threads.length ? (
                threads.map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => selectThread(thread)}
                    className={`w-full rounded-md border p-3 text-left text-sm transition ${
                      activeThreadId === thread.id
                        ? "border-[#31554c] bg-[#f6fbf8]"
                        : "border-[#e1ded2] bg-white hover:bg-[#f8f7f1]"
                    }`}
                  >
                    <div className="truncate font-medium">{thread.title}</div>
                    <div className="mt-1 truncate text-xs text-[#6f716a]">
                      {thread.provider} / {thread.model}
                    </div>
                  </button>
                ))
              ) : (
                <p className="rounded-md border border-dashed border-[#d7d4c8] p-3 text-sm text-[#6f716a]">
                  暂无会话
                </p>
              )}
            </div>
          </section>
        </aside>

        <section className="flex min-h-[calc(100vh-130px)] min-w-0 flex-col rounded-lg border border-[#d7d4c8] bg-white">
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {activeThread?.messages.length ? (
              activeThread.messages.map((item) => (
                <div
                  key={item.id}
                  className={`flex ${item.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[82%] rounded-lg px-4 py-3 text-sm leading-7 ${
                      item.role === "user"
                        ? "bg-[#31554c] text-white"
                        : "border border-[#e1ded2] bg-[#fffefa] text-[#3f413c]"
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{item.content}</div>
                    {item.totalTokens ? (
                      <div className="mt-2 text-xs opacity-70">
                        {item.totalTokens.toLocaleString()} tokens
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-md border border-dashed border-[#d7d4c8] p-4 text-sm leading-6 text-[#6f716a]">
                可以直接向助手提问，例如让它帮你讨论论文框架、修改段落、整理研究问题。
              </div>
            )}
          </div>

          <form className="border-t border-[#e1ded2] p-4" onSubmit={handleSubmit}>
            {lastUsage ? (
              <div className="mb-3 rounded-md border border-[#bdd7cd] bg-[#f0faf5] px-3 py-2 text-xs text-[#31554c]">
                本次聊天消耗：输入 {lastUsage.promptTokens.toLocaleString()}，
                输出 {lastUsage.completionTokens.toLocaleString()}，总计{" "}
                {lastUsage.totalTokens.toLocaleString()} tokens
              </div>
            ) : null}
            {error ? (
              <div className="mb-3 rounded-md border border-[#e2b8b8] bg-[#fff2f2] px-3 py-2 text-sm text-[#8b3e3e]">
                {error}
              </div>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                className="min-h-24 w-full rounded-md border border-[#c8c5b8] bg-[#fffefa] px-4 py-3 text-sm leading-7 outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
                placeholder="输入你的问题"
              />
              <button
                type="submit"
                disabled={busy || !message.trim() || !savedKey}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-[#31554c] px-5 text-sm font-semibold text-white transition hover:bg-[#26463e] disabled:cursor-not-allowed disabled:opacity-60 sm:self-end"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                发送
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

function makeChatTitle(message: string) {
  const compact = message.replace(/\s+/g, " ").trim();
  return compact.length > 24 ? `${compact.slice(0, 24)}...` : compact;
}

function upsertLocalMessage(
  threads: ChatThread[],
  threadId: string,
  draft: {
    title: string;
    provider: ProviderId;
    model: string;
    message: ChatMessage;
  },
) {
  const existing = threads.find((thread) => thread.id === threadId);

  if (existing) {
    return threads.map((thread) =>
      thread.id === threadId
        ? {
            ...thread,
            messages: [...thread.messages, draft.message],
          }
        : thread,
    );
  }

  return [
    {
      id: threadId,
      title: draft.title,
      provider: draft.provider,
      model: draft.model,
      updatedAt: new Date().toISOString(),
      messages: [draft.message],
    },
    ...threads,
  ];
}

function replaceDraftAndAppendAssistant(
  threads: ChatThread[],
  draftThreadId: string,
  data: {
    thread: {
      id: string;
      title: string;
      provider: ProviderId;
      model: string;
      updatedAt: string;
    };
    message: ChatMessage;
  },
) {
  return threads.map((thread) => {
    if (thread.id !== draftThreadId && thread.id !== data.thread.id) {
      return thread;
    }

    return {
      ...thread,
      id: data.thread.id,
      title: data.thread.title,
      provider: data.thread.provider,
      model: data.thread.model,
      updatedAt: data.thread.updatedAt,
      messages: [...thread.messages, data.message],
    };
  });
}

async function apiRequest<T>(url: string, options?: RequestInit) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  const data = (await response.json().catch(() => ({}))) as ApiResponse<T>;

  if (!response.ok) {
    throw new Error(data.error || "请求失败。");
  }

  return data as T;
}

const fallbackProvider: ProviderOption = {
  id: "OPENAI",
  label: "OpenAI",
  defaultBaseUrl: "https://api.openai.com/v1",
  defaultModel: "gpt-4.1-mini",
  models: ["gpt-4.1-mini"],
  docsUrl: "https://platform.openai.com/docs/api-reference/chat/create",
};
