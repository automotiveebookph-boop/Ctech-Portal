import { createClient } from "@supabase/supabase-js";
import { jsonResponse } from "@/lib/cors";

function respond(body: unknown, status = 200, extra?: Headers): Response {
  return jsonResponse(body, status, extra);
}
import {
  containsPii,
  draftSocialPosts,
  redactShopText,
  taglishSummary,
  type InspectionItem,
} from "@/lib/floor";
import { isValidPHPhone, normalizePHPhone } from "@/lib/phone";
import { smsConfigured, sendShopSms } from "@/server/sms.server";
import { ConfigError, getFleetAdmin } from "@/server/fleet-admin.server";
import { sendTelegram, telegramConfigured } from "@/server/telegram.server";

const FLEET_URL = "https://azcrctokesvpwxdptatl.supabase.co";
const FLEET_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF6Y3JjdG9rZXN2cHd4ZHB0YXRsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3NTc5NzMsImV4cCI6MjA5NDMzMzk3M30.Z_Lvnb2bW5qXMr4yZiSuD2D7ggDvLpffH5Y4SDLp_cU";

const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map<string, number[]>();

function allow(key: string, max: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

function llmKey(): string {
  return process.env.LLM_API_KEY?.trim() || "";
}

function llmBase(): string {
  return (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
}

function reviewUrl(): string | null {
  const raw = process.env.CTECH_GOOGLE_REVIEW_URL?.trim() || "";
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  return raw;
}

async function requireStaff(
  request: Request,
): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return { ok: false, status: 401, error: "Sign in required." };
  const client = createClient(FLEET_URL, FLEET_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return { ok: false, status: 401, error: "Sign in required." };
  const role = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (role.data?.role !== "admin" && role.data?.role !== "technician") {
    return { ok: false, status: 403, error: "Staff only." };
  }
  return { ok: true, userId: data.user.id };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

async function completeJson(system: string, user: string, image?: string): Promise<string> {
  const key = llmKey();
  if (!key) throw new Error("LLM_API_KEY is not set.");
  const model = image
    ? process.env.LLM_VISION_MODEL || process.env.LLM_MODEL || "gpt-4o-mini"
    : process.env.LLM_MODEL || "gpt-4o-mini";
  const content = image
    ? [
        { type: "text", text: user },
        { type: "image_url", image_url: { url: image } },
      ]
    : user;
  const res = await fetch(`${llmBase()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: "system", content: system },
        { role: "user", content },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 240);
    throw new Error(`LLM ${res.status}: ${detail}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? "";
}

function parseJson(content: string): Record<string, unknown> | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(content.slice(start, end + 1)) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function vision(image: string): Promise<Response> {
  if (!llmKey()) {
    return respond({
      ok: false,
      fallback: true,
      message:
        "AI scan needs an API key. Type the name, mobile, vehicle, and plate — it still takes a few seconds.",
    });
  }
  if (!image.startsWith("data:image/") || image.length > 2_000_000) {
    return respond(
      {
        ok: false,
        fallback: true,
        message: "That photo is too large or not an image. Type the details instead.",
      },
      400,
    );
  }
  try {
    const content = await completeJson(
      "You read a Philippine auto shop job order or a license plate photo. Return JSON only with customer_name, mobile, vehicle_model, plate_number. Use an empty string when a field is not clearly visible. Never invent a name, phone, model, or plate.",
      "Extract the fields you can actually see.",
      image,
    );
    const parsed = parseJson(content) ?? {};
    const mobile = text(parsed.mobile);
    return respond({
      ok: true,
      fields: {
        customer_name: text(parsed.customer_name).slice(0, 80),
        mobile: isValidPHPhone(mobile) ? normalizePHPhone(mobile) : mobile.slice(0, 20),
        vehicle_model: text(parsed.vehicle_model).slice(0, 80),
        plate_number: text(parsed.plate_number).toUpperCase().slice(0, 16),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI scan failed.";
    return respond({
      ok: false,
      fallback: true,
      message: `Couldn't read the photo (${message.slice(0, 140)}). Type the details instead.`,
    });
  }
}

async function transcribe(audio: string, mime: string): Promise<Response> {
  if (!llmKey()) {
    return respond({
      ok: false,
      fallback: true,
      message: "Voice notes need an AI key on this phone. Type the note instead.",
    });
  }
  if (!audio.startsWith("data:audio/") && !audio.startsWith("data:video/")) {
    return respond(
      {
        ok: false,
        fallback: true,
        message: "That recording could not be read. Type the note instead.",
      },
      400,
    );
  }
  if (audio.length > 3_000_000) {
    return respond(
      {
        ok: false,
        fallback: true,
        message: "That recording is too long. Type a short note instead.",
      },
      400,
    );
  }
  try {
    const comma = audio.indexOf(",");
    const binary = atob(audio.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const type = mime || "audio/webm";
    const ext = type.includes("mp4") ? "m4a" : type.includes("mpeg") ? "mp3" : "webm";
    const file = new File([bytes], `note.${ext}`, { type });
    const body = new FormData();
    body.set("file", file);
    body.set("model", process.env.LLM_TRANSCRIBE_MODEL || "whisper-1");
    const res = await fetch(`${llmBase()}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${llmKey()}` },
      body,
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 180);
      return respond({
        ok: false,
        fallback: true,
        message: `Voice typing isn't available (${detail}). Type the note instead.`,
      });
    }
    const data = (await res.json()) as { text?: string };
    const transcript = text(data.text).slice(0, 1000);
    if (!transcript) {
      return respond({
        ok: false,
        fallback: true,
        message: "No words were caught. Type the note instead.",
      });
    }
    return respond({ ok: true, text: transcript });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transcription failed.";
    return respond({
      ok: false,
      fallback: true,
      message: `Voice typing failed. Type the note instead. ${message.slice(0, 120)}`,
    });
  }
}

async function polish(body: Record<string, unknown>): Promise<Response> {
  const name = text(body.customerName);
  const plate = text(body.plateNumber);
  const phone = text(body.phone);
  const concern = redactShopText(text(body.concern), name, plate, phone);
  const fix = redactShopText(text(body.fixNote), name, plate, phone);
  const model = redactShopText(text(body.vehicleModel), name, plate, phone);
  const items = Array.isArray(body.inspection) ? (body.inspection as InspectionItem[]) : [];
  const fallback = {
    summary: text(body.summary) || taglishSummary(items, concern, fix),
    ...draftSocialPosts({
      concern,
      fixNote: fix,
      vehicleModel: model,
      customerName: name,
      plateNumber: plate,
      phone,
    }),
  };
  if (!llmKey()) return respond({ ok: false, fallback: true, ...fallback });
  try {
    const content = await completeJson(
      'You write plain Taglish for C-Tech Automotive in Pulilan, Bulacan. Be calm and specific. No prices, no scare tactics, no customer names, no plate numbers, no phone numbers. Return JSON only: {"summary":"","facebook":"","google":""}. summary explains Good vs Watch Soon vs Urgent Now. facebook and google are short trust posts about the repair, with no customer identity.',
      JSON.stringify({
        vehicle_type: model,
        concern,
        fix,
        inspection: items
          .filter((item) => item.status === "watch" || item.status === "urgent")
          .map((item) => ({
            label: item.label,
            status: item.status,
            note: item.note || "",
          })),
      }),
    );
    const parsed = parseJson(content);
    const summary = redactShopText(text(parsed?.summary) || fallback.summary, name, plate, phone);
    const facebook = redactShopText(
      text(parsed?.facebook) || fallback.facebook,
      name,
      plate,
      phone,
    );
    const google = redactShopText(text(parsed?.google) || fallback.google, name, plate, phone);
    const safe = [summary, facebook, google].every(
      (part) => !containsPii(part, name, plate, phone),
    );
    if (!safe)
      return respond({
        ok: true,
        summary: fallback.summary,
        facebook: fallback.facebook,
        google: fallback.google,
      });
    return respond({ ok: true, summary, facebook, google });
  } catch {
    return respond({ ok: false, fallback: true, ...fallback });
  }
}

async function alertOwner(token: string): Promise<Response> {
  if (!/^[a-f0-9]{32}$/i.test(token)) return respond({ alerted: false, queued: false }, 400);
  let admin;
  try {
    admin = getFleetAdmin();
  } catch (err) {
    if (err instanceof ConfigError) {
      return respond({
        alerted: false,
        queued: true,
        message:
          "Feedback is saved. Telegram needs the shop bot token before it can ping the owner.",
      });
    }
    throw err;
  }
  const { data, error } = await admin
    .from("floor_jobs")
    .select(
      "customer_name, customer_phone, vehicle_model, plate_number, checkin_feedback, checkin_sentiment",
    )
    .eq("public_token", token)
    .maybeSingle();
  if (error || !data)
    return respond({
      alerted: false,
      queued: true,
      message: "Feedback is stored for the owner queue.",
    });
  const row = data as {
    customer_name: string;
    customer_phone: string;
    vehicle_model: string;
    plate_number: string;
    checkin_feedback: string | null;
    checkin_sentiment: string | null;
  };
  if (row.checkin_sentiment !== "unhappy") return respond({ alerted: false, queued: true });
  if (!telegramConfigured()) {
    return respond({
      alerted: false,
      queued: true,
      message: "Feedback is in the owner queue. Telegram is not configured, so there was no ping.",
    });
  }
  await sendTelegram(
    [
      "Private feedback — do not post this publicly",
      "",
      `Customer: ${row.customer_name}`,
      `Phone: ${row.customer_phone}`,
      `Vehicle: ${row.vehicle_model}`,
      `Plate: ${row.plate_number}`,
      `Feedback: ${row.checkin_feedback || "No details yet."}`,
      "",
      "Call them today. This did not go to Google or Facebook.",
    ].join("\n"),
  );
  return respond({ alerted: true, queued: true });
}

export async function handleFloorRequest(request: Request): Promise<Response> {
  if (request.method === "GET") {
    const staff = await requireStaff(request);
    const review = reviewUrl();
    if (!staff.ok) return respond({ reviewUrl: review });
    return respond({
      reviewUrl: review,
      ai: Boolean(llmKey()),
      sms: smsConfigured(),
      telegram: telegramConfigured(),
    });
  }
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return respond({ error: "Invalid JSON." }, 400);
  }
  const op = text(body.op);
  if (op === "alert") {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!allow(`alert:${ip}`, 30)) return respond({ error: "Too many requests." }, 429);
    try {
      return await alertOwner(text(body.token));
    } catch (err) {
      console.error("[floor] alert", err);
      return respond({
        alerted: false,
        queued: true,
        message: "Feedback is saved. The owner ping failed.",
      });
    }
  }

  const staff = await requireStaff(request);
  if (!staff.ok) return respond({ error: staff.error }, staff.status);
  if (!allow(`staff:${staff.userId}`, 40)) return respond({ error: "Too many requests." }, 429);

  if (op === "vision") return vision(text(body.image));
  if (op === "transcribe") return transcribe(text(body.audio), text(body.mime));
  if (op === "polish") return polish(body);
  if (op === "sms") {
    const result = await sendShopSms(text(body.phone), text(body.message));
    return respond(result);
  }
  return respond({ error: "Unknown operation." }, 400);
}
