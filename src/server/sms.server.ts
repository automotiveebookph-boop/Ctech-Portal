import { isValidPHPhone, normalizePHPhone } from "@/lib/phone";

export type SmsResult = {
  sent: boolean;
  mode: "sent" | "preview" | "failed";
  detail?: string;
};

function provider(): "semaphore" | "philsms" | null {
  const choice = (process.env.SMS_PROVIDER || "").trim().toLowerCase();
  const semaphore = Boolean(process.env.SEMAPHORE_API_KEY);
  const philsms = Boolean(process.env.PHILSMS_API_TOKEN);
  if (choice === "semaphore") return semaphore ? "semaphore" : null;
  if (choice === "philsms") return philsms ? "philsms" : null;
  if (choice) return null;
  if (semaphore && !philsms) return "semaphore";
  if (philsms && !semaphore) return "philsms";
  return null;
}

export function smsConfigured(): boolean {
  return provider() !== null;
}

function intlNumber(phone: string): string {
  const local = normalizePHPhone(phone);
  if (!isValidPHPhone(local)) return "";
  return `63${local.slice(1)}`;
}

async function sendSemaphore(phone: string, message: string): Promise<void> {
  const sender = process.env.SEMAPHORE_SENDER_NAME?.trim();
  const body: Record<string, string> = {
    apikey: process.env.SEMAPHORE_API_KEY || "",
    number: normalizePHPhone(phone),
    message: message.slice(0, 480),
  };
  if (sender) body.sendername = sender;
  const res = await fetch("https://api.semaphore.co/api/v4/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 240);
    throw new Error(`Semaphore ${res.status}: ${detail}`);
  }
}

async function sendPhilSms(phone: string, message: string): Promise<void> {
  const url = (process.env.PHILSMS_API_URL || "https://app.philsms.com/api/v3/sms/send").replace(
    /\/$/,
    "",
  );
  const sender = process.env.PHILSMS_SENDER_ID?.trim() || "PhilSMS";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.PHILSMS_API_TOKEN || ""}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      recipient: intlNumber(phone),
      sender_id: sender,
      type: "plain",
      message: message.slice(0, 480),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 240);
    throw new Error(`PhilSMS ${res.status}: ${detail}`);
  }
}

/** Sends only when a provider key is configured. Missing keys stay in preview. */
export async function sendShopSms(phone: string, message: string): Promise<SmsResult> {
  const which = provider();
  if (!which) {
    const choice = (process.env.SMS_PROVIDER || "").trim();
    const detail = choice
      ? `SMS_PROVIDER is ${choice}, but its API key is empty. Nothing was sent.`
      : "No SMS provider is configured. Nothing was sent.";
    return { sent: false, mode: "preview", detail };
  }
  if (!isValidPHPhone(phone))
    return { sent: false, mode: "failed", detail: "The mobile number is not a valid PH number." };
  if (!message.trim()) return { sent: false, mode: "failed", detail: "The SMS body is empty." };
  try {
    if (which === "semaphore") await sendSemaphore(phone, message.trim());
    else await sendPhilSms(phone, message.trim());
    return { sent: true, mode: "sent" };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "SMS provider failed.";
    return { sent: false, mode: "failed", detail: detail.slice(0, 300) };
  }
}
