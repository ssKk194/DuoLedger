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

/**
 * Fast request-scoped auth + workspace context loader.
 * Uses local JWT getClaims() (0ms network) + minimal parallel PostgREST queries.
 */
const loadWorkspaceContext = cache(async (): Promise<WorkspaceContext | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims?.sub) {
    return null;
  }

  const userId = claims.sub;
  const userEmail = typeof claims.email === "string" ? claims.email : "";

  const [{ data: profile }, { data: privatePreferences }, { data: memberships }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase
        .from("user_private_preferences")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("workspace_members")
        .select("*, workspaces(*)")
        .eq("user_id", userId)
        .limit(1),
    ]);

  const rawMembership = memberships?.[0] as
    | (WorkspaceMember & { workspaces: Workspace | null })
    | undefined;

  const membership: WorkspaceMember | null = rawMembership
    ? {
        id: rawMembership.id,
        workspace_id: rawMembership.workspace_id,
        user_id: rawMembership.user_id,
        role: rawMembership.role,
        joined_at: rawMembership.joined_at,
      }
    : null;

  const workspace: Workspace | null = rawMembership?.workspaces ?? null;

  let partner: Profile | null = null;
  let partnerMembership: WorkspaceMember | null = null;

  if (membership) {
    const { data: rawPartner } = await supabase
      .from("workspace_members")
      .select("*, profiles(*)")
      .eq("workspace_id", membership.workspace_id)
      .neq("user_id", userId)
      .maybeSingle();

    const typedPartner = rawPartner as
      | (WorkspaceMember & { profiles: Profile | null })
      | null;

    if (typedPartner) {
      partnerMembership = {
        id: typedPartner.id,
        workspace_id: typedPartner.workspace_id,
        user_id: typedPartner.user_id,
        role: typedPartner.role,
        joined_at: typedPartner.joined_at,
      };
      partner = typedPartner.profiles ?? null;
    }
  }

  const fallbackProfile: Profile = profile ?? {
    id: userId,
    email: userEmail,
    full_name: "",
    display_name: userEmail.split("@")[0] || "User",
    avatar_url: null,
    preferred_currency: "INR",
    timezone: "Asia/Kolkata",
    default_visibility: "private",
    upi_id: "",
    upi_ids: [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return {
    user: {
      id: userId,
      email: userEmail || fallbackProfile.email,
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

/**
 * Ultra-fast 1-query context for Server Actions that only need userId + workspaceId.
 */
export async function getFastActionContext(): Promise<{
  userId: string;
  workspaceId: string;
}> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) {
    redirect("/login");
  }

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (!membership?.workspace_id) {
    redirect("/onboarding");
  }

  return { userId, workspaceId: membership.workspace_id };
}
