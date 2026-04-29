"use client";

import {
  Check,
  Bot,
  FileText,
  History,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Save,
  ScanText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { ChangeEvent, FormEvent, useMemo, useState } from "react";

type ProviderId = "OPENAI" | "ANTHROPIC" | "DASHSCOPE" | "MINIMAX" | "DEEPSEEK";

type ProviderOption = {
  id: ProviderId;
  label: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: string[];
  docsUrl: string;
};

type User = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
};

type ApiKeyRecord = {
  provider: ProviderId;
  keyHint: string;
  updatedAt: string;
};

type AnalysisResult = {
  riskScore: number;
  summary: string;
  signals: string[];
  suggestions: string[];
  revisionPlan: string[];
};

type RewriteResult = {
  rewrittenText: string;
  notes: string[];
  changedAreas: string[];
};

type JobRecord = {
  id: string;
  provider: ProviderId;
  model: string;
  kind: "ANALYZE" | "REWRITE";
  status: "RUNNING" | "COMPLETED" | "FAILED";
  riskScore: number | null;
  resultJson: string | null;
  errorMessage: string | null;
  createdAt: string;
};

type RewriteRecord = {
  id: string;
  provider: ProviderId;
  model: string;
  rewrittenText: string;
  notes: string | null;
  createdAt: string;
};

type DocumentRecord = {
  id: string;
  title: string;
  originalText: string;
  excerpt: string;
  createdAt: string;
  updatedAt: string;
  analysisJobs: JobRecord[];
  rewrites: RewriteRecord[];
};

type Dashboard = {
  apiKeys: ApiKeyRecord[];
  documents: DocumentRecord[];
  usage: {
    totals: {
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
    };
    recent: UsageRecord[];
  };
};

type UsageRecord = {
  id: string;
  provider: ProviderId;
  model: string;
  kind: "ANALYZE" | "REWRITE" | "CHAT";
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  sourceLabel: string | null;
  createdAt: string;
};

type WorkspaceClientProps = {
  providers: ProviderOption[];
  initialUser: User | null;
  initialDashboard: Dashboard | null;
};

type ApiResponse<T> = T & {
  error?: string;
};

const rewriteModes = [
  "增强学术表达、减少模板化句式、提升论证细节",
  "保留原意，改成更自然的人类写作语气",
  "压缩空泛表述，突出研究问题、方法和结论",
  "强化摘要和引言的研究动机、问题意识与贡献表达",
  "优化文献综述衔接，减少堆砌式罗列",
  "增强方法部分的严谨性、变量说明和过程描述",
  "增强结果分析的因果解释、对比分析和边界讨论",
  "提升讨论与结论部分的学术深度和局限性表达",
  "统一全文术语、语气和段落过渡",
  "降低口语化表达，改为规范中文学术论文风格",
];

