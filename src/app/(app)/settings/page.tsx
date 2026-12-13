import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { SettingsClient } from "@/components/settings/settings-client";

export default async function SettingsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: pendingInvitations }, { data: accounts }] = await Promise.all([
    supabase
      .from("workspace_invitations")
      .select("*")
      .eq("workspace_id", ctx.workspace!.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase
      .from("accounts")
      .select("id, account_name, nickname, bank_name, status")
      .eq("owner_id", ctx.user.id)
      .eq("status", "active")
      .order("created_at", { ascending: true }),
  ]);

  return (
    <SettingsClient
      workspaceId={ctx.workspace!.id}
      workspaceName={ctx.workspace!.name}
      isOwner={ctx.membership?.role === "owner"}
      profile={ctx.profile}
      privatePreferences={ctx.privatePreferences}
      partner={ctx.partner}
      pendingInvitations={pendingInvitations ?? []}
      accounts={accounts ?? []}
      appUrl={process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}
    />
  );
}
