import { ApiProvider, UsageKind } from "@prisma/client";
import { z } from "zod";
import { decryptSecret } from "@/lib/encryption";
import { jsonError, requireCurrentUser } from "@/lib/http";
import { prisma } from "@/lib/db";
import {
  callModel,
  isApiProvider,
  isProviderModel,
  PROVIDERS,
  type ChatMessage as ProviderChatMessage,
} from "@/lib/providers";
import { recordModelUsage } from "@/lib/usage";

const chatSchema = z.object({
  provider: z.string().refine(isApiProvider, "不支持的模型厂商。"),
  model: z.string().trim().max(120).optional(),
  threadId: z.string().trim().optional(),
  message: z.string().trim().min(1, "请输入消息。").max(12000),
});

const SYSTEM_MESSAGE: ProviderChatMessage = {
  role: "system",
  content:
    "你是论文写作和研究助手，可以帮助用户讨论选题、论文结构、表达优化和资料整理。不要编造不存在的文献、数据或结论；不确定时要明确提醒用户核对。",
};

export async function POST(request: Request) {
  const { user, response } = await requireCurrentUser();

  if (!user) {
    return response;
  }

  const body = await request.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);

  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "聊天信息不完整。");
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
    return jsonError("请先在工作台保存这个厂商的 API Key。");
  }

  const thread = await getOrCreateThread({
    userId: user.id,
    provider,
    model,
    threadId: parsed.data.threadId,
    message: parsed.data.message,
  });

  if (!thread) {
    return jsonError("没有找到这个聊天会话。", 404);
  }

  const history = await prisma.chatMessage.findMany({
    where: {
      userId: user.id,
      threadId: thread.id,
    },
    orderBy: { createdAt: "asc" },
    take: 20,
  });

  await prisma.chatMessage.create({
    data: {
      userId: user.id,
      threadId: thread.id,
      role: "user",
      content: parsed.data.message,
    },
  });

  try {
    const messages: ProviderChatMessage[] = [
      SYSTEM_MESSAGE,
      ...history.map((item) => ({
        role: item.role === "assistant" ? "assistant" : "user",
        content: item.content,
      }) satisfies ProviderChatMessage),
      {
        role: "user",
        content: parsed.data.message,
      },
    ];
    const modelResult = await callModel({
      provider,
      apiKey: decryptSecret(apiKeyRecord.encryptedKey),
      model,
      messages,
      temperature: 0.4,
      maxTokens: 2400,
    });
    const assistantMessage = await prisma.chatMessage.create({
      data: {
        userId: user.id,
        threadId: thread.id,
        role: "assistant",
        content: modelResult.content,
        promptTokens: modelResult.usage.promptTokens,
        completionTokens: modelResult.usage.completionTokens,
        totalTokens: modelResult.usage.totalTokens,
      },
    });
    const usage = await recordModelUsage({
      userId: user.id,
      provider,
      model,
      kind: UsageKind.CHAT,
      usage: modelResult.usage,
      sourceId: thread.id,
      sourceLabel: thread.title,
    });

    return Response.json({
      thread: {
        id: thread.id,
        title: thread.title,
        provider: thread.provider,
        model: thread.model,
        updatedAt: new Date().toISOString(),
      },
      message: {
        id: assistantMessage.id,
        role: assistantMessage.role,
        content: assistantMessage.content,
        createdAt: assistantMessage.createdAt.toISOString(),
      },
      usage: {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
      },
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "聊天失败，请稍后重试。",
      502,
    );
  }
}

async function getOrCreateThread({
  userId,
  provider,
  model,
  threadId,
  message,
}: {
  userId: string;
  provider: ApiProvider;
  model: string;
  threadId?: string;
  message: string;
}) {
  if (threadId) {
    return prisma.chatThread.findFirst({
      where: {
        id: threadId,
        userId,
      },
    });
  }

  return prisma.chatThread.create({
    data: {
      userId,
      provider,
      model,
      title: makeChatTitle(message),
    },
  });
}

function makeChatTitle(message: string) {
  const compact = message.replace(/\s+/g, " ").trim();
  return compact.length > 24 ? `${compact.slice(0, 24)}...` : compact;
}
