import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { OnboardingClient } from "@/components/workspace/onboarding-client";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const ctx = await getAuthenticatedContext({ requireWorkspace: false });

  if (ctx.workspace) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const supabase = await createClient();

  const { data: matchingInvites } = await supabase
    .from("workspace_invitations")
    .select("id, token, invited_email, expires_at")
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString());

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 dark:bg-slate-950">
      <OnboardingClient
        userEmail={ctx.user.email}
        displayName={ctx.profile.display_name || ctx.user.email}
        initialToken={params.token}
        matchingInvites={matchingInvites ?? []}
      />
    </main>
  );
}
