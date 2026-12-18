import type { ContentPost, FloorMessage, FloorRecord } from "@/lib/floor";

const KEY = "ctech-floor-preview-v1";

function readAll(): Record<string, FloorRecord> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FloorRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(jobs: Record<string, FloorRecord>): void {
  const list = Object.values(jobs)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);
  const slim = (dropPhotos: boolean): Record<string, FloorRecord> =>
    Object.fromEntries(
      list.map((job) => [
        job.publicToken,
        dropPhotos
          ? {
              ...job,
              photos: [],
              inspection: job.inspection.map((item) => ({ ...item, photo: null })),
            }
          : job,
      ]),
    );
  try {
    localStorage.setItem(KEY, JSON.stringify(slim(false)));
  } catch {
    try {
      localStorage.setItem(KEY, JSON.stringify(slim(true)));
    } catch {
      // This phone cannot store another preview job. The done screen still shows the links.
    }
  }
}

export function savePreviewJob(job: FloorRecord): void {
  const all = readAll();
  all[job.publicToken] = job;
  writeAll(all);
}

export function readPreviewJob(token: string): FloorRecord | null {
  return readAll()[token] ?? null;
}

export function listPreviewJobs(): FloorRecord[] {
  return Object.values(readAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function updatePreviewJob(
  token: string,
  patch: (job: FloorRecord) => FloorRecord,
): FloorRecord | null {
  const current = readPreviewJob(token);
  if (!current) return null;
  const next = patch(current);
  savePreviewJob(next);
  return next;
}

export function updatePreviewPost(post: ContentPost, patch: Partial<ContentPost>): void {
  updatePreviewJob(post.floorToken, (job) => ({
    ...job,
    posts: job.posts.map((item) => (item.id === post.id ? { ...item, ...patch } : item)),
  }));
}

export function addPreviewMessage(token: string, message: FloorMessage): void {
  updatePreviewJob(token, (job) => ({ ...job, messages: [...job.messages, message].slice(-20) }));
}
