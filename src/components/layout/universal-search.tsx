"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2, X, ArrowRight } from "lucide-react";
import {
  universalSearchAction,
  type UniversalSearchResult,
} from "@/app/actions/search";
import { formatPaiseToINR } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

const KIND_LABELS: Record<UniversalSearchResult["kind"], string> = {
  transaction: "Transaction",
  long_term: "Long-Term",
  external: "Others",
  account: "Account",
  subscription: "Subscription",
  order: "Order",
  ticket: "Train Ticket",
};

export function UniversalSearch({
  onNavigate,
}: {
  onNavigate?: (href: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<UniversalSearchResult[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setQuery("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      const res = await universalSearchAction(trimmed);
      if (!cancelled) {
        setResults(res.results);
        setLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function handleSelect(href: string) {
    setOpen(false);
    onNavigate?.(href);
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Universal search"
        className="inline-flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Search...</span>
        <kbd className="hidden rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] font-medium text-slate-400 md:inline-block dark:border-slate-700 dark:bg-slate-800">
          ⌘K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex animate-fade-in items-start justify-center bg-slate-950/50 p-4 pt-16 backdrop-blur-xs sm:pt-24"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg origin-top animate-spring-pop overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search transactions, accounts, long-term, orders, tickets..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
              {loading && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close search"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {query.trim().length < 2 ? (
                <p className="px-3 py-6 text-center text-xs text-slate-500">
                  Type at least 2 characters to search across your authorized
                  DuoLedger records.
                </p>
              ) : results.length === 0 && !loading ? (
                <p className="px-3 py-6 text-center text-xs text-slate-500">
                  No matching records found for &ldquo;{query.trim()}&rdquo;.
                </p>
              ) : (
                <ul className="space-y-1">
                  {results.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.href)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-900"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="secondary"
                              className="shrink-0 px-1.5 py-0 text-[10px]"
                            >
                              {KIND_LABELS[item.kind]}
                            </Badge>
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {item.subtitle}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {typeof item.amountPaise === "number" && (
                            <span className="text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                              {formatPaiseToINR(item.amountPaise)}
                            </span>
                          )}
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
