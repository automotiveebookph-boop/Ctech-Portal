import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { formatDatePh, reportPath, type ContentPost, type RepairShot } from "@/lib/floor";
import {
  loadQueue,
  markFeedbackSeen,
  savePost,
  type QueueData,
  type QueueJob,
} from "@/lib/floor-db";

export function FloorQueue() {
  const [data, setData] = useState<QueueData | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function refresh() {
    setData(await loadQueue());
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next = await loadQueue();
      if (!cancelled) setData(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function copy(post: ContentPost) {
    try {
      await navigator.clipboard.writeText(post.body);
      toast.success(
        "Copied. Paste it into Facebook or Google yourself — nothing is published from here.",
      );
      await savePost(post, { copiedAt: new Date().toISOString() });
      await refresh();
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
  }

  async function approve(post: ContentPost) {
    setBusy(post.id);
    try {
      await savePost(post, { status: "approved", body: drafts[post.id] ?? post.body });
      toast.success("Approved. Still not posted anywhere.");
      setEditing(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(null);
    }
  }

  async function saveEdit(post: ContentPost) {
    setBusy(post.id);
    try {
      await savePost(post, { body: drafts[post.id] ?? post.body, status: "draft" });
      setEditing(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(null);
    }
  }

  async function noteFeedback(job: QueueJob) {
    setBusy(job.id);
    try {
      await markFeedbackSeen(job);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update.");
    } finally {
      setBusy(null);
    }
  }

  if (!data) return <p className="px-4 py-8 text-center text-stone-500">Loading posts…</p>;

  const feedback = data.jobs.filter(
    (job) => job.checkinSentiment === "unhappy" && !job.feedbackSeenAt,
  );
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-4">
      <h1 className="text-2xl font-bold text-[#0F1E3A]">Post queue</h1>
      <p className="text-sm text-stone-600">
        Approve, edit, or copy. Facebook and Google are never published from this screen. Names and
        plates stay out of the draft.
      </p>
      {data.mode !== "database" && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Some jobs are only on this phone until the floor-jobs migration is applied.
        </p>
      )}

      {feedback.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold text-red-800">Private feedback — call them</h2>
          {feedback.map((job) => (
            <article key={job.id} className="rounded-2xl border border-red-200 bg-red-50 p-4">
              <div className="font-bold text-red-950">{job.customerName}</div>
              <div className="text-sm text-red-900">
                {job.vehicleModel} · {job.plateNumber}
              </div>
              <p className="mt-2 text-sm">
                {job.checkinFeedback || "They said the visit was not okay, with no extra note."}
              </p>
              <button
                type="button"
                disabled={busy === job.id}
                onClick={() => void noteFeedback(job)}
                className="mt-3 min-h-11 rounded-xl bg-red-800 px-4 text-sm font-bold text-white"
              >
                Noted
              </button>
            </article>
          ))}
        </section>
      )}

      <section className="space-y-3">
        {data.posts.length === 0 && (
          <p className="text-sm text-stone-500">No drafts yet. Finish a car on the shop floor.</p>
        )}
        {data.posts.map((post) => {
          const body = drafts[post.id] ?? post.body;
          const open = editing === post.id;
          return (
            <article key={post.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-[#0F1E3A]">
                  {post.channel === "facebook" ? "Facebook" : "Google Business"} ·{" "}
                  {post.vehicleModel || "Repair"}
                </h2>
                <span className="text-xs font-bold uppercase text-stone-500">{post.status}</span>
              </div>
              {open ? (
                <textarea
                  className="mt-2 w-full rounded-xl border-2 border-stone-300 p-3 text-sm"
                  rows={6}
                  value={body}
                  onChange={(event) =>
                    setDrafts((current) => ({ ...current, [post.id]: event.target.value }))
                  }
                />
              ) : (
                <p className="mt-2 whitespace-pre-wrap text-sm">{post.body}</p>
              )}
              <RepairThumbs
                shots={data.jobs.find((job) => job.token === post.floorToken)?.repairPhotos ?? []}
              />
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy === post.id}
                  onClick={() => {
                    setDrafts((current) => ({ ...current, [post.id]: post.body }));
                    setEditing(open ? null : post.id);
                  }}
                  className="min-h-12 rounded-xl bg-stone-100 text-sm font-bold"
                >
                  {open ? "Close" : "Edit"}
                </button>
                <button
                  type="button"
                  disabled={busy === post.id}
                  onClick={() => void (open ? saveEdit({ ...post, body }) : copy(post))}
                  className="min-h-12 rounded-xl bg-stone-200 text-sm font-bold"
                >
                  {open ? "Save" : "Copy"}
                </button>
                <button
                  type="button"
                  disabled={busy === post.id}
                  onClick={() => void approve({ ...post, body })}
                  className="min-h-12 rounded-xl bg-[#0F1E3A] text-sm font-bold text-white"
                >
                  Approve
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-[#0F1E3A]">Recent floor jobs</h2>
        {data.jobs.map((job) => (
          <article key={job.id} className="rounded-2xl bg-white p-4 text-sm shadow-sm">
            <div className="font-bold text-[#0F1E3A]">{job.customerName}</div>
            <div className="text-stone-600">
              {job.vehicleModel} · {job.plateNumber}
            </div>
            <div className="mt-1 text-stone-500">
              PMS {job.nextPmsDate ? formatDatePh(job.nextPmsDate) : "—"} · SMS {job.smsStatus}
              {job.storage === "preview" ? " · this phone" : ""}
            </div>
            {job.retentionNote && <p className="mt-1 text-stone-600">{job.retentionNote}</p>}
            {job.messages.length > 0 && (
              <ul className="mt-2 space-y-1">
                {job.messages.map((message) => (
                  <li key={message.id}>
                    <span className="font-semibold">
                      {message.kind === "approve" ? "Approved" : "Message"}:
                    </span>{" "}
                    {message.body}
                  </li>
                ))}
              </ul>
            )}
            <RepairThumbs shots={job.repairPhotos} />
            <a
              href={`${origin}${reportPath(job.token)}`}
              className="mt-2 inline-flex min-h-11 items-center font-bold text-[#0F1E3A]"
            >
              Open report
            </a>
          </article>
        ))}
      </section>
      <Link to="/floor" className="inline-flex min-h-12 items-center font-bold text-[#0F1E3A]">
        New car
      </Link>
    </div>
  );
}

function RepairThumbs({ shots }: { shots: RepairShot[] }) {
  if (!shots.length) return null;
  return (
    <div className="mt-3">
      <div className="text-xs font-bold uppercase text-stone-500">
        Repair photos to attach — no name or plate
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {shots.map((shot) => (
          <figure key={shot.id}>
            <img
              src={shot.dataUrl}
              alt={shot.label}
              className="aspect-square w-full rounded-lg object-cover"
            />
            <figcaption className="mt-1 text-xs text-stone-500">{shot.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
