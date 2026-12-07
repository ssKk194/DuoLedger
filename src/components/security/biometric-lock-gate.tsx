"use client";

import { useEffect, useState, useCallback } from "react";
import { Fingerprint, Lock, LogOut, ShieldCheck } from "lucide-react";
import {
  getBiometricConfig,
  verifyBiometricUnlock,
} from "@/lib/security/biometric-lock";
import { signOutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

const SESSION_UNLOCK_PREFIX = "duoledger_bio_unlocked_";
const INACTIVITY_MS = 5 * 60 * 1000; // 5 minutes

export function BiometricLockGate({
  userId,
  userDisplayName,
}: {
  userId: string;
  userDisplayName: string;
}) {
  const [locked, setLocked] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lockNow = useCallback(() => {
    if (!getBiometricConfig(userId)) return;
    window.sessionStorage.removeItem(`${SESSION_UNLOCK_PREFIX}${userId}`);
    setError(null);
    setLocked(true);
  }, [userId]);

  useEffect(() => {
    const config = getBiometricConfig(userId);
    if (!config) return;

    const alreadyUnlocked =
      window.sessionStorage.getItem(`${SESSION_UNLOCK_PREFIX}${userId}`) === "1";
    if (!alreadyUnlocked) {
      setLocked(true);
    }

    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    const resetTimer = () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      if (!getBiometricConfig(userId)) return;
      inactivityTimer = setTimeout(() => {
        lockNow();
      }, INACTIVITY_MS);
    };

    resetTimer();
    const events = ["pointerdown", "keydown", "touchstart", "scroll"];
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }
    window.addEventListener("duoledger:lock-now", lockNow);

    return () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
      window.removeEventListener("duoledger:lock-now", lockNow);
    };
  }, [userId, lockNow]);

  async function handleUnlock() {
    setError(null);
    setVerifying(true);
    const res = await verifyBiometricUnlock(userId);
    setVerifying(false);
    if (res.ok) {
      window.sessionStorage.setItem(`${SESSION_UNLOCK_PREFIX}${userId}`, "1");
      setLocked(false);
    } else {
      setError(res.error);
    }
  }

  if (!locked) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Biometric App Lock"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-2xl"
    >
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-white/20 bg-white/95 p-6 text-center shadow-2xl dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
          <ShieldCheck className="h-7 w-7" />
        </div>

        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            DuoLedger Locked
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verify with Fingerprint, Face ID, Touch ID, or Windows Hello to continue as{" "}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {userDisplayName}
            </span>
          </p>
        </div>

        {error && <Alert variant="destructive">{error}</Alert>}

        <div className="space-y-2.5">
          <Button
            type="button"
            className="w-full"
            size="lg"
            disabled={verifying}
            onClick={handleUnlock}
          >
            {verifying ? (
              <Lock className="h-4 w-4 animate-pulse" />
            ) : (
              <Fingerprint className="h-5 w-5" />
            )}
            {verifying ? "Verifying..." : "Unlock with Biometrics"}
          </Button>

          <form action={signOutAction.bind(null, "local")}>
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="w-full text-slate-500"
            >
              <LogOut className="h-4 w-4" />
              Sign out &amp; use password
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
