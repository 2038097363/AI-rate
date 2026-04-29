import { ApiProvider } from "@prisma/client";
import { z } from "zod";
import { encryptSecret, makeKeyHint } from "@/lib/encryption";
import { jsonError, requireCurrentUser } from "@/lib/http";
import { prisma } from "@/lib/db";
import { isApiProvider } from "@/lib/providers";

const apiKeySchema = z.object({
  provider: z.string().refine(isApiProvider, "不支持的模型厂商。"),
  apiKey: z.string().trim().min(8, "API Key 看起来太短。").max(4000),
});

export async function PUT(request: Request) {
  const { user, response } = await requireCurrentUser();

  if (!user) {
    return response;
  }

  const body = await request.json().catch(() => null);
  const parsed = apiKeySchema.safeParse(body);

  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "API Key 信息不完整。");
  }

  const provider = parsed.data.provider as ApiProvider;
  const encryptedKey = encryptSecret(parsed.data.apiKey);
  const keyHint = makeKeyHint(parsed.data.apiKey);

  const saved = await prisma.userApiKey.upsert({
    where: {
      userId_provider: {
        userId: user.id,
        provider,
      },
    },
    update: {
      encryptedKey,
      keyHint,
    },
    create: {
      userId: user.id,
      provider,
      encryptedKey,
      keyHint,
    },
    select: {
      provider: true,
      keyHint: true,
      updatedAt: true,
    },
  });

  return Response.json({
    apiKey: {
      ...saved,
      updatedAt: saved.updatedAt.toISOString(),
    },
  });
}

export async function DELETE(request: Request) {
  const { user, response } = await requireCurrentUser();

  if (!user) {
    return response;
  }

  const { searchParams } = new URL(request.url);
  const provider = searchParams.get("provider");

  if (!provider || !isApiProvider(provider)) {
    return jsonError("请选择要删除的厂商。");
  }

  await prisma.userApiKey.deleteMany({
    where: {
      userId: user.id,
      provider,
    },
  });

  return Response.json({ ok: true });
}
