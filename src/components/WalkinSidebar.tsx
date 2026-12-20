import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  CalendarCheck,
  ClipboardCheck,
  Megaphone,
  KeyRound,
  Car,
  FileText,
  LogOut,
  Menu,
  Package,
  Receipt,
  Send,
  Smartphone,
  Truck,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { supabaseFleet } from "@/lib/supabase-fleet";
import { CHECKIN_DUE_STYLE, STATUS_STYLES, isCheckInDue } from "@/lib/fleet-utils";

type DueVehicle = {
  id: string;
  plate_number: string;
  make: string;
  model: string;
  service_status: "OK" | "DUE SOON" | "DUE NOW" | "OVERDUE";
  checkInDue: boolean;
  customer_name: string | null;
};

function dueUrgency(v: { service_status: DueVehicle["service_status"] }): number {
  if (v.service_status === "OVERDUE") return 0;
  if (v.service_status === "DUE NOW") return 1;
  return 2;
}

type NavItem = {
  to:
    | "/floor"
    | "/floor/content"
    | "/admin/walkin"
    | "/admin/walkin/customers"
    | "/admin/walkin/appointments"
    | "/admin/walkin/vehicles"
    | "/admin/walkin/reminders"
    | "/admin/walkin/schedules"
    | "/admin/walkin/quotes"
    | "/admin/walkin/bills"
    | "/admin/walkin/items"
    | "/admin/walkin/team"
    | "/tech"
    | "/admin/walkin/home-service"
    | "/admin/walkin/dispatch";
  label: string;
  icon: typeof BarChart3;
  showBadge?: "pending" | "due";
};

const NAV: NavItem[] = [
  { to: "/floor", label: "Shop Floor", icon: ClipboardCheck },
  { to: "/floor/content", label: "Post Queue", icon: Megaphone },
  { to: "/admin/walkin", label: "Overview", icon: BarChart3 },
  { to: "/admin/walkin/customers", label: "Customers", icon: Users },
  { to: "/admin/walkin/quotes", label: "Quotations", icon: FileText },
  { to: "/admin/walkin/bills", label: "Billing", icon: Receipt },
  { to: "/admin/walkin/dispatch", label: "Dispatch", icon: Send },
  { to: "/admin/walkin/home-service", label: "Home Service jobs", icon: Truck },
  { to: "/admin/walkin/items", label: "Services & Parts", icon: Package },
  { to: "/admin/walkin/team", label: "Team & logins", icon: KeyRound },
  { to: "/tech", label: "Home Service app", icon: Smartphone },
  {
    to: "/admin/walkin/appointments",
    label: "Appointments",
    icon: CalendarCheck,
    showBadge: "pending",
  },
  { to: "/admin/walkin/schedules", label: "Schedules", icon: CalendarCheck },
  { to: "/admin/walkin/vehicles", label: "Vehicles", icon: Car },
  {
    to: "/admin/walkin/reminders",
    label: "Service Reminders",
    icon: Bell,
    showBadge: "due",
  },
];


