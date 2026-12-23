"use client";

import { useState } from "react";
import { Bot, X, Send, Loader2, Sparkles } from "lucide-react";
import {
  askFriendAssistantAction,
  type FriendReply,
} from "@/app/actions/assistant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface ChatTurn {
  id: string;
  question: string;
  reply: FriendReply;
}

const QUICK_PROMPTS = [
  "How much do I owe?",
  "My account balances",
  "This month spending",
  "Any due dates or pending?",
];

export function FloatingAgent() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<ChatTurn[]>([]);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || loading) return;
    setLoading(true);
    setInput("");
    try {
      const reply = await askFriendAssistantAction(q);
      setHistory((prev) => [
        ...prev.slice(-4),
        { id: `${Date.now()}`, question: q, reply },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed right-4 bottom-24 z-40 lg:right-6 lg:bottom-6">
      {/* Animated Friend Popup */}
      <div
        className={cn(
          "mb-3 w-[calc(100vw-2rem)] max-w-sm origin-bottom-right overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-2xl backdrop-blur-xl transition-all duration-300 ease-out dark:border-slate-800 dark:bg-slate-950/95",
          open
            ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
            : "pointer-events-none translate-y-4 scale-90 opacity-0"
        )}
        aria-hidden={!open}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-4 py-3 text-white dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#ffa98a] text-slate-950 lg:bg-[#D9A870]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold">DuoLedger Friend</p>
              <p className="text-[10.5px] text-slate-300">
                Ask anything — short, clear answers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close assistant"
            className="rounded-lg p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Conversation Area */}
        <div className="max-h-80 space-y-3 overflow-y-auto p-3.5 text-xs">
          {history.length === 0 ? (
            <div className="space-y-2.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="font-medium text-slate-800 dark:text-slate-200">
                Hey! Ask me like a friend — for example:
              </p>
              <p className="text-[11px] text-slate-500">
                &ldquo;How do I have to pay 67?&rdquo;, &ldquo;Why 214.83?&rdquo;,
                &ldquo;How much in SBI?&rdquo;, or &ldquo;This month spending&rdquo;.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => ask(qp)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#D9A870] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            history.map((turn) => (
              <div key={turn.id} className="space-y-2">
                <div className="flex justify-end">
                  <span className="max-w-[85%] rounded-2xl rounded-br-xs bg-slate-900 px-3 py-1.5 text-white dark:bg-slate-800">
                    {turn.question}
                  </span>
                </div>
                <div className="space-y-1.5 rounded-2xl rounded-bl-xs border border-slate-200/80 bg-slate-50/90 p-3 dark:border-slate-800 dark:bg-slate-900/80">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {turn.reply.greeting}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    {turn.reply.explanation}
                  </p>
                  {turn.reply.highlights.length > 0 && (
                    <ul className="space-y-1 pt-1">
                      {turn.reply.highlights.map((h) => (
                        <li
                          key={h.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-slate-950"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {h.label}
                            </p>
                            <p className="truncate text-[10.5px] text-slate-500">
                              {h.sub}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {h.amount}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2 text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Checking your exact numbers...</span>
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="flex items-center gap-2 border-t border-slate-100 p-2.5 dark:border-slate-800"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask e.g. how i pay 67..."
            className="h-8 text-xs"
          />
          <Button type="submit" size="sm" disabled={loading} className="h-8 px-2.5">
            <Send className="h-3.5 w-3.5" />
          </Button>
        </form>
      </div>

      {/* Dedicated Floating Agent Icon */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="Open DuoLedger Friend Assistant"
          className={cn(
            "group flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-[#ffa98a] text-slate-950 shadow-[0_10px_30px_rgba(15,23,42,0.28)] transition-all duration-300 hover:scale-105 active:scale-95 lg:bg-[#D9A870]",
            open && "rotate-12 scale-95"
          )}
        >
          {open ? (
            <X className="h-5 w-5" />
          ) : (
            <Bot className="h-5 w-5 transition-transform group-hover:scale-110" />
          )}
        </button>
      </div>
    </div>
  );
}
