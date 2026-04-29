export type AnalysisResult = {
  riskScore: number;
  summary: string;
  signals: string[];
  suggestions: string[];
  revisionPlan: string[];
};

export type RewriteResult = {
  rewrittenText: string;
  notes: string[];
  changedAreas: string[];
};

const SYSTEM_PROMPT =
  "你是严谨的中文学术写作编辑。你的目标是帮助用户提升原创表达、论证清晰度和文本质量；不要承诺规避任何检测器，不要编造引用、数据或事实。输出必须是合法 JSON。";

export function buildAnalysisMessages(text: string) {
  return [
    {
      role: "system" as const,
      content: SYSTEM_PROMPT,
    },
    {
      role: "user" as const,
      content: `请分析下面论文片段的“AI风格风险”，给出可执行修改建议。只返回 JSON，格式如下：
{
  "riskScore": 0到100的整数,
  "summary": "一句总体判断",
  "signals": ["具体风险点"],
  "suggestions": ["具体修改建议"],
  "revisionPlan": ["分步骤优化计划"]
}

论文内容：
${text}`,
    },
  ];
}

export function buildRewriteMessages(text: string, mode: string) {
  return [
    {
      role: "system" as const,
      content:
        SYSTEM_PROMPT +
        " 你必须保留全文的全部信息，不要摘要，不要压缩成提纲，不要漏掉任何段落。若内容较长，也要完整改写后再输出。",
    },
    {
      role: "user" as const,
      content: `请在不改变事实、不编造引用、不增加未经提供的数据的前提下，优化下面论文片段。优化方向：${mode}。只返回 JSON，格式如下：
{
  "rewrittenText": "优化后的完整文本",
  "notes": ["需要用户自行核对或补充的事项"],
  "changedAreas": ["主要改动点"]
}

论文内容：
${text}`,
    },
  ];
}

export function buildRewriteChunkMessages(
  text: string,
  mode: string,
  chunkIndex: number,
  chunkTotal: number,
) {
  return [
    {
      role: "system" as const,
      content:
        SYSTEM_PROMPT +
        " 你现在只处理全文中的一个分段。必须保留该分段的全部信息，不要摘要，不要删除句子，不要加入新事实。",
    },
    {
      role: "user" as const,
      content: `这是整篇论文的第 ${chunkIndex + 1}/${chunkTotal} 段。请仅优化这一段，并保持与原文一致的顺序、语义和信息密度。不要改写成总结，不要省略，不要补充新事实。优化方向：${mode}。只返回 JSON，格式如下：
{
  "rewrittenText": "这一段优化后的完整文本",
  "notes": ["需要用户自行核对或补充的事项"],
  "changedAreas": ["主要改动点"]
}

分段内容：
${text}`,
    },
  ];
}

export function parseAnalysisResult(raw: string): AnalysisResult {
  const parsed = parseModelJson(raw);

  return {
    riskScore: clampScore(Number(parsed.riskScore)),
    summary: stringOrFallback(parsed.summary, "模型已完成分析。"),
    signals: stringArrayOrFallback(parsed.signals),
    suggestions: stringArrayOrFallback(parsed.suggestions),
    revisionPlan: stringArrayOrFallback(parsed.revisionPlan),
  };
}

export function parseRewriteResult(raw: string): RewriteResult {
  const parsed = parseModelJson(raw);

  return {
    rewrittenText: stringOrFallback(parsed.rewrittenText, raw),
    notes: stringArrayOrFallback(parsed.notes),
    changedAreas: stringArrayOrFallback(parsed.changedAreas),
  };
}

function parseModelJson(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fenceMatch?.[1] ?? trimmed;

  try {
    const parsed = JSON.parse(jsonCandidate);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    const start = jsonCandidate.indexOf("{");
    const end = jsonCandidate.lastIndexOf("}");

    if (start >= 0 && end > start) {
      const parsed = JSON.parse(jsonCandidate.slice(start, end + 1));
      return parsed && typeof parsed === "object" ? parsed : {};
    }

    throw new Error("模型返回格式不是合法 JSON，请稍后重试。");
  }
}

function clampScore(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(100, Math.max(0, Math.round(value)));
}

function stringOrFallback(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function stringArrayOrFallback(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}
