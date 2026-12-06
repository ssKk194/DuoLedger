import { ShieldCheck, Terminal } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { isSupabaseConfigured } from "@/lib/env";
import { redirect } from "next/navigation";

export default function SetupPage() {
  if (isSupabaseConfigured()) {
    redirect("/login");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="w-full max-w-xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">DuoLedger</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Supabase Backend Configuration Required
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Connect Your Supabase Project</CardTitle>
            <CardDescription>
              DuoLedger requires a live Supabase project for authentication, PostgreSQL persistence, and Row Level Security.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-700 dark:text-slate-300">
            <Alert variant="warning">
              Environment variables <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> are not configured yet.
            </Alert>

            <div className="space-y-2">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                1. Create <code>.env.local</code> from <code>.env.example</code>
              </p>
              <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-900">
{`cp .env.example .env.local`}
              </pre>
            </div>

            <div className="space-y-2">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                2. Apply the Phase 1 SQL Migration
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Run the migration file in{" "}
                <code>supabase/migrations/20261206000001_phase1_foundation.sql</code>{" "}
                using the Supabase SQL Editor or Supabase CLI:
              </p>
              <pre className="flex items-center gap-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-900">
                <Terminal className="h-4 w-4 shrink-0 text-slate-500" />
                <span>supabase db push</span>
              </pre>
            </div>

            <div className="space-y-1">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                3. Restart the Next.js server
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Once <code>.env.local</code> is saved and the migration is applied, restart <code>npm run dev</code> and refresh this page.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