export default function WorkspaceClient({
  providers,
  initialUser,
  initialDashboard,
}: WorkspaceClientProps) {
  const [user, setUser] = useState(initialUser);
  const [dashboard, setDashboard] = useState(initialDashboard);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(
    providers[0]?.id ?? "OPENAI",
  );
  const providerMap = useMemo(
    () => new Map(providers.map((item) => [item.id, item])),
    [providers],
  );
  const provider =
    providerMap.get(selectedProvider) ?? providers[0] ?? fallbackProvider;
  const [model, setModel] = useState(provider.defaultModel);
  const [apiKey, setApiKey] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(
    null,
  );
  const [rewriteResult, setRewriteResult] = useState<RewriteResult | null>(null);
  const [rewriteMode, setRewriteMode] = useState(rewriteModes[0]);
  const [customRequirement, setCustomRequirement] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const savedKey = dashboard?.apiKeys.find(
    (item) => item.provider === selectedProvider,
  );
  const hasText = text.trim().length >= 80;

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction("auth", async () => {
      const data = await apiRequest<{ user: User }>(
        `/api/auth/${authMode === "login" ? "login" : "register"}`,
        {
          method: "POST",
          body: JSON.stringify({ email, name, password }),
        },
      );
      setUser(data.user);
      setPassword("");
      await refreshDashboard();
      setNotice(authMode === "login" ? "已登录。" : "账号已创建。");
    });
  }

  async function handleLogout() {
    await runAction("logout", async () => {
      await apiRequest<{ ok: true }>("/api/auth/logout", { method: "POST" });
      setUser(null);
      setDashboard(null);
      setAnalysisResult(null);
      setRewriteResult(null);
      setActiveDocumentId(null);
      setNotice("已退出登录。");
    });
  }

  async function handleSaveKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction("save-key", async () => {
      await apiRequest<{ apiKey: ApiKeyRecord }>("/api/settings/api-key", {
        method: "PUT",
        body: JSON.stringify({
          provider: selectedProvider,
          apiKey,
        }),
      });
      setApiKey("");
      await refreshDashboard();
      setNotice(`${provider.label} API Key 已保存。`);
    });
  }

  async function handleDeleteKey() {
    await runAction("delete-key", async () => {
      await apiRequest<{ ok: true }>(
        `/api/settings/api-key?provider=${selectedProvider}`,
        { method: "DELETE" },
      );
      await refreshDashboard();
      setNotice(`${provider.label} API Key 已删除。`);
    });
  }

  async function handleFileImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    await runAction("import-file", async () => {
      const data = await uploadRequest<{
        document: {
          title: string;
          text: string;
          fileName: string;
          fileType: string;
        };
      }>("/api/documents/import", formData);

      setTitle(data.document.title);
      setText(data.document.text);
      setActiveDocumentId(null);
      setAnalysisResult(null);
      setRewriteResult(null);
      setNotice(`已导入 ${data.document.fileName}。`);
    });

    event.target.value = "";
  }

  async function handleAnalyze() {
    await runAction("analyze", async () => {
      const data = await apiRequest<{
        document: { id: string; title: string; originalText: string };
        result: AnalysisResult;
      }>("/api/analyze", {
        method: "POST",
        body: JSON.stringify({
          provider: selectedProvider,
          model,
          title,
          text,
        }),
      });
      setActiveDocumentId(data.document.id);
      setTitle(data.document.title);
      setAnalysisResult(data.result);
      setRewriteResult(null);
      await refreshDashboard();
      setNotice("分析完成。");
    });
  }

  async function handleRewrite() {
    await runAction("rewrite", async () => {
      const data = await apiRequest<{
        document: { id: string; title: string; originalText: string };
        result: RewriteResult;
      }>("/api/rewrite", {
        method: "POST",
        body: JSON.stringify({
          provider: selectedProvider,
          model,
          documentId: activeDocumentId,
          title,
          text,
          mode: buildRewriteMode(rewriteMode, customRequirement),
        }),
      });
      setActiveDocumentId(data.document.id);
      setTitle(data.document.title);
      setRewriteResult(data.result);
      await refreshDashboard();
      setNotice("优化版本已生成。");
    });
  }

  async function refreshDashboard() {
    const data = await apiRequest<{
      user: User | null;
      dashboard: Dashboard | null;
    }>("/api/me");
    setUser(data.user);
    setDashboard(data.dashboard);
  }

  async function runAction(name: string, action: () => Promise<void>) {
    setBusyAction(name);
    setError("");
    setNotice("");

    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "操作失败。");
    } finally {
      setBusyAction(null);
    }
  }

  function selectProvider(nextProvider: ProviderId) {
    const next = providerMap.get(nextProvider);
    setSelectedProvider(nextProvider);
    setModel(next?.defaultModel ?? "");
    setApiKey("");
  }

  function loadDocument(document: DocumentRecord) {
    setTitle(document.title);
    setText(document.originalText);
    setActiveDocumentId(document.id);
    const latestAnalysis = document.analysisJobs.find(
      (job) => job.kind === "ANALYZE" && job.status === "COMPLETED",
    );
    setAnalysisResult(parseAnalysis(latestAnalysis?.resultJson));
    const latestRewrite = document.rewrites[0];
    setRewriteResult(
      latestRewrite
        ? {
            rewrittenText: latestRewrite.rewrittenText,
            notes: parseStringArray(latestRewrite.notes),
            changedAreas: [],
          }
        : null,
    );
    setNotice("已载入历史论文。");
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-[#f7f7f2] px-4 py-6 text-[#161714] sm:px-6 lg:px-8">
        <div className="mx-auto grid min-h-[calc(100vh-48px)] max-w-6xl items-center gap-6 lg:grid-cols-[1fr_420px]">
          <section className="space-y-6">
            <div className="inline-flex h-11 items-center gap-2 rounded-md border border-[#d7d4c8] bg-white px-3 text-sm font-semibold text-[#31554c]">
              <ShieldCheck className="h-5 w-5" />
              论文原创表达工作台
            </div>
            <div className="max-w-2xl space-y-4">
              <h1 className="text-4xl font-semibold leading-tight text-[#161714] sm:text-5xl">
                登录后导入论文、保存 API Key、选择模型
              </h1>
              <p className="max-w-xl text-base leading-7 text-[#5f625b]">
                支持粘贴文本，也支持导入 PDF、DOCX、DOC、TXT。模型调用使用用户自己的
                API Key，服务端加密保存。
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {providers.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#d7d4c8] bg-white p-4"
                >
                  <div className="text-sm font-semibold text-[#161714]">
                    {item.label}
                  </div>
                  <div className="mt-2 break-all text-xs leading-5 text-[#6f716a]">
                    {item.defaultBaseUrl}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <AuthPanel
            authMode={authMode}
            busy={busyAction === "auth"}
            email={email}
            error={error}
            name={name}
            notice={notice}
            password={password}
            setAuthMode={setAuthMode}
            setEmail={setEmail}
            setName={setName}
            setPassword={setPassword}
            onSubmit={handleAuth}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f7f2] text-[#161714]">
      <header className="border-b border-[#d7d4c8] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#31554c] text-white">
              <ScanText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold">论文原创表达工作台</h1>
              <p className="truncate text-sm text-[#6f716a]">
                {user.name || user.email}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link
              href="/chat"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#31554c] px-3 text-sm font-semibold text-white transition hover:bg-[#26463e]"
              title="打开聊天助手"
            >
              <Bot className="h-4 w-4" />
              聊天
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#d7d4c8] bg-white px-3 text-sm font-medium text-[#3f413c] transition hover:bg-[#f1f0ea]"
              title="退出登录"
            >
              <LogOut className="h-4 w-4" />
              退出
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:px-8">
        <aside className="space-y-4">
          <section className="rounded-lg border border-[#d7d4c8] bg-white p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-[#31554c]" />
              模型厂商
            </div>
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

            <form className="mt-4 space-y-3" onSubmit={handleSaveKey}>
              <label className="block text-sm font-medium text-[#3f413c]">
                API Key
              </label>
              <input
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                type="password"
                className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
                placeholder={savedKey ? savedKey.keyHint : "sk-..."}
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busyAction === "save-key"}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-[#31554c] px-3 text-sm font-semibold text-white transition hover:bg-[#26463e] disabled:cursor-not-allowed disabled:opacity-60"
                  title="保存 API Key"
                >
                  {busyAction === "save-key" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  保存
                </button>
                <button
                  type="button"
                  disabled={!savedKey || busyAction === "delete-key"}
                  onClick={handleDeleteKey}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#d7d4c8] bg-white text-[#8b3e3e] transition hover:bg-[#fff1f1] disabled:cursor-not-allowed disabled:opacity-45"
                  title="删除 API Key"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {savedKey ? (
                <div className="inline-flex items-center gap-2 text-xs text-[#31554c]">
                  <Check className="h-3.5 w-3.5" />
                  已保存 {savedKey.keyHint}
                </div>
              ) : (
                <div className="text-xs text-[#8a6a20]">当前厂商尚未保存 Key</div>
              )}

              <label className="block pt-2">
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
            </form>
          </section>

          <section className="rounded-lg border border-[#d7d4c8] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-[#31554c]" />
                历史记录
              </div>
              <button
                type="button"
                onClick={refreshDashboard}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#d7d4c8] bg-white text-[#555850] transition hover:bg-[#f1f0ea]"
                title="刷新历史"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              {dashboard?.documents.length ? (
                dashboard.documents.map((document) => {
                  const latestScore = document.analysisJobs.find(
                    (job) =>
                      job.kind === "ANALYZE" && job.status === "COMPLETED",
                  )?.riskScore;

                  return (
                    <button
                      key={document.id}
                      type="button"
                      onClick={() => loadDocument(document)}
                      className={`w-full rounded-md border p-3 text-left transition ${
                        activeDocumentId === document.id
                          ? "border-[#31554c] bg-[#f6fbf8]"
                          : "border-[#e1ded2] bg-white hover:bg-[#f8f7f1]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate text-sm font-medium">
                          {document.title}
                        </span>
                        {typeof latestScore === "number" ? (
                          <span className="shrink-0 rounded-md bg-[#f7e6c6] px-2 py-1 text-xs font-semibold text-[#724e11]">
                            {latestScore}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#6f716a]">
                        {document.excerpt}
                      </p>
                    </button>
                  );
                })
              ) : (
                <p className="rounded-md border border-dashed border-[#d7d4c8] p-3 text-sm text-[#6f716a]">
                  暂无记录
                </p>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-[#d7d4c8] bg-white p-4">
            <div className="mb-3 text-sm font-semibold">Token 消耗</div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <TokenStat label="输入" value={dashboard?.usage.totals.promptTokens ?? 0} />
              <TokenStat label="输出" value={dashboard?.usage.totals.completionTokens ?? 0} />
              <TokenStat label="总计" value={dashboard?.usage.totals.totalTokens ?? 0} />
            </div>
            <div className="mt-3 space-y-2">
              {dashboard?.usage.recent.length ? (
                dashboard.usage.recent.slice(0, 6).map((usage) => (
                  <div
                    key={usage.id}
                    className="rounded-md border border-[#e1ded2] bg-[#fffefa] px-3 py-2 text-xs text-[#555850]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#3f413c]">
                        {usageKindLabel(usage.kind)}
                      </span>
                      <span>{usage.totalTokens.toLocaleString()} tokens</span>
                    </div>
                    <div className="mt-1 truncate text-[#6f716a]">
                      {usage.provider} / {usage.model}
                    </div>
                  </div>
                ))
              ) : (
                <p className="rounded-md border border-dashed border-[#d7d4c8] p-3 text-sm text-[#6f716a]">
                  暂无消耗记录
                </p>
              )}
            </div>
          </section>
        </aside>

        <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 rounded-lg border border-[#d7d4c8] bg-white p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-[#3f413c]">
                  论文标题
                </span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
                  placeholder="例如：数字经济对企业创新的影响"
                />
              </label>
              <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-[#d7d4c8] bg-white px-4 text-sm font-semibold text-[#31554c] transition hover:bg-[#f1f0ea]">
                {busyAction === "import-file" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                导入文件
                <input
                  type="file"
                  className="sr-only"
                  accept=".pdf,.doc,.docx,.txt,.md,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                  onChange={handleFileImport}
                  disabled={busyAction === "import-file"}
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#6f716a]">
              <FileText className="h-4 w-4 text-[#31554c]" />
              支持 PDF、DOCX、DOC、TXT、Markdown；扫描版 PDF 可能无法提取正文。
            </div>

            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-medium text-[#3f413c]">
                论文内容
              </span>
              <textarea
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setActiveDocumentId(null);
                  setAnalysisResult(null);
                  setRewriteResult(null);
                }}
                className="min-h-[420px] w-full rounded-md border border-[#c8c5b8] bg-[#fffefa] px-4 py-3 text-sm leading-7 outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
                placeholder="可以粘贴论文正文，也可以先导入文件后再手动调整"
              />
            </label>

            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-end">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-[#3f413c]">
                  优化方向
                </span>
                <select
                  value={rewriteMode}
                  onChange={(event) => setRewriteMode(event.target.value)}
                  className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
                >
                  {rewriteModes.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block lg:col-span-3">
                <span className="mb-2 block text-sm font-medium text-[#3f413c]">
                  自定义优化要求
                </span>
                <textarea
                  value={customRequirement}
                  onChange={(event) => setCustomRequirement(event.target.value)}
                  className="min-h-20 w-full rounded-md border border-[#c8c5b8] bg-white px-3 py-2 text-sm leading-6 outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
                  placeholder="例如：保留三级标题；不要改动参考文献；重点强化研究假设；语气更像硕士论文。"
                />
              </label>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={busyAction === "analyze" || !hasText}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#31554c] px-4 text-sm font-semibold text-white transition hover:bg-[#26463e] disabled:cursor-not-allowed disabled:opacity-60"
                title="检查 AI 风格风险"
              >
                {busyAction === "analyze" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ScanText className="h-4 w-4" />
                )}
                检查
              </button>
              <button
                type="button"
                onClick={handleRewrite}
                disabled={busyAction === "rewrite" || !hasText}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#b45f3a] px-4 text-sm font-semibold text-white transition hover:bg-[#994d2d] disabled:cursor-not-allowed disabled:opacity-60"
                title="生成优化版本"
              >
                {busyAction === "rewrite" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                优化
              </button>
            </div>

            {(notice || error) && (
              <div
                className={`mt-4 rounded-md border px-3 py-2 text-sm ${
                  error
                    ? "border-[#e2b8b8] bg-[#fff2f2] text-[#8b3e3e]"
                    : "border-[#bdd7cd] bg-[#f0faf5] text-[#31554c]"
                }`}
              >
                {error || notice}
              </div>
            )}
          </div>

          <ResultPanel
            analysisResult={analysisResult}
            rewriteResult={rewriteResult}
          />
        </section>
      </div>
    </main>
  );
}

function TokenStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-[#e1ded2] bg-[#fffefa] p-2">
      <div className="text-xs text-[#6f716a]">{label}</div>
      <div className="mt-1 text-sm font-semibold text-[#161714]">
        {value.toLocaleString()}
      </div>
    </div>
  );
}

function AuthPanel({
  authMode,
  busy,
  email,
  error,
  name,
  notice,
  password,
  setAuthMode,
  setEmail,
  setName,
  setPassword,
  onSubmit,
}: {
  authMode: "login" | "register";
  busy: boolean;
  email: string;
  error: string;
  name: string;
  notice: string;
  password: string;
  setAuthMode: (mode: "login" | "register") => void;
  setEmail: (value: string) => void;
  setName: (value: string) => void;
  setPassword: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className="rounded-lg border border-[#d7d4c8] bg-white p-5 shadow-sm">
      <div className="grid grid-cols-2 gap-2 rounded-md bg-[#f1f0ea] p-1">
        <button
          type="button"
          onClick={() => setAuthMode("login")}
          className={`h-10 rounded-md text-sm font-semibold transition ${
            authMode === "login"
              ? "bg-white text-[#31554c] shadow-sm"
              : "text-[#5f625b]"
          }`}
        >
          登录
        </button>
        <button
          type="button"
          onClick={() => setAuthMode("register")}
          className={`h-10 rounded-md text-sm font-semibold transition ${
            authMode === "register"
              ? "bg-white text-[#31554c] shadow-sm"
              : "text-[#5f625b]"
          }`}
        >
          注册
        </button>
      </div>

      <form className="mt-5 space-y-4" onSubmit={onSubmit}>
        {authMode === "register" ? (
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-[#3f413c]">
              昵称
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
              placeholder="可选"
            />
          </label>
        ) : null}

        <label className="block">
          <span className="mb-2 block text-sm font-medium text-[#3f413c]">
            邮箱
          </span>
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
            placeholder="you@example.com"
            required
          />
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-medium text-[#3f413c]">
            密码
          </span>
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            className="h-10 w-full rounded-md border border-[#c8c5b8] bg-white px-3 text-sm outline-none transition focus:border-[#31554c] focus:ring-2 focus:ring-[#bcd8cf]"
            placeholder="至少 8 位"
            required
          />
        </label>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#31554c] px-4 text-sm font-semibold text-white transition hover:bg-[#26463e] disabled:cursor-not-allowed disabled:opacity-60"
          title={authMode === "login" ? "登录" : "注册"}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="h-4 w-4" />
          )}
          {authMode === "login" ? "登录" : "创建账号"}
        </button>
      </form>

      {(notice || error) && (
        <div
          className={`mt-4 rounded-md border px-3 py-2 text-sm ${
            error
              ? "border-[#e2b8b8] bg-[#fff2f2] text-[#8b3e3e]"
              : "border-[#bdd7cd] bg-[#f0faf5] text-[#31554c]"
          }`}
        >
          {error || notice}
        </div>
      )}
    </section>
  );
}

function ResultPanel({
  analysisResult,
  rewriteResult,
}: {
  analysisResult: AnalysisResult | null;
  rewriteResult: RewriteResult | null;
}) {
  return (
    <aside className="min-w-0 rounded-lg border border-[#d7d4c8] bg-white p-4">
      <div className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <Sparkles className="h-4 w-4 text-[#b45f3a]" />
        结果
      </div>

      {analysisResult ? (
        <section className="space-y-4">
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-[#3f413c]">
                AI 风格风险
              </span>
              <span className="text-2xl font-semibold text-[#161714]">
                {analysisResult.riskScore}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-md bg-[#ece8dc]">
              <div
                className={`h-full rounded-md ${scoreColor(
                  analysisResult.riskScore,
                )}`}
                style={{ width: `${analysisResult.riskScore}%` }}
              />
            </div>
            <p className="mt-3 text-sm leading-6 text-[#555850]">
              {analysisResult.summary}
            </p>
          </div>

          <ResultList title="风险点" items={analysisResult.signals} />
          <ResultList title="修改建议" items={analysisResult.suggestions} />
          <ResultList title="优化计划" items={analysisResult.revisionPlan} />
        </section>
      ) : (
        <div className="rounded-md border border-dashed border-[#d7d4c8] p-4 text-sm leading-6 text-[#6f716a]">
          结果会显示在这里
        </div>
      )}

      {rewriteResult ? (
        <section className="mt-5 border-t border-[#e1ded2] pt-5">
          <h2 className="mb-3 text-sm font-semibold text-[#3f413c]">
            优化版本
          </h2>
          <textarea
            value={rewriteResult.rewrittenText}
            readOnly
            className="min-h-[260px] w-full rounded-md border border-[#c8c5b8] bg-[#fffefa] px-3 py-3 text-sm leading-7 outline-none"
          />
          <ResultList title="改动点" items={rewriteResult.changedAreas} />
          <ResultList title="核对事项" items={rewriteResult.notes} />
        </section>
      ) : null}
    </aside>
  );
}

function ResultList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) {
    return null;
  }

  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-[#3f413c]">{title}</h3>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item}
            className="rounded-md border border-[#e1ded2] bg-[#fffefa] px-3 py-2 text-sm leading-6 text-[#555850]"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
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

async function uploadRequest<T>(url: string, body: FormData) {
  const response = await fetch(url, {
    method: "POST",
    body,
  });
  const data = (await response.json().catch(() => ({}))) as ApiResponse<T>;

  if (!response.ok) {
    throw new Error(data.error || "上传失败。");
  }

  return data as T;
}

function parseAnalysis(raw?: string | null): AnalysisResult | null {
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AnalysisResult;
  } catch {
    return null;
  }
}

function parseStringArray(raw?: string | null) {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function scoreColor(score: number) {
  if (score >= 70) {
    return "bg-[#b45f3a]";
  }

  if (score >= 40) {
    return "bg-[#c79a38]";
  }

  return "bg-[#31554c]";
}

function buildRewriteMode(mode: string, customRequirement: string) {
  const trimmed = customRequirement.trim();

  if (!trimmed) {
    return mode;
  }

  return `${mode}。用户额外要求：${trimmed}`;
}

function usageKindLabel(kind: UsageRecord["kind"]) {
  if (kind === "ANALYZE") {
    return "检查";
  }

  if (kind === "REWRITE") {
    return "优化";
  }

  return "聊天";
}

const fallbackProvider: ProviderOption = {
  id: "OPENAI",
  label: "OpenAI",
  defaultBaseUrl: "https://api.openai.com/v1",
  defaultModel: "gpt-4.1-mini",
  models: ["gpt-4.1-mini"],
  docsUrl: "https://platform.openai.com/docs/api-reference/chat/create",
};
