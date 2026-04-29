import { ApiProvider, JobKind, JobStatus, UsageKind } from "@prisma/client";
import { z } from "zod";
import { decryptSecret } from "@/lib/encryption";
import { jsonError, requireCurrentUser } from "@/lib/http";
import { prisma } from "@/lib/db";
import {
  buildRewriteChunkMessages,
  buildRewriteMessages,
  parseRewriteResult,
} from "@/lib/prompts";
import {
  callModel,
  isApiProvider,
  isProviderModel,
  PROVIDERS,
} from "@/lib/providers";
import { splitTextForRewrite } from "@/lib/text";
import { mergeTokenUsage, recordModelUsage } from "@/lib/usage";

const rewriteSchema = z.object({
  provider: z.string().refine(isApiProvider, "不支持的模型厂商。"),
  model: z.string().trim().max(120).optional(),
  documentId: z.string().trim().optional(),
  title: z.string().trim().max(120).optional(),
  text: z
    .string()
    .trim()
    .min(80, "论文内容至少需要 80 个字符。")
    .max(50000, "当前版本单次最多处理 50000 个字符。"),
  mode: z
    .string()
    .trim()
    .max(600)
    .optional()
    .default("增强学术表达、减少模板化句式、提升论证细节"),
});

export async function POST(request: Request) {
  const { user, response } = await requireCurrentUser();

  if (!user) {
    return response;
  }

  const body = await request.json().catch(() => null);
  const parsed = rewriteSchema.safeParse(body);

  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "优化信息不完整。");
  }

  const provider = parsed.data.provider as ApiProvider;
  const model = parsed.data.model?.trim() || PROVIDERS[provider].defaultModel;

  if (!isProviderModel(provider, model)) {
    return jsonError("请选择当前厂商支持的模型。");
  }

  const apiKeyRecord = await prisma.userApiKey.findUnique({
    where: {
      userId_provider: {
        userId: user.id,
        provider,
      },
    },
  });

  if (!apiKeyRecord) {
    return jsonError("请先保存这个厂商的 API Key。");
  }

  const document = await getOrCreateDocument({
    userId: user.id,
    documentId: parsed.data.documentId,
    title: parsed.data.title,
    text: parsed.data.text,
  });

  if (!document) {
    return jsonError("没有找到这篇论文记录。", 404);
  }

  const job = await prisma.analysisJob.create({
    data: {
      userId: user.id,
      documentId: document.id,
      provider,
      model,
      kind: JobKind.REWRITE,
      status: JobStatus.RUNNING,
      inputText: parsed.data.text,
    },
  });

  try {
    const rewriteResult = await rewriteDocument({
      provider,
      apiKey: decryptSecret(apiKeyRecord.encryptedKey),
      model,
      text: parsed.data.text,
      mode: parsed.data.mode,
    });
    await prisma.analysisJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.COMPLETED,
        resultJson: JSON.stringify(rewriteResult.result),
        completedAt: new Date(),
      },
    });
    const savedRewrite = await prisma.rewriteVersion.create({
      data: {
        userId: user.id,
        documentId: document.id,
        jobId: job.id,
        provider,
        model,
        rewrittenText: rewriteResult.result.rewrittenText,
        notes: JSON.stringify(rewriteResult.result.notes),
      },
    });
    const usage = await recordModelUsage({
      userId: user.id,
      provider,
      model,
      kind: UsageKind.REWRITE,
      usage: rewriteResult.usage,
      sourceId: job.id,
      sourceLabel: document.title,
    });

    return Response.json({
      document: {
        id: document.id,
        title: document.title,
        originalText: document.originalText,
        createdAt: document.createdAt.toISOString(),
        updatedAt: document.updatedAt.toISOString(),
      },
      rewrite: {
        id: savedRewrite.id,
        provider: savedRewrite.provider,
        model: savedRewrite.model,
        rewrittenText: savedRewrite.rewrittenText,
        notes: savedRewrite.notes,
        createdAt: savedRewrite.createdAt.toISOString(),
      },
      result: rewriteResult.result,
      usage: {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "优化失败，请稍后重试。";
    await prisma.analysisJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.FAILED,
        errorMessage: message,
        completedAt: new Date(),
      },
    });

    return jsonError(message, 502);
  }
}

async function rewriteDocument({
  provider,
  apiKey,
  model,
  text,
  mode,
}: {
  provider: ApiProvider;
  apiKey: string;
  model: string;
  text: string;
  mode: string;
}) {
  const chunks = splitTextForRewrite(text);

  if (chunks.length === 1) {
    const modelResult = await callModel({
      provider,
      apiKey,
      model,
      messages: buildRewriteMessages(text, mode),
      temperature: 0.2,
      maxTokens: 5000,
    });

    return {
      result: parseRewriteResult(modelResult.content),
      usage: modelResult.usage,
    };
  }

  const chunkResults: Array<{
    rewrittenText: string;
    notes: string[];
    changedAreas: string[];
    usage: ReturnType<typeof mergeTokenUsage>;
  }> = [];

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    const modelResult = await callModel({
      provider,
      apiKey,
      model,
      messages: buildRewriteChunkMessages(chunk, mode, index, chunks.length),
      temperature: 0.15,
      maxTokens: Math.min(5000, Math.max(2200, Math.ceil(chunk.length * 1.6))),
    });
    const result = parseRewriteResult(modelResult.content);
    chunkResults.push({
      rewrittenText: result.rewrittenText,
      notes: result.notes,
      changedAreas: result.changedAreas,
      usage: modelResult.usage,
    });
  }

  return {
    result: {
      rewrittenText: chunkResults.map((item) => item.rewrittenText).join("\n\n").trim(),
      notes: dedupeStrings(
        chunkResults.flatMap((item) => item.notes).concat(
          chunks.length > 1 ? ["长文本已自动分段优化并合并。"] : [],
        ),
      ),
      changedAreas: dedupeStrings(
        chunkResults.flatMap((item) => item.changedAreas),
      ),
    },
    usage: mergeTokenUsage(chunkResults.map((item) => item.usage)),
  };
}

function dedupeStrings(items: string[]) {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

async function getOrCreateDocument({
  userId,
  documentId,
  title,
  text,
}: {
  userId: string;
  documentId?: string;
  title?: string;
  text: string;
}) {
  if (documentId) {
    return prisma.document.findFirst({
      where: {
        id: documentId,
        userId,
      },
    });
  }

  return prisma.document.create({
    data: {
      userId,
      title: title || makeTitle(text),
      originalText: text,
    },
  });
}

function makeTitle(text: string) {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 28 ? `${compact.slice(0, 28)}...` : compact;
}
