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

export async function getAuthenticatedContext(options?: {
  requireWorkspace?: boolean;
}): Promise<WorkspaceContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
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

  if (!membership && options?.requireWorkspace) {
    redirect("/onboarding");
  }

  let workspace: Workspace | null = null;
  let partner: Profile | null = null;
  let partnerMembership: WorkspaceMember | null = null;
  let pendingInvitations: WorkspaceInvitation[] = [];

  if (membership) {
    const [{ data: ws }, { data: allMembers }, { data: invites }] =
      await Promise.all([
        supabase
          .from("workspaces")
          .select("*")
          .eq("id", membership.workspace_id)
          .single(),
        supabase
          .from("workspace_members")
          .select("*")
          .eq("workspace_id", membership.workspace_id),
        supabase
          .from("workspace_invitations")
          .select("*")
          .eq("workspace_id", membership.workspace_id)
          .eq("status", "pending")
          .order("created_at", { ascending: false }),
      ]);

    workspace = ws ?? null;
    pendingInvitations = invites ?? [];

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
    pendingInvitations,
  };
}
