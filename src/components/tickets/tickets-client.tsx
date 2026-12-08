"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { TrainFront, FileUp, FileDown, Loader2, Trash2, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { createTrainTicketSchema } from "@/lib/validators/modules";
import {
  createTrainTicketAction,
  extractTrainTicketPdfAction,
  deleteTrainTicketAction,
} from "@/app/actions/modules";
import {
  formatPaiseToINR,
  formatDateIST,
  isWithinTwoDays,
  getTodayISTInput,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";
import type { z } from "zod";

type TicketRow = Database["public"]["Tables"]["train_tickets"]["Row"];
type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];

export function TicketsClient({
  tickets,
  accounts,
  currentUserId,
}: {
  tickets: TicketRow[];
  accounts: AccountRow[];
  currentUserId: string;
}) {
  const [msg, setMsg] = useState<{ type: "success" | "destructive"; text: string } | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const today = getTodayISTInput();

  const form = useForm<z.input<typeof createTrainTicketSchema>>({
    resolver: zodResolver(createTrainTicketSchema),
    defaultValues: {
      journeyGroup: "",
      pnr: "",
      trainNumber: "",
      trainName: "",
      journeyDate: today,
      fromStation: "",
      toStation: "",
      travelClass: "3A",
      passengerName: "",
      coach: "",
      berth: "",
      fareInr: "0.00",
      bookingStatus: "confirmed",
      bookingReference: "",
      bookedByLabel: "Self",
      accountId: accounts[0]?.id ?? "",
      recordTransaction: false,
      visibility: "shared_summary",
      note: "",
    },
  });

  async function handleFileSelect(file: File | null) {
    setSelectedFile(file);
    if (!file || file.type !== "application/pdf") return;

    setMsg(null);
    setExtracting(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await extractTrainTicketPdfAction(fd);
    setExtracting(false);

    if (res.ok && res.data) {
      const d = res.data;
      if (d.pnr) form.setValue("pnr", d.pnr);
      if (d.trainNumber) form.setValue("trainNumber", d.trainNumber);
      if (d.trainName) form.setValue("trainName", d.trainName);
      if (d.journeyDate) form.setValue("journeyDate", d.journeyDate);
      if (d.fromStation) form.setValue("fromStation", d.fromStation);
      if (d.toStation) form.setValue("toStation", d.toStation);
      if (d.travelClass) form.setValue("travelClass", d.travelClass);
      if (d.passengerName) form.setValue("passengerName", d.passengerName);
      if (d.coach) form.setValue("coach", d.coach);
      if (d.berth) form.setValue("berth", d.berth);
      if (d.fareInr) form.setValue("fareInr", d.fareInr);
      setMsg({ type: "success", text: res.message ?? "PDF fields extracted." });
    } else if (!res.ok) {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function onSubmit(values: z.input<typeof createTrainTicketSchema>) {
    setMsg(null);
    let attachmentPath: string | null = null;

    if (selectedFile) {
      if (selectedFile.size > 10 * 1024 * 1024) {
        setMsg({ type: "destructive", text: "Ticket PDF must be 10 MB or smaller." });
        return;
      }
      if (selectedFile.type !== "application/pdf" && !selectedFile.type.startsWith("image/")) {
        setMsg({ type: "destructive", text: "Only PDF or image ticket files are allowed." });
        return;
      }

      setUploading(true);
      const supabase = createClient();
      const ext = selectedFile.name.split(".").pop() || "pdf";
      const path = `${currentUserId}/tickets/${crypto.randomUUID()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("duoledger-attachments")
        .upload(path, selectedFile, { upsert: false });
      setUploading(false);

      if (uploadErr) {
        setMsg({ type: "destructive", text: `Upload failed: ${uploadErr.message}` });
        return;
      }
      attachmentPath = path;
    }

    const res = await createTrainTicketAction(values, attachmentPath);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Ticket saved." });
      setSelectedFile(null);
      form.reset({ ...form.getValues(), pnr: "", passengerName: "", coach: "", berth: "", note: "" });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleDownload(path: string) {
    const supabase = createClient();
    const { data, error } = await supabase.storage
      .from("duoledger-attachments")
      .createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      setMsg({ type: "destructive", text: error?.message ?? "Could not generate signed URL." });
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function handleDeleteTicket(id: string, routeLabel: string) {
    if (!window.confirm(`Delete recent train ticket "${routeLabel}"?`)) return;
    setMsg(null);
    setDeletingId(id);
    const res = await deleteTrainTicketAction(id);
    if (res.ok) setMsg({ type: "success", text: res.message ?? "Deleted." });
    else setMsg({ type: "destructive", text: res.error });
    setDeletingId(null);
  }

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrainFront className="h-4 w-4" />
            Add Train Ticket &amp; Journey Record
          </CardTitle>
          <CardDescription>
            Store per-passenger tickets, PNR, coach/berth, common journey group, and private PDF attachments.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label>PNR</Label>
                <Input placeholder="10-digit PNR" {...form.register("pnr")} />
              </div>
              <div className="space-y-1">
                <Label>Train No.</Label>
                <Input placeholder="12301" {...form.register("trainNumber")} />
              </div>
              <div className="space-y-1">
                <Label>From Station</Label>
                <Input placeholder="NDLS" {...form.register("fromStation")} />
              </div>
              <div className="space-y-1">
                <Label>To Station</Label>
                <Input placeholder="HWH" {...form.register("toStation")} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label>Journey Date</Label>
                <Input type="date" {...form.register("journeyDate")} />
              </div>
              <div className="space-y-1">
                <Label>Passenger Name</Label>
                <Input placeholder="Passenger full name" {...form.register("passengerName")} />
              </div>
              <div className="space-y-1">
                <Label>Class / Coach / Berth</Label>
                <div className="flex gap-1.5">
                  <Input placeholder="3A" {...form.register("travelClass")} />
                  <Input placeholder="B2" {...form.register("coach")} />
                  <Input placeholder="42" {...form.register("berth")} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Fare (₹)</Label>
                <Input placeholder="1450.00" {...form.register("fareInr")} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Common Journey Group (optional)</Label>
                <Input placeholder="Diwali Trip 2026" {...form.register("journeyGroup")} />
              </div>
              <div className="space-y-1">
                <Label>Booked By</Label>
                <Input placeholder="Self / Partner / Friend" {...form.register("bookedByLabel")} />
              </div>
              <div className="space-y-1">
                <Label>Ticket PDF / Image (Private Bucket)</Label>
                <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400">
                  <FileUp className="h-3.5 w-3.5" />
                  <span className="truncate">
                    {extracting
                      ? "Extracting PDF details..."
                      : selectedFile
                        ? selectedFile.name
                        : "Choose PDF / Image..."}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input type="checkbox" {...form.register("recordTransaction")} />
              Also log ticket fare as an expense in selected account
            </label>

            <Button type="submit" disabled={form.formState.isSubmitting || uploading}>
              {(form.formState.isSubmitting || uploading) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Save train ticket
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {tickets.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No train tickets recorded yet.
            </CardContent>
          </Card>
        ) : (
          tickets.map((t) => (
            <Card key={t.id}>
              <CardContent className="flex flex-col justify-between gap-3 pt-5 sm:flex-row sm:items-center">
                <div className="space-y-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {t.from_station} → {t.to_station}
                    </span>
                    <Badge variant="secondary">{t.travel_class}</Badge>
                    <Badge variant={t.booking_status === "confirmed" ? "shared" : "warning"}>
                      {t.booking_status}
                    </Badge>
                    {t.journey_group && <Badge variant="outline">{t.journey_group}</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">
                    {t.passenger_name} · {formatDateIST(t.journey_date)}
                    {t.pnr ? ` · PNR: ${t.pnr}` : ""}
                    {t.coach || t.berth ? ` · ${t.coach} ${t.berth}` : ""}
                    {t.booked_by_label ? ` · Booked by ${t.booked_by_label}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 sm:gap-3">
                  <span className="font-semibold tabular-nums">{formatPaiseToINR(t.fare_paise)}</span>
                  {t.attachment_path && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDownload(t.attachment_path!)}
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Ticket
                    </Button>
                  )}
                  {isWithinTwoDays(t.created_at) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={deletingId === t.id}
                      onClick={() =>
                        handleDeleteTicket(t.id, `${t.from_station} → ${t.to_station}`)
                      }
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                      title="Delete recent ticket (within 48 hours)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ) : (
                    <Badge variant="secondary" className="gap-1">
                      <Lock className="h-3 w-3" />
                      Locked
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
