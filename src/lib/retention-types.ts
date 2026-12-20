export type ReminderType = "google_review" | "pms_due";
export type RetentionStatus = "queued" | "sent" | "paused" | "failed";

/** Snapshot taken when the job is completed, so a send can still describe the visit. */
export type RetentionPayload = {
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  plate_number?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  service_date?: string | null;
  service_performed?: string | null;
  odometer_km?: number | null;
  job_order_number?: string | null;
  pms_months?: number | null;
  next_pms_date?: string | null;
  booking_url?: string | null;
  taglish?: boolean | null;
  source?: string | null;
  pms_sms_sent?: boolean | null;
};

export const REMINDER_LABEL: Record<ReminderType, string> = {
  google_review: "Google review",
  pms_due: "PMS due",
};
