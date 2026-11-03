import { useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, CheckCheck, Loader2, Trash2, X } from "lucide-react";
import { CarOutline } from "@/components/CarOutline";
import {
  CHECKPOINT_1, CHECKPOINT_2, MM_LEGEND, STATUS_META, WHEEL_ITEMS, WHEEL_NAME, WHEELS,
  counts, photoUrl, statusFromMm, tireAgeYears, uploadInspectionPhoto, wheelKey,
  type CheckItem, type InspStatus, type InspectionState, type ItemResult,
} from "@/lib/inspection";

// Technician's phone form for the Vehicle Health / Safety Check. Big tap
// targets, "All OK" per section so only the exceptions need tapping, and a
// photo or note required for anything not OK (enforced by inspectionProblem).

const NAVY = "#0F1E3A";
const GOLD = "#C9A227";
const STATUSES: InspStatus[] = ["ok", "watch", "urgent"];

type Props = { state: InspectionState; onChange: (s: InspectionState) => void };

export function InspectionForm({ state, onChange }: Props) {
  const c = counts(state.results);
  const total = c.ok + c.watch + c.urgent + c.missing;
  const setItem = (key: string, patch: Partial<ItemResult>) =>
    onChange({ ...state, results: { ...state.results, [key]: { ...state.results[key], ...patch } } });
  const allOk = (keys: string[]) => {
    const results = { ...state.results };
    for (const k of keys) if (!results[k]?.status) results[k] = { ...results[k], status: "ok" };
    onChange({ ...state, results });
  };

  return (
    <div className="space-y-4">
      <section className="sticky top-[60px] z-10 rounded-2xl bg-white p-3 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm font-semibold">
          <span className="whitespace-nowrap" style={{ color: NAVY }}>Checked {total - c.missing} of {total}</span>
          <span className="flex gap-1.5">
            {STATUSES.map((s) => (
              <span key={s} className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: STATUS_META[s].soft, color: STATUS_META[s].text }}>{c[s]} {STATUS_META[s].short}</span>
            ))}
          </span>
        </div>
        <div className="flex h-2 overflow-hidden rounded-full bg-stone-200">
          {STATUSES.map((s) => <div key={s} style={{ width: `${(c[s] / total) * 100}%`, backgroundColor: STATUS_META[s].bg }} />)}
        </div>
      </section>

      <FlatSection title="Safety checkpoint 1 · Lights & scan" items={CHECKPOINT_1} state={state} setItem={setItem} allOk={allOk} />
      <FlatSection title="Safety checkpoint 2 · Fluids & under the hood" items={CHECKPOINT_2} state={state} setItem={setItem} allOk={allOk} />

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold" style={{ color: NAVY }}>Safety checkpoint 3 · Brakes & tires</h2>
          <AllOkButton onClick={() => allOk(WHEELS.flatMap((w) => WHEEL_ITEMS.map((i) => wheelKey(i.part, w))))} />
        </div>
        <p className="mb-3 text-xs text-stone-500">Type the mm and the color sets itself ({MM_LEGEND}).</p>
        <div className="space-y-4">
          {WHEELS.map((w) => (
            <div key={w} className="rounded-xl border-2 border-stone-200 p-3">
              <div className="mb-2 font-bold" style={{ color: NAVY }}>{w} · {WHEEL_NAME[w]}</div>
              <div className="space-y-3">
                {WHEEL_ITEMS.map((it) => {
                  const key = wheelKey(it.part, w);
                  const r = state.results[key] ?? {};
                  const age = it.part === "tread" ? tireAgeYears(r.dot) : null;
                  return (
                    <ItemBlock key={key} label={it.label} itemKey={key} result={r} inspectionId={state.id} setItem={setItem}>
                      {it.measured && (
                        <div className="mt-2 grid grid-cols-3 gap-2">
                          <MiniInput label="mm" value={r.mm} onChange={(v) => setItem(key, v == null ? { mm: null } : { mm: v, status: statusFromMm(v) })} decimal />
                          {it.part === "tread" && (
                            <>
                              <label className="block">
                                <span className="text-xs font-semibold text-stone-500">DOT date</span>
                                <input inputMode="numeric" maxLength={4} placeholder="WWYY" value={r.dot ?? ""} onChange={(e) => setItem(key, { dot: e.target.value.replace(/\D/g, "").slice(0, 4) })} className="w-full rounded-lg border-2 border-stone-200 px-2 py-2 text-base" />
                              </label>
                              <MiniInput label="PSI" value={r.psi} onChange={(v) => setItem(key, { psi: v })} />
                            </>
                          )}
                        </div>
                      )}
                      {age != null && age >= 5 && (
                        <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Tire is about {Math.floor(age)} years old{age >= 6 ? " — recommend replacing" : " — keep an eye on it"}</div>
                      )}
                    </ItemBlock>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <DamageSection state={state} onChange={onChange} />

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-lg font-bold" style={{ color: NAVY }}>Comments</h2>
        <textarea rows={3} value={state.comments} onChange={(e) => onChange({ ...state, comments: e.target.value })} placeholder="Anything else the customer should know (tap 🎤 to speak)" className="w-full rounded-xl border-2 border-stone-300 px-4 py-3 text-base focus:border-[#0F1E3A] focus:outline-none" />
      </section>
    </div>
  );
}

function FlatSection({ title, items, state, setItem, allOk }: { title: string; items: CheckItem[]; state: InspectionState; setItem: (k: string, p: Partial<ItemResult>) => void; allOk: (keys: string[]) => void }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold" style={{ color: NAVY }}>{title}</h2>
        <AllOkButton onClick={() => allOk(items.map((i) => i.key))} />
      </div>
      <div className="divide-y divide-stone-100">
        {items.map((it) => (
          <div key={it.key} className="py-3 first:pt-0 last:pb-0">
            <ItemBlock label={it.label} hint={it.hint} itemKey={it.key} result={state.results[it.key] ?? {}} inspectionId={state.id} setItem={setItem} />
          </div>
        ))}
      </div>
    </section>
  );
}

function AllOkButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex shrink-0 items-center gap-1 rounded-xl border-2 px-3 py-2 text-sm font-bold" style={{ borderColor: STATUS_META.ok.bg, color: STATUS_META.ok.bg }}>
      <CheckCheck className="h-4 w-4" /> Rest OK
    </button>
  );
}

function ItemBlock({ label, hint, itemKey, result, inspectionId, setItem, children }: {
  label: string; hint?: string; itemKey: string; result: ItemResult; inspectionId: string;
  setItem: (k: string, p: Partial<ItemResult>) => void; children?: React.ReactNode;
}) {
  const flagged = result.status === "watch" || result.status === "urgent";
  const needsProof = flagged && !result.note?.trim() && !result.photos?.length;
  return (
    <div>
      <div className="mb-2">
        <div className="font-semibold text-stone-800">{label}</div>
        {hint && <div className="text-xs text-stone-500">{hint}</div>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {STATUSES.map((s) => {
          const on = result.status === s;
          return (
            <button key={s} onClick={() => setItem(itemKey, { status: s })} aria-pressed={on} className="rounded-xl border-2 py-3 text-sm font-bold" style={on ? { backgroundColor: STATUS_META[s].bg, borderColor: STATUS_META[s].bg, color: s === "watch" ? "#422006" : "white" } : { borderColor: "#e7e5e4", color: STATUS_META[s].text }}>
              {STATUS_META[s].short}
            </button>
          );
        })}
      </div>
      {children}
      {(flagged || result.photos?.length || hint) && (
        <div className="mt-2 space-y-2">
          {flagged && (
            <input value={result.note ?? ""} onChange={(e) => setItem(itemKey, { note: e.target.value })} placeholder="What did you find? (tap 🎤 to speak)" className={`w-full rounded-xl border-2 px-3 py-2.5 text-base focus:outline-none ${needsProof ? "border-red-300 bg-red-50" : "border-stone-200"}`} />
          )}
          <Photos paths={result.photos ?? []} inspectionId={inspectionId} onChange={(photos) => setItem(itemKey, { photos })} />
          {needsProof && <div className="text-xs font-semibold text-red-600">Add a photo or a note so the customer sees why</div>}
        </div>
      )}
    </div>
  );
}

function Photos({ paths, inspectionId, onChange, max = 4 }: { paths: string[]; inspectionId: string; onChange: (p: string[]) => void; max?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const added: string[] = [];
      for (const f of Array.from(files).slice(0, max - paths.length)) added.push(await uploadInspectionPhoto(inspectionId, f));
      onChange([...paths, ...added]);
    } catch (e) {
      toast.error((e as { message?: string })?.message ?? "Couldn't upload the photo. Check your signal and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {paths.map((p) => (
        <div key={p} className="relative">
          <img src={photoUrl(p)} alt="" className="h-16 w-16 rounded-lg object-cover" />
          <button onClick={() => onChange(paths.filter((x) => x !== p))} className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-stone-800 text-white" aria-label="Remove photo"><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      {paths.length < max && (
        <button onClick={() => input.current?.click()} disabled={busy} className="flex h-16 items-center gap-1.5 rounded-lg border-2 border-dashed border-stone-300 px-3 text-sm font-semibold text-stone-600 disabled:opacity-50">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />} {busy ? "Uploading…" : "Photo"}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files)} />
    </div>
  );
}

function MiniInput({ label, value, onChange, decimal }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; decimal?: boolean }) {
  const [text, setText] = useState(value != null ? String(value) : "");
  return (
    <label className="block">
      <span className="text-xs font-semibold text-stone-500">{label}</span>
      <input
        inputMode={decimal ? "decimal" : "numeric"}
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(decimal ? /[^\d.]/g : /\D/g, "");
          setText(t);
          onChange(t === "" || t === "." ? null : Number(t));
        }}
        className="w-full rounded-lg border-2 border-stone-200 px-2 py-2 text-base"
      />
    </label>
  );
}

