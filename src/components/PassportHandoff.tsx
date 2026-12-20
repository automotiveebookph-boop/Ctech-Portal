import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { qrSvg } from "@/lib/qr";
import { passportShareMessage, passportUrl } from "@/lib/passport";
import { staffPassportToken } from "@/lib/passport-db";

export function PassportHandoff({
  vehicleId,
  plateNumber,
  vehicleModel,
  ownerName,
  phone,
  nextPmsDate,
  compact = false,
}: {
  vehicleId?: string | null;
  plateNumber: string;
  vehicleModel: string;
  ownerName?: string | null;
  phone?: string | null;
  nextPmsDate?: string | null;
  compact?: boolean;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!plateNumber.trim()) return;
      const result = await staffPassportToken({
        vehicleId,
        plateNumber,
        vehicleModel,
        ownerName,
        phone,
        nextPmsDate,
      });
      if (cancelled) return;
      setToken(result.token);
      setWarning(result.warning);
    })();
    return () => {
      cancelled = true;
    };
  }, [vehicleId, plateNumber, vehicleModel, ownerName, phone, nextPmsDate]);

  const url = token ? passportUrl(token) : "";
  const svg = useMemo(() => (url ? qrSvg(url, 220) : ""), [url]);

  async function copyLink() {
    if (!token) return;
    setBusy(true);
    const message = passportShareMessage({
      ownerName,
      vehicleModel,
      plateNumber,
      url,
    });
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Vehicle Pass link copied");
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
    setBusy(false);
  }

  function printCard() {
    setPrintOpen(true);
    window.setTimeout(() => window.print(), 250);
  }

  if (!plateNumber.trim()) return null;

  return (
    <div className={compact ? "space-y-2" : "rounded-2xl bg-white p-4 shadow-sm"}>
      {!compact && <h2 className="font-bold text-[#0F1E3A]">Vehicle Passport</h2>}
      <p className={compact ? "text-xs text-stone-500" : "mt-1 text-sm text-stone-600"}>
        Permanent passwordless link for live status, inspection, and service history.
      </p>
      {warning && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-950">{warning}</p>}
      {url && <p className="mt-2 break-all text-xs text-stone-600">{url}</p>}
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={!token || busy}
          onClick={() => void copyLink()}
          className="min-h-11 flex-1 rounded-xl bg-[#0F1E3A] px-3 text-sm font-bold text-white disabled:opacity-60"
        >
          Copy Vehicle Pass Link
        </button>
        <button
          type="button"
          disabled={!token}
          onClick={() => setPrintOpen(true)}
          className="min-h-11 flex-1 rounded-xl border-2 border-[#0F1E3A] px-3 text-sm font-bold text-[#0F1E3A] disabled:opacity-60"
        >
          Print QR
        </button>
      </div>
      {token && (
        <a href={url} className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[#0F1E3A]">
          Open passport
        </a>
      )}

      {printOpen && token && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl print:max-w-none print:rounded-none print:shadow-none">
            <div className="passport-print-card text-center">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#C9A227]">C-Tech Automotive</p>
              <h2 className="mt-1 text-xl font-bold text-[#0F1E3A]">Vehicle Passport</h2>
              <p className="mt-2 text-base font-bold text-[#0F1E3A]">{vehicleModel}</p>
              <p className="mt-1 font-mono text-lg font-bold tracking-wide text-[#0F1E3A]">{plateNumber}</p>
              <img
                className="mx-auto mt-4"
                src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`}
                alt="Vehicle passport QR code"
                width={220}
                height={220}
              />
              <p className="mt-3 text-sm font-semibold text-stone-700">Scan for Live Status & Service History</p>
              <p className="mt-1 break-all text-[11px] text-stone-500">{url}</p>
            </div>
            <div className="mt-4 flex gap-2 print:hidden">
              <button
                type="button"
                onClick={printCard}
                className="min-h-11 flex-1 rounded-xl bg-[#0F1E3A] text-sm font-bold text-white"
              >
                Print card
              </button>
              <button
                type="button"
                onClick={() => setPrintOpen(false)}
                className="min-h-11 flex-1 rounded-xl bg-stone-200 text-sm font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .passport-print-card, .passport-print-card * { visibility: visible; }
          .passport-print-card { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>
    </div>
  );
}
