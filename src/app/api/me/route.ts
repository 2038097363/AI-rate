import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard";
import { PUBLIC_PROVIDERS } from "@/lib/providers";

export async function GET() {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({
      user: null,
      providers: PUBLIC_PROVIDERS,
      dashboard: null,
    });
  }

  return NextResponse.json({
    user: {
      ...user,
      createdAt: user.createdAt.toISOString(),
    },
    providers: PUBLIC_PROVIDERS,
    dashboard: await getDashboardData(user.id),
  });
}
