"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Loader2,
  Copy,
  Check,
  UserPlus,
  Trash2,
  ShieldAlert,
  LogOut,
  Lock,
  Fingerprint,
} from "lucide-react";
import {
  isPlatformBiometricAvailable,
  getBiometricConfig,
  enrollBiometricLock,
  disableBiometricLock,
} from "@/lib/security/biometric-lock";
import {
  updateProfileSchema,
  invitePartnerSchema,
} from "@/lib/validators/workspace";
import {
  updateProfileAndPreferencesAction,
  invitePartnerAction,
  revokeInviteAction,
  clearWorkspaceFinancialDataAction,
} from "@/app/actions/workspace";
import { signOutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { formatDateTimeIST } from "@/lib/format";
import type { Database, UpiEntry } from "@/types/database";
import type { z } from "zod";

type InviteFormValues = z.infer<typeof invitePartnerSchema>;

interface SettingsClientProps {
  workspaceId: string;
  workspaceName: string;
  isOwner: boolean;
  profile: Database["public"]["Tables"]["profiles"]["Row"];
  privatePreferences:
    | Database["public"]["Tables"]["user_private_preferences"]["Row"]
    | null;
  partner: Database["public"]["Tables"]["profiles"]["Row"] | null;
  pendingInvitations: Database["public"]["Tables"]["workspace_invitations"]["Row"][];
  appUrl: string;
}

export function SettingsClient({
  workspaceId,
  workspaceName,
  isOwner,
  profile,
  privatePreferences,
  partner,
  pendingInvitations,
  appUrl,
}: SettingsClientProps) {
  const [profileMsg, setProfileMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [inviteMsg, setInviteMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [clearConfirmText, setClearConfirmText] = useState("");
  const [clearingData, setClearingData] = useState(false);
  const [clearMsg, setClearMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [bioSupported, setBioSupported] = useState<boolean>(false);
  const [bioEnabled, setBioEnabled] = useState<boolean>(false);
  const [bioBusy, setBioBusy] = useState<boolean>(false);
  const [bioMsg, setBioMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);

  useEffect(() => {
    isPlatformBiometricAvailable().then(setBioSupported);
    setBioEnabled(Boolean(getBiometricConfig(profile.id)));
  }, [profile.id]);

  const initialUpis: UpiEntry[] =
    Array.isArray(profile.upi_ids) && profile.upi_ids.length > 0
      ? profile.upi_ids
      : profile.upi_id
        ? [
            {
              id: "default-1",
              label: "Primary UPI",
              upi_id: profile.upi_id,
              is_default: true,
            },
          ]
        : [];

  const [upiList, setUpiList] = useState<UpiEntry[]>(initialUpis);
  const [newUpiLabel, setNewUpiLabel] = useState("");
  const [newUpiValue, setNewUpiValue] = useState("");
  const [upiErr, setUpiErr] = useState<string | null>(null);

  const profileForm = useForm<z.input<typeof updateProfileSchema>>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      fullName: profile.full_name,
      displayName: profile.display_name,
      upiId: profile.upi_id ?? "",
      upiIds: initialUpis,
      defaultVisibility: profile.default_visibility,
      hidePrivateBalancesOnShared:
        privatePreferences?.hide_private_balances_on_shared ?? true,
      requireReauthForExports:
        privatePreferences?.require_reauth_for_exports ?? true,
      budgetAlertThresholdPct:
        privatePreferences?.budget_alert_threshold_pct ?? 80,
    },
  });

  const inviteForm = useForm<InviteFormValues>({
    resolver: zodResolver(invitePartnerSchema),
    defaultValues: {
      workspaceId,
      email: "",
    },
  });

  function handleAddUpi() {
    setUpiErr(null);
    const label = newUpiLabel.trim() || "UPI";
    const upi = newUpiValue.trim();
    if (!/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9.\-_]{2,}$/.test(upi)) {
      setUpiErr("Enter a valid UPI ID (e.g. 9876543210@ybl or name@okaxis)");
      return;
    }
    const next: UpiEntry[] = [
      ...upiList,
      {
        id: crypto.randomUUID(),
        label,
        upi_id: upi,
        is_default: upiList.length === 0,
      },
    ];
    setUpiList(next);
    profileForm.setValue("upiIds", next);
    setNewUpiLabel("");
    setNewUpiValue("");
  }

  function handleSetDefaultUpi(id: string) {
    const next = upiList.map((u) => ({ ...u, is_default: u.id === id }));
    setUpiList(next);
    profileForm.setValue("upiIds", next);
  }

  function handleRemoveUpi(id: string) {
    const filtered = upiList.filter((u) => u.id !== id);
    if (filtered.length > 0 && !filtered.some((u) => u.is_default)) {
      filtered[0] = { ...filtered[0], is_default: true };
    }
    setUpiList(filtered);
    profileForm.setValue("upiIds", filtered);
  }

  async function onSaveProfile(values: z.input<typeof updateProfileSchema>) {
    setProfileMsg(null);
    const res = await updateProfileAndPreferencesAction({
      ...values,
      upiIds: upiList,
    });
    if (res.ok) {
      setProfileMsg({
        type: "success",
        text: res.message ?? "Saved.",
      });
    } else {
      setProfileMsg({ type: "destructive", text: res.error });
    }
  }

  async function onInvitePartner(values: InviteFormValues) {
    setInviteMsg(null);
    const res = await invitePartnerAction(values);
    if (res.ok) {
      setInviteMsg({
        type: "success",
        text: res.message ?? "Invitation created.",
      });
      inviteForm.reset({ workspaceId, email: "" });
    } else {
      setInviteMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    await revokeInviteAction(id);
    setRevokingId(null);
  }

  async function handleCopyLink(token: string, id: string) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : appUrl;
    const url = `${origin}/onboarding?token=${encodeURIComponent(token)}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleEnableBiometric() {
    setBioMsg(null);
    setBioBusy(true);
    const res = await enrollBiometricLock({
      userId: profile.id,
      userEmail: profile.email,
      displayName: profile.display_name,
    });
    setBioBusy(false);
    if (res.ok) {
      window.sessionStorage.setItem(`duoledger_bio_unlocked_${profile.id}`, "1");
      setBioEnabled(true);
      setBioMsg({
        type: "success",
        text: "Biometric lock enabled on this device.",
      });
    } else {
      setBioMsg({ type: "destructive", text: res.error });
    }
  }

  function handleDisableBiometric() {
    disableBiometricLock(profile.id);
    setBioEnabled(false);
    setBioMsg({
      type: "success",
      text: "Biometric lock disabled on this device.",
    });
  }

  async function handleClearAllData() {
    if (clearConfirmText.trim() !== "CLEAR ALL") {
      setClearMsg({
        type: "destructive",
        text: 'Type "CLEAR ALL" to confirm.',
      });
      return;
    }
    if (
      !window.confirm(
        "Permanently delete ALL accounts, transactions, shared splits, loans, budgets, subscriptions, orders, tickets, and imports in this workspace?"
      )
    ) {
      return;
    }
    setClearMsg(null);
    setClearingData(true);
    const res = await clearWorkspaceFinancialDataAction(workspaceId);
    setClearingData(false);
    if (res.ok) {
      setClearConfirmText("");
      setClearMsg({ type: "success", text: res.message ?? "All data cleared." });
    } else {
      setClearMsg({ type: "destructive", text: res.error });
    }
  }

  return (
    <div className="space-y-6">
      {/* Profile & Private Preferences */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Profile &amp; Private Defaults</CardTitle>
              <CardDescription>
                Privacy preferences below are stored in{" "}
                <code>user_private_preferences</code> and are never visible to your partner.
              </CardDescription>
            </div>
            <Badge variant="private" className="gap-1">
              <Lock className="h-3 w-3" />
              Private
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={profileForm.handleSubmit(onSaveProfile)}
            className="space-y-4"
          >
            {profileMsg && (
              <Alert variant={profileMsg.type}>{profileMsg.text}</Alert>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fullName">Full name</Label>
                <Input id="fullName" {...profileForm.register("fullName")} />
                {profileForm.formState.errors.fullName && (
                  <p className="text-xs text-rose-600">
                    {profileForm.formState.errors.fullName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="displayName">Display name</Label>
                <Input
                  id="displayName"
                  {...profileForm.register("displayName")}
                />
                {profileForm.formState.errors.displayName && (
                  <p className="text-xs text-rose-600">
                    {profileForm.formState.errors.displayName.message}
                  </p>
                )}
              </div>
            </div>

            {/* Multiple UPI IDs Manager */}
            <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
              <div>
                <Label>Your UPI IDs (shared with partner for settlements)</Label>
                <p className="text-xs text-slate-500">
                  Add multiple UPI IDs (PhonePe, GPay, BHIM, Paytm, etc.) so your partner can pay you via any app or QR code.
                </p>
              </div>

              {upiList.length > 0 && (
                <ul className="space-y-1.5">
                  {upiList.map((u) => (
                    <li
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {u.label}
                        </span>
                        <code className="text-slate-600 dark:text-slate-300">
                          {u.upi_id}
                        </code>
                        {u.is_default && <Badge variant="shared">Default</Badge>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!u.is_default && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleSetDefaultUpi(u.id)}
                          >
                            Set default
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-rose-600"
                          onClick={() => handleRemoveUpi(u.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="App / Label (e.g. PhonePe, GPay)"
                  value={newUpiLabel}
                  onChange={(e) => setNewUpiLabel(e.target.value)}
                />
                <Input
                  placeholder="UPI ID (e.g. name@ybl)"
                  value={newUpiValue}
                  onChange={(e) => setNewUpiValue(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddUpi}
                  className="shrink-0"
                >
                  Add UPI
                </Button>
              </div>
              {upiErr && <p className="text-xs text-rose-600">{upiErr}</p>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="defaultVisibility">
                  Default visibility for new records
                </Label>
                <select
                  id="defaultVisibility"
                  {...profileForm.register("defaultVisibility")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="private">Private (Owner only)</option>
                  <option value="shared_summary">
                    Shared Summary (Amounts/Categories)
                  </option>
                  <option value="fully_shared">
                    Fully Shared (Full workspace visibility)
                  </option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="budgetAlertThresholdPct">
                  Private budget alert threshold (%)
                </Label>
                <Input
                  id="budgetAlertThresholdPct"
                  type="number"
                  min={1}
                  max={100}
                  {...profileForm.register("budgetAlertThresholdPct", {
                    valueAsNumber: true,
                  })}
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  {...profileForm.register("hidePrivateBalancesOnShared")}
                />
                Hide my private account balances on the shared dashboard
              </label>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  {...profileForm.register("requireReauthForExports")}
                />
                Require confirmation before exporting sensitive financial data
              </label>
            </div>

            <Button
              type="submit"
              disabled={profileForm.formState.isSubmitting}
            >
              {profileForm.formState.isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Save profile &amp; privacy settings
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Two-User Workspace Membership */}
      <Card id="partner-invite">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Two-User Workspace ({workspaceName})</CardTitle>
              <CardDescription>
                DuoLedger workspaces strictly support 2 participants.
              </CardDescription>
            </div>
            <Badge variant={partner ? "shared" : "warning"}>
              {partner ? "2 / 2 Members" : "1 / 2 Members"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500">You</p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {profile.display_name}
              </p>
              <p className="text-xs text-slate-500">{profile.email}</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500">Partner</p>
              {partner ? (
                <>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {partner.display_name}
                  </p>
                  <p className="text-xs text-slate-500">{partner.email}</p>
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  No partner connected yet. Send an invite below.
                </p>
              )}
            </div>
          </div>

          {!partner && (
            <form
              onSubmit={inviteForm.handleSubmit(onInvitePartner)}
              className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800"
            >
              {inviteMsg && (
                <Alert variant={inviteMsg.type}>{inviteMsg.text}</Alert>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="email"
                  placeholder="partner@example.com"
                  {...inviteForm.register("email")}
                />
                <Button
                  type="submit"
                  disabled={inviteForm.formState.isSubmitting}
                  className="shrink-0"
                >
                  {inviteForm.formState.isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  Create invite link
                </Button>
              </div>
              {inviteForm.formState.errors.email && (
                <p className="text-xs text-rose-600">
                  {inviteForm.formState.errors.email.message}
                </p>
              )}
            </form>
          )}

          {pendingInvitations.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Pending Invitations
              </p>
              {pendingInvitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm sm:flex-row sm:items-center dark:border-slate-800"
                >
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {inv.invited_email}
                    </p>
                    <p className="text-xs text-slate-500">
                      Expires {formatDateTimeIST(inv.expires_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyLink(inv.token, inv.id)}
                    >
                      {copiedId === inv.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === inv.id ? "Copied" : "Copy link"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={revokingId === inv.id}
                      onClick={() => handleRevoke(inv.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      Revoke
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Session & Security Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            Biometric App Lock (Face ID / Touch ID / Fingerprint)
          </CardTitle>
          <CardDescription>
            Lock DuoLedger on this device when opened or after 5 minutes of inactivity. Works on both phone and laptop over HTTPS or localhost.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {bioMsg && <Alert variant={bioMsg.type}>{bioMsg.text}</Alert>}
          {!bioSupported ? (
            <p className="text-xs text-slate-500">
              Platform biometrics are unavailable on this browser or non-HTTPS origin.
            </p>
          ) : bioEnabled ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="shared">Enabled on this device</Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  window.dispatchEvent(new Event("duoledger:lock-now"))
                }
              >
                <Lock className="h-3.5 w-3.5" />
                Lock Now
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleDisableBiometric}
              >
                Disable
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={bioBusy}
              onClick={handleEnableBiometric}
            >
              {bioBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              Enable Biometric Lock
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            Security &amp; Session Management
          </CardTitle>
          <CardDescription>
            Manage active sessions across your devices.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <form action={signOutAction.bind(null, "local")}>
              <Button variant="outline" size="sm" type="submit">
                <LogOut className="h-4 w-4" />
                Sign out this device
              </Button>
            </form>
            <form action={signOutAction.bind(null, "global")}>
              <Button variant="destructive" size="sm" type="submit">
                <LogOut className="h-4 w-4" />
                Sign out from all devices
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {/* Temporary Universal Clear Data (Owner Only) */}
      {isOwner && (
        <Card className="border-rose-200 dark:border-rose-900/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
              <Trash2 className="h-4 w-4" />
              Temporary Reset — Clear All Financial Data
            </CardTitle>
            <CardDescription>
              Clears all accounts, transactions, shared splits, loans, budgets, subscriptions, orders, train tickets, and imports in this workspace. User logins and workspace membership are preserved.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {clearMsg && <Alert variant={clearMsg.type}>{clearMsg.text}</Alert>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                placeholder='Type "CLEAR ALL" to confirm'
                value={clearConfirmText}
                onChange={(e) => setClearConfirmText(e.target.value)}
              />
              <Button
                type="button"
                variant="destructive"
                disabled={clearingData || clearConfirmText.trim() !== "CLEAR ALL"}
                onClick={handleClearAllData}
                className="shrink-0"
              >
                {clearingData && <Loader2 className="h-4 w-4 animate-spin" />}
                Clear All Data
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
