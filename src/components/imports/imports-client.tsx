"use client";

import { useState } from "react";
import { FileSpreadsheet, Check, X, AlertTriangle, Loader2 } from "lucide-react";
import {
  importCsvStatementAction,
  importPdfStatementAction,
  resolveImportItemAction,
} from "@/app/actions/imports";
import { formatPaiseToINR, formatDateIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type ImportRow = Database["public"]["Tables"]["statement_imports"]["Row"];
type ReviewItemRow = Database["public"]["Tables"]["import_review_items"]["Row"];

export function ImportsClient({
  accounts,
  imports,
  reviewItems,
}: {
  accounts: AccountRow[];
  imports: ImportRow[];
  reviewItems: ReviewItemRow[];
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [sourceType, setSourceType] = useState<
    "bank_csv" | "phonepe" | "bhim" | "samsung_pay" | "whatsapp_pay" | "debit_card" | "other"
  >("bank_csv");
  const [openingInr, setOpeningInr] = useState("");
  const [closingInr, setClosingInr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "success" | "destructive"; text: string } | null>(null);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setMsg({
        type: "destructive",
        text: "Select a CSV or PDF statement file to import.",
      });
      return;
    }
    setMsg(null);
    setLoading(true);

    let res;
    if (
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf")
    ) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("accountId", accountId);
      if (openingInr) fd.append("openingBalanceInr", openingInr);
      if (closingInr) fd.append("closingBalanceInr", closingInr);
      res = await importPdfStatementAction(fd);
    } else {
      const csvText = await file.text();
      res = await importCsvStatementAction({
        accountId,
        sourceType,
        fileName: file.name,
        csvText,
        openingBalanceInr: openingInr || undefined,
        closingBalanceInr: closingInr || undefined,
      });
    }

    setLoading(false);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Imported." });
      setFile(null);
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleResolve(id: string, decision: "confirm" | "ignore") {
    setBusyItemId(id);
    const res = await resolveImportItemAction(id, decision);
    if (res.ok) setMsg({ type: "success", text: res.message ?? "Updated." });
    else setMsg({ type: "destructive", text: res.error });
    setBusyItemId(null);
  }

  const pendingItems = reviewItems.filter(
    (i) => i.status === "pending_review" || i.status === "duplicate_skipped"
  );

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4" />
            Import Statement into Review Queue
          </CardTitle>
          <CardDescription>
            Imported statements are private to you and never enter your confirmed ledger until you review and approve each row.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleImport} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Target Account</Label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nickname || a.account_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label>Source Format</Label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as typeof sourceType)}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="bank_csv">Bank CSV Statement</option>
                  <option value="debit_card">Debit Card Statement (CSV)</option>
                  <option value="phonepe">PhonePe History (CSV)</option>
                  <option value="bhim">BHIM History (CSV)</option>
                  <option value="samsung_pay">Samsung Pay History (CSV)</option>
                  <option value="whatsapp_pay">WhatsApp Pay History (CSV)</option>
                  <option value="other">Other CSV</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label>CSV or PDF File</Label>
                <Input
                  type="file"
                  accept=".csv,text/csv,.pdf,application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Statement Opening Balance (₹, optional)</Label>
                <Input
                  placeholder="e.g. 12000.00"
                  value={openingInr}
                  onChange={(e) => setOpeningInr(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Statement Closing Balance (₹, optional)</Label>
                <Input
                  placeholder="e.g. 9500.00"
                  value={closingInr}
                  onChange={(e) => setClosingInr(e.target.value)}
                />
              </div>
            </div>

            <Button type="submit" disabled={loading || accounts.length === 0}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Parse &amp; Queue for Review
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Review Queue */}
      <Card>
        <CardHeader>
          <CardTitle>Reconciliation Review Queue ({pendingItems.length})</CardTitle>
          <CardDescription>
            Confirm valid entries or ignore duplicates/noise.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {pendingItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Review queue is empty.
            </p>
          ) : (
            pendingItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm sm:flex-row sm:items-center dark:border-slate-800"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.description}</span>
                    {item.duplicate_of_tx_id && (
                      <Badge variant="warning" className="gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Possible duplicate
                      </Badge>
                    )}
                    {item.is_ocr_unverified && (
                      <Badge variant="secondary">OCR Unverified</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {formatDateIST(item.occurred_at)} · {item.transaction_type} ·{" "}
                    {item.payment_channel}
                    {item.reference_number ? ` · Ref: ${item.reference_number}` : ""}
                    {item.duplicate_reason ? ` · ${item.duplicate_reason}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(item.amount_paise)}
                  </span>
                  <Button
                    size="sm"
                    disabled={busyItemId === item.id}
                    onClick={() => handleResolve(item.id, "confirm")}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyItemId === item.id}
                    onClick={() => handleResolve(item.id, "ignore")}
                  >
                    <X className="h-3.5 w-3.5" />
                    Ignore
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Past Import Batches */}
      {imports.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Statement Imports</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {imports.map((imp) => (
              <div
                key={imp.id}
                className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-900"
              >
                <span>
                  <strong>{imp.file_name}</strong> ({imp.source_type}) — {imp.total_rows} rows,{" "}
                  {imp.duplicate_rows} duplicates flagged
                </span>
                <span className="text-slate-500">{formatDateIST(imp.created_at)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
