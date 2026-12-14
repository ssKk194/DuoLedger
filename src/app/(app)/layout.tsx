import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { AppShell } from "@/components/layout/app-shell";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });

  return (
    <AppShell
      workspaceId={ctx.workspace?.id ?? ""}
      workspaceName={ctx.workspace?.name ?? "DuoLedger"}
      userDisplayName={ctx.profile.display_name || ctx.user.email}
      userEmail={ctx.user.email}
      partnerDisplayName={ctx.partner?.display_name ?? null}
    >
      {children}
    </AppShell>
  );
}
