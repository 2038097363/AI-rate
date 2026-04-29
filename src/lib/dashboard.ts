import { prisma } from "@/lib/db";

export async function getDashboardData(userId: string) {
  const [apiKeys, documents, usageLogs, usageAggregate] = await Promise.all([
    prisma.userApiKey.findMany({
      where: { userId },
      select: {
        provider: true,
        keyHint: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.document.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 20,
      include: {
        analysisJobs: {
          orderBy: { createdAt: "desc" },
          take: 3,
        },
        rewrites: {
          orderBy: { createdAt: "desc" },
          take: 2,
        },
      },
    }),
    prisma.modelUsage.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.modelUsage.aggregate({
      where: { userId },
      _sum: {
        promptTokens: true,
        completionTokens: true,
        totalTokens: true,
      },
    }),
  ]);
  const usageTotals = {
    promptTokens: usageAggregate._sum.promptTokens ?? 0,
    completionTokens: usageAggregate._sum.completionTokens ?? 0,
    totalTokens: usageAggregate._sum.totalTokens ?? 0,
  };

  return {
    apiKeys: apiKeys.map((apiKey) => ({
      provider: apiKey.provider,
      keyHint: apiKey.keyHint,
      updatedAt: apiKey.updatedAt.toISOString(),
    })),
    documents: documents.map((document) => ({
      id: document.id,
      title: document.title,
      originalText: document.originalText,
      excerpt: makeExcerpt(document.originalText),
      createdAt: document.createdAt.toISOString(),
      updatedAt: document.updatedAt.toISOString(),
      analysisJobs: document.analysisJobs.map((job) => ({
        id: job.id,
        provider: job.provider,
        model: job.model,
        kind: job.kind,
        status: job.status,
        riskScore: job.riskScore,
        resultJson: job.resultJson,
        errorMessage: job.errorMessage,
        createdAt: job.createdAt.toISOString(),
      })),
      rewrites: document.rewrites.map((rewrite) => ({
        id: rewrite.id,
        provider: rewrite.provider,
        model: rewrite.model,
        rewrittenText: rewrite.rewrittenText,
        notes: rewrite.notes,
        createdAt: rewrite.createdAt.toISOString(),
      })),
    })),
    usage: {
      totals: usageTotals,
      recent: usageLogs.map((usage) => ({
        id: usage.id,
        provider: usage.provider,
        model: usage.model,
        kind: usage.kind,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        sourceLabel: usage.sourceLabel,
        createdAt: usage.createdAt.toISOString(),
      })),
    },
  };
}

function makeExcerpt(text: string) {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 180 ? `${compact.slice(0, 180)}...` : compact;
}
