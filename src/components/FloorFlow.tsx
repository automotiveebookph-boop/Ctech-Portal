import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Mic, Camera } from "lucide-react";
import { isValidPHPhone } from "@/lib/phone";
import { supabaseFleet } from "@/lib/supabase-fleet";
import {
  addMonthsIso,
  checkinPath,
  checklistGroups,
  defaultInspection,
  formatDatePh,
  manilaToday,
  newId,
  normalizeInspection,
  reportPath,
  repairShots,
  sectionBadge,
  urgentMissingPhoto,
  type FloorPhoto,
  type FloorRecord,
  type InspectionItem,
  type InspectionStatus,
} from "@/lib/floor";
import { applyPolish, floorApi, markSms, releaseFloorJob } from "@/lib/floor-db";
import { PassportHandoff } from "@/components/PassportHandoff";

const DRAFT_KEY = "ctech-floor-draft-v1";
const PHOTO_KEY = "ctech-floor-item-photos-v1";
const field =
  "w-full rounded-2xl border-2 border-stone-300 bg-white px-4 py-3 text-base text-stone-900 outline-none focus:border-[#0F1E3A]";

type Choice = "3" | "6" | "custom";
type Draft = {
  step: 1 | 2 | 3;
  name: string;
  phone: string;
  model: string;
  plate: string;
  concern: string;
  items: InspectionItem[];
  customOn: boolean;
  customLabel: string;
  customStatus: InspectionStatus;
  customNote: string;
  customPhoto: FloorPhoto | null;
  fixNote: string;
  photos: FloorPhoto[];
  pmsChoice: Choice;
  customDate: string;
};

type Caps = { ai?: boolean; sms?: boolean; reviewUrl?: string | null };

const CONCERN_CHIPS = ["PMS", "Oil change", "Brakes", "A/C", "Check-up"];

function blankDraft(): Draft {
  const today = manilaToday();
  return {
    step: 1,
    name: "",
    phone: "",
    model: "",
    plate: "",
    concern: "",
    items: defaultInspection(),
    customOn: false,
    customLabel: "",
    customStatus: "watch",
    customNote: "",
    customPhoto: null,
    fixNote: "",
    photos: [],
    pmsChoice: "6",
    customDate: addMonthsIso(today, 4),
  };
}

function readPhotoMap(): Record<string, string> {
  if (typeof sessionStorage === "undefined") return {};
  try {
    const parsed = JSON.parse(sessionStorage.getItem(PHOTO_KEY) || "{}") as Record<string, string>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function loadDraft(): Draft {
  const base = blankDraft();
  if (typeof sessionStorage === "undefined") return base;
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<Draft>;
    const photoMap = readPhotoMap();
    const items = normalizeInspection(saved.items).map((item) => {
      const dataUrl = photoMap[item.key];
      if (!dataUrl || (item.status !== "watch" && item.status !== "urgent")) return item;
      return {
        ...item,
        photo: { id: item.photo?.id || item.key, dataUrl, kind: "repair" as const },
      };
    });
    const customUrl = photoMap.custom;
    return {
      ...base,
      ...saved,
      items,
      customPhoto:
        customUrl && (saved.customStatus === "watch" || saved.customStatus === "urgent")
          ? { id: "custom", dataUrl: customUrl, kind: "repair" }
          : null,
      photos: [],
      step: saved.step === 2 || saved.step === 3 ? saved.step : 1,
    };
  } catch {
    return base;
  }
}

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function speechCtor(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function listenOnce(): Promise<string | null> {
  const Ctor = speechCtor();
  if (!Ctor) return Promise.resolve(null);
  return new Promise((resolve) => {
    const rec = new Ctor();
    rec.lang = "fil-PH";
    rec.interimResults = false;
    rec.continuous = false;
    let settled = false;
    let transcript = "";
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    rec.onresult = (event) => {
      transcript = event.results?.[0]?.[0]?.transcript?.trim() || "";
    };
    rec.onerror = () => {
      window.setTimeout(() => finish(transcript), 400);
    };
    rec.onend = () => finish(transcript);
    try {
      rec.start();
    } catch {
      finish(null);
      return;
    }
    window.setTimeout(() => {
      try {
        rec.stop();
      } catch {
        finish("");
      }
    }, 12000);
  });
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 960 / Math.max(img.width, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("canvas"));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const data = canvas.toDataURL("image/jpeg", dataUrlLength(canvas) > 180000 ? 0.4 : 0.62);
      resolve(data.length > 220000 ? canvas.toDataURL("image/jpeg", 0.35) : data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    img.src = url;
  });
}

function dataUrlLength(canvas: HTMLCanvasElement): number {
  return canvas.toDataURL("image/jpeg", 0.62).length;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(blob);
  });
}

