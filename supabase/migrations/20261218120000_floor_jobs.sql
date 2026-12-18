-- Shop floor jobs: one 60-second release feeds the customer report,
-- the owner content queue, the same-day check-in, and the retention clock.
--
-- Public pages read and write only through the security-definer functions
-- below. Staff use the tables directly. Scan photos (job order / plate)
-- are not stored. inspection jsonb items are
-- { key, group, label, status: good|watch|urgent|na, note, photo }.
-- photo is { id, dataUrl, kind: repair } and is required when status is urgent.
-- photos jsonb holds up to three extra repair shots. The public report omits kind=scan.

create or replace function public.ctech_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.floor_jobs (
  id uuid primary key default gen_random_uuid(),
  public_token text not null,
  customer_id uuid references public.customers(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  service_history_id uuid references public.service_history(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  vehicle_model text not null,
  plate_number text not null,
  concern text not null default '',
  inspection jsonb not null default '[]'::jsonb,
  fix_note text not null default '',
  photos jsonb not null default '[]'::jsonb,
  summary_taglish text not null default '',
  pms_months integer,
  next_pms_date date,
  released_at timestamptz not null default now(),
  checkin_sentiment text,
  checkin_feedback text,
  checkin_at timestamptz,
  feedback_seen_at timestamptz,
  sms_status text not null default 'preview',
  sms_body text,
  sms_error text,
  retention_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint floor_jobs_token_key unique (public_token),
  constraint floor_jobs_sentiment_check check (
    checkin_sentiment is null or checkin_sentiment in ('happy', 'unhappy')
  ),
  constraint floor_jobs_sms_status_check check (sms_status in ('preview', 'sent', 'failed')),
  constraint floor_jobs_pms_months_check check (
    pms_months is null or (pms_months >= 1 and pms_months <= 24)
  )
);

create index if not exists floor_jobs_released_idx on public.floor_jobs (released_at desc);
create index if not exists floor_jobs_customer_idx on public.floor_jobs (customer_id);
create index if not exists floor_jobs_vehicle_idx on public.floor_jobs (vehicle_id);
create index if not exists floor_jobs_history_idx on public.floor_jobs (service_history_id);
create index if not exists floor_jobs_feedback_idx
  on public.floor_jobs (checkin_at desc)
  where checkin_sentiment = 'unhappy';

drop trigger if exists trg_floor_jobs_updated_at on public.floor_jobs;
create trigger trg_floor_jobs_updated_at
  before update on public.floor_jobs
  for each row execute function public.ctech_set_updated_at();

create table if not exists public.floor_messages (
  id uuid primary key default gen_random_uuid(),
  floor_job_id uuid not null references public.floor_jobs(id) on delete cascade,
  kind text not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  constraint floor_messages_kind_check check (kind in ('approve', 'message'))
);

create index if not exists floor_messages_job_idx
  on public.floor_messages (floor_job_id, created_at);

create table if not exists public.content_queue (
  id uuid primary key default gen_random_uuid(),
  floor_job_id uuid not null references public.floor_jobs(id) on delete cascade,
  channel text not null,
  status text not null default 'draft',
  body text not null,
  copied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_queue_channel_check check (channel in ('facebook', 'google')),
  constraint content_queue_status_check check (status in ('draft', 'approved')),
  constraint content_queue_job_channel_key unique (floor_job_id, channel)
);

create index if not exists content_queue_draft_idx
  on public.content_queue (created_at desc)
  where status = 'draft';

drop trigger if exists trg_content_queue_updated_at on public.content_queue;
create trigger trg_content_queue_updated_at
  before update on public.content_queue
  for each row execute function public.ctech_set_updated_at();

alter table public.floor_jobs enable row level security;
alter table public.floor_messages enable row level security;
alter table public.content_queue enable row level security;

drop policy if exists floor_jobs_staff_all on public.floor_jobs;
create policy floor_jobs_staff_all
  on public.floor_jobs for all
  using (public.is_shop_staff())
  with check (public.is_shop_staff());

drop policy if exists floor_messages_staff_select on public.floor_messages;
create policy floor_messages_staff_select
  on public.floor_messages for select
  using (public.is_shop_staff());

drop policy if exists content_queue_staff_all on public.content_queue;
create policy content_queue_staff_all
  on public.content_queue for all
  using (public.is_shop_staff())
  with check (public.is_shop_staff());

revoke all on public.floor_jobs from anon;
revoke all on public.floor_messages from anon;
revoke all on public.content_queue from anon;
grant select, insert, update on public.floor_jobs to authenticated;
grant select on public.floor_messages to authenticated;
grant select, insert, update on public.content_queue to authenticated;
grant all on public.floor_jobs to service_role;
grant all on public.floor_messages to service_role;
grant all on public.content_queue to service_role;

create or replace function public.get_floor_report(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.floor_jobs%rowtype;
  v_photos jsonb := '[]'::jsonb;
  v_messages jsonb := '[]'::jsonb;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_job
    from public.floor_jobs
   where public_token = trim(p_token);

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  if jsonb_typeof(v_job.photos) = 'array' then
    select coalesce(jsonb_agg(p), '[]'::jsonb)
      into v_photos
      from jsonb_array_elements(v_job.photos) p
     where coalesce(p->>'kind', 'repair') <> 'scan';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'kind', m.kind,
    'body', m.body,
    'createdAt', m.created_at
  ) order by m.created_at), '[]'::jsonb)
    into v_messages
    from public.floor_messages m
   where m.floor_job_id = v_job.id;

  return jsonb_build_object(
    'ok', true,
    'job', jsonb_build_object(
      'token', v_job.public_token,
      'customerName', v_job.customer_name,
      'vehicleModel', v_job.vehicle_model,
      'plateNumber', v_job.plate_number,
      'concern', v_job.concern,
      'inspection', v_job.inspection,
      'fixNote', v_job.fix_note,
      'photos', v_photos,
      'summary', v_job.summary_taglish,
      'releasedAt', v_job.released_at,
      'nextPmsDate', v_job.next_pms_date,
      'checkinSentiment', v_job.checkin_sentiment
    ),
    'messages', v_messages
  );
