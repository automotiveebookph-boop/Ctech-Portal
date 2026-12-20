import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { InspectionReport } from "@/components/InspectionReport";
import type { PublicReport } from "@/lib/floor";
import { loadPublicReport, submitCustomerNote } from "@/lib/floor-db";

export const Route = createFileRoute("/inspect/$token")({
  head: () => ({ meta: [{ title: "Your Inspection — C-Tech Automotive" }] }),
  component: InspectPage,
});

function InspectPage() {
  const { token } = Route.useParams();
  const [report, setReport] = useState<PublicReport | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next = await loadPublicReport(token);
      if (!cancelled) setReport(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function send(kind: "approve" | "message", body: string) {
    setBusy(true);
    const result = await submitCustomerNote(token, kind, body);
    setNotice(result.message);
    if (result.ok) {
      const next = await loadPublicReport(token);
      setReport(next);
    }
    setBusy(false);
  }

  if (report === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-stone-500">
        Loading report…
      </div>
    );
  }
  if (!report) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#0F1E3A]">Report not on this phone</h1>
          <p className="mt-2 text-sm text-stone-600">
            Open this link on the phone that finished the job, or ask the shop to apply the database
            migration so the link works everywhere.
          </p>
        </div>
      </div>
    );
  }
  return (
    <InspectionReport
      report={report}
      notice={notice}
      busy={busy}
      onApprove={() => void send("approve", "")}
      onMessage={(body) => void send("message", body)}
    />
  );
}