export function WalkinSidebar({ email }: { email?: string }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [dueCount, setDueCount] = useState(0);
  // Red badges only for mileage-overdue cars; routine 3-month check-ins stay grey.
  const [urgentCount, setUrgentCount] = useState(0);
  const [dueVehicles, setDueVehicles] = useState<DueVehicle[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setNotifOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!notifOpen) return;
    function onOutsideClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, [notifOpen]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [pending, dueRes] = await Promise.all([
        supabaseFleet
          .from("appointments")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          // Badge only bookings still ahead — old pending ones with passed dates are noise.
          .gte("preferred_date", new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)),
        supabaseFleet
          .from("vehicle_status_view")
          .select("id, plate_number, make, model, service_status, customer_id, last_service_date")
          .not("customer_id", "is", null)
          .neq("status", "archived"),
      ]);
      if (cancelled) return;
      setPendingCount(pending.count ?? 0);

      const allRows = (dueRes.data ?? []) as {
        id: string;
        plate_number: string;
        make: string;
        model: string;
        service_status: "OK" | "DUE SOON" | "DUE NOW" | "OVERDUE";
        customer_id: string;
        last_service_date: string | null;
      }[];
      // Due if the mileage clock says so, OR the shop's standard 3-month
      // check-in cadence has elapsed — whichever comes first.
      const dueRows = allRows.filter(
        (v) => v.service_status === "OVERDUE" || v.service_status === "DUE NOW" || isCheckInDue(v.last_service_date),
      );
      setDueCount(dueRows.length);
      setUrgentCount(allRows.filter((v) => v.service_status === "OVERDUE" || v.service_status === "DUE NOW").length);

      const customerIds = [...new Set(dueRows.map((v) => v.customer_id))];
      const nameById = new Map<string, string>();
      if (customerIds.length) {
        const { data: custs } = await supabaseFleet
          .from("customers")
          .select("id, full_name")
          .in("id", customerIds);
        for (const c of custs ?? []) nameById.set(c.id, c.full_name);
      }
      if (!cancelled) {
        setDueVehicles(
          dueRows
            .sort((a, b) => dueUrgency(a) - dueUrgency(b))
            .map((v) => ({
              id: v.id,
              plate_number: v.plate_number,
              make: v.make,
              model: v.model,
              service_status: v.service_status,
              checkInDue: isCheckInDue(v.last_service_date),
              customer_name: nameById.get(v.customer_id) ?? null,
            })),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  async function signOut() {
    await supabaseFleet.auth.signOut();
    navigate({ to: "/" });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed left-3 top-3 z-30 flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white shadow-sm md:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5 text-stone-700" />
      </button>

      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 max-w-[280px] flex-col bg-stone-900 transition-transform duration-200 md:z-20 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-md text-white/70 hover:bg-white/10 hover:text-white md:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center justify-between gap-3 border-b border-white/10 p-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ backgroundColor: "#C9A227" }}
            >
              <Wrench className="h-5 w-5 text-white" strokeWidth={2.25} />
            </div>
            <div className="leading-tight">
              <div className="text-lg font-bold text-white">C-TECH</div>
              <div
                className="text-xs font-medium uppercase"
                style={{ letterSpacing: "0.3em", color: "#C9A227" }}
              >
                Client Dashboard
              </div>
            </div>
          </div>

          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label={dueCount > 0 ? `Notifications: ${dueCount} vehicles due for service` : "Notifications"}
              className="relative flex h-9 w-9 items-center justify-center rounded-lg text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              <Bell className="h-5 w-5" />
              {urgentCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
                  {urgentCount > 9 ? "9+" : urgentCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute left-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-stone-200 bg-white text-left shadow-2xl">
                <div className="border-b border-stone-100 px-4 py-3">
                  <div className="text-sm font-bold" style={{ color: "#0F1E3A" }}>
                    Service Due Notifications
                  </div>
                  <div className="text-xs text-stone-500">
                    {dueCount === 0 ? "Nothing due right now" : `${dueCount} vehicle${dueCount === 1 ? "" : "s"} need a PMS / oil change or 3-month check-in`}
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {dueVehicles.length === 0 ? (
                    <div className="px-4 py-6 text-center text-sm text-stone-400">
                      All vehicles are on schedule.
                    </div>
                  ) : (
                    dueVehicles.slice(0, 8).map((v) => {
                      const kmDue = v.service_status === "OVERDUE" || v.service_status === "DUE NOW";
                      const s = kmDue ? STATUS_STYLES[v.service_status] : CHECKIN_DUE_STYLE;
                      const label = kmDue ? v.service_status : "CHECK-IN DUE";
                      return (
                        <Link
                          key={v.id}
                          to="/admin/walkin/vehicles/$vehicleId"
                          params={{ vehicleId: v.id }}
                          onClick={() => setNotifOpen(false)}
                          className="flex items-center justify-between gap-3 border-b border-stone-50 px-4 py-3 text-sm hover:bg-stone-50"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold" style={{ color: "#0F1E3A" }}>
                              {v.plate_number} <span className="font-normal text-stone-500">· {v.make} {v.model}</span>
                            </div>
                            <div className="truncate text-xs text-stone-500">{v.customer_name ?? "—"}</div>
                          </div>
                          <span className={`shrink-0 rounded border px-2 py-0.5 text-xs font-bold ${s.bg} ${s.text} ${s.border}`}>
                            {label}
                          </span>
                        </Link>
                      );
                    })
                  )}
                </div>
                <Link
                  to="/admin/walkin/reminders"
                  onClick={() => setNotifOpen(false)}
                  className="block border-t border-stone-100 px-4 py-3 text-center text-xs font-semibold hover:bg-stone-50"
                  style={{ color: "#0F1E3A" }}
                >
                  View all in Service Reminders →
                </Link>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-4">
          {NAV.map(({ to, label, icon: Icon, showBadge }) => {
            const active = pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-4 py-3 text-sm font-medium transition ${
                  active
                    ? "bg-white/10 text-white"
                    : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {label}
                </span>
                {showBadge === "pending" && pendingCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-bold text-white">
                    {pendingCount}
                  </span>
                )}
                {showBadge === "due" && urgentCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                    {urgentCount}
                  </span>
                )}
                {showBadge === "due" && urgentCount === 0 && dueCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white/10 px-1.5 text-xs font-semibold text-white/60" title="Due for 3-month check-in">
                    {dueCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <Link
            to="/admin/select"
            className="mb-3 flex items-center gap-2 text-xs text-white/50 hover:text-white"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Switch Panel
          </Link>
          <div className="mb-3 rounded-lg bg-white/5 px-4 py-3">
            <div
              className="text-xs uppercase"
              style={{ letterSpacing: "0.12em", color: "#C9A227" }}
            >
              Admin Account
            </div>
            <div className="truncate text-sm font-semibold text-white">
              {email ?? "—"}
            </div>
            <div className="mt-2">
              <span
                className="rounded px-2 py-0.5 text-xs font-bold"
                style={{ backgroundColor: "#C9A227", color: "#0F1E3A" }}
              >
                STAFF
              </span>
            </div>
          </div>
          <button
            onClick={signOut}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium text-white/60 transition hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>
    </>
  );
}