end;
$$;

create or replace function public.submit_floor_checkin(
  p_token text,
  p_sentiment text,
  p_feedback text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.floor_jobs%rowtype;
  v_feedback text;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false);
  end if;
  if p_sentiment not in ('happy', 'unhappy') then
    return jsonb_build_object('ok', false, 'reason', 'sentiment');
  end if;

  select * into v_job from public.floor_jobs where public_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  if v_job.checkin_sentiment is not null then
    return jsonb_build_object('ok', true, 'already', true, 'sentiment', v_job.checkin_sentiment);
  end if;

  v_feedback := left(coalesce(trim(p_feedback), ''), 1000);
  update public.floor_jobs
     set checkin_sentiment = p_sentiment,
         checkin_feedback = nullif(v_feedback, ''),
         checkin_at = now()
   where id = v_job.id
     and checkin_sentiment is null;

  return jsonb_build_object('ok', true, 'already', false, 'sentiment', p_sentiment);
end;
$$;

create or replace function public.floor_customer_note(
  p_token text,
  p_kind text,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.floor_jobs%rowtype;
  v_body text;
  v_count int;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false);
  end if;
  if p_kind not in ('approve', 'message') then
    return jsonb_build_object('ok', false, 'reason', 'kind');
  end if;

  select * into v_job from public.floor_jobs where public_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  select count(*) into v_count from public.floor_messages where floor_job_id = v_job.id;
  if v_count >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;

  v_body := left(coalesce(trim(p_body), ''), 1000);
  if p_kind = 'approve' and v_body = '' then
    v_body := 'Customer approved the inspection.';
  end if;
  if p_kind = 'message' and v_body = '' then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;

  insert into public.floor_messages (floor_job_id, kind, body)
  values (v_job.id, p_kind, v_body);

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_floor_report(text) from public, anon, authenticated;
revoke all on function public.submit_floor_checkin(text, text, text) from public, anon, authenticated;
revoke all on function public.floor_customer_note(text, text, text) from public, anon, authenticated;
grant execute on function public.get_floor_report(text) to anon, authenticated, service_role;
grant execute on function public.submit_floor_checkin(text, text, text) to anon, authenticated, service_role;
grant execute on function public.floor_customer_note(text, text, text) to anon, authenticated, service_role;

-- Team screen: the owner adds a mechanic from the phone.
-- public.staff already exists and the team page can update an email, but no
-- insert policy is defined in this repo. Add one for admins only, limited to
-- shop_role = technician. Add an update policy under a new name when it is
-- missing, so active/inactive and email edits are allowed without replacing
-- a policy that is already in production. Do not enable RLS here: turning it
-- on without the existing select policy would hide the team list.

grant select, insert, update on public.staff to authenticated;

drop policy if exists staff_admin_insert on public.staff;
create policy staff_admin_insert
  on public.staff
  for insert
  to authenticated
  with check (
    shop_role = 'technician'
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid())
        and ur.role = 'admin'
    )
  );

drop policy if exists staff_admin_update on public.staff;
create policy staff_admin_update
  on public.staff
  for update
  to authenticated
  using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid())
        and ur.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid())
        and ur.role = 'admin'
    )
  );
