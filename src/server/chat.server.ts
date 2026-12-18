import { buildChatSystemPrompt } from "@/lib/ctech-knowledge";
import {
  clip,
  isQualifiedLead,
  last10Phone,
  leadFromModel,
  manilaTodayIso,
  mergeLead,
  parseModelJson,
  parsePreferredDate,
  type ChatTurn,
  type LeadDraft,
  validateChatBody,
} from "@/lib/chat-qualify";
import { chatCorsHeaders, jsonResponse } from "@/lib/cors";
import { reviewUrl } from "@/server/email.server";
import { ConfigError as FleetConfigError, getFleetAdmin } from "@/server/fleet-admin.server";
import { sendTelegram } from "@/server/telegram.server";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 20;
const hitsByIp = new Map<string, number[]>();

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function allowRequest(ip: string): boolean {
  const now = Date.now();
  const hits = (hitsByIp.get(ip) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (hits.length >= MAX_HITS) {
    hitsByIp.set(ip, hits);
    return false;
  }
  hits.push(now);
  hitsByIp.set(ip, hits);
  if (hitsByIp.size > 5000) {
    const oldest = hitsByIp.keys().next().value;
    if (oldest) hitsByIp.delete(oldest);
  }
  return true;
}

function plainField(value: string): string {
  return value.replace(/·/g, " ").replace(/\s+/g, " ").trim();
}

function preferredTime(value: string): string {
  const match = value.match(/\b(\d{1,2}(?::\d{2})?\s*(?:AM|PM))\b/i);
  if (!match) return "To be confirmed";
  return match[1].replace(/\s+/g, " ").toUpperCase();
}

async function completeChat(messages: ChatTurn[]): Promise<{ reply: string; lead: LeadDraft }> {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) throw new FleetConfigError("LLM_API_KEY is not set.");
  const base = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.LLM_MODEL || "gpt-4o-mini";
  const system = buildChatSystemPrompt(reviewUrl());
  const payload = {
    model,
    temperature: 0.3,
    max_tokens: 700,
    messages: [{ role: "system", content: system }, ...messages],
  };

  const call = (body: Record<string, unknown>) =>
    fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });

  let res = await call({ ...payload, response_format: { type: "json_object" } });
  if (res.status === 400) {
    res = await call(payload);
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`LLM ${res.status}: ${detail}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  const parsed = parseModelJson(content);
  const userText = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");
  const lead = mergeLead(leadFromModel(parsed), userText);
  let reply = "";
  if (
    parsed &&
    typeof parsed === "object" &&
    typeof (parsed as { reply?: unknown }).reply === "string"
  ) {
    reply = clip((parsed as { reply: string }).reply, 2000);
  } else if (content.trim() && !content.trim().startsWith("{")) {
    reply = clip(content, 2000);
  }
  if (!reply) {
    reply =
      "I can help with PMS, oil change, diagnostics, and booking at our Pulilan shop. What vehicle are you bringing in, and what's the best phone or email to reach you?";
  }
  return { reply, lead };
}

async function findCustomer(phone: string, email: string): Promise<{ id: string } | null> {
  const admin = getFleetAdmin();
  if (email) {
    const { data } = await admin
      .from("customers")
      .select("id, phone, email")
      .ilike("email", email)
      .limit(1)
      .maybeSingle();
    if (data?.id) return { id: data.id };
  }
  const digits = last10Phone(phone);
  if (!digits) return null;
  const { data } = await admin
    .from("customers")
    .select("id, phone")
    .ilike("phone", `%${digits.slice(-7)}%`)
    .limit(8);
  const match = (data ?? []).find((row) => last10Phone(String(row.phone ?? "")) === digits);
  return match ? { id: match.id } : null;
}

async function findVehicle(customerId: string, lead: LeadDraft): Promise<string | null> {
  const { data } = await getFleetAdmin()
    .from("vehicles")
    .select("id, make, model")
    .eq("customer_id", customerId)
    .limit(8);
  const rows = data ?? [];
  if (rows.length === 1) return rows[0].id;
  const make = lead.vehicleMake.toLowerCase();
  const model = lead.vehicleModel.toLowerCase();
  const hit = rows.find((row) => {
    const rowMake = String(row.make ?? "").toLowerCase();
    const rowModel = String(row.model ?? "").toLowerCase();
    return (make && rowMake.includes(make)) || (model && rowModel.includes(model));
  });
  return hit?.id ?? null;
}

async function recentlyAlerted(phone: string, currentId: string): Promise<boolean> {
  const digits = last10Phone(phone);
  if (!digits) return false;
  const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
  const { data } = await getFleetAdmin()
    .from("chat_leads")
    .select("id, phone")
    .not("telegram_sent_at", "is", null)
    .gte("created_at", since)
    .limit(40);
  return (data ?? []).some(
    (row) => row.id !== currentId && last10Phone(String(row.phone ?? "")) === digits,
  );
}

async function logLead(
  sessionId: string,
  messages: ChatTurn[],
  lead: LeadDraft,
): Promise<{ logged: boolean; appointment: string }> {
  const admin = getFleetAdmin();
  const customer = await findCustomer(lead.phone, lead.email);
  const vehicleId = customer ? await findVehicle(customer.id, lead) : null;
  const year = lead.vehicleYear ? Number(lead.vehicleYear) : null;
  const summary =
    lead.vehicleSummary ||
    [lead.vehicleYear, lead.vehicleMake, lead.vehicleModel].filter(Boolean).join(" ");

  const { data, error } = await admin
    .from("chat_leads")
    .upsert(
      {
        session_id: sessionId,
        customer_name: lead.name || "Website lead",
        phone: lead.phone || null,
        email: lead.email || null,
        vehicle_make: lead.vehicleMake || null,
        vehicle_model: lead.vehicleModel || null,
        vehicle_year: year,
        vehicle_summary: summary || null,
        service_needed: lead.serviceNeeded || null,
        preferred_datetime: lead.preferredDatetime || null,
        wants_booking: lead.wantsBooking,
        transcript: messages.slice(-12),
        customer_id: customer?.id ?? null,
        vehicle_id: vehicleId,
      },
      { onConflict: "session_id" },
    )
    .select("id, appointment_id")
    .single();
  if (error || !data) throw new Error(error?.message || "Could not save the lead.");

  let appointmentNote = "No calendar date yet, so no appointment row was created.";
  const today = manilaTodayIso();
  const date = lead.wantsBooking ? parsePreferredDate(lead.preferredDatetime, today) : null;
  if (data.appointment_id) {
    appointmentNote = "Appointment already saved.";
  } else if (date) {
    const notes = [
      "AI chat lead",
      `Name: ${plainField(lead.name) || "Website lead"}`,
      `Contact: ${plainField(lead.phone) || "—"}`,
      `Email: ${plainField(lead.email) || "—"}`,
      `Vehicle: ${plainField(summary) || "—"}`,
    ].join(" · ");
    const insert = await admin
      .from("appointments")
      .insert({
        ...(customer ? { customer_id: customer.id } : {}),
        ...(vehicleId ? { vehicle_id: vehicleId } : {}),
        preferred_date: date,
        preferred_time: preferredTime(lead.preferredDatetime),
        service_type: clip(lead.serviceNeeded || "Website chat inquiry", 120),
        notes,
        status: "pending",
      })
      .select("id")
      .maybeSingle();
    if (insert.error || !insert.data?.id) {
      appointmentNote = `Appointment was not saved (${insert.error?.message || "no id"}). The lead is still in chat_leads.`;
      await admin
        .from("chat_leads")
        .update({ last_error: appointmentNote.slice(0, 500) })
        .eq("id", data.id);
    } else {
      appointmentNote = "Pending appointment saved. Confirm it in the portal.";
      await admin
        .from("chat_leads")
        .update({ appointment_id: insert.data.id, status: "booked", last_error: null })
        .eq("id", data.id);
    }
  }

  const { data: claimed } = await admin
    .from("chat_leads")
    .update({ telegram_sent_at: new Date().toISOString() })
    .eq("id", data.id)
    .is("telegram_sent_at", null)
    .select("id");

  if (claimed?.length && !(await recentlyAlerted(lead.phone, data.id))) {
    const lines = [
      "New website lead — C-Tech Automotive",
      "",
      `Name: ${lead.name || "Website lead"}`,
      `Phone: ${lead.phone || "—"}`,
      `Email: ${lead.email || "—"}`,
      `Vehicle: ${summary || "—"}`,
      `Service: ${lead.serviceNeeded || "—"}`,
      `Preferred: ${lead.preferredDatetime || "—"}`,
      `Booking requested: ${lead.wantsBooking ? "yes" : "no"}`,
      appointmentNote,
      "",
      "Review appointments: https://admin.ctechautomotiveph.com/admin/appointments",
      "This alert is Telegram only.",
    ];
    try {
      await sendTelegram(lines.join("\n"));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await admin
        .from("chat_leads")
        .update({ telegram_sent_at: null, last_error: message.slice(0, 500) })
        .eq("id", data.id);
    }
  }

  return { logged: true, appointment: appointmentNote };
}

export async function handleChatRequest(request: Request): Promise<Response> {
  const headers = chatCorsHeaders(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method === "GET") {
    return jsonResponse({ ok: true, service: "ctech-faq" }, 200, headers);
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, headers);
  }
  if (!allowRequest(clientIp(request))) {
    return jsonResponse(
      { error: "Too many messages. Please wait a few minutes or call the shop." },
      429,
      headers,
    );
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 32000) return jsonResponse({ error: "Message is too long." }, 413, headers);

  try {
    const raw = await request.text();
    const validated = validateChatBody(raw);
    if (!validated.ok) return jsonResponse({ error: validated.error }, validated.status, headers);
    const sessionId = validated.body.sessionId || crypto.randomUUID();
    const { reply, lead } = await completeChat(validated.body.messages);
    let leadLogged = false;
    let text = reply;
    if (isQualifiedLead(lead)) {
      try {
        await logLead(sessionId, validated.body.messages, lead);
        leadLogged = true;
        if (!/confirm|advisor|call you|reach you|team/i.test(text)) {
          text = `${text}\n\nA C-Tech advisor will confirm with you shortly.`;
        }
      } catch (err) {
        console.error("[chat] lead log failed", err);
      }
    }
    return jsonResponse(
      { reply: text, session_id: sessionId, lead_logged: leadLogged },
      200,
      headers,
    );
  } catch (err) {
    if (err instanceof Error && err.name === "ConfigError") {
      console.error(`[chat] ${err.message}`);
      return jsonResponse(
        { error: "The assistant is not configured yet. Please call 0998-151-6245." },
        503,
        headers,
      );
    }
    console.error("[chat]", err);
    return jsonResponse(
      {
        error:
          "The assistant is unavailable right now. Please call 0998-151-6245 or 0995-230-0296.",
      },
      502,
      headers,
    );
  }
}
