"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Wifi, WifiOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function RealtimeSyncStatus() {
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

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      // Debounce and wrap in startTransition so remote updates never block UI clicks
      timer = setTimeout(() => {
        startTransition(() => {
          router.refresh();
        });
      }, 1500);
    };

    const channel = supabase
      .channel("duoledger-realtime-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transactions" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loans" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "accounts" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "workspace_members" },
        scheduleRefresh
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setSynced(true);
        }
      });

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      supabase.removeChannel(channel);
    };
  }, [router]);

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
