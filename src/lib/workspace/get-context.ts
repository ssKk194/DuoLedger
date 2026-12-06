import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type PrivatePreferences =
  Database["public"]["Tables"]["user_private_preferences"]["Row"];
type Workspace = Database["public"]["Tables"]["workspaces"]["Row"];
type WorkspaceMember =
  Database["public"]["Tables"]["workspace_members"]["Row"];
type WorkspaceInvitation =
  Database["public"]["Tables"]["workspace_invitations"]["Row"];

export interface WorkspaceContext {
  user: {
    id: string;
    email: string;
  };
  profile: Profile;
  privatePreferences: PrivatePreferences | null;
  workspace: Workspace | null;
  membership: WorkspaceMember | null;
  partner: Profile | null;
  partnerMembership: WorkspaceMember | null;
  pendingInvitations: WorkspaceInvitation[];
}

const loadWorkspaceContext = cache(async (): Promise<WorkspaceContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const [{ data: profile }, { data: privatePreferences }, { data: memberships }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      supabase
        .from("user_private_preferences")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("workspace_members")
        .select("*")
        .eq("user_id", user.id)
        .limit(1),
    ]);

  const membership = memberships?.[0] ?? null;

  let workspace: Workspace | null = null;
  let partner: Profile | null = null;
  let partnerMembership: WorkspaceMember | null = null;

  if (membership) {
    const [{ data: ws }, { data: allMembers }] = await Promise.all([
      supabase
        .from("workspaces")
        .select("*")
        .eq("id", membership.workspace_id)
        .single(),
      supabase
        .from("workspace_members")
        .select("*")
        .eq("workspace_id", membership.workspace_id),
    ]);

    workspace = ws ?? null;

    const otherMember = (allMembers ?? []).find((m) => m.user_id !== user.id);
    if (otherMember) {
      partnerMembership = otherMember;
      const { data: partnerProfile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", otherMember.user_id)
        .maybeSingle();
      partner = partnerProfile ?? null;
    }
  }

  const fallbackProfile: Profile = profile ?? {
    id: user.id,
    email: user.email ?? "",
    full_name: "",
    display_name: user.email?.split("@")[0] ?? "User",
    avatar_url: null,
    preferred_currency: "INR",
    timezone: "Asia/Kolkata",
    default_visibility: "private",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return {
    user: {
      id: user.id,
      email: user.email ?? fallbackProfile.email,
    },
    profile: fallbackProfile,
    privatePreferences: privatePreferences ?? null,
    workspace,
    membership,
    partner,
    partnerMembership,
    pendingInvitations: [],
  };
});

export async function getAuthenticatedContext(options?: {
  requireWorkspace?: boolean;
}): Promise<WorkspaceContext> {
  const ctx = await loadWorkspaceContext();

  if (!ctx) {
    redirect("/login");
  }

  if (!ctx.membership && options?.requireWorkspace) {
    redirect("/onboarding");
  }

  return ctx;
}
