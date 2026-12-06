import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { SettingsClient } from "@/components/settings/settings-client";

export default async function SettingsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { data: auditLogs } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <SettingsClient
      workspaceId={ctx.workspace!.id}
      workspaceName={ctx.workspace!.name}
      profile={ctx.profile}
      privatePreferences={ctx.privatePreferences}
      partner={ctx.partner}
      pendingInvitations={ctx.pendingInvitations}
      auditLogs={auditLogs ?? []}
      appUrl={process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}
    />
  );
}
