"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  createWorkspaceSchema,
  invitePartnerSchema,
  acceptInviteSchema,
  updateProfileSchema,
} from "@/lib/validators/workspace";
import type { ActionResult } from "@/app/actions/auth";

export async function createWorkspaceAction(
  values: unknown
): Promise<ActionResult<{ workspaceId: string }>> {
  const parsed = createWorkspaceSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid workspace name",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { data: workspaceId, error } = await supabase.rpc(
    "create_workspace_with_owner",
    { p_name: parsed.data.name }
  );

  if (error || !workspaceId) {
    return {
      ok: false,
      error: error?.message ?? "Failed to create workspace.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function invitePartnerAction(
  values: unknown
): Promise<ActionResult<{ token: string; inviteUrl: string }>> {
  const parsed = invitePartnerSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid invitation details",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Authentication required." };
  }

  if (user.email?.toLowerCase() === parsed.data.email.toLowerCase()) {
    return {
      ok: false,
      error: "You cannot invite your own email address.",
    };
  }

  // Verify member count < 2 before creating an invitation
  const { count, error: countError } = await supabase
    .from("workspace_members")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", parsed.data.workspaceId);

  if (countError) {
    return { ok: false, error: countError.message };
  }

  if ((count ?? 0) >= 2) {
    return {
      ok: false,
      error: "This workspace already has 2 members (maximum allowed).",
    };
  }

  const { data: invite, error } = await supabase
    .from("workspace_invitations")
    .insert({
      workspace_id: parsed.data.workspaceId,
      invited_by: user.id,
      invited_email: parsed.data.email.toLowerCase(),
    })
    .select("token")
    .single();

  if (error || !invite) {
    return {
      ok: false,
      error: error?.message ?? "Could not create invitation.",
    };
  }

  await supabase.from("audit_logs").insert({
    workspace_id: parsed.data.workspaceId,
    actor_id: user.id,
    action: "workspace.invitation_created",
    entity_type: "workspace_invitation",
    visibility: "shared_summary",
    metadata: { invited_email: parsed.data.email.toLowerCase() },
  });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const inviteUrl = `${appUrl}/onboarding?token=${encodeURIComponent(invite.token)}`;

  revalidatePath("/settings");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Invitation created for ${parsed.data.email}. Share the invite link with your partner.`,
    data: { token: invite.token, inviteUrl },
  };
}

export async function acceptInviteAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = acceptInviteSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid invitation token",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Authentication required." };
  }

  const { error } = await supabase.rpc("accept_workspace_invitation", {
    p_token: parsed.data.token,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function revokeInviteAction(
  invitationId: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Authentication required." };
  }

  const { error } = await supabase
    .from("workspace_invitations")
    .update({ status: "revoked" })
    .eq("id", invitationId)
    .eq("status", "pending");

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/settings");
  return { ok: true, message: "Invitation revoked." };
}

export async function updateProfileAndPreferencesAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = updateProfileSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid settings values",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Authentication required." };
  }

  const defaultUpi =
    parsed.data.upiIds.find((u) => u.is_default)?.upi_id ||
    parsed.data.upiIds[0]?.upi_id ||
    parsed.data.upiId;

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      display_name: parsed.data.displayName,
      upi_id: defaultUpi,
      upi_ids: parsed.data.upiIds,
      default_visibility: parsed.data.defaultVisibility,
    })
    .eq("id", user.id);

  if (profileError) {
    return { ok: false, error: profileError.message };
  }

  const { error: prefsError } = await supabase
    .from("user_private_preferences")
    .upsert({
      user_id: user.id,
      hide_private_balances_on_shared: parsed.data.hidePrivateBalancesOnShared,
      require_reauth_for_exports: parsed.data.requireReauthForExports,
      budget_alert_threshold_pct: parsed.data.budgetAlertThresholdPct,
    });

  if (prefsError) {
    return { ok: false, error: prefsError.message };
  }

  await supabase.from("audit_logs").insert({
    actor_id: user.id,
    action: "profile.updated",
    entity_type: "profile",
    entity_id: user.id,
    visibility: "private",
    metadata: { default_visibility: parsed.data.defaultVisibility },
  });

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { ok: true, message: "Profile and privacy settings saved." };
}

export type ClearableSection =
  | "all"
  | "transactions"
  | "shared_ledger"
  | "long_term_payments"
  | "accounts"
  | "budgets"
  | "recurring"
  | "orders"
  | "train_tickets"
  | "imports";

export async function clearWorkspaceSectionAction(
  workspaceId: string,
  section: ClearableSection
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("clear_workspace_section", {
    p_workspace_id: workspaceId,
    p_section: section,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return {
    ok: true,
    message:
      section === "all"
        ? "Everything in this workspace has been cleared. Logins and workspace membership were preserved."
        : `Cleared "${section.replace(/_/g, " ")}" data in this workspace.`,
  };
}

export async function clearWorkspaceFinancialDataAction(
  workspaceId: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("clear_workspace_financial_data", {
    p_workspace_id: workspaceId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return {
    ok: true,
    message:
      "All financial records in this workspace have been cleared. Accounts, profiles, and workspace membership were preserved.",
  };
}
