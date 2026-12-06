"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Users, PlusCircle, KeyRound, LogOut } from "lucide-react";
import {
  createWorkspaceSchema,
  acceptInviteSchema,
} from "@/lib/validators/workspace";
import {
  createWorkspaceAction,
  acceptInviteAction,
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
import type { z } from "zod";

type CreateWorkspaceForm = z.infer<typeof createWorkspaceSchema>;
type AcceptInviteForm = z.infer<typeof acceptInviteSchema>;

interface PendingInvite {
  id: string;
  token: string;
  invited_email: string;
  expires_at: string;
}

export function OnboardingClient({
  userEmail,
  displayName,
  initialToken,
  matchingInvites,
}: {
  userEmail: string;
  displayName: string;
  initialToken?: string;
  matchingInvites: PendingInvite[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const createForm = useForm<CreateWorkspaceForm>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "" },
  });

  const joinForm = useForm<AcceptInviteForm>({
    resolver: zodResolver(acceptInviteSchema),
    defaultValues: { token: initialToken ?? "" },
  });

  async function onCreateWorkspace(values: CreateWorkspaceForm) {
    setError(null);
    const res = await createWorkspaceAction(values);
    if (res && !res.ok) {
      setError(res.error);
    }
  }

  async function onAcceptToken(values: AcceptInviteForm) {
    setError(null);
    const res = await acceptInviteAction(values);
    if (res && !res.ok) {
      setError(res.error);
    }
  }

  async function handleQuickAccept(invite: PendingInvite) {
    setError(null);
    setAcceptingId(invite.id);
    const res = await acceptInviteAction({ token: invite.token });
    if (res && !res.ok) {
      setError(res.error);
      setAcceptingId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 py-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Badge variant="secondary" className="mb-2">
            Two-User Workspace Setup
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome, {displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Signed in as <span className="font-medium text-slate-700 dark:text-slate-300">{userEmail}</span>. Create a shared workspace or join your partner&apos;s workspace.
          </p>
        </div>

        <form action={signOutAction.bind(null, "local")}>
          <Button variant="outline" size="sm" type="submit">
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </form>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}

      {matchingInvites.length > 0 && (
        <Card className="border-emerald-200 dark:border-emerald-900/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              Pending Workspace Invitation
            </CardTitle>
            <CardDescription>
              You have been invited to join an existing DuoLedger workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {matchingInvites.map((invite) => (
              <div
                key={invite.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="text-sm">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    Invitation for {invite.invited_email}
                  </p>
                  <p className="text-xs text-slate-500">
                    Expires {new Date(invite.expires_at).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => handleQuickAccept(invite)}
                  disabled={acceptingId === invite.id}
                >
                  {acceptingId === invite.id && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Accept &amp; Join
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-slate-700 dark:text-slate-300" />
              Create New Workspace
            </CardTitle>
            <CardDescription>
              Start a new 2-person ledger and invite your partner afterward. Your private accounts and transactions remain isolated.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={createForm.handleSubmit(onCreateWorkspace)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="workspaceName">Workspace name</Label>
                <Input
                  id="workspaceName"
                  placeholder="e.g. Aarav & Meera Ledger"
                  {...createForm.register("name")}
                />
                {createForm.formState.errors.name && (
                  <p className="text-xs text-rose-600">
                    {createForm.formState.errors.name.message}
                  </p>
                )}
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={createForm.formState.isSubmitting}
              >
                {createForm.formState.isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Create workspace
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-slate-700 dark:text-slate-300" />
              Join with Invite Token
            </CardTitle>
            <CardDescription>
              Paste the invitation token shared by your partner to connect to their workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={joinForm.handleSubmit(onAcceptToken)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="token">Invitation token</Label>
                <Input
                  id="token"
                  placeholder="Paste invite token..."
                  {...joinForm.register("token")}
                />
                {joinForm.formState.errors.token && (
                  <p className="text-xs text-rose-600">
                    {joinForm.formState.errors.token.message}
                  </p>
                )}
              </div>
              <Button
                type="submit"
                variant="outline"
                className="w-full"
                disabled={joinForm.formState.isSubmitting}
              >
                {joinForm.formState.isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Join workspace
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
