import type { InspectionItem, InspectionStatus, PublicReport } from "@/lib/floor";
import {
  STATUS_LABEL,
  checklistGroups,
  formatDatePh,
  inspectionBlurb,
  sectionBadge,
} from "@/lib/floor";
import { BUSINESS } from "@/lib/business";
import { firstName } from "@/lib/quotation-message";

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

export function InspectionReport({
  report,
  notice,
  busy,
  onApprove,
  onMessage,
}: {
  report: PublicReport;
  notice?: string | null;
  busy?: boolean;
  onApprove?: () => void;
  onMessage?: (body: string) => void;
}) {
  const who = firstName(report.customerName);
  const urgent = report.inspection.filter((item) => item.status === "urgent");
  const watch = report.inspection.filter((item) => item.status === "watch");
  const extraPhotos = report.photos.filter(
    (photo) => !report.inspection.some((item) => item.photo?.id === photo.id),
  );
  return (
    <div className="mx-auto min-h-screen max-w-md bg-stone-50 px-4 py-6 text-stone-900">
      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C9A227]">
        C-Tech Automotive
      </div>
      <h1 className="mt-1 text-2xl font-bold text-[#0F1E3A]">Vehicle inspection</h1>
      <p className="mt-2 text-base text-stone-600">
        {who ? `Hi ${who}. ` : ""}
        Official multi-point check for {report.vehicleModel}
        {report.plateNumber ? ` (${report.plateNumber})` : ""}.
      </p>
      {report.nextPmsDate && (
        <p className="mt-2 text-sm font-semibold text-[#0F1E3A]">
          Next PMS: {formatDatePh(report.nextPmsDate)}
        </p>
      )}

      <FindingList title="Urgent Now" tone="urgent" items={urgent} />
      <FindingList title="Watch Soon" tone="watch" items={watch} />
      {urgent.length === 0 && watch.length === 0 && (
        <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Walang Urgent o Watch. Ang na-check ay Good o hindi applicable.
        </p>
      )}

      {report.summary && (
        <section className="mt-4 whitespace-pre-wrap rounded-2xl bg-white p-4 text-sm leading-relaxed shadow-sm">
          {report.summary}
        </section>
      )}

      {extraPhotos.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {extraPhotos.map((photo) => (
            <img
              key={photo.id}
              src={photo.dataUrl}
              alt="Repair photo"
              className="aspect-square w-full rounded-xl object-cover"
            />
          ))}
        </div>
      )}

      <h2 className="mb-2 mt-6 text-lg font-bold text-[#0F1E3A]">Multi-point vehicle inspection</h2>
      <div className="space-y-3">
        {checklistGroups(report.inspection).map((group) => (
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
                    <span className="font-medium text-stone-800">{item.label}</span>
                    {item.note?.trim() && (item.status === "watch" || item.status === "urgent") && (
                      <span className="mt-0.5 block text-stone-500">{item.note}</span>
                    )}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${TONE[item.status]}`}
                  >
                    {STATUS_LABEL[item.status]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {notice && (
        <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>
      )}

      {onApprove && onMessage && (
        <ReportReply busy={busy} onApprove={onApprove} onMessage={onMessage} />
      )}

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
  items: InspectionItem[];
}) {
  if (!items.length) return null;
  return (
    <section className={`mt-4 rounded-2xl border p-4 ${PANEL[tone]}`}>
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="mt-2 space-y-3 text-sm leading-relaxed">
        {items.map((item) => (
          <li key={item.key}>
            <div>
              <span className="font-semibold">{item.label}.</span> {inspectionBlurb(item)}
              {item.note?.trim() && <span className="mt-1 block">Note: {item.note.trim()}</span>}
            </div>
            {item.photo?.dataUrl && (
              <img
                src={item.photo.dataUrl}
                alt={item.label}
                className="mt-2 h-28 w-full rounded-xl object-cover"
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReportReply({
  busy,
  onApprove,
  onMessage,
}: {
  busy?: boolean;
  onApprove: () => void;
  onMessage: (body: string) => void;
}) {
  return (
    <form
      className="mt-5 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        onMessage(String(data.get("message") || ""));
        event.currentTarget.reset();
      }}
    >
      <button
        type="button"
        disabled={busy}
        onClick={onApprove}
        className="min-h-14 w-full rounded-2xl bg-[#0F1E3A] text-base font-bold text-white disabled:opacity-60"
      >
        Okay, salamat
      </button>
      <label className="block text-sm font-semibold text-stone-700" htmlFor="report-message">
        May tanong ako
      </label>
      <textarea
        id="report-message"
        name="message"
        rows={3}
        maxLength={1000}
        placeholder="Hal. Puwede bang sa Sabado ang preno?"
        className="w-full rounded-2xl border-2 border-stone-300 px-4 py-3 text-base"
      />
      <button
        type="submit"
        disabled={busy}
        className="min-h-12 w-full rounded-2xl border-2 border-[#0F1E3A] text-base font-bold text-[#0F1E3A] disabled:opacity-60"
      >
        Send message
      </button>
    </form>
  );
}
