import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function requireCurrentUser() {
  const user = await getCurrentUser();

  if (!user) {
    return { user: null, response: jsonError("请先登录。", 401) };
  }

  return { user, response: null };
}
