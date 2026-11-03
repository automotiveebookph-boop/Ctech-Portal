import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabaseFleet } from "@/lib/supabase-fleet";
import { CarOutline } from "@/components/CarOutline";
import {
  CHECKPOINT_1, CHECKPOINT_2, MM_LEGEND, STATUS_META, WHEEL_ITEMS, WHEEL_NAME, WHEELS,
  itemLabel, photoUrl, tireAgeYears, wheelKey,
  type DamagePin, type InspStatus, type ItemResult,
} from "@/lib/inspection";

export const Route = createFileRoute("/inspection/$inspectionId")({
  head: () => ({ meta: [{ title: "Vehicle Health Check — C-Tech Automotive" }] }),
  component: PublicInspectionPage,
});

// Customer-facing Vehicle Health / Safety Check report: urgent items first,
// with the technician's photos and notes, then watch items, tires, body damage.

type Inspection = {
  id: string; client_name: string | null; vehicle_description: string | null; plate_number: string | null;
  odometer_km: number | null; technician_name: string | null; results: Record<string, ItemResult>; damage: DamagePin[];
  comments: string | null; ok_count: number; watch_count: number; urgent_count: number; created_at: string;
};

const NAVY = "#0F1E3A";
const GOLD = "#C9A227";
const ORDER = [...CHECKPOINT_1.map((i) => i.key), ...CHECKPOINT_2.map((i) => i.key), ...WHEELS.flatMap((w) => WHEEL_ITEMS.map((i) => wheelKey(i.part, w)))];

