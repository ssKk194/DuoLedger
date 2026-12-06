import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900"
          >
            <ShieldCheck className="h-5 w-5" />
          </Link>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        </div>
        {children}
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          DuoLedger · Private &amp; Shared Ledger · INR (₹) · IST
        </p>
      </div>
    </main>
  );
}