function DamageSection({ state, onChange }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const setPin = (i: number, patch: Partial<InspectionState["damage"][number]>) =>
    onChange({ ...state, damage: state.damage.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-bold" style={{ color: NAVY }}>Existing body damage</h2>
      <p className="mb-3 text-xs text-stone-500">Tap the car where there's a scratch, dent or crack, then add a photo. Leave empty if there's none.</p>
      <CarOutline
        pins={state.damage}
        activeIndex={active}
        onTap={(x, y) => { onChange({ ...state, damage: [...state.damage, { x, y, note: "" }] }); setActive(state.damage.length); }}
      />
      {state.damage.length > 0 && (
        <div className="mt-3 space-y-3">
          {state.damage.map((p, i) => (
            <div key={i} className={`rounded-xl border-2 p-3 ${active === i ? "border-red-300" : "border-stone-200"}`} onFocus={() => setActive(i)}>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold text-stone-800"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white">{i + 1}</span> Damage mark</span>
                <button onClick={() => { onChange({ ...state, damage: state.damage.filter((_, k) => k !== i) }); setActive(null); }} className="rounded-lg p-2 text-red-600" aria-label="Remove mark"><Trash2 className="h-5 w-5" /></button>
              </div>
              <input value={p.note} onChange={(e) => setPin(i, { note: e.target.value })} placeholder="e.g. Scratch on rear bumper" className="mb-2 w-full rounded-xl border-2 border-stone-200 px-3 py-2.5 text-base" />
              <Photos paths={p.photo ? [p.photo] : []} inspectionId={state.id} max={1} onChange={(ps) => setPin(i, { photo: ps[0] })} />
            </div>
          ))}
        </div>
      )}
      {state.damage.length === 0 && <div className="mt-2 text-center text-sm font-semibold" style={{ color: GOLD }}>No damage marked</div>}
    </section>
  );
}
