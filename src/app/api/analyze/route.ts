import { ApiProvider, JobKind, JobStatus, UsageKind } from "@prisma/client";
import { z } from "zod";
import { decryptSecret } from "@/lib/encryption";
import { jsonError, requireCurrentUser } from "@/lib/http";
import { prisma } from "@/lib/db";
import { buildAnalysisMessages, parseAnalysisResult } from "@/lib/prompts";
import {
  callModel,
  isApiProvider,
  isProviderModel,
  PROVIDERS,
} from "@/lib/providers";
import { recordModelUsage } from "@/lib/usage";

const analyzeSchema = z.object({
  provider: z.string().refine(isApiProvider, "不支持的模型厂商。"),
  model: z.string().trim().max(120).optional(),
  title: z.string().trim().max(120).optional(),
  text: z
    .string()
    .trim()
    .min(80, "论文内容至少需要 80 个字符。")
    .max(50000, "当前版本单次最多处理 50000 个字符。"),
});

export async function POST(request: Request) {
  const { user, response } = await requireCurrentUser();

  if (!user) {
    return response;
  }

  const body = await request.json().catch(() => null);
  const parsed = analyzeSchema.safeParse(body);

  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "分析信息不完整。");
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

  const document = await prisma.document.create({
    data: {
      userId: user.id,
      title: parsed.data.title || makeTitle(parsed.data.text),
      originalText: parsed.data.text,
    },
  });
  const job = await prisma.analysisJob.create({
    data: {
      userId: user.id,
      documentId: document.id,
      provider,
      model,
      kind: JobKind.ANALYZE,
      status: JobStatus.RUNNING,
      inputText: parsed.data.text,
    },
  });

  try {
    const modelResult = await callModel({
      provider,
      apiKey: decryptSecret(apiKeyRecord.encryptedKey),
      model,
      messages: buildAnalysisMessages(parsed.data.text),
      temperature: 0.2,
      maxTokens: 2600,
    });
    const result = parseAnalysisResult(modelResult.content);
    const savedJob = await prisma.analysisJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.COMPLETED,
        riskScore: result.riskScore,
        resultJson: JSON.stringify(result),
        completedAt: new Date(),
      },
    });
    const usage = await recordModelUsage({
      userId: user.id,
      provider,
      model,
      kind: UsageKind.ANALYZE,
      usage: modelResult.usage,
      sourceId: savedJob.id,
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
      job: {
        id: savedJob.id,
        provider: savedJob.provider,
        model: savedJob.model,
        status: savedJob.status,
        riskScore: savedJob.riskScore,
        resultJson: savedJob.resultJson,
        createdAt: savedJob.createdAt.toISOString(),
      },
      result,
      usage: {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "分析失败，请稍后重试。";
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

function makeTitle(text: string) {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 28 ? `${compact.slice(0, 28)}...` : compact;
}
