import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { OnboardingClient } from "@/components/workspace/onboarding-client";
import { AuthShell } from "@/components/auth/auth-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const token = params.token;
    const nextUrl = token
      ? `/onboarding?token=${encodeURIComponent(token)}`
      : "/onboarding";

    return (
      <AuthShell
        title="Join DuoLedger Workspace"
        subtitle="Sign in or create your account to accept this workspace invitation"
      >
        <Card>
          <CardHeader>
            <CardTitle>Account Required</CardTitle>
            <CardDescription>
              {token
                ? "Your invitation token is ready. Sign in with your existing account or create a new account using the invited email address."
                : "Sign in or create an account to set up or join a two-person DuoLedger workspace."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Link
              href={token ? `/signup?token=${encodeURIComponent(token)}` : "/signup"}
            >
              <Button className="w-full">Create an account</Button>
            </Link>
            <Link href={`/login?next=${encodeURIComponent(nextUrl)}`}>
              <Button variant="outline" className="w-full">
                Sign in with existing account
              </Button>
            </Link>
          </CardContent>
        </Card>
      </AuthShell>
    );
  }

  const ctx = await getAuthenticatedContext({ requireWorkspace: false });

  if (ctx.workspace) {
    redirect("/dashboard");
  }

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
