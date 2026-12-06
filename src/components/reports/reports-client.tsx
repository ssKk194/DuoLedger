"use client";

import { useState, useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { Download, Search, ShieldAlert, BarChart3 } from "lucide-react";
import { formatPaiseToINR, formatDateIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";

type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
type LoanRow = Database["public"]["Tables"]["loans"]["Row"];

function csvEscape(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function ReportsClient({
  transactions,
  loans,
  currentUserId,
  requireExportConfirm,
}: {
  transactions: TransactionRow[];
  loans: LoanRow[];
  currentUserId: string;
  requireExportConfirm: boolean;
}) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "private_only" | "shared_only">("all");
  const [exportWarning, setExportWarning] = useState<string | null>(null);

  const scopedTxs = useMemo(() => {
    return transactions.filter((t) => {
      if (scope === "private_only" && t.created_by !== currentUserId) return false;
      if (scope === "shared_only" && t.visibility === "private") return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.merchant_or_source.toLowerCase().includes(q) ||
          t.reference_number.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, scope, search, currentUserId]);

  const categoryChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of scopedTxs) {
      if (t.status !== "approved") continue;
      if (t.transaction_type === "expense" || t.transaction_type === "shared_expense") {
        map.set(t.category, (map.get(t.category) ?? 0) + t.amount_paise);
      }
    }
    return Array.from(map.entries())
      .map(([category, paise]) => ({
        category,
        amountInr: Number((paise / 100).toFixed(2)),
      }))
      .sort((a, b) => b.amountInr - a.amountInr)
      .slice(0, 8);
  }, [scopedTxs]);

  function downloadFile(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportCsv(mode: "individual" | "shared") {
    if (requireExportConfirm) {
      const ok = window.confirm(
        mode === "shared"
          ? "Export shared transactions to CSV? Private records are strictly excluded."
          : "Export your authorized transactions to CSV? Keep this file secure."
      );
      if (!ok) return;
    }

    const rows = transactions.filter((t) =>
      mode === "shared" ? t.visibility !== "private" : t.created_by === currentUserId
    );

    const header = [
      "Date",
      "Type",
      "Category",
      "Description",
      "Merchant",
      "Channel",
      "Visibility",
      "Status",
      "Amount_INR",
      "Reference",
    ].join(",");

    const lines = rows.map((t) =>
      [
        csvEscape(t.occurred_at),
        csvEscape(t.transaction_type),
        csvEscape(t.category),
        csvEscape(t.description),
        csvEscape(t.merchant_or_source),
        csvEscape(t.payment_channel),
        csvEscape(t.visibility),
        csvEscape(t.status),
        (t.amount_paise / 100).toFixed(2),
        csvEscape(t.reference_number),
      ].join(",")
    );

    downloadFile(
      [header, ...lines].join("\n"),
      `duoledger-${mode}-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8;"
    );
    setExportWarning(`Exported ${rows.length} ${mode} transaction(s) to CSV.`);
  }

  function handleExportBackupJson() {
    if (requireExportConfirm) {
      const ok = window.confirm(
        "Download a complete JSON backup of your authorized transactions and loans? Store this file securely."
      );
      if (!ok) return;
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      currency: "INR",
      timezone: "Asia/Kolkata",
      transactions,
      loans,
    };

    downloadFile(
      JSON.stringify(payload, null, 2),
      `duoledger-backup-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json"
    );
    setExportWarning("Full authorized JSON backup downloaded.");
  }

  return (
    <div className="space-y-6">
      {exportWarning && <Alert variant="success">{exportWarning}</Alert>}

      {/* Exports & Backups */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Privacy-Scoped Exports &amp; Backups
          </CardTitle>
          <CardDescription>
            Shared exports strictly exclude private records. Individual exports include only records you are authorized to view.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => handleExportCsv("individual")}>
            <Download className="h-4 w-4" />
            Export Individual CSV
          </Button>
          <Button variant="outline" onClick={() => handleExportCsv("shared")}>
            <Download className="h-4 w-4" />
            Export Shared Ledger CSV
          </Button>
          <Button onClick={handleExportBackupJson}>
            <Download className="h-4 w-4" />
            Download JSON Backup
          </Button>
        </CardContent>
      </Card>

      {/* Category Breakdown Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Spending by Category (INR)
          </CardTitle>
          <CardDescription>
            Based on approved expenses within your selected scope.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {categoryChartData.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No approved expense data available for charting yet.
            </p>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="amountInr" name="Amount (₹)" fill="#0f172a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Global Search & Filter */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle>Search Authorized Records ({scopedTxs.length})</CardTitle>
            <CardDescription>
              Private records belonging to your partner never appear in search results.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as typeof scope)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
            >
              <option value="all">All authorized</option>
              <option value="private_only">My records only</option>
              <option value="shared_only">Shared records only</option>
            </select>
            <div className="relative w-full sm:w-64">
              <Search className="absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
              <Input
                className="pl-8"
                placeholder="Search description, category, ref..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {scopedTxs.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No matching records found.
            </p>
          ) : (
            <div className="space-y-2">
              {scopedTxs.slice(0, 30).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm dark:border-slate-800"
                >
                  <div>
                    <p className="font-medium">{t.description}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateIST(t.occurred_at)} · {t.category} · {t.transaction_type}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">{t.visibility.replace("_", " ")}</Badge>
                    <span className="font-semibold tabular-nums">
                      {formatPaiseToINR(t.amount_paise)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
