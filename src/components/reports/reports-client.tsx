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
import { Download, Search, ShieldAlert, BarChart3, FileText, FileSpreadsheet } from "lucide-react";
import { formatPaiseToINR, formatDateIST, formatDateTimeIST } from "@/lib/format";
import {
  buildAccountStatements,
  buildMySpendReport,
  formatSignedOrBlankInr,
} from "@/lib/ledger/statement-export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
type LoanRow = Database["public"]["Tables"]["loans"]["Row"];

function htmlEscape(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function csvEscape(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function ReportsClient({
  accounts = [],
  transactions,
  loans,
  mySplits = [],
  currentUserId,
  requireExportConfirm,
}: {
  accounts?: AccountRow[];
  transactions: TransactionRow[];
  loans: LoanRow[];
  mySplits?: Array<{
    transaction_id: string;
    user_id: string;
    share_amount_paise: number;
  }>;
  currentUserId: string;
  requireExportConfirm: boolean;
}) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "private_only" | "shared_only">("all");
  const [exportAccountId, setExportAccountId] = useState<string>("all");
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

  function confirmExport(message: string): boolean {
    if (!requireExportConfirm) return true;
    return window.confirm(message);
  }

  function getStatementsForExport() {
    return buildAccountStatements({
      accounts,
      transactions,
      filterAccountId: exportAccountId,
    });
  }

  function handleExportCsv(mode: "accounts" | "shared") {
    if (
      !confirmExport(
        mode === "shared"
          ? "Export shared transactions to CSV? Private records are strictly excluded."
          : "Export per-account statement(s) to CSV? Keep this file secure."
      )
    ) {
      return;
    }

    if (mode === "shared") {
      const rows = transactions.filter((t) => t.visibility !== "private");
      const header = [
        "Date & Time (IST)",
        "Type",
        "Category",
        "Description",
        "Merchant",
        "Channel",
        "Status",
        "Amount (INR)",
        "Reference",
      ].join(",");
      const lines = rows.map((t) =>
        [
          csvEscape(formatDateTimeIST(t.occurred_at)),
          csvEscape(t.transaction_type.replace(/_/g, " ")),
          csvEscape(t.category),
          csvEscape(t.description),
          csvEscape(t.merchant_or_source),
          csvEscape(t.payment_channel.replace(/_/g, " ")),
          csvEscape(t.status.replace(/_/g, " ")),
          (t.amount_paise / 100).toFixed(2),
          csvEscape(t.reference_number),
        ].join(",")
      );
      downloadFile(
        [header, ...lines].join("\n"),
        `duoledger-shared-${new Date().toISOString().slice(0, 10)}.csv`,
        "text/csv;charset=utf-8;"
      );
      setExportWarning(`Exported ${rows.length} shared transaction(s) to CSV.`);
      return;
    }

    const statements = getStatementsForExport();
    const allLines: string[] = [];

    for (const stmt of statements) {
      allLines.push(
        `Account: ${csvEscape(stmt.accountLabel)} (${csvEscape(stmt.bankName)}),Opening Balance (INR),${(stmt.openingBalancePaise / 100).toFixed(2)},Closing Balance (INR),${(stmt.closingBalancePaise / 100).toFixed(2)}`
      );
      allLines.push(
        [
          "Date & Time (IST)",
          "Type",
          "Category",
          "Description",
          "Merchant",
          "Channel",
          "Debit (INR)",
          "Credit (INR)",
          "Balance After Payment (INR)",
          "Reference",
        ].join(",")
      );
      for (const line of stmt.lines) {
        allLines.push(
          [
            csvEscape(line.dateTimeIST),
            csvEscape(line.type),
            csvEscape(line.category),
            csvEscape(line.description),
            csvEscape(line.merchant),
            csvEscape(line.channel),
            formatSignedOrBlankInr(line.debitPaise),
            formatSignedOrBlankInr(line.creditPaise),
            (line.balanceAfterPaise / 100).toFixed(2),
            csvEscape(line.reference),
          ].join(",")
        );
      }
      allLines.push("");
    }

    const totalCount = statements.reduce((s, st) => s + st.lines.length, 0);
    downloadFile(
      allLines.join("\n"),
      `duoledger-accounts-statement-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8;"
    );
    setExportWarning(
      `Exported ${totalCount} transaction(s) across ${statements.length} account(s) to CSV.`
    );
  }

  function handleExportExcel() {
    if (
      !confirmExport(
        "Export per-account statement(s) to Excel (.xls)? Keep this file secure."
      )
    ) {
      return;
    }

    const statements = getStatementsForExport();
    const sectionsHtml = statements
      .map((stmt) => {
        const rowsHtml = stmt.lines
          .map(
            (l) => `<tr>
              <td>${htmlEscape(l.dateTimeIST)}</td>
              <td>${htmlEscape(l.type)}</td>
              <td>${htmlEscape(l.category)}</td>
              <td>${htmlEscape(l.description)}</td>
              <td>${htmlEscape(l.merchant)}</td>
              <td>${htmlEscape(l.channel)}</td>
              <td style="text-align:right;color:#b91c1c;">${formatSignedOrBlankInr(l.debitPaise)}</td>
              <td style="text-align:right;color:#047857;">${formatSignedOrBlankInr(l.creditPaise)}</td>
              <td style="text-align:right;font-weight:bold;">${(l.balanceAfterPaise / 100).toFixed(2)}</td>
              <td>${htmlEscape(l.reference)}</td>
            </tr>`
          )
          .join("");

        return `
          <h3>${htmlEscape(stmt.accountLabel)} (${htmlEscape(stmt.bankName)})</h3>
          <p>Opening Balance: ₹${(stmt.openingBalancePaise / 100).toFixed(2)} | Closing Balance: ₹${(stmt.closingBalancePaise / 100).toFixed(2)}</p>
          <table border="1" cellspacing="0" cellpadding="4">
            <thead>
              <tr style="background:#f1f5f9;font-weight:bold;">
                <th>Date &amp; Time (IST)</th>
                <th>Type</th>
                <th>Category</th>
                <th>Description</th>
                <th>Merchant</th>
                <th>Channel</th>
                <th>Debit (INR)</th>
                <th>Credit (INR)</th>
                <th>Balance After Payment (INR)</th>
                <th>Reference</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || `<tr><td colspan="10">No transactions</td></tr>`}</tbody>
          </table>
          <br/>
        `;
      })
      .join("");

    const workbookHtml = `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body>${sectionsHtml}</body></html>`;
    downloadFile(
      workbookHtml,
      `duoledger-accounts-${new Date().toISOString().slice(0, 10)}.xls`,
      "application/vnd.ms-excel;charset=utf-8;"
    );
    setExportWarning(
      `Exported ${statements.length} separate account sheet(s) to Excel (.xls).`
    );
  }

  function handleExportPdf() {
    if (
      !confirmExport(
        "Generate printable PDF report (My Spend Summary + Per-Account Statements)?"
      )
    ) {
      return;
    }

    const spendReport = buildMySpendReport({
      transactions,
      mySplits,
      currentUserId,
      filterAccountId: exportAccountId,
    });

    const categoryRowsHtml = spendReport.categories
      .map(
        (cat) => `<tr>
          <td style="font-weight:600;">${htmlEscape(cat.category)}</td>
          <td style="text-align:right;">${formatPaiseToINR(cat.personalPaise)}</td>
          <td style="text-align:right;">${formatPaiseToINR(cat.sharedSharePaise)}</td>
          <td style="text-align:right;font-weight:700;">${formatPaiseToINR(cat.totalPaise)}</td>
          <td style="text-align:right;color:#475569;">${cat.percentage.toFixed(1)}%</td>
        </tr>`
      )
      .join("");

    const categoryItemsHtml = spendReport.categories
      .map((cat) => {
        const itemsHtml = cat.items
          .map(
            (item) => `<tr>
              <td style="white-space:nowrap;color:#475569;">${htmlEscape(item.dateTimeIST)}</td>
              <td>
                <strong>${htmlEscape(item.description)}</strong>
                ${item.merchant ? `<span style="color:#64748b;"> · ${htmlEscape(item.merchant)}</span>` : ""}
                ${
                  item.isShared
                    ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:10px;">Shared part (of ${formatPaiseToINR(item.fullAmountPaise)})</span>`
                    : `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:#f1f5f9;color:#334155;font-size:10px;">Personal</span>`
                }
              </td>
              <td style="text-align:right;font-weight:600;">${formatPaiseToINR(item.mySharePaise)}</td>
            </tr>`
          )
          .join("");

        return `
          <div style="margin-top:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px;">
              <span style="font-weight:700;font-size:12px;">${htmlEscape(cat.category)} (${cat.items.length})</span>
              <span style="font-weight:700;font-size:12px;">${formatPaiseToINR(cat.totalPaise)} (${cat.percentage.toFixed(1)}%)</span>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:4px;">
              <tbody>${itemsHtml}</tbody>
            </table>
          </div>
        `;
      })
      .join("");

    const spendReportHtml = `
      <section>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:14px;">
          <div>
            <h1 style="margin:0;font-size:20px;">My Spend &amp; Category Report</h1>
            <p style="margin:2px 0 0;color:#475569;font-size:12px;">Only your personal expenses + your exact share of approved shared expenses · Generated ${htmlEscape(formatDateTimeIST(new Date().toISOString()))}</p>
          </div>
          <div style="text-align:right;font-size:11px;color:#475569;">
            ${spendReport.transactionCount} spend item(s)
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;">
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;background:#f8fafc;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:600;">Total My Spend</div>
            <div style="font-size:16px;font-weight:700;margin-top:2px;">${formatPaiseToINR(spendReport.totalMySpendPaise)}</div>
          </div>
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;background:#ffffff;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:600;">Personal Spend</div>
            <div style="font-size:16px;font-weight:700;margin-top:2px;">${formatPaiseToINR(spendReport.personalSpendPaise)}</div>
          </div>
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;background:#fffbeb;">
            <div style="font-size:10px;text-transform:uppercase;color:#92400e;font-weight:600;">My Part from Shared</div>
            <div style="font-size:16px;font-weight:700;margin-top:2px;color:#92400e;">${formatPaiseToINR(spendReport.mySharedSharePaise)}</div>
          </div>
        </div>

        <h3 style="margin:0 0 6px;font-size:13px;">Spend by Category (Auto-Categorized)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px;">
          <thead>
            <tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;text-align:left;">
              <th style="padding:6px;">Category</th>
              <th style="padding:6px;text-align:right;">Personal</th>
              <th style="padding:6px;text-align:right;">My Shared Part</th>
              <th style="padding:6px;text-align:right;">Total My Spend</th>
              <th style="padding:6px;text-align:right;">Share %</th>
            </tr>
          </thead>
          <tbody>
            ${categoryRowsHtml || `<tr><td colspan="5" style="padding:10px;text-align:center;color:#64748b;">No approved spend recorded</td></tr>`}
          </tbody>
        </table>

        ${
          spendReport.categories.length > 0
            ? `<h3 style="margin:0 0 4px;font-size:13px;">Where Which Spend (Itemized by Category)</h3>${categoryItemsHtml}`
            : ""
        }
      </section>
    `;

    const statements = getStatementsForExport();
    const statementsHtml = statements
      .map((stmt) => {
        const rowsHtml = stmt.lines
          .map(
            (l) => `<tr>
              <td>${htmlEscape(l.dateTimeIST)}</td>
              <td>${htmlEscape(l.description)}<br/><span style="color:#64748b;font-size:10px;">${htmlEscape(l.category)} · ${htmlEscape(l.type)} · ${htmlEscape(l.channel)}</span></td>
              <td style="text-align:right;color:#b91c1c;">${l.debitPaise > 0 ? formatPaiseToINR(l.debitPaise) : "—"}</td>
              <td style="text-align:right;color:#047857;">${l.creditPaise > 0 ? formatPaiseToINR(l.creditPaise) : "—"}</td>
              <td style="text-align:right;font-weight:600;">${formatPaiseToINR(l.balanceAfterPaise)}</td>
            </tr>`
          )
          .join("");

        return `
          <section style="page-break-before: always;">
            <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:12px;">
              <div>
                <h2 style="margin:0;font-size:18px;">${htmlEscape(stmt.accountLabel)}</h2>
                <p style="margin:2px 0 0;color:#475569;font-size:12px;">${htmlEscape(stmt.bankName)} · Generated ${htmlEscape(formatDateTimeIST(new Date().toISOString()))}</p>
              </div>
              <div style="text-align:right;font-size:12px;">
                <div>Opening: <strong>${formatPaiseToINR(stmt.openingBalancePaise)}</strong></div>
                <div>Closing: <strong>${formatPaiseToINR(stmt.closingBalancePaise)}</strong></div>
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:11px;">
              <thead>
                <tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;text-align:left;">
                  <th style="padding:6px;">Date &amp; Time (IST)</th>
                  <th style="padding:6px;">Details</th>
                  <th style="padding:6px;text-align:right;">Debit</th>
                  <th style="padding:6px;text-align:right;">Credit</th>
                  <th style="padding:6px;text-align:right;">Balance After Payment</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || `<tr><td colspan="5" style="padding:12px;text-align:center;color:#64748b;">No transactions recorded</td></tr>`}
              </tbody>
            </table>
          </section>
        `;
      })
      .join("");

    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) {
      setExportWarning("Please allow pop-ups to open the PDF print dialog.");
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>DuoLedger Spend Report & Statements</title><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px;color:#0f172a;} td{padding:6px;border-bottom:1px solid #e2e8f0;vertical-align:top;}</style></head><body>${spendReportHtml}${statementsHtml}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
    setExportWarning(
      `Prepared PDF report (My Spend summary + ${statements.length} account statement(s)). Choose "Save as PDF" in the print dialog.`
    );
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
            Account Statements, Exports &amp; Backups
          </CardTitle>
          <CardDescription>
            Export separate statements per account with proper IST date &amp; time and running balance after every payment. Shared exports strictly exclude private records.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {accounts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Account to export:
              </span>
              <select
                aria-label="Account to export"
                value={exportAccountId}
                onChange={(e) => setExportAccountId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <option value="all">
                  All My Accounts (Separated by Account)
                </option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nickname || a.account_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <Button variant="outline" onClick={() => handleExportCsv("accounts")}>
              <Download className="h-4 w-4" />
              Export CSV (Per Account)
            </Button>
            <Button variant="outline" onClick={handleExportExcel}>
              <FileSpreadsheet className="h-4 w-4" />
              Export Excel (.xls)
            </Button>
            <Button variant="outline" onClick={handleExportPdf}>
              <FileText className="h-4 w-4" />
              Export PDF Statement
            </Button>
            <Button variant="outline" onClick={() => handleExportCsv("shared")}>
              <Download className="h-4 w-4" />
              Shared Ledger CSV
            </Button>
            <Button onClick={handleExportBackupJson}>
              <Download className="h-4 w-4" />
              JSON Backup
            </Button>
          </div>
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
