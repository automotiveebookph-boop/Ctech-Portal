import { supabaseFleet } from "@/lib/supabase-fleet";
import { isValidPHPhone, normalizePHPhone } from "@/lib/phone";
import {
  addPreviewMessage,
  listPreviewJobs,
  readPreviewJob,
  savePreviewJob,
  updatePreviewJob,
  updatePreviewPost,
} from "@/lib/floor-preview";
import {
  DEFAULT_BOOKING_URL,
  repairShots,
  type RepairShot,
  type ContentPost,
  type FloorMessage,
  type FloorPhoto,
  type FloorRecord,
  type InspectionItem,
  type PublicReport,
  checkinPath,
  draftCheckinSms,
  draftSocialPosts,
  manilaMorningIso,
  manilaToday,
  normalizeInspection,
  newId,
  newToken,
  portalOrigin,
  publicReportFromRecord,
  serviceSummary,
  splitVehicle,
  taglishSummary,
} from "@/lib/floor";
export async function floorApi(
  op: string,
  body: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const { data } = await supabaseFleet.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch("/api/floor", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ op, ...body }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return json;
}

type DbError = { message?: string; code?: string } | null;

export type ReleaseInput = {
  customerName: string;
  customerPhone: string;
  vehicleModel: string;
  plateNumber: string;
  concern: string;
  inspection: InspectionItem[];
  fixNote: string;
  photos: FloorPhoto[];
  pmsMonths: number | null;
  nextPmsDate: string;
  technician: string;
};

function missingTable(error: DbError): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    code === "PGRST202" ||
    code === "42501" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("permission denied") ||
    message.includes("row-level security") ||
    message.includes("floor_jobs") ||
    message.includes("content_queue") ||
    message.includes("floor_messages")
  );
}

function buildRecord(input: ReleaseInput, token: string): FloorRecord {
  const now = new Date().toISOString();
  const summary = taglishSummary(input.inspection, input.concern, input.fixNote);
  const social = draftSocialPosts({
    concern: input.concern,
    fixNote: input.fixNote,
    vehicleModel: input.vehicleModel,
    customerName: input.customerName,
    plateNumber: input.plateNumber,
    phone: input.customerPhone,
  });
  const posts: ContentPost[] = [
    {
      id: newId(),
      channel: "facebook",
      status: "draft",
      body: social.facebook,
      copiedAt: null,
      storage: "preview",
      floorToken: token,
      vehicleModel: input.vehicleModel,
    },
    {
      id: newId(),
      channel: "google",
      status: "draft",
      body: social.google,
      copiedAt: null,
      storage: "preview",
      floorToken: token,
      vehicleModel: input.vehicleModel,
    },
  ];
  return {
    id: newId(),
    publicToken: token,
    customerName: input.customerName.trim(),
    customerPhone: normalizePHPhone(input.customerPhone),
    vehicleModel: input.vehicleModel.trim(),
    plateNumber: input.plateNumber.trim().toUpperCase(),
    concern: input.concern.trim(),
    inspection: input.inspection,
    fixNote: input.fixNote.trim(),
    photos: input.photos.slice(0, 3),
    summaryTaglish: summary,
    pmsMonths: input.pmsMonths,
    nextPmsDate: input.nextPmsDate,
    releasedAt: now,
    customerId: null,
    vehicleId: null,
    serviceHistoryId: null,
    retentionNote: "",
    checkinSentiment: null,
    checkinFeedback: null,
    checkinAt: null,
    feedbackSeenAt: null,
    smsStatus: "preview",
    smsBody: draftCheckinSms(input.customerName, `${portalOrigin()}${checkinPath(token)}`),
    smsError: null,
    storage: "preview",
    messages: [],
    posts,
    createdAt: now,
  };
}

async function findCustomer(phone: string): Promise<{ id: string } | null> {
  const { data, error } = await supabaseFleet
    .from("customers")
    .select("id")
    .eq("phone", phone)
    .neq("status", "archived")
    .limit(1);
  if (error) throw new Error(error.message);
  return data?.[0] ? { id: data[0].id as string } : null;
}

async function ensureCustomer(name: string, phone: string): Promise<string> {
  const existing = await findCustomer(phone);
  if (existing) return existing.id;
  const { data, error } = await supabaseFleet
    .from("customers")
    .insert([
      {
        full_name: name,
        phone,
        customer_type: "private",
        outstanding_balance: 0,
        notes: "Added from the shop floor flow.",
      },
    ])
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message || "Could not save the customer.");
  return data.id as string;
}

