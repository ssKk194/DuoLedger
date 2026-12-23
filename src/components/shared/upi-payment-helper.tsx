"use client";

import { useState, useEffect } from "react";
import QRCode from "qrcode";
import { Copy, Check, QrCode, ExternalLink } from "lucide-react";
import { formatPaiseToINR } from "@/lib/format";
import { Button } from "@/components/ui/button";
import type { UpiEntry } from "@/types/database";

export function UpiPaymentHelper({
  recipientName,
  upiList,
  amountPaise,
  note,
  preferredAccountId,
  onUpiLaunch,
}: {
  recipientName: string;
  upiList: UpiEntry[];
  amountPaise: number;
  note: string;
  preferredAccountId?: string | null;
  onUpiLaunch?: () => void;
}) {
  const defaultEntry =
    (preferredAccountId
      ? upiList.find((u) => u.account_id === preferredAccountId)
      : undefined) ??
    upiList.find((u) => u.is_default) ??
    upiList[0] ??
    null;

  const [selectedId, setSelectedId] = useState<string>(defaultEntry?.id ?? "");
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    if (!preferredAccountId) return;
    const match = upiList.find((u) => u.account_id === preferredAccountId);
    if (match) {
      setSelectedId(match.id);
    }
  }, [preferredAccountId, upiList]);

  useEffect(() => {
    setIsAndroid(/android/i.test(navigator.userAgent));
  }, []);

  const activeUpi =
    upiList.find((u) => u.id === selectedId) ?? defaultEntry;

  const amountStr = (amountPaise / 100).toFixed(2);
  const txRef = `DL${amountPaise}`;
  const queryParams = activeUpi
    ? `pa=${encodeURIComponent(activeUpi.upi_id)}&pn=${encodeURIComponent(recipientName)}&am=${amountStr}&cu=INR&tn=${encodeURIComponent(note)}&tr=${txRef}`
    : "";

  const upiUri = activeUpi ? `upi://pay?${queryParams}` : "";

  function getAppHref(scheme: string, androidPkg: string): string {
    if (!queryParams) return "#";
    if (isAndroid) {
      return `intent://pay?${queryParams}#Intent;scheme=upi;package=${androidPkg};end`;
    }
    return `${scheme}${queryParams}`;
  }

  useEffect(() => {
    if (!showQr || !upiUri) return;
    let active = true;
    QRCode.toDataURL(upiUri, { width: 220, margin: 2 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [showQr, upiUri]);

  if (!activeUpi || amountPaise <= 0) return null;

  async function handleCopy() {
    if (!activeUpi) return;
    await navigator.clipboard.writeText(activeUpi.upi_id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Pay {formatPaiseToINR(amountPaise)} to {recipientName}
          </span>
          <span className="ml-1.5 text-slate-500">
            ({activeUpi.label}
            {activeUpi.account_label ? ` · ${activeUpi.account_label}` : ""}:{" "}
            <code>{activeUpi.upi_id}</code>)
          </span>
        </div>

        {upiList.length > 1 && (
          <select
            value={activeUpi.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-800 dark:bg-slate-950"
          >
            {upiList.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
                {u.account_label ? ` · ${u.account_label}` : ""} ({u.upi_id})
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5" onClick={() => onUpiLaunch?.()}>
        <a href={upiUri}>
          <Button type="button" size="sm">
            <ExternalLink className="h-3.5 w-3.5" />
            Any UPI App
          </Button>
        </a>
        <a href={getAppHref("phonepe://pay?", "com.phonepe.app")}>
          <Button type="button" size="sm" variant="outline">
            PhonePe
          </Button>
        </a>
        <a href={getAppHref("tez://upi/pay?", "com.google.android.apps.nbu.paisa.user")}>
          <Button type="button" size="sm" variant="outline">
            GPay
          </Button>
        </a>
        <a href={getAppHref("paytmmp://pay?", "net.one97.paytm")}>
          <Button type="button" size="sm" variant="outline">
            Paytm
          </Button>
        </a>
        <a href={getAppHref("bhim://upi/pay?", "in.org.npci.upiapp")}>
          <Button type="button" size="sm" variant="outline">
            BHIM
          </Button>
        </a>
        <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied ? "Copied ID" : "Copy UPI ID"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setShowQr((p) => !p)}
        >
          <QrCode className="h-3.5 w-3.5" />
          {showQr ? "Hide QR" : "Show QR"}
        </Button>
      </div>

      {showQr && qrDataUrl && (
        <div className="flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`UPI QR for ${activeUpi.upi_id}`}
            className="h-44 w-44 rounded-md"
          />
          <p className="text-[11px] text-slate-500">
            Scan with PhonePe / GPay / BHIM / Paytm · {formatPaiseToINR(amountPaise)}
          </p>
        </div>
      )}
    </div>
  );
}