function PublicInspectionPage() {
  const { inspectionId } = Route.useParams();
  const [state, setState] = useState<"loading" | "notfound" | "ok">("loading");
  const [insp, setInsp] = useState<Inspection | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabaseFleet.rpc("get_public_inspection", { p_id: inspectionId });
      if (cancelled) return;
      const res = data as { ok: boolean; inspection?: Inspection } | null;
      if (error || !res?.ok || !res.inspection) { setState("notfound"); return; }
      setInsp(res.inspection);
      setState("ok");
    })();
    return () => { cancelled = true; };
  }, [inspectionId]);

  if (state === "loading") return <div className="flex min-h-screen items-center justify-center bg-stone-50 text-stone-500">Loading your vehicle health check…</div>;
  if (state === "notfound" || !insp) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 p-4">
        <div className="max-w-sm rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <div className="mb-2 text-3xl">🤔</div>
          <h1 className="mb-1 text-lg font-bold" style={{ color: NAVY }}>Report not found</h1>
          <p className="text-sm text-stone-500">This link may be incorrect. Please contact C-Tech Automotive at 0998-1516-245 for help.</p>
        </div>
      </div>
    );
  }

  const byStatus = (s: InspStatus) => ORDER.filter((k) => insp.results[k]?.status === s);
  const urgent = byStatus("urgent");
  const watch = byStatus("watch");
  const ok = byStatus("ok");
  const date = new Date(insp.created_at).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" });

  return (
    <div className="min-h-screen bg-stone-50 px-3 py-6 sm:px-4 sm:py-8">
      <div className="mx-auto max-w-3xl overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4" style={{ backgroundColor: NAVY }}>
          <div className="flex items-center gap-3">
            <img src="/ctech-logo.png" alt="C-Tech Automotive" className="h-14 w-auto sm:h-20" />
            <div className="text-xs leading-tight" style={{ color: "rgba(255,255,255,0.65)" }}>
              9016 DRT Highway, Sto. Cristo, Pulilan, Bulacan<br />0998-1516-245 · Mon–Sat 8AM–5PM
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: GOLD }}>Vehicle health /</div>
            <div className="text-lg font-bold text-white sm:text-xl">Safety check report</div>
          </div>
        </div>
        <div className="h-1.5" style={{ backgroundColor: GOLD }} />

        <div className="space-y-6 p-5 sm:p-8">
          <div className="grid grid-cols-1 border border-stone-200 sm:grid-cols-2">
            <div className="border-b border-stone-200 p-4 sm:border-b-0 sm:border-r">
              <div className="text-xs font-bold uppercase text-stone-500">Vehicle</div>
              <div className="text-sm font-semibold" style={{ color: NAVY }}>{insp.vehicle_description || "—"}</div>
              <div className="text-xs text-stone-500">Plate {insp.plate_number || "—"}{insp.odometer_km ? ` · ${insp.odometer_km.toLocaleString()} km` : ""}</div>
            </div>
            <div className="p-4">
              <div className="text-xs font-bold uppercase text-stone-500">Prepared for</div>
              <div className="text-sm font-semibold" style={{ color: NAVY }}>{insp.client_name || "—"}</div>
              <div className="text-xs text-stone-500">Inspected {date}{insp.technician_name ? ` by ${insp.technician_name}` : ""}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {(["urgent", "watch", "ok"] as const).map((s) => (
              <div key={s} className="rounded-xl p-3 text-center sm:p-4" style={{ backgroundColor: STATUS_META[s].soft }}>
                <div className="text-3xl font-bold" style={{ color: STATUS_META[s].text }}>{s === "urgent" ? insp.urgent_count : s === "watch" ? insp.watch_count : insp.ok_count}</div>
                <div className="text-xs font-semibold leading-tight sm:text-sm" style={{ color: STATUS_META[s].text }}>{STATUS_META[s].label}</div>
              </div>
            ))}
          </div>

          {urgent.length > 0 && <FindingList status="urgent" keys={urgent} results={insp.results} onZoom={setZoom} />}
          {watch.length > 0 && <FindingList status="watch" keys={watch} results={insp.results} onZoom={setZoom} />}
          {urgent.length === 0 && watch.length === 0 && (
            <div className="rounded-xl p-4 text-center font-semibold" style={{ backgroundColor: STATUS_META.ok.soft, color: STATUS_META.ok.text }}>Everything we checked is in good condition. 👍</div>
          )}

          <section>
            <SectionTitle>Brakes &amp; tires</SectionTitle>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {WHEELS.map((w) => {
                const tread = insp.results[wheelKey("tread", w)] ?? {};
                const age = tireAgeYears(tread.dot);
                return (
                  <div key={w} className="rounded-xl border border-stone-200 p-3">
                    <div className="mb-1 font-semibold" style={{ color: NAVY }}>{WHEEL_NAME[w]}</div>
                    {WHEEL_ITEMS.map((i) => {
                      const r = insp.results[wheelKey(i.part, w)] ?? {};
                      return (
                        <div key={i.part} className="flex items-center justify-between gap-2 py-1 text-sm">
                          <span className="text-stone-600">{i.label}</span>
                          <span className="inline-flex shrink-0 items-center gap-1.5 font-medium"><Dot status={r.status} />{r.mm != null ? `${r.mm} mm` : r.status ? STATUS_META[r.status].short : "—"}</span>
                        </div>
                      );
                    })}
                    {(tread.psi != null || age != null) && (
                      <div className="mt-1 border-t border-stone-100 pt-1 text-xs text-stone-500">
                        {[tread.psi != null ? `${tread.psi} PSI` : null, age != null ? `Tire about ${Math.floor(age)} yr old${age >= 6 ? " — replace soon" : ""}` : null].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-stone-500">Pads &amp; tread: {MM_LEGEND}</p>
          </section>

          {insp.damage.length > 0 && (
            <section>
              <SectionTitle>Existing body damage (noted on arrival)</SectionTitle>
              <div className="mx-auto max-w-md"><CarOutline pins={insp.damage} /></div>
              <div className="mt-3 space-y-2">
                {insp.damage.map((d, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white">{i + 1}</span>
                    <span className="flex-1 text-sm">{d.note || "Damage mark"}</span>
                    {d.photo && <button onClick={() => setZoom(d.photo!)}><img src={photoUrl(d.photo)} alt="" className="h-14 w-14 rounded object-cover" /></button>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {insp.comments && (
            <section>
              <SectionTitle>Technician comments</SectionTitle>
              <div className="whitespace-pre-wrap text-sm">{insp.comments}</div>
            </section>
          )}

          <details className="rounded-xl border border-stone-200">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold" style={{ color: NAVY }}>Checked and OK ({ok.length} items)</summary>
            <ul className="grid grid-cols-1 gap-x-4 px-4 pb-4 text-sm sm:grid-cols-2">
              {ok.map((k) => <li key={k} className="flex items-center gap-2 py-1"><Dot status="ok" />{itemLabel(k)}</li>)}
            </ul>
          </details>

          <div className="rounded-lg bg-stone-50 p-4 text-center text-sm text-stone-600">
            Want us to take care of these? Message us on{" "}
            <a href="https://m.me/cteachautomotive" target="_blank" rel="noopener" className="font-semibold" style={{ color: NAVY }}>Messenger</a>
            {" "}or call <strong>0998-1516-245</strong>.
          </div>
        </div>
      </div>

      {zoom && (
        <button onClick={() => setZoom(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" aria-label="Close photo">
          <img src={photoUrl(zoom)} alt="" className="max-h-full max-w-full rounded-lg" />
        </button>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 border-b-2 pb-1 text-xs font-bold uppercase tracking-wide" style={{ color: GOLD, borderColor: NAVY }}>{children}</h2>;
}

function Dot({ status }: { status?: InspStatus }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: status ? STATUS_META[status].bg : "#d6d3d1" }} />;
}

function FindingList({ status, keys, results, onZoom }: { status: InspStatus; keys: string[]; results: Record<string, ItemResult>; onZoom: (p: string) => void }) {
  const m = STATUS_META[status];
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-base font-bold" style={{ color: m.text }}><Dot status={status} /> {m.label}</h2>
      <div className="space-y-3">
        {keys.map((k) => {
          const r = results[k];
          return (
            <div key={k} className="rounded-xl border-l-4 p-4" style={{ borderLeftColor: m.bg, backgroundColor: m.soft }}>
              <div className="font-semibold" style={{ color: NAVY }}>{itemLabel(k)}{r.mm != null ? ` · ${r.mm} mm` : ""}</div>
              {r.note && <div className="mt-1 text-sm text-stone-700">{r.note}</div>}
              {!!r.photos?.length && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.photos.map((p) => <button key={p} onClick={() => onZoom(p)}><img src={photoUrl(p)} alt={itemLabel(k)} className="h-24 w-24 rounded-lg object-cover sm:h-28 sm:w-28" /></button>)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
