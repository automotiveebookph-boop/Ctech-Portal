import type { InspectionItem, InspectionStatus, PublicReport } from "@/lib/floor";
import { STATUS_LABEL, formatDatePh, inspectionBlurb } from "@/lib/floor";
import { BUSINESS } from "@/lib/business";
import { firstName } from "@/lib/quotation-message";

const TONE: Record<InspectionStatus, string> = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-900",
  watch: "border-amber-200 bg-amber-50 text-amber-950",
  urgent: "border-red-200 bg-red-50 text-red-900",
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
  const groups: InspectionStatus[] = ["urgent", "watch", "good"];
  const who = firstName(report.customerName);
  return (
    <div className="mx-auto min-h-screen max-w-md bg-stone-50 px-4 py-6 text-stone-900">
      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C9A227]">
        C-Tech Automotive
      </div>
      <h1 className="mt-1 text-2xl font-bold text-[#0F1E3A]">Inspection report</h1>
      <p className="mt-2 text-base text-stone-600">
        {who ? `Hi ${who}. ` : ""}
        Ito ang nakita namin sa {report.vehicleModel}
        {report.plateNumber ? ` (${report.plateNumber})` : ""}.
      </p>
      {report.nextPmsDate && (
        <p className="mt-2 text-sm font-semibold text-[#0F1E3A]">
          Next PMS: {formatDatePh(report.nextPmsDate)}
        </p>
      )}

      <div className="mt-5 space-y-3">
        {groups.map((status) => {
          const items = report.inspection.filter((item) => item.status === status);
          if (!items.length) return null;
          return (
            <section key={status} className={`rounded-2xl border p-4 ${TONE[status]}`}>
              <h2 className="text-lg font-bold">{STATUS_LABEL[status]}</h2>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                {items.map((item: InspectionItem) => (
                  <li key={item.key}>
                    <span className="font-semibold">{item.label}.</span> {inspectionBlurb(item)}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {report.summary && (
        <section className="mt-4 whitespace-pre-wrap rounded-2xl bg-white p-4 text-sm leading-relaxed shadow-sm">
          {report.summary}
        </section>
      )}

      {report.photos.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {report.photos.map((photo) => (
            <img
              key={photo.id}
              src={photo.dataUrl}
              alt="Repair photo"
              className="aspect-square w-full rounded-xl object-cover"
            />
          ))}
        </div>
      )}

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
