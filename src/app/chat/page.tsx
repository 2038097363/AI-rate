import { redirect } from "next/navigation";
import ChatClient from "@/components/chat-client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PUBLIC_PROVIDERS } from "@/lib/providers";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/");
  }

  const [apiKeys, threads] = await Promise.all([
    prisma.userApiKey.findMany({
      where: { userId: user.id },
      select: {
        provider: true,
        keyHint: true,
      },
    }),
    prisma.chatThread.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      take: 20,
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
          take: 40,
        },
      },
    }),
  ]);

  return (
    <ChatClient
      providers={PUBLIC_PROVIDERS}
      apiKeys={apiKeys}
      initialThreads={threads.map((thread) => ({
        id: thread.id,
        title: thread.title,
        provider: thread.provider,
        model: thread.model,
        updatedAt: thread.updatedAt.toISOString(),
        messages: thread.messages.map((message) => ({
          id: message.id,
          role: message.role as "user" | "assistant",
          content: message.content,
          promptTokens: message.promptTokens,
          completionTokens: message.completionTokens,
          totalTokens: message.totalTokens,
          createdAt: message.createdAt.toISOString(),
        })),
      }))}
      user={{
        id: user.id,
        email: user.email,
        name: user.name,
      }}
    />
  );
}
