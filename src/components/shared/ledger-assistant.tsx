"use client";

import { useState } from "react";
import { Sparkles, Send, HelpCircle, ChevronDown } from "lucide-react";
import {
  answerLedgerQuestion,
  type AssistantAnswer,
  type AssistantTx,
} from "@/lib/ledger/assistant";
import { formatPaiseToINR } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LedgerAssistant({
  currentUserId,
  currentUserName,
  partnerId,
  partnerName,
  transactions,
  ownAccounts,
  partnerAccounts,
  externalQuestion,
}: {
  currentUserId: string;
  currentUserName: string;
  partnerId: string;
  partnerName: string;
  transactions: AssistantTx[];
  ownAccounts: Array<{ id: string; label: string }>;
  partnerAccounts: Array<{ id: string; label: string }>;
  externalQuestion?: { text: string; key: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [askedText, setAskedText] = useState<string | null>(null);
  const [lastExternalKey, setLastExternalKey] = useState<number>(0);

  // Sync if user clicked a 1-tap "? Explain" button on an account pill
  if (externalQuestion && externalQuestion.key !== lastExternalKey) {
    setLastExternalKey(externalQuestion.key);
    setOpen(true);
    setInput(externalQuestion.text);
    setAskedText(externalQuestion.text);
  }

  const answer: AssistantAnswer | null = askedText
    ? answerLedgerQuestion({
        question: askedText,
        currentUserId,
        currentUserName,
        partnerId,
        partnerName,
        transactions,
        ownAccounts,
        partnerAccounts,
      })
    : null;

  function ask(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setOpen(true);
    setInput(trimmed);
    setAskedText(trimmed);
  }

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-950">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-900/50"
      >
        <span className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <Sparkles className="h-4 w-4 text-[#ffa98a] lg:text-[#D9A870]" />
          Ask Ledger Assistant — Explain why you owe or receive any amount
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-100 p-4 dark:border-slate-800">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask e.g. "How do I owe 67?" or "Why 214.83?" or "SBI"'
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" className="shrink-0">
              <Send className="h-3.5 w-3.5" />
              Ask
            </Button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {[
              "How much do I owe?",
              `Why net balance with ${partnerName}?`,
              "Any pending approvals?",
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => ask(q)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                <HelpCircle className="h-3 w-3 text-slate-400" />
                {q}
              </button>
            ))}
          </div>

          {answer && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {answer.headline}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {answer.summary}
              </p>

              {answer.items.length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {answer.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {item.date} · {item.detail}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-semibold tabular-nums ${
                          item.sign === "-"
                            ? "text-emerald-600"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {item.sign}
                        {formatPaiseToINR(item.amountPaise)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
