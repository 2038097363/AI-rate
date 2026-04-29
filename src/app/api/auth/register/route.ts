import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  hashPassword,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/http";

const registerSchema = z.object({
  email: z.string().email("邮箱格式不正确。").max(120),
  name: z.string().trim().max(40).optional(),
  password: z.string().min(8, "密码至少需要 8 位。").max(120),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);

  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "注册信息不完整。");
  }

  const email = parsed.data.email.toLowerCase().trim();

  try {
    const user = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name?.trim() || null,
        passwordHash: await hashPassword(parsed.data.password),
      },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
      },
    });

    const token = await createSessionToken(user.id);
    const response = NextResponse.json({
      user: {
        ...user,
        createdAt: user.createdAt.toISOString(),
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    return response;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return jsonError("这个邮箱已经注册过。", 409);
    }

    return jsonError("注册失败，请稍后重试。", 500);
  }
}
