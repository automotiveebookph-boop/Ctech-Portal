import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pause, Play, RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabaseFleet } from "@/lib/supabase-fleet";
import {
  REMINDER_LABEL,
  type ReminderType,
  type RetentionPayload,
  type RetentionStatus,
} from "@/lib/retention-types";

type QueueFilter = "all" | RetentionStatus;

type QueueRow = {
  id: string;
  reminder_type: ReminderType;
  status: RetentionStatus;
  scheduled_for: string;
  sent_at: string | null;
  last_error: string | null;
  target_km: number | null;
  payload: RetentionPayload | null;
  customers: { full_name: string | null; phone: string | null; email: string | null } | null;
  vehicles: {
    plate_number: string | null;
    make: string | null;
    model: string | null;
    year: number | null;
  } | null;
};

const STATUS_CLASS: Record<RetentionStatus, string> = {
  queued: "border-sky-200 bg-sky-50 text-sky-800",
  sent: "border-emerald-200 bg-emerald-50 text-emerald-800",
  paused: "border-amber-200 bg-amber-50 text-amber-800",
  failed: "border-red-200 bg-red-50 text-red-800",
};

const FILTERS: Array<{ id: QueueFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "queued", label: "Queued" },
  { id: "sent", label: "Sent" },
  { id: "paused", label: "Paused" },
  { id: "failed", label: "Failed" },
];

function one<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function vehicleLine(row: QueueRow): { title: string; detail: string } {
  const payload = row.payload ?? {};
  const vehicle = row.vehicles;
  const plate = vehicle?.plate_number || payload.plate_number || "—";
  const year = vehicle?.year || payload.year;
  const make = vehicle?.make || payload.make || "";
  const model = vehicle?.model || payload.model || "";
  return {
    title: plate,
    detail: [year, make, model].filter(Boolean).join(" "),
  };
}

