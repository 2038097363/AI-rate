import { ApiProvider, UsageKind } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { TokenUsage } from "@/lib/providers";

export async function recordModelUsage({
  userId,
  provider,
  model,
  kind,
  usage,
  sourceId,
  sourceLabel,
}: {
  userId: string;
  provider: ApiProvider;
  model: string;
  kind: UsageKind;
  usage: TokenUsage;
  sourceId?: string;
  sourceLabel?: string;
}) {
  return prisma.modelUsage.create({
    data: {
      userId,
      provider,
      model,
      kind,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      sourceId,
      sourceLabel,
    },
  });
}

export function mergeTokenUsage(usages: TokenUsage[]): TokenUsage {
  return usages.reduce(
    (total, usage) => ({
      promptTokens: total.promptTokens + usage.promptTokens,
      completionTokens: total.completionTokens + usage.completionTokens,
      totalTokens: total.totalTokens + usage.totalTokens,
    }),
    {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
  );
}
