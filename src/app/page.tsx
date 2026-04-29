import WorkspaceClient from "@/components/workspace-client";
import { getCurrentUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard";
import { PUBLIC_PROVIDERS } from "@/lib/providers";

export default async function Home() {
  const user = await getCurrentUser();

  return (
    <WorkspaceClient
      providers={PUBLIC_PROVIDERS}
      initialUser={
        user
          ? {
              ...user,
              createdAt: user.createdAt.toISOString(),
            }
          : null
      }
      initialDashboard={user ? await getDashboardData(user.id) : null}
    />
  );
}
