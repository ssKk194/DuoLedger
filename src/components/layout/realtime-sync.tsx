"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Wifi, WifiOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const REALTIME_TABLES = [
  "transactions",
  "transaction_splits",
  "loans",
  "loan_repayments",
  "accounts",
  "workspace_members",
  "external_long_term_payments",
  "external_long_term_repayments",
  "budgets",
  "recurring_payments",
  "orders",
  "train_tickets",
  "profiles",
] as const;

export function triggerLiveSync() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("duoledger:sync"));
  }
}

export function RealtimeSyncStatus({
  workspaceId = "",
}: {
  workspaceId?: string;
}) {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [synced, setSynced] = useState(false);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => {
      setOnline(true);
      startTransition(() => router.refresh());
    };
    const onOffline = () => setOnline(false);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        startTransition(() => router.refresh());
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibilityChange);

    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;
    let disposed = false;

    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        startTransition(() => {
          router.refresh();
        });
      }, 150);
    };

    const onLocalSync = () => {
      if (activeChannel) {
        void activeChannel.send({
          type: "broadcast",
          event: "ledger-updated",
          payload: { ts: Date.now() },
        });
      }
    };
    window.addEventListener("duoledger:sync", onLocalSync);

    async function initRealtime() {
      // Ensure WebSocket carries the authenticated user's JWT so RLS allows postgres_changes
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (disposed) return;

      if (session?.access_token) {
        supabase.realtime.setAuth(session.access_token);
      }

      const channelName = workspaceId
        ? `duoledger-ws-${workspaceId}`
        : "duoledger-realtime-sync";

      let channel = supabase.channel(channelName, {
        config: { broadcast: { self: false } },
      });

      channel = channel.on(
        "broadcast",
        { event: "ledger-updated" },
        scheduleRefresh
      );

      for (const table of REALTIME_TABLES) {
        channel = channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          scheduleRefresh
        );
      }

      activeChannel = channel;
      channel.subscribe((status) => {
        if (disposed) return;
        if (status === "SUBSCRIBED") {
          setSynced(true);
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
          setSynced(false);
        }
      });
    }

    void initRealtime();

    const { data: authSub } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.access_token) {
          supabase.realtime.setAuth(session.access_token);
        }
      }
    );

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("duoledger:sync", onLocalSync);
      authSub.subscription.unsubscribe();
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [router, workspaceId]);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium ${
        online
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
          : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
      }`}
      title={
        online
          ? synced
            ? "Connected to Supabase Realtime"
            : "Connecting..."
          : "Offline — waiting for network"
      }
    >
      {online ? (
        <Wifi className="h-3.5 w-3.5" />
      ) : (
        <WifiOff className="h-3.5 w-3.5" />
      )}
      <span className="hidden sm:inline">
        {online ? (synced ? "Live sync" : "Online") : "Offline"}
      </span>
    </span>
  );
}