export function RetentionQueue({ search }: { search: string }) {
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const joined = await supabaseFleet
      .from("retention_queue")
      .select(
        "id, reminder_type, status, scheduled_for, sent_at, last_error, target_km, payload, customers (full_name, phone, email), vehicles (plate_number, make, model, year)",
      )
      .order("scheduled_for", { ascending: true })
      .limit(200);
    if (!joined.error) {
      setRows(
        (
          (joined.data ?? []) as unknown as Array<
            QueueRow & {
              customers: QueueRow["customers"] | QueueRow["customers"][];
              vehicles: QueueRow["vehicles"] | QueueRow["vehicles"][];
            }
          >
        ).map((row) => ({
          ...row,
          customers: one(row.customers),
          vehicles: one(row.vehicles),
        })),
      );
      setError(null);
      setLoading(false);
      return;
    }
    const plain = await supabaseFleet
      .from("retention_queue")
      .select("id, reminder_type, status, scheduled_for, sent_at, last_error, target_km, payload")
      .order("scheduled_for", { ascending: true })
      .limit(200);
    if (plain.error) {
      setRows([]);
      setError(plain.error.message);
    } else {
      setRows((plain.data ?? []) as QueueRow[]);
      setError(null);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const counts = useMemo(() => {
    const tally = { queued: 0, sent: 0, paused: 0, failed: 0 };
    for (const row of rows) {
      if (row.status in tally) tally[row.status] += 1;
    }
    return tally;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return rows.filter((row) => {
      if (filter !== "all" && row.status !== filter) return false;
      if (!q) return true;
      const vehicle = vehicleLine(row);
      const name = row.customers?.full_name || row.payload?.customer_name || "";
      return (
        name.toLowerCase().includes(q) ||
        vehicle.title.toLowerCase().includes(q) ||
        vehicle.detail.toLowerCase().includes(q) ||
        REMINDER_LABEL[row.reminder_type].toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  async function updateRow(row: QueueRow, status: RetentionStatus, resend: boolean) {
    setBusyId(row.id);
    const patch: Record<string, unknown> = { status };
    if (resend) {
      patch.scheduled_for = new Date().toISOString();
      patch.sent_at = null;
      patch.last_error = null;
    }
    if (status === "queued" && !resend) patch.last_error = null;
    const { error: updateError } = await supabaseFleet
      .from("retention_queue")
      .update(patch)
      .eq("id", row.id);
    setBusyId(null);
    if (updateError) {
      toast.error(updateError.message);
      return;
    }
    toast.success(
      status === "paused"
        ? "Reminder paused"
        : resend
          ? "Reminder queued to send again"
          : "Reminder resumed",
    );
    load();
  }

  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-bold" style={{ color: "#0F1E3A" }}>
            Automated retention queue
          </h2>
          <p className="mt-0.5 max-w-2xl text-sm text-stone-500">
            Saved jobs queue a Google review for the next day and a PMS follow-up at 6 months or
            5,000 km. Pause, resume, or resend from here. The nightly runner sends the email and,
            for PMS, a Telegram alert to the shop.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((item) => {
          const count = item.id === "all" ? rows.length : counts[item.id];
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${active ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"}`}
            >
              {item.label} {count}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The retention queue is not available yet. Apply the latest database migration, then
          refresh. {error}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3 text-left font-bold">Customer</th>
                  <th className="px-4 py-3 text-left font-bold">Vehicle</th>
                  <th className="px-4 py-3 text-left font-bold">Type</th>
                  <th className="px-4 py-3 text-left font-bold">Scheduled</th>
                  <th className="px-4 py-3 text-left font-bold">Status</th>
                  <th className="px-4 py-3 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                      Loading retention queue…
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                      {rows.length === 0
                        ? "No automated reminders yet. They appear when a job is saved to service history."
                        : "Nothing in this view."}
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => {
                    const vehicle = vehicleLine(row);
                    const name = row.customers?.full_name || row.payload?.customer_name || "—";
                    const phone = row.customers?.phone || row.payload?.customer_phone;
                    return (
                      <tr key={row.id} className="hover:bg-stone-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold" style={{ color: "#0F1E3A" }}>
                            {name}
                          </div>
                          <div className="text-xs text-stone-500">
                            {phone || "no phone on file"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{vehicle.title}</div>
                          <div className="text-xs text-stone-500">{vehicle.detail || "—"}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">
                            {REMINDER_LABEL[row.reminder_type] ?? row.reminder_type}
                          </div>
                          {row.reminder_type === "pms_due" && row.target_km ? (
                            <div className="text-xs text-stone-500">
                              or {row.target_km.toLocaleString()} km
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-xs text-stone-600">
                          <div>{formatWhen(row.scheduled_for)}</div>
                          {row.sent_at ? (
                            <div className="text-stone-400">Sent {formatWhen(row.sent_at)}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 text-xs font-bold uppercase ${STATUS_CLASS[row.status] ?? ""}`}
                          >
                            {row.status}
                          </span>
                          {row.last_error ? (
                            <div
                              className="mt-1 max-w-[220px] text-xs text-red-700"
                              title={row.last_error}
                            >
                              {row.last_error}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {row.status === "queued" && (
                              <QueueButton
                                label="Pause"
                                icon={<Pause className="h-3.5 w-3.5" />}
                                disabled={busyId === row.id}
                                onClick={() => updateRow(row, "paused", false)}
                              />
                            )}
                            {row.status === "paused" && (
                              <QueueButton
                                label="Resume"
                                icon={<Play className="h-3.5 w-3.5" />}
                                disabled={busyId === row.id}
                                onClick={() => updateRow(row, "queued", false)}
                              />
                            )}
                            {row.status === "failed" && (
                              <QueueButton
                                label="Retry"
                                icon={<RotateCcw className="h-3.5 w-3.5" />}
                                disabled={busyId === row.id}
                                onClick={() => updateRow(row, "queued", true)}
                              />
                            )}
                            {row.status === "sent" && (
                              <QueueButton
                                label="Resend"
                                icon={<RotateCcw className="h-3.5 w-3.5" />}
                                disabled={busyId === row.id}
                                onClick={() => updateRow(row, "queued", true)}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function QueueButton({
  label,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
    >
      {icon}
      {label}
    </button>
  );
}