async function ensureVehicle(
  customerId: string,
  modelText: string,
  plate: string,
  serviceDate: string,
): Promise<{
  id: string;
  currentKm: number;
  note: string;
}> {
  const { data, error } = await supabaseFleet
    .from("vehicles")
    .select("id, current_km, customer_id")
    .eq("plate_number", plate)
    .neq("status", "archived")
    .limit(1);
  if (error) throw new Error(error.message);
  const found = data?.[0] as
    { id: string; current_km: number | null; customer_id: string | null } | undefined;
  if (found) {
    await supabaseFleet
      .from("vehicles")
      .update({ last_service_date: serviceDate, updated_at: new Date().toISOString() })
      .eq("id", found.id);
    const note =
      found.customer_id && found.customer_id !== customerId
        ? "This plate is already on file for another customer. The PMS reminder uses that vehicle's record."
        : "";
    return { id: found.id, currentKm: Number(found.current_km) || 0, note };
  }
  const names = splitVehicle(modelText);
  const { data: created, error: insertError } = await supabaseFleet
    .from("vehicles")
    .insert([
      {
        customer_id: customerId,
        client_id: null,
        plate_number: plate,
        make: names.make,
        model: names.model,
        year: new Date().getFullYear(),
        unit_id: plate || `FL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        vehicle_type: "Sedan",
        transmission_type: "Automatic",
        engine_type: "Gas",
        oil_type: "Fully Synth",
        oil_liters: 4,
        current_km: 0,
        last_service_km: 0,
        last_service_date: serviceDate,
        pms_interval_km: 5000,
      },
    ])
    .select("id")
    .single();
  if (insertError || !created)
    throw new Error(insertError?.message || "Could not save the vehicle.");
  return { id: created.id as string, currentKm: 0, note: "" };
}

async function scheduleRetention(serviceHistoryId: string, record: FloorRecord): Promise<string> {
  const { data, error } = await supabaseFleet
    .from("retention_queue")
    .select("id, payload")
    .eq("service_history_id", serviceHistoryId)
    .eq("reminder_type", "pms_due")
    .limit(1);
  if (error) {
    if (missingTable(error)) {
      return "Service was saved. Apply the retention migration so the PMS reminder can be queued.";
    }
    return `Service was saved. PMS reminder was not rescheduled: ${error.message}`;
  }
  const row = data?.[0] as { id: string; payload: Record<string, unknown> | null } | undefined;
  if (!row) {
    return "Service was saved. No PMS reminder row appeared — the retention trigger may not be installed yet.";
  }
  const payload: Record<string, unknown> = {
    ...(row.payload ?? {}),
    customer_name: record.customerName,
    customer_phone: record.customerPhone,
    plate_number: record.plateNumber,
    service_date: manilaToday(),
    service_performed: serviceSummary(record.concern, record.fixNote, record.inspection),
    pms_months: record.pmsMonths,
    next_pms_date: record.nextPmsDate,
    booking_url: DEFAULT_BOOKING_URL,
    taglish: true,
    source: "floor",
  };
  if (!payload.model) payload.model = record.vehicleModel;
  const { error: updateError } = await supabaseFleet
    .from("retention_queue")
    .update({
      scheduled_for: manilaMorningIso(record.nextPmsDate),
      payload,
    })
    .eq("id", row.id);
  if (updateError)
    return `PMS reminder stayed on the default 6-month clock: ${updateError.message}`;
  const when = record.pmsMonths ? `${record.pmsMonths} months` : record.nextPmsDate;
  return `PMS reminder queued for ${when} (${record.nextPmsDate}, 9:00 AM Manila).`;
}

async function linkShopRecords(record: FloorRecord, technician: string): Promise<FloorRecord> {
  const notes: string[] = [];
  try {
    const customerId = await ensureCustomer(record.customerName, record.customerPhone);
    record.customerId = customerId;
    const vehicle = await ensureVehicle(
      customerId,
      record.vehicleModel,
      record.plateNumber,
      manilaToday(),
    );
    record.vehicleId = vehicle.id;
    if (vehicle.note) notes.push(vehicle.note);
    const performed = serviceSummary(record.concern, record.fixNote, record.inspection);
    const urgent = record.inspection.filter((item) => item.status === "urgent");
    const watch = record.inspection.filter((item) => item.status === "watch");
    const { data: history, error: historyError } = await supabaseFleet
      .from("service_history")
      .insert([
        {
          vehicle_id: vehicle.id,
          service_date: manilaToday(),
          job_order_number: `FL-${record.publicToken.slice(0, 6).toUpperCase()}`,
          odometer_km: vehicle.currentKm,
          service_performed: performed,
          parts_cost: 0,
          labor_cost: 0,
          technician: technician || "Shop floor",
          recommendation: urgent.length
            ? `Urgent: ${urgent.map((item) => item.label).join(", ")}`
            : watch.length
              ? `Watch: ${watch.map((item) => item.label).join(", ")}`
              : "No urgent findings.",
          recommendation_priority: urgent.length ? "Overdue" : watch.length ? "Due Soon" : "Good",
          notes: record.fixNote || null,
        },
      ])
      .select("id")
      .single();
    if (historyError || !history)
      throw new Error(historyError?.message || "Could not save service history.");
    record.serviceHistoryId = history.id as string;
    notes.push(await scheduleRetention(record.serviceHistoryId, record));
  } catch (err) {
    notes.push(
      err instanceof Error
        ? `Customer, vehicle, or PMS reminder was not fully saved: ${err.message}`
        : "Customer, vehicle, or PMS reminder was not fully saved.",
    );
  }
  record.retentionNote = notes.filter(Boolean).join(" ");
  return record;
}

export async function releaseFloorJob(input: ReleaseInput): Promise<FloorRecord> {
  if (!input.customerName.trim() || !input.vehicleModel.trim() || !input.plateNumber.trim()) {
    throw new Error("Name, vehicle, and plate are required.");
  }
  if (!isValidPHPhone(input.customerPhone)) throw new Error("Enter a valid PH mobile number.");
  if (!input.nextPmsDate) throw new Error("Pick the next PMS date.");

  const record = buildRecord(input, newToken());
  const { data, error } = await supabaseFleet
    .from("floor_jobs")
    .insert([
      {
        id: record.id,
        public_token: record.publicToken,
        customer_name: record.customerName,
        customer_phone: record.customerPhone,
        vehicle_model: record.vehicleModel,
        plate_number: record.plateNumber,
        concern: record.concern,
        inspection: record.inspection,
        fix_note: record.fixNote,
        photos: record.photos,
        summary_taglish: record.summaryTaglish,
        pms_months: record.pmsMonths,
        next_pms_date: record.nextPmsDate,
        released_at: record.releasedAt,
        sms_status: "preview",
        sms_body: record.smsBody,
      },
    ])
    .select("id")
    .single();

  if (error || !data) {
    record.storage = "preview";
    record.retentionNote = missingTable(error)
      ? "Preview on this phone. Apply supabase/migrations/20261218120000_floor_jobs.sql to save it in the shop database and share the link to another phone."
      : `Saved on this phone only. Database said: ${error?.message || "unknown error"}`;
    savePreviewJob(record);
    return record;
  }

  record.storage = "database";
  record.id = data.id as string;
  await linkShopRecords(record, input.technician);

  const contentRows = record.posts.map((post) => ({
    id: post.id,
    floor_job_id: record.id,
    channel: post.channel,
    status: "draft",
    body: post.body,
  }));
  const content = await supabaseFleet.from("content_queue").insert(contentRows);
  if (!content.error) {
    record.posts = record.posts.map((post) => ({ ...post, storage: "database" }));
  } else {
    record.retentionNote = [
      record.retentionNote,
      "Content queue was not saved. Copy the drafts from this screen.",
    ]
      .filter(Boolean)
      .join(" ");
    savePreviewJob(record);
  }

  await supabaseFleet
    .from("floor_jobs")
    .update({
      customer_id: record.customerId,
      vehicle_id: record.vehicleId,
      service_history_id: record.serviceHistoryId,
      retention_note: record.retentionNote || null,
    })
    .eq("id", record.id);

  return record;
}

export async function markSms(
  record: FloorRecord,
  status: FloorRecord["smsStatus"],
  smsError: string | null,
): Promise<void> {
  record.smsStatus = status;
  record.smsError = smsError;
  if (record.storage === "database") {
    await supabaseFleet
      .from("floor_jobs")
      .update({ sms_status: status, sms_error: smsError })
      .eq("id", record.id);
    return;
  }
  savePreviewJob(record);
}

export async function applyPolish(
  record: FloorRecord,
  polish: { summary?: string; facebook?: string; google?: string },
): Promise<void> {
  if (polish.summary) record.summaryTaglish = polish.summary;
  for (const post of record.posts) {
    if (post.channel === "facebook" && polish.facebook) post.body = polish.facebook;
    if (post.channel === "google" && polish.google) post.body = polish.google;
  }
  if (record.storage === "database") {
    await supabaseFleet
      .from("floor_jobs")
      .update({ summary_taglish: record.summaryTaglish })
      .eq("id", record.id);
    await Promise.all(
      record.posts
        .filter((post) => post.storage === "database")
        .map((post) =>
          supabaseFleet.from("content_queue").update({ body: post.body }).eq("id", post.id),
        ),
    );
    return;
  }
  savePreviewJob(record);
}

type RpcReport = {
  ok?: boolean;
  job?: {
    token?: string;
    customerName?: string;
    vehicleModel?: string;
    plateNumber?: string;
    concern?: string;
    inspection?: InspectionItem[];
    fixNote?: string;
    photos?: FloorPhoto[];
    summary?: string;
    releasedAt?: string | null;
    nextPmsDate?: string | null;
  };
  messages?: FloorMessage[];
};

export async function loadPublicReport(token: string): Promise<PublicReport | null> {
  const { data, error } = await supabaseFleet.rpc("get_floor_report", { p_token: token });
  if (
    !error &&
    data &&
    typeof data === "object" &&
    (data as RpcReport).ok &&
    (data as RpcReport).job?.token
  ) {
    const job = (data as RpcReport).job!;
    return {
      token: job.token || token,
      customerName: job.customerName || "",
      vehicleModel: job.vehicleModel || "",
      plateNumber: job.plateNumber || "",
      concern: job.concern || "",
      inspection: normalizeInspection(job.inspection),
      fixNote: job.fixNote || "",
      photos: Array.isArray(job.photos) ? job.photos : [],
      summary: job.summary || "",
      releasedAt: job.releasedAt || null,
      nextPmsDate: job.nextPmsDate || null,
      messages: Array.isArray((data as RpcReport).messages) ? (data as RpcReport).messages! : [],
      source: "database",
    };
  }
  const local = readPreviewJob(token);
  return local ? publicReportFromRecord(local) : null;
}

export async function submitCustomerNote(
  token: string,
  kind: "approve" | "message",
  body: string,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabaseFleet.rpc("floor_customer_note", {
    p_token: token,
    p_kind: kind,
    p_body: body,
  });
  const res = data as { ok?: boolean; reason?: string } | null;
  if (!error && res?.ok) return { ok: true, message: "Sent to the shop." };
  if (res?.reason === "limit")
    return { ok: false, message: "The shop already has your messages on this visit." };
  if (res?.reason === "empty") return { ok: false, message: "Type a short message first." };
  const local = readPreviewJob(token);
  if (!local)
    return {
      ok: false,
      message:
        "This report isn't on this phone. Open the link on the phone that created it, or apply the database migration.",
    };
  addPreviewMessage(token, {
    id: newId(),
    kind,
    body: body.trim() || (kind === "approve" ? "Customer approved the inspection." : ""),
    createdAt: new Date().toISOString(),
  });
  return {
    ok: true,
    message: "Saved on this phone. The shop sees it in the post queue while preview mode is on.",
  };
}

export type CheckinState = {
  found: boolean;
  source: "database" | "preview";
  sentiment: "happy" | "unhappy" | null;
  customerName: string;
  vehicleModel: string;
};

export async function loadCheckin(token: string): Promise<CheckinState> {
  const { data, error } = await supabaseFleet.rpc("get_floor_report", { p_token: token });
  const res = data as {
    ok?: boolean;
    job?: {
      customerName?: string;
      vehicleModel?: string;
      checkinSentiment?: "happy" | "unhappy" | null;
    };
  } | null;
  if (!error && res?.ok && res.job) {
    return {
      found: true,
      source: "database",
      sentiment: res.job.checkinSentiment ?? null,
      customerName: res.job.customerName || "",
      vehicleModel: res.job.vehicleModel || "",
    };
  }
  const local = readPreviewJob(token);
  if (local) {
    return {
      found: true,
      source: "preview",
      sentiment: local.checkinSentiment,
      customerName: local.customerName,
      vehicleModel: local.vehicleModel,
    };
  }
  return { found: false, source: "preview", sentiment: null, customerName: "", vehicleModel: "" };
}

export async function submitCheckin(
  token: string,
  sentiment: "happy" | "unhappy",
  feedback: string,
): Promise<{ ok: boolean; already: boolean; mode: "database" | "preview"; message: string }> {
  const { data, error } = await supabaseFleet.rpc("submit_floor_checkin", {
    p_token: token,
    p_sentiment: sentiment,
    p_feedback: feedback,
  });
  const res = data as { ok?: boolean; already?: boolean; sentiment?: string } | null;
  if (!error && res?.ok) {
    if (sentiment === "unhappy" && !res.already) {
      try {
        await fetch("/api/floor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "alert", token }),
        });
      } catch {
        // The feedback is already stored. The owner queue still shows it.
      }
    }
    return {
      ok: true,
      already: Boolean(res.already),
      mode: "database",
      message: res.already
        ? "Salamat, naitala na po namin ang sagot ninyo."
        : sentiment === "happy"
          ? "Salamat po. Masaya kayo sa service."
          : "Salamat po. Hindi ito ipo-post sa Google. Sasabihan namin ang shop.",
    };
  }
  const local = readPreviewJob(token);
  if (!local) {
    return {
      ok: false,
      already: false,
      mode: "preview",
      message:
        "Hindi mahanap ang link na ito. Sa phone na gumawa ng job, o pagkatapos ma-apply ang database migration, gagana ito.",
    };
  }
  if (local.checkinSentiment) {
    return {
      ok: true,
      already: true,
      mode: "preview",
      message: "Naitala na po ang sagot ninyo sa phone na ito.",
    };
  }
  updatePreviewJob(token, (job) => ({
    ...job,
    checkinSentiment: sentiment,
    checkinFeedback: feedback.trim() || null,
    checkinAt: new Date().toISOString(),
  }));
  return {
    ok: true,
    already: false,
    mode: "preview",
    message:
      sentiment === "happy"
        ? "Salamat po. Masaya kayo sa service."
        : "Salamat po. Hindi ito ipo-post sa Google. Sasabihan namin ang shop.",
  };
}

export type QueueJob = {
  id: string;
  token: string;
  customerName: string;
  vehicleModel: string;
  plateNumber: string;
  releasedAt: string;
  nextPmsDate: string | null;
  smsStatus: string;
  retentionNote: string | null;
  checkinSentiment: "happy" | "unhappy" | null;
  checkinFeedback: string | null;
  checkinAt: string | null;
  feedbackSeenAt: string | null;
  storage: "database" | "preview";
  messages: FloorMessage[];
  repairPhotos: RepairShot[];
};

export type QueueData = {
  mode: "database" | "preview" | "mixed";
  posts: ContentPost[];
  jobs: QueueJob[];
};

function previewJobsAsQueue(jobs: FloorRecord[]): QueueJob[] {
  return jobs.map((job) => ({
    id: job.id,
    token: job.publicToken,
    customerName: job.customerName,
    vehicleModel: job.vehicleModel,
    plateNumber: job.plateNumber,
    releasedAt: job.releasedAt,
    nextPmsDate: job.nextPmsDate,
    smsStatus: job.smsStatus,
    retentionNote: job.retentionNote,
    checkinSentiment: job.checkinSentiment,
    checkinFeedback: job.checkinFeedback,
    checkinAt: job.checkinAt,
    feedbackSeenAt: job.feedbackSeenAt,
    storage: "preview",
    messages: job.messages,
    repairPhotos: repairShots(job.inspection, job.photos),
  }));
}

export async function loadQueue(): Promise<QueueData> {
  const preview = listPreviewJobs();
  const jobsRes = await supabaseFleet
    .from("floor_jobs")
    .select(
      "id, public_token, customer_name, vehicle_model, plate_number, released_at, next_pms_date, sms_status, retention_note, checkin_sentiment, checkin_feedback, checkin_at, feedback_seen_at, inspection, photos",
    )
    .order("released_at", { ascending: false })
    .limit(20);
  if (jobsRes.error) {
    return {
      mode: "preview",
      posts: preview.flatMap((job) => job.posts),
      jobs: previewJobsAsQueue(preview),
    };
  }

  const rows = (jobsRes.data ?? []) as Array<Record<string, unknown>>;
  const ids = rows.map((row) => row.id).filter(Boolean) as string[];
  const [postsRes, messagesRes] = await Promise.all([
    ids.length
      ? supabaseFleet
          .from("content_queue")
          .select("id, floor_job_id, channel, status, body, copied_at")
          .in("floor_job_id", ids)
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? supabaseFleet
          .from("floor_messages")
          .select("id, floor_job_id, kind, body, created_at")
          .in("floor_job_id", ids)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const tokenById = new Map(rows.map((row) => [row.id as string, row.public_token as string]));
  const modelById = new Map(
    rows.map((row) => [row.id as string, (row.vehicle_model as string) || ""]),
  );
  const dbTokens = new Set(rows.map((row) => row.public_token));
  const dbPosts: ContentPost[] = (
    (postsRes.data ?? []) as Array<Record<string, string | null>>
  ).map((row) => ({
    id: row.id as string,
    channel: row.channel as ContentPost["channel"],
    status: (row.status as ContentPost["status"]) || "draft",
    body: (row.body as string) || "",
    copiedAt: (row.copied_at as string) || null,
    storage: "database",
    floorToken: tokenById.get(row.floor_job_id as string) || "",
    vehicleModel: modelById.get(row.floor_job_id as string) || "",
  }));
  const messagesByJob = new Map<string, FloorMessage[]>();
  for (const row of (messagesRes.data ?? []) as Array<Record<string, string>>) {
    const list = messagesByJob.get(row.floor_job_id) ?? [];
    list.push({
      id: row.id,
      kind: row.kind as FloorMessage["kind"],
      body: row.body,
      createdAt: row.created_at,
    });
    messagesByJob.set(row.floor_job_id, list);
  }
  const jobs: QueueJob[] = rows.map((row) => ({
    id: row.id as string,
    token: row.public_token as string,
    customerName: (row.customer_name as string) || "",
    vehicleModel: (row.vehicle_model as string) || "",
    plateNumber: (row.plate_number as string) || "",
    releasedAt: (row.released_at as string) || "",
    nextPmsDate: (row.next_pms_date as string) || null,
    smsStatus: (row.sms_status as string) || "preview",
    retentionNote: (row.retention_note as string) || null,
    checkinSentiment: (row.checkin_sentiment as QueueJob["checkinSentiment"]) || null,
    checkinFeedback: (row.checkin_feedback as string) || null,
    checkinAt: (row.checkin_at as string) || null,
    feedbackSeenAt: (row.feedback_seen_at as string) || null,
    storage: "database",
    messages: messagesByJob.get(row.id as string) ?? [],
    repairPhotos: repairShots(
      Array.isArray(row.inspection) ? (row.inspection as InspectionItem[]) : [],
      Array.isArray(row.photos) ? (row.photos as FloorPhoto[]) : [],
    ),
  }));
  const extraJobs = preview.filter((job) => !dbTokens.has(job.publicToken));
  const posted = new Set(dbPosts.map((post) => post.floorToken));
  const extraPosts = preview
    .filter((job) => !posted.has(job.publicToken))
    .flatMap((job) => job.posts);
  return {
    mode: extraJobs.length || extraPosts.length ? "mixed" : "database",
    posts: [...dbPosts, ...extraPosts],
    jobs: [...jobs, ...previewJobsAsQueue(extraJobs)],
  };
}

export async function savePost(
  post: ContentPost,
  patch: Partial<Pick<ContentPost, "body" | "status" | "copiedAt">>,
): Promise<void> {
  if (post.storage === "database") {
    const { error } = await supabaseFleet
      .from("content_queue")
      .update({
        body: patch.body ?? post.body,
        status: patch.status ?? post.status,
        copied_at: patch.copiedAt === undefined ? post.copiedAt : patch.copiedAt,
      })
      .eq("id", post.id);
    if (error) throw new Error(error.message);
    return;
  }
  updatePreviewPost(post, patch);
}

export async function markFeedbackSeen(job: QueueJob): Promise<void> {
  const seen = new Date().toISOString();
  if (job.storage === "database") {
    const { error } = await supabaseFleet
      .from("floor_jobs")
      .update({ feedback_seen_at: seen })
      .eq("id", job.id);
    if (error) throw new Error(error.message);
    return;
  }
  updatePreviewJob(job.token, (current) => ({ ...current, feedbackSeenAt: seen }));
}
