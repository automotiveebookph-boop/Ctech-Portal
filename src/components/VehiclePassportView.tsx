import { useState } from "react";
import { BUSINESS } from "@/lib/business";
import { peso } from "@/lib/fleet-utils";
import { STATUS_LABEL, checklistGroups, formatDatePh, sectionBadge, type InspectionStatus } from "@/lib/floor";
import {
  VISIT_STEPS,
  countdownLabel,
  findingBlurb,
  findingLabel,
  inspectionPhotoSrc,
  type VehiclePassport,
  type VisitStep,
} from "@/lib/passport";

const TONE: Record<InspectionStatus, string> = {
  good: "bg-emerald-50 text-emerald-800",
  watch: "bg-amber-100 text-amber-950",
  urgent: "bg-red-100 text-red-900",
  na: "bg-stone-100 text-stone-600",
};

const PANEL: Record<"urgent" | "watch", string> = {
  urgent: "border-red-200 bg-red-50 text-red-950",
  watch: "border-amber-200 bg-amber-50 text-amber-950",
};

function stepIndex(step: VisitStep): number {
  if (step === "completed") return VISIT_STEPS.length;
  return Math.max(
    0,
    VISIT_STEPS.findIndex((item) => item.id === step),
  );
}

function formatWhen(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function VehiclePassportView({ passport }: { passport: VehiclePassport }) {
  const [openChecklist, setOpenChecklist] = useState(false);
  const inspection = passport.inspection;
  const items = inspection?.items ?? [];
  const urgent = items.filter((item) => item.status === "urgent");
  const watch = items.filter((item) => item.status === "watch");
  const current = stepIndex(passport.visit.step);
  const booking = passport.bookingUrl || "https://www.ctechautomotiveph.com";

  return (
    <div className="mx-auto min-h-screen max-w-md bg-stone-50 px-4 py-6 text-stone-900 md:max-w-2xl">
      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C9A227]">C-Tech Automotive</div>
      <h1 className="mt-1 text-2xl font-bold text-[#0F1E3A]">Vehicle Passport</h1>
      {passport.source === "preview" && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Preview on this phone. Apply the vehicle passport migration so this link works everywhere.
        </p>
      )}

      <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-bold text-[#0F1E3A]">{passport.vehicleModel}</p>
            <p className="mt-1 text-sm text-stone-600">
              {passport.ownerLabel ? `${passport.ownerLabel}'s car` : "C-Tech service record"}
              {passport.phoneMasked ? ` · ${passport.phoneMasked}` : ""}
            </p>
          </div>
          <span className="rounded-lg bg-[#0F1E3A] px-3 py-2 font-mono text-sm font-bold tracking-wide text-white">
            {passport.plateNumber}
          </span>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#0F1E3A]">{passport.visit.label}</p>
            {passport.visit.at && (
              <p className="text-xs text-stone-500">{formatWhen(passport.visit.at)}</p>
            )}
          </div>
          <ol className="mt-3 grid grid-cols-4 gap-1">
            {VISIT_STEPS.map((step, index) => {
              const done = passport.visit.step === "completed" || index <= current;
              const active = passport.visit.step !== "completed" && index === current;
              return (
                <li key={step.id} className="text-center">
                  <div
                    className={`mx-auto h-2 rounded-full ${
                      done ? "bg-[#C9A227]" : "bg-stone-200"
                    } ${active ? "ring-2 ring-[#0F1E3A] ring-offset-1" : ""}`}
                  />
                  <p className={`mt-1 text-[10px] font-semibold leading-tight ${done ? "text-[#0F1E3A]" : "text-stone-400"}`}>
                    {step.label}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section className="mt-4">
        <h2 className="text-lg font-bold text-[#0F1E3A]">Latest health check</h2>
        {!inspection && (
          <p className="mt-2 rounded-2xl bg-white px-4 py-3 text-sm text-stone-600 shadow-sm">
            Wala pang inspection report sa passport na ito.
          </p>
        )}
        {inspection && (
          <>
            <FindingList title="Urgent Now" tone="urgent" items={urgent} />
            <FindingList title="Watch Soon" tone="watch" items={watch} />
            {urgent.length === 0 && watch.length === 0 && (
              <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                Walang Urgent o Watch. Ang na-check ay Good o hindi applicable.
              </p>
            )}
            {inspection.summary && (
              <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-white p-4 text-sm leading-relaxed shadow-sm">
                {inspection.summary}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {inspection.inspectToken && (
                <a
                  href={`/inspect/${inspection.inspectToken}`}
                  className="inline-flex min-h-11 items-center rounded-xl bg-[#0F1E3A] px-4 text-sm font-bold text-white"
                >
                  Open full inspection
                </a>
              )}
              {inspection.inspectionId && (
                <a
                  href={`/inspection/${inspection.inspectionId}`}
                  className="inline-flex min-h-11 items-center rounded-xl bg-[#0F1E3A] px-4 text-sm font-bold text-white"
                >
                  Open health check
                </a>
              )}
              <button
                type="button"
                onClick={() => setOpenChecklist((value) => !value)}
                className="inline-flex min-h-11 items-center rounded-xl border-2 border-[#0F1E3A] px-4 text-sm font-bold text-[#0F1E3A]"
              >
                {openChecklist ? "Hide full checklist" : "Show full checklist"}
              </button>
            </div>
            {openChecklist && (
              <div className="mt-3 space-y-3">
                {checklistGroups(items).map((group) => (
                  <section key={group.id} className="rounded-2xl bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-[#0F1E3A]">{group.label}</h3>
                      <span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-bold text-stone-700">
                        {sectionBadge(group.items)}
                      </span>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {group.items.map((item) => (
                        <li key={item.key} className="flex items-start justify-between gap-3 text-sm">
                          <span>
                            <span className="font-medium text-stone-800">{findingLabel(item)}</span>
                            {item.note?.trim() && (item.status === "watch" || item.status === "urgent") && (
                              <span className="mt-0.5 block text-stone-500">{item.note}</span>
                            )}
                          </span>
                          <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${TONE[item.status]}`}>
                            {STATUS_LABEL[item.status]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
                {inspection.source === "health_check" && checklistGroups(items).length === 0 && (
                  <HealthChecklist items={items} />
                )}
              </div>
            )}
          </>
        )}
      </section>

      <section className="mt-5 rounded-2xl bg-[#0F1E3A] p-4 text-white shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#C9A227]">Next PMS</p>
        <p className="mt-1 text-xl font-bold">
          {passport.nextPmsDate ? formatDatePh(passport.nextPmsDate) : "Ask the shop for the next PMS date"}
        </p>
        <p className="mt-1 text-sm text-white/80">
          {[countdownLabel(passport.nextPmsDate), passport.nextPmsKm ? `${passport.nextPmsKm.toLocaleString()} km` : ""]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <a
          href={booking}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#C9A227] text-base font-bold text-[#0F1E3A]"
        >
          Book Next PMS
        </a>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <a
            href={BUSINESS.facebookUrl}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 text-sm font-bold"
          >
            Messenger
          </a>
          <a
            href={`tel:${BUSINESS.phone1.replace(/-/g, "")}`}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 text-sm font-bold"
          >
            Call shop
          </a>
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-lg font-bold text-[#0F1E3A]">Service history & spend</h2>
        <div className="mt-2 rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">Tracked maintenance spend</p>
          <p className="mt-1 text-2xl font-bold text-[#0F1E3A]">{peso(passport.totalSpend)}</p>
        </div>
        <div className="mt-3 space-y-3">
          {passport.history.length === 0 && (
            <p className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-600 shadow-sm">
              Wala pang naka-save na visit sa passport na ito.
            </p>
          )}
          {passport.history.map((visit) => (
            <article key={`${visit.source}-${visit.id}`} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-[#0F1E3A]">{formatDatePh(visit.date) || visit.date}</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {visit.odometerKm ? `${visit.odometerKm.toLocaleString()} km` : "Odometer not recorded"}
                    {visit.reference ? ` · ${visit.reference}` : ""}
                  </p>
                </div>
                <p className="font-bold text-[#0F1E3A]">{peso(visit.total)}</p>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{visit.services}</p>
            </article>
          ))}
        </div>
      </section>

      <p className="mt-6 text-center text-xs text-stone-500">
        {BUSINESS.name} · {BUSINESS.address}
        <br />
        {BUSINESS.phones}
      </p>
    </div>
  );
}

function FindingList({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "urgent" | "watch";
  items: VehiclePassport["inspection"] extends infer T
    ? T extends { items: infer I }
      ? I
      : never
    : never;
}) {
  if (!items.length) return null;
  return (
    <section className={`mt-3 rounded-2xl border p-4 ${PANEL[tone]}`}>
      <h3 className="text-lg font-bold">{title}</h3>
      <ul className="mt-2 space-y-3 text-sm leading-relaxed">
        {items.map((item) => {
          const photo = inspectionPhotoSrc(item);
          return (
            <li key={item.key}>
              <div>
                <span className="font-semibold">{findingLabel(item)}.</span> {findingBlurb(item)}
                {item.note?.trim() && <span className="mt-1 block">Note: {item.note.trim()}</span>}
              </div>
              {photo && (
                <img src={photo} alt={findingLabel(item)} className="mt-2 h-28 w-full rounded-xl object-cover" />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function HealthChecklist({ items }: { items: NonNullable<VehiclePassport["inspection"]>["items"] }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <h3 className="font-bold text-[#0F1E3A]">Health check items</h3>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.key} className="flex items-start justify-between gap-3 text-sm">
            <span className="font-medium text-stone-800">{findingLabel(item)}</span>
            <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${TONE[item.status]}`}>
              {STATUS_LABEL[item.status]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
