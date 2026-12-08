"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ShoppingBag, Search, Loader2, Trash2, Lock } from "lucide-react";
import { createOrderSchema } from "@/lib/validators/modules";
import { createOrderAction, deleteOrderAction } from "@/app/actions/modules";
import {
  formatPaiseToINR,
  formatDateTimeIST,
  isWithinTwoDays,
  getNowISTInput,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";
import type { z } from "zod";

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];

export function OrdersClient({
  orders,
  accounts,
}: {
  orders: OrderRow[];
  accounts: AccountRow[];
}) {
  const [msg, setMsg] = useState<{ type: "success" | "destructive"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const nowLocal = getNowISTInput();

  const form = useForm<z.input<typeof createOrderSchema>>({
    resolver: zodResolver(createOrderSchema),
    defaultValues: {
      orderCategory: "food_delivery",
      merchant: "",
      orderDate: nowLocal,
      itemsText: "",
      totalInr: "",
      consumerLabel: "",
      accountId: accounts[0]?.id ?? "",
      paymentChannel: "upi",
      recordTransaction: true,
      visibility: "private",
      note: "",
    },
  });

  async function onSubmit(values: z.input<typeof createOrderSchema>) {
    setMsg(null);
    const res = await createOrderAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Order saved." });
      form.reset({
        ...form.getValues(),
        merchant: "",
        itemsText: "",
        totalInr: "",
        orderDate: getNowISTInput(),
        note: "",
      });
    } else setMsg({ type: "destructive", text: res.error });
  }

  async function handleDeleteOrder(id: string, merchant: string) {
    if (!window.confirm(`Delete recent order "${merchant}"?`)) return;
    setMsg(null);
    setDeletingId(id);
    const res = await deleteOrderAction(id);
    if (res.ok) setMsg({ type: "success", text: res.message ?? "Deleted." });
    else setMsg({ type: "destructive", text: res.error });
    setDeletingId(null);
  }

  const filtered = orders.filter((o) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const itemsStr = JSON.stringify(o.items).toLowerCase();
    return (
      o.merchant.toLowerCase().includes(q) ||
      o.consumer_label.toLowerCase().includes(q) ||
      itemsStr.includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4" />
            Record Order or Purchase
          </CardTitle>
          <CardDescription>
            Track itemized food delivery, shopping, and online orders independently of general transactions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Category</Label>
                <select
                  {...form.register("orderCategory")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="food_delivery">Food Delivery</option>
                  <option value="shopping">Shopping</option>
                  <option value="online_purchase">Online Purchase</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Merchant / Restaurant</Label>
                <Input placeholder="Swiggy, Zomato, Amazon..." {...form.register("merchant")} />
              </div>
              <div className="space-y-1">
                <Label>Total (₹)</Label>
                <Input placeholder="480.00" {...form.register("totalInr")} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label>Order date (IST)</Label>
                  <button
                    type="button"
                    onClick={() => form.setValue("orderDate", getNowISTInput())}
                    className="text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Set Now
                  </button>
                </div>
                <Input
                  type="datetime-local"
                  max={getNowISTInput()}
                  {...form.register("orderDate")}
                />
              </div>
              <div className="space-y-1">
                <Label>Consumer(s)</Label>
                <Input placeholder="Both, Self, Partner..." {...form.register("consumerLabel")} />
              </div>
              <div className="space-y-1">
                <Label>Account</Label>
                <select
                  {...form.register("accountId")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="">No linked account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.nickname || a.account_name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Items (one per line, e.g. Paneer Bowl - 240)</Label>
              <textarea
                rows={3}
                {...form.register("itemsText")}
                placeholder={"Paneer Bowl - 240\nCold Coffee - 140"}
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-800 dark:bg-slate-950"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input type="checkbox" {...form.register("recordTransaction")} />
              Also log linked expense transaction in selected account
            </label>

            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save order
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <CardTitle>Order History</CardTitle>
          <div className="relative w-full sm:w-64">
            <Search className="absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search merchant or item..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No orders found.</p>
          ) : (
            filtered.map((o) => {
              const items = Array.isArray(o.items)
                ? (o.items as Array<{ name?: string; price?: string }>)
                : [];
              return (
                <div
                  key={o.id}
                  className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{o.merchant}</span>
                      <Badge variant="secondary">{o.order_category.replace("_", " ")}</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums">
                        {formatPaiseToINR(o.total_paise)}
                      </span>
                      {isWithinTwoDays(o.created_at) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={deletingId === o.id}
                          onClick={() => handleDeleteOrder(o.id, o.merchant)}
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                          title="Delete recent order (within 48 hours)"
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
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDateTimeIST(o.order_date)}
                    {o.consumer_label ? ` · For: ${o.consumer_label}` : ""}
                  </p>
                  {items.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {items.map((it, idx) => (
                        <li key={idx}>
                          • {it.name} {it.price ? `(₹${it.price})` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