export function FloorFlow() {
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [caps, setCaps] = useState<Caps>({});
  const [scanning, setScanning] = useState(false);
  const [voice, setVoice] = useState<"idle" | "listening" | "uploading">("idle");
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
  const [voiceTarget, setVoiceTarget] = useState<"concern" | "fix">("concern");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<FloorRecord | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const open: Record<string, boolean> = {};
    for (const item of loadDraft().items) {
      if (item.status === "watch" || item.status === "urgent") open[item.group] = true;
    }
    return open;
  });

  useEffect(() => {
    if (result) return;
    const { photos: _photos, customPhoto: _customPhoto, ...rest } = draft;
    const slimItems = rest.items.map((item) => ({ ...item, photo: null }));
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...rest, items: slimItems }));
    const photoMap: Record<string, string> = {};
    for (const item of draft.items) {
      if (item.photo?.dataUrl) photoMap[item.key] = item.photo.dataUrl;
    }
    if (draft.customPhoto?.dataUrl) photoMap.custom = draft.customPhoto.dataUrl;
    sessionStorage.setItem(PHOTO_KEY, JSON.stringify(photoMap));
  }, [draft, result]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { session },
      } = await supabaseFleet.auth.getSession();
      const res = await fetch("/api/floor", {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      const json = (await res.json().catch(() => ({}))) as Caps;
      if (!cancelled) setCaps(json);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function patch(partial: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...partial }));
  }

  function setStatus(key: string, status: InspectionStatus) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => {
        if (item.key !== key) return item;
        const keep = status === "watch" || status === "urgent";
        return { ...item, status, note: keep ? item.note : "", photo: keep ? item.photo : null };
      }),
    }));
    if (status === "watch" || status === "urgent") {
      const group = draft.items.find((item) => item.key === key)?.group;
      if (group) setOpenGroups((current) => ({ ...current, [group]: true }));
    }
  }

  function setItemNote(key: string, note: string) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => (item.key === key ? { ...item, note } : item)),
    }));
  }

  async function setItemPhoto(key: string, file: File | undefined) {
    if (!file) return;
    try {
      const dataUrl = await compressImage(file);
      if (dataUrl.length > 250000) {
        toast.message("That photo is too big. Try again, closer to the part.");
        return;
      }
      const photo: FloorPhoto = { id: newId(), dataUrl, kind: "repair" };
      setDraft((current) => ({
        ...current,
        items: current.items.map((item) => (item.key === key ? { ...item, photo } : item)),
      }));
    } catch {
      toast.message("Couldn't use that photo.");
    }
  }

  async function onScan(file: File | undefined) {
    if (!file) return;
    setScanning(true);
    try {
      const image = await compressImage(file);
      const json = await floorApi("vision", { image });
      if (!json.ok) {
        toast.message(
          typeof json.message === "string" ? json.message : "Type the details instead.",
        );
        return;
      }
      const fields = (json.fields ?? {}) as {
        customer_name?: string;
        mobile?: string;
        vehicle_model?: string;
        plate_number?: string;
      };
      setDraft((current) => ({
        ...current,
        name: fields.customer_name || current.name,
        phone: fields.mobile || current.phone,
        model: fields.vehicle_model || current.model,
        plate: fields.plate_number || current.plate,
      }));
      toast.success("Filled what the photo showed. Check it before you continue.");
    } catch {
      toast.error("Couldn't read the photo. Type the details instead.");
    } finally {
      setScanning(false);
    }
  }

  function applyVoice(target: "concern" | "fix", text: string) {
    if (!text) return;
    setDraft((current) =>
      target === "concern"
        ? { ...current, concern: current.concern ? `${current.concern} ${text}` : text }
        : { ...current, fixNote: current.fixNote ? `${current.fixNote} ${text}` : text },
    );
  }

  async function toggleVoice(target: "concern" | "fix") {
    setVoiceTarget(target);
    if (recorder && recorder.state === "recording") {
      recorder.stop();
      setVoice("uploading");
      return;
    }
    if (voice === "listening" || voice === "uploading") return;
    if (speechCtor()) {
      setVoice("listening");
      const heard = await listenOnce();
      setVoice("idle");
      if (heard) applyVoice(target, heard);
      else toast.message("Didn't catch that. Type it instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        void (async () => {
          try {
            const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
            const audio = await blobToDataUrl(blob);
            const json = await floorApi("transcribe", { audio, mime: blob.type });
            if (json.ok && typeof json.text === "string") applyVoice(target, json.text);
            else
              toast.message(
                typeof json.message === "string" ? json.message : "Type the note instead.",
              );
          } catch {
            toast.message("Voice note didn't go through. Type it instead.");
          } finally {
            setVoice("idle");
            setRecorder(null);
          }
        })();
      };
      rec.start();
      setRecorder(rec);
      setVoice("listening");
    } catch {
      setVoice("idle");
      toast.message("Mic isn't available. Type the note instead.");
    }
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const room = 3 - draft.photos.length;
    const next: FloorPhoto[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      try {
        const dataUrl = await compressImage(file);
        if (dataUrl.length > 250000) {
          toast.message("One photo was too big and was skipped.");
          continue;
        }
        next.push({ id: newId(), dataUrl, kind: "repair" });
      } catch {
        toast.message("Couldn't use one of the photos.");
      }
    }
    if (next.length) patch({ photos: [...draft.photos, ...next].slice(0, 3) });
  }

  function itemsForSave(): InspectionItem[] {
    const core = draft.items.filter((item) => !item.custom && item.key !== "custom");
    if (draft.customOn && draft.customLabel.trim()) {
      const keep = draft.customStatus === "watch" || draft.customStatus === "urgent";
      core.push({
        key: "custom",
        group: "custom",
        label: draft.customLabel.trim(),
        status: draft.customStatus,
        note: keep ? draft.customNote : "",
        photo: keep ? draft.customPhoto : null,
        custom: true,
      });
    }
    return core;
  }

  function goNext() {
    if (draft.step === 1) {
      if (!draft.name.trim() || !draft.model.trim() || draft.plate.trim().length < 2) {
        toast.error("Name, vehicle, and plate are needed.");
        return;
      }
      if (!isValidPHPhone(draft.phone)) {
        toast.error("Enter a PH mobile, like 0917 123 4567.");
        return;
      }
      patch({ step: 2, plate: draft.plate.trim().toUpperCase() });
      return;
    }
    if (draft.step === 2) {
      const missing = urgentMissingPhoto(itemsForSave());
      if (missing.length) {
        setOpenGroups((current) => {
          const next = { ...current };
          for (const item of missing) next[item.group] = true;
          return next;
        });
        toast.error(`Photo required for Urgent: ${missing.map((item) => item.label).join(", ")}`);
        return;
      }
      patch({ step: 3 });
    }
  }

  async function complete() {
    const today = manilaToday();
    const nextPmsDate =
      draft.pmsChoice === "custom"
        ? draft.customDate
        : addMonthsIso(today, Number(draft.pmsChoice));
    if (!nextPmsDate || nextPmsDate < today) {
      toast.error("Pick a PMS date that is today or later.");
      return;
    }
    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabaseFleet.auth.getUser();
      const record = await releaseFloorJob({
        customerName: draft.name,
        customerPhone: draft.phone,
        vehicleModel: draft.model,
        plateNumber: draft.plate,
        concern: draft.concern || "General check-up",
        inspection: itemsForSave(),
        fixNote: draft.fixNote,
        photos: draft.photos,
        pmsMonths: draft.pmsChoice === "custom" ? null : Number(draft.pmsChoice),
        nextPmsDate,
        technician: user?.email || "Shop floor",
      });
      setResult(record);
      sessionStorage.removeItem(DRAFT_KEY);
      sessionStorage.removeItem(PHOTO_KEY);
      void finishOutputs(record);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't finish this car.");
    } finally {
      setSaving(false);
    }
  }

  async function finishOutputs(record: FloorRecord) {
    const tasks: Array<Promise<void>> = [];
    if (caps.ai) {
      tasks.push(
        (async () => {
          const json = await floorApi("polish", {
            customerName: record.customerName,
            plateNumber: record.plateNumber,
            phone: record.customerPhone,
            vehicleModel: record.vehicleModel,
            concern: record.concern,
            fixNote: record.fixNote,
            inspection: record.inspection,
            summary: record.summaryTaglish,
          });
          if (typeof json.summary !== "string" && typeof json.facebook !== "string") return;
          const summary = typeof json.summary === "string" ? json.summary : record.summaryTaglish;
          const facebook = typeof json.facebook === "string" ? json.facebook : undefined;
          const google = typeof json.google === "string" ? json.google : undefined;
          await applyPolish(record, { summary, facebook, google });
          setResult((current) => {
            if (!current || current.publicToken !== record.publicToken) return current;
            return {
              ...current,
              summaryTaglish: summary,
              posts: current.posts.map((post) => ({
                ...post,
                body:
                  post.channel === "facebook" && facebook
                    ? facebook
                    : post.channel === "google" && google
                      ? google
                      : post.body,
              })),
            };
          });
        })(),
      );
    }
    if (record.storage === "database") {
      tasks.push(
        (async () => {
          const json = await floorApi("sms", {
            phone: record.customerPhone,
            message: record.smsBody,
          });
          const sent = json.sent === true;
          const failed = json.mode === "failed";
          const status = sent ? "sent" : failed ? "failed" : "preview";
          const smsError = typeof json.detail === "string" ? json.detail : null;
          await markSms(record, status, smsError);
          setResult((current) =>
            current && current.publicToken === record.publicToken
              ? { ...current, smsStatus: status, smsError }
              : current,
          );
        })(),
      );
    }
    await Promise.all(tasks);
  }

  function reset() {
    setResult(null);
    setDraft(blankDraft());
    sessionStorage.removeItem(DRAFT_KEY);
    sessionStorage.removeItem(PHOTO_KEY);
  }

  if (result) return <Done record={result} onNext={reset} />;

  const title = draft.step === 1 ? "Check-in" : draft.step === 2 ? "Inspection" : "Release";
  const hint =
    draft.step === 1
      ? "About 15 seconds"
      : draft.step === 2
        ? "About 35 seconds"
        : "About 10 seconds";

  return (
    <div className="mx-auto flex min-h-[calc(100vh-56px)] max-w-md flex-col px-4 pb-28 pt-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#C9A227]">
            {draft.step} of 3 · {hint}
          </div>
          <h1 className="text-2xl font-bold text-[#0F1E3A]">{title}</h1>
        </div>
        {draft.step > 1 && (
          <button
            type="button"
            onClick={() => patch({ step: (draft.step - 1) as 1 | 2 })}
            className="min-h-11 rounded-xl px-3 text-sm font-bold text-[#0F1E3A]"
          >
            Back
          </button>
        )}
      </div>

      {draft.step === 1 && (
        <div className="space-y-3">
          <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white text-base font-bold text-[#0F1E3A]">
            <Camera className="h-5 w-5" />
            {scanning ? "Reading photo…" : "Scan job order or plate"}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              disabled={scanning}
              onChange={(event) => {
                void onScan(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          <p className="text-xs text-stone-500">
            {caps.ai
              ? "AI fills the boxes when a key is set. You can always type instead."
              : "No AI key yet — type the four boxes. The rest of the flow still works."}
          </p>
          <label className="block text-sm font-semibold" htmlFor="floor-name">
            Customer name
          </label>
          <input
            id="floor-name"
            className={field}
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            autoComplete="name"
          />
          <label className="block text-sm font-semibold" htmlFor="floor-phone">
            Mobile number
          </label>
          <input
            id="floor-phone"
            className={field}
            inputMode="tel"
            value={draft.phone}
            placeholder="09XXXXXXXXX"
            onChange={(e) => patch({ phone: e.target.value })}
            autoComplete="tel"
          />
          <label className="block text-sm font-semibold" htmlFor="floor-model">
            Vehicle model
          </label>
          <input
            id="floor-model"
            className={field}
            value={draft.model}
            placeholder="Toyota Vios"
            onChange={(e) => patch({ model: e.target.value })}
          />
          <label className="block text-sm font-semibold" htmlFor="floor-plate">
            Plate number
          </label>
          <input
            id="floor-plate"
            className={field}
            value={draft.plate}
            autoCapitalize="characters"
            onChange={(e) => patch({ plate: e.target.value.toUpperCase() })}
          />
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold" htmlFor="floor-concern">
              Customer concern
            </label>
            <button
              type="button"
              onClick={() => void toggleVoice("concern")}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-bold text-[#0F1E3A]"
            >
              <Mic className="h-4 w-4" />
              {voice === "listening" && voiceTarget === "concern" ? "Listening…" : "Voice"}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {CONCERN_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => patch({ concern: chip })}
                className={`min-h-11 rounded-full px-4 text-sm font-bold ${draft.concern === chip ? "bg-[#0F1E3A] text-white" : "bg-white text-[#0F1E3A]"}`}
              >
                {chip}
              </button>
            ))}
          </div>
          <textarea
            id="floor-concern"
            className={field}
            rows={2}
            value={draft.concern}
            placeholder="What's wrong, in a few words"
            onChange={(e) => patch({ concern: e.target.value })}
          />
        </div>
      )}

      {draft.step === 2 && (
        <div className="space-y-3">
          <p className="text-sm text-stone-600">
            Official multi-point inspection. Everything starts on Good. Open a section only when
            something needs Watch, Urgent, or N/A.
          </p>
          {checklistGroups(draft.items).map((group) => {
            const open = openGroups[group.id] === true;
            const badge = sectionBadge(group.items);
            const flagged = badge !== "All Good" && badge !== "N/A";
            return (
              <section key={group.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenGroups((current) => ({ ...current, [group.id]: !open }))}
                  className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left"
                >
                  <span className="font-bold text-[#0F1E3A]">{group.label}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${flagged ? "bg-amber-100 text-amber-950" : "bg-emerald-50 text-emerald-800"}`}
                  >
                    {badge}
                  </span>
                </button>
                {open && (
                  <div className="space-y-3 border-t border-stone-100 px-3 py-3">
                    {group.items.map((item) => (
                      <InspectionRow
                        key={item.key}
                        item={item}
                        onStatus={(status) => setStatus(item.key, status)}
                        onNote={(note) => setItemNote(item.key, note)}
                        onPhoto={(file) => void setItemPhoto(item.key, file)}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
          <button
            type="button"
            onClick={() => patch({ customOn: !draft.customOn })}
            className="min-h-12 w-full rounded-2xl border-2 border-dashed border-stone-300 bg-white text-sm font-bold text-[#0F1E3A]"
          >
            {draft.customOn ? "Remove custom finding" : "Add a custom finding"}
          </button>
          {draft.customOn && (
            <div className="rounded-2xl bg-white p-3 shadow-sm">
              <input
                className={field}
                value={draft.customLabel}
                placeholder="Finding name"
                onChange={(e) => patch({ customLabel: e.target.value })}
              />
              <div className="mt-2 flex gap-1">
                {(["good", "watch", "urgent", "na"] as InspectionStatus[]).map((status) => (
                  <Pill
                    key={status}
                    tone={status}
                    active={draft.customStatus === status}
                    onClick={() =>
                      patch({
                        customStatus: status,
                        customNote:
                          status === "watch" || status === "urgent" ? draft.customNote : "",
                        customPhoto:
                          status === "watch" || status === "urgent" ? draft.customPhoto : null,
                      })
                    }
                  >
                    {status === "good"
                      ? "Good"
                      : status === "watch"
                        ? "Watch"
                        : status === "urgent"
                          ? "Urgent"
                          : "N/A"}
                  </Pill>
                ))}
              </div>
              {(draft.customStatus === "watch" || draft.customStatus === "urgent") && (
                <>
                  <input
                    className={`${field} mt-2`}
                    value={draft.customNote}
                    placeholder="Short note, optional"
                    onChange={(e) => patch({ customNote: e.target.value })}
                  />
                  <ItemPhoto
                    status={draft.customStatus}
                    photo={draft.customPhoto}
                    onPhoto={async (file) => {
                      if (!file) return;
                      try {
                        const dataUrl = await compressImage(file);
                        patch({ customPhoto: { id: newId(), dataUrl, kind: "repair" } });
                      } catch {
                        toast.message("Couldn't use that photo.");
                      }
                    }}
                  />
                </>
              )}
            </div>
          )}
          <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-stone-300 bg-white text-base font-bold text-[#0F1E3A]">
            Add repair photo ({draft.photos.length}/3)
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="sr-only"
              onChange={(event) => {
                void addPhotos(event.target.files);
                event.target.value = "";
              }}
            />
          </label>
          {draft.photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {draft.photos.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  className="relative"
                  onClick={() =>
                    patch({ photos: draft.photos.filter((item) => item.id !== photo.id) })
                  }
                  aria-label="Remove photo"
                >
                  <img
                    src={photo.dataUrl}
                    alt=""
                    className="aspect-square w-full rounded-xl object-cover"
                  />
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold" htmlFor="floor-fix">
              What we found and fixed
            </label>
            <button
              type="button"
              onClick={() => void toggleVoice("fix")}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-[#0F1E3A]"
            >
              <Mic className="h-4 w-4" />
              {voice === "listening" && voiceTarget === "fix" ? "Listening…" : "Voice"}
            </button>
          </div>
          <textarea
            id="floor-fix"
            className={field}
            rows={2}
            value={draft.fixNote}
            placeholder="Short Taglish note"
            onChange={(e) => patch({ fixNote: e.target.value })}
          />
        </div>
      )}

      {draft.step === 3 && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-lg font-bold text-[#0F1E3A]">{draft.name}</div>
            <div className="text-sm text-stone-600">
              {draft.model} · {draft.plate}
            </div>
            <div className="mt-1 text-sm text-stone-600">{draft.concern || "General check-up"}</div>
          </div>
          <p className="text-sm font-semibold text-stone-700">Next PMS</p>
          <div className="grid grid-cols-3 gap-2">
            {(["3", "6", "custom"] as Choice[]).map((choice) => (
              <button
                key={choice}
                type="button"
                onClick={() => patch({ pmsChoice: choice })}
                className={`min-h-14 rounded-2xl text-sm font-bold ${draft.pmsChoice === choice ? "bg-[#0F1E3A] text-white" : "bg-white text-[#0F1E3A]"}`}
              >
                {choice === "custom" ? "Custom" : `${choice} months`}
              </button>
            ))}
          </div>
          {draft.pmsChoice === "custom" && (
            <input
              type="date"
              className={field}
              value={draft.customDate}
              min={manilaToday()}
              onChange={(e) => patch({ customDate: e.target.value })}
            />
          )}
          <p className="text-sm text-stone-500">
            Due{" "}
            {formatDatePh(
              draft.pmsChoice === "custom"
                ? draft.customDate
                : addMonthsIso(manilaToday(), Number(draft.pmsChoice)),
            )}
            . The reminder uses this date.
          </p>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-stone-100 p-4">
        <div className="mx-auto max-w-md">
          {draft.step < 3 ? (
            <button
              type="button"
              onClick={goNext}
              className="min-h-14 w-full rounded-2xl bg-[#C9A227] text-lg font-bold text-[#0F1E3A]"
            >
              Next
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void complete()}
              className="min-h-16 w-full rounded-2xl bg-[#0F1E3A] text-lg font-bold text-white disabled:opacity-60"
            >
              {saving ? "Saving…" : "Job Complete"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function InspectionRow({
  item,
  onStatus,
  onNote,
  onPhoto,
}: {
  item: InspectionItem;
  onStatus: (status: InspectionStatus) => void;
  onNote: (note: string) => void;
  onPhoto: (file: File | undefined) => void;
}) {
  const flagged = item.status === "watch" || item.status === "urgent";
  const needsPhoto = item.status === "urgent" && !item.photo?.dataUrl;
  return (
    <div className={`rounded-xl p-2 ${needsPhoto ? "bg-red-50" : ""}`}>
      <div className="mb-2 text-sm font-semibold text-[#0F1E3A]">{item.label}</div>
      <div className="flex gap-1">
        {(["good", "watch", "urgent", "na"] as InspectionStatus[]).map((status) => (
          <Pill
            key={status}
            tone={status}
            active={item.status === status}
            onClick={() => onStatus(status)}
          >
            {status === "good"
              ? "Good"
              : status === "watch"
                ? "Watch"
                : status === "urgent"
                  ? "Urgent"
                  : "N/A"}
          </Pill>
        ))}
      </div>
      {flagged && (
        <>
          <input
            className={`${field} mt-2`}
            value={item.note || ""}
            placeholder="What's worn or needed (optional)"
            onChange={(event) => onNote(event.target.value)}
          />
          <ItemPhoto status={item.status} photo={item.photo} onPhoto={onPhoto} />
        </>
      )}
    </div>
  );
}

function ItemPhoto({
  status,
  photo,
  onPhoto,
}: {
  status: InspectionStatus;
  photo?: FloorPhoto | null;
  onPhoto: (file: File | undefined) => void;
}) {
  const required = status === "urgent";
  const missing = required && !photo?.dataUrl;
  return (
    <div className="mt-2">
      <label
        className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 text-sm font-bold ${missing ? "border-red-400 text-red-800" : "border-stone-300 text-[#0F1E3A]"}`}
      >
        <Camera className="h-4 w-4" />
        {photo?.dataUrl
          ? "Retake photo"
          : required
            ? "Photo required for Urgent"
            : "Optional photo"}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(event) => {
            onPhoto(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {photo?.dataUrl && (
        <img src={photo.dataUrl} alt="" className="mt-2 h-20 w-20 rounded-lg object-cover" />
      )}
    </div>
  );
}

function Pill({
  tone,
  active,
  onClick,
  children,
}: {
  tone: InspectionStatus;
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  const idle =
    tone === "good"
      ? "border-emerald-200 text-emerald-800"
      : tone === "watch"
        ? "border-amber-200 text-amber-800"
        : tone === "na"
          ? "border-stone-200 text-stone-600"
          : "border-red-200 text-red-800";
  const on =
    tone === "good"
      ? "border-emerald-600 bg-emerald-600 text-white"
      : tone === "watch"
        ? "border-amber-500 bg-amber-500 text-white"
        : tone === "na"
          ? "border-stone-500 bg-stone-500 text-white"
          : "border-red-600 bg-red-600 text-white";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 flex-1 rounded-xl border-2 px-1 text-xs font-bold ${active ? on : `bg-white ${idle}`}`}
    >
      {children}
    </button>
  );
}

function Done({ record, onNext }: { record: FloorRecord; onNext: () => void }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const reportUrl = `${origin}${reportPath(record.publicToken)}`;
  const checkinUrl = `${origin}${checkinPath(record.publicToken)}`;

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-3 px-4 py-4 pb-10">
      <h1 className="text-2xl font-bold text-[#0F1E3A]">Car released</h1>
      <p className="text-sm text-stone-600">
        One record, five outputs. Nothing was posted to Facebook.
      </p>
      {record.storage === "preview" && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {record.retentionNote}
        </p>
      )}
      <Output n={1} title="Shop database">
        {record.storage === "database"
          ? "Customer, vehicle, inspection, photos, and the completed job are saved."
          : "Stored on this phone so you can still open the report and check-in links here."}
      </Output>
      <Output n={2} title="Customer report">
        <p className="break-all text-sm">{reportUrl}</p>
        <div className="mt-2 flex gap-2">
          <a
            href={reportUrl}
            className="min-h-11 flex-1 rounded-xl bg-[#0F1E3A] px-3 py-3 text-center text-sm font-bold text-white"
          >
            Open
          </a>
          <button
            type="button"
            onClick={() => void copy(reportUrl, "Report link")}
            className="min-h-11 flex-1 rounded-xl bg-stone-200 text-sm font-bold"
          >
            Copy
          </button>
        </div>
      </Output>
      <Output n={3} title="Posts — approve before anything goes out">
        {repairShots(record.inspection, record.photos).length > 0 && (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {repairShots(record.inspection, record.photos).map((shot) => (
              <img
                key={shot.id}
                src={shot.dataUrl}
                alt={shot.label}
                className="aspect-square w-full rounded-lg object-cover"
              />
            ))}
          </div>
        )}
        {record.posts.map((post) => (
          <div key={post.channel} className="mt-2">
            <div className="text-xs font-bold uppercase text-stone-500">{post.channel}</div>
            <p className="mt-1 whitespace-pre-wrap text-sm">{post.body}</p>
            <button
              type="button"
              onClick={() => void copy(post.body, "Post")}
              className="mt-1 min-h-11 text-sm font-bold text-[#0F1E3A]"
            >
              Copy
            </button>
          </div>
        ))}
        <Link
          to="/floor/content"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[#0F1E3A]"
        >
          Open the approve queue
        </Link>
      </Output>
      <Output n={4} title="Same-day check-in">
        <p className="text-sm">
          {record.smsStatus === "sent"
            ? "SMS sent."
            : record.smsStatus === "failed"
              ? record.smsError || "SMS failed. Use the preview link."
              : "SMS was not sent. Open the live preview on this phone."}
        </p>
        <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{record.smsBody}</p>
        <a
          href={checkinUrl}
          className="mt-2 inline-flex min-h-11 items-center font-bold text-[#0F1E3A]"
        >
          Open check-in preview
        </a>
      </Output>
      <Output n={5} title="Vehicle Passport">
        <PassportHandoff
          vehicleId={record.vehicleId}
          plateNumber={record.plateNumber}
          vehicleModel={record.vehicleModel}
          ownerName={record.customerName}
          phone={record.customerPhone}
          nextPmsDate={record.nextPmsDate}
        />
      </Output>
      <Output n={6} title="PMS reminder">
        <p className="text-sm">
          Next visit {formatDatePh(record.nextPmsDate)}
          {record.pmsMonths ? ` · ${record.pmsMonths} months` : ""}.
        </p>
        <p className="mt-1 text-sm text-stone-600">
          {record.retentionNote || "Queued on the retention clock for 9:00 AM Manila on that date."}
        </p>
        <Link
          to="/admin/walkin/reminders"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[#0F1E3A]"
        >
          Service Reminders
        </Link>
      </Output>
      <button
        type="button"
        onClick={onNext}
        className="min-h-14 w-full rounded-2xl bg-[#C9A227] text-lg font-bold text-[#0F1E3A]"
      >
        Next car
      </button>
    </div>
  );
}

function Output({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold text-[#0F1E3A]">
        {n}. {title}
      </h2>
      <div className="mt-1">{children}</div>
    </section>
  );
}
