import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { firstName } from "@/lib/quotation-message";
import { loadCheckin, submitCheckin } from "@/lib/floor-db";

export const Route = createFileRoute("/checkin/$token")({
  head: () => ({ meta: [{ title: "Kamusta ang service? — C-Tech Automotive" }] }),
  component: CheckinPage,
});

function CheckinPage() {
  const { token } = Route.useParams();
  const [state, setState] = useState<"loading" | "missing" | "ask" | "unhappy" | "done">("loading");
  const [name, setName] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [preview, setPreview] = useState(false);
  const [reviewUrl, setReviewUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [message, setMessage] = useState("");
  const [doneSentiment, setDoneSentiment] = useState<"happy" | "unhappy" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [checkin, status] = await Promise.all([
        loadCheckin(token),
        fetch("/api/floor").then((res) => res.json() as Promise<{ reviewUrl?: string | null }>),
      ]);
      if (cancelled) return;
      setReviewUrl(status.reviewUrl || null);
      if (!checkin.found) {
        setState("missing");
        return;
      }
      setName(checkin.customerName);
      setVehicle(checkin.vehicleModel);
      setPreview(checkin.source === "preview");
      setDoneSentiment(checkin.sentiment);
      setState(checkin.sentiment ? "done" : "ask");
      if (checkin.sentiment) setMessage("Salamat, naitala na po namin ang sagot ninyo.");
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function choose(sentiment: "happy" | "unhappy") {
    if (sentiment === "unhappy") {
      setState("unhappy");
      return;
    }
    setBusy(true);
    const result = await submitCheckin(token, "happy", "");
    setMessage(result.message);
    setPreview(result.mode === "preview");
    setDoneSentiment("happy");
    setBusy(false);
    if (!result.ok) return;
    if (reviewUrl && !result.already) {
      window.location.assign(reviewUrl);
      return;
    }
    setState("done");
  }

  async function sendFeedback() {
    setBusy(true);
    const result = await submitCheckin(token, "unhappy", feedback);
    setMessage(result.message);
    setPreview(result.mode === "preview");
    setDoneSentiment("unhappy");
    setBusy(false);
    if (result.ok) setState("done");
  }

  if (state === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-stone-500">
        Loading…
      </div>
    );
  }
  if (state === "missing") {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#0F1E3A]">Check-in link not found</h1>
          <p className="mt-2 text-sm text-stone-600">
            On a preview without the database migration, open this on the same phone that released
            the car.
          </p>
        </div>
      </div>
    );
  }

  const who = firstName(name);
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-8">
      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C9A227]">
        C-Tech Automotive
      </div>
      <h1 className="mt-2 text-3xl font-bold text-[#0F1E3A]">Kamusta po ang service namin?</h1>
      <p className="mt-2 text-base text-stone-600">
        {who ? `${who}, ` : ""}
        {vehicle ? `para sa ${vehicle}. ` : ""}
        Isang tap lang.
      </p>
      {preview && state !== "done" && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Preview on this phone. A real SMS is not sent until an SMS key is configured.
        </p>
      )}
      {state === "ask" && (
        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void choose("happy")}
            className="min-h-16 w-full rounded-2xl bg-emerald-600 text-lg font-bold text-white"
          >
            Masaya — Google review
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void choose("unhappy")}
            className="min-h-16 w-full rounded-2xl bg-white text-lg font-bold text-[#0F1E3A] shadow-sm"
          >
            May problema — private lang
          </button>
        </div>
      )}
      {state === "unhappy" && (
        <div className="mt-6 space-y-3">
          <label className="text-sm font-semibold" htmlFor="checkin-feedback">
            Ano po ang hindi okay? Hindi ito mapo-post sa Google.
          </label>
          <textarea
            id="checkin-feedback"
            className="w-full rounded-2xl border-2 border-stone-300 px-4 py-3 text-base"
            rows={4}
            value={feedback}
            onChange={(event) => setFeedback(event.target.value)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendFeedback()}
            className="min-h-14 w-full rounded-2xl bg-[#0F1E3A] text-base font-bold text-white"
          >
            Ipadala sa shop
          </button>
        </div>
      )}
      {state === "done" && (
        <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
          <p className="text-base font-semibold text-[#0F1E3A]">{message || "Salamat po."}</p>
          {doneSentiment === "happy" && !reviewUrl && (
            <p className="mt-2 text-sm text-stone-600">
              The Google review link is not configured yet. Happy replies are still recorded, and
              nothing is posted publicly. Add CTECH_GOOGLE_REVIEW_URL before this goes live.
            </p>
          )}
          {preview && (
            <p className="mt-2 text-sm text-stone-500">
              Preview on this phone. No SMS or Telegram was sent.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
