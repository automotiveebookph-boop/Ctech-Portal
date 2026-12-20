-- Stage 2: automated retention queue.
--
-- A completed service is a new public.service_history row (job order, service
-- log, technician app, or "Save to service history" on a bill). The trigger
-- below queues two reminders for that service, once:
--   google_review  09:00 Asia/Manila the day after the service date
--   pms_due        09:00 Asia/Manila six months later, targeting +5,000 km
--
-- Idempotent on (service_history_id, reminder_type). Internal shop alerts for
-- PMS rows are sent later by the retention runner over Telegram only.

create table if not exists public.retention_queue (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  client_id uuid references public.fleet_clients(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  service_history_id uuid not null references public.service_history(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  reminder_type text not null check (reminder_type in ('google_review', 'pms_due')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'paused', 'failed')),
  scheduled_for timestamptz not null,
  sent_at timestamptz,
  last_error text,
  target_km integer,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'retention_queue_service_type_key'
      and conrelid = 'public.retention_queue'::regclass
  ) then
    alter table public.retention_queue
      add constraint retention_queue_service_type_key unique (service_history_id, reminder_type);
  end if;
end $$;

create index if not exists retention_queue_due_idx
  on public.retention_queue (scheduled_for)
  where status = 'queued';

create or replace function public.ctech_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_retention_queue_updated_at on public.retention_queue;
create trigger trg_retention_queue_updated_at
  before update on public.retention_queue
  for each row execute function public.ctech_set_updated_at();

create or replace function public.enqueue_retention_reminders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid;
  v_client uuid;
  v_plate text;
  v_make text;
  v_model text;
  v_year int;
  v_name text;
  v_email text;
  v_phone text;
  v_appointment uuid;
  v_service_date date;
  v_review_at timestamptz;
  v_pms_at timestamptz;
  v_target_km int;
  v_payload jsonb;
begin
  if NEW.vehicle_id is null then
    return NEW;
  end if;

  -- A failure to queue must not block saving the completed job.
  begin
    select v.customer_id,
           v.client_id,
           v.plate_number,
           v.make,
           v.model,
           v.year,
           coalesce(nullif(trim(c.full_name), ''), nullif(trim(f.company_name), ''), nullif(trim(f.fleet_manager), '')),
           coalesce(nullif(trim(c.email), ''), nullif(trim(f.email), '')),
           coalesce(nullif(trim(c.phone), ''), nullif(trim(f.contact_number), ''))
      into v_customer, v_client, v_plate, v_make, v_model, v_year, v_name, v_email, v_phone
      from public.vehicles v
      left join public.customers c on c.id = v.customer_id
      left join public.fleet_clients f on f.id = v.client_id
     where v.id = NEW.vehicle_id;

    select a.id
      into v_appointment
      from public.appointments a
     where a.vehicle_id = NEW.vehicle_id
       and a.status in ('completed', 'confirmed', 'pending')
       and a.preferred_date::date between coalesce(NEW.service_date, current_date) - 14
                                     and coalesce(NEW.service_date, current_date) + 1
     order by case a.status when 'completed' then 0 when 'confirmed' then 1 else 2 end,
              a.preferred_date desc
     limit 1;

    v_service_date := coalesce(NEW.service_date, (now() at time zone 'Asia/Manila')::date);
    v_review_at := ((v_service_date + 1) + time '09:00') at time zone 'Asia/Manila';
    v_pms_at := ((v_service_date + interval '6 months')::date + time '09:00') at time zone 'Asia/Manila';
    v_target_km := case when coalesce(NEW.odometer_km, 0) > 0 then NEW.odometer_km + 5000 else null end;

    v_payload := jsonb_build_object(
      'customer_name', v_name,
      'customer_email', v_email,
      'customer_phone', v_phone,
      'plate_number', v_plate,
      'make', v_make,
      'model', v_model,
      'year', v_year,
      'service_date', v_service_date,
      'service_performed', NEW.service_performed,
      'odometer_km', NEW.odometer_km,
      'job_order_number', NEW.job_order_number
    );

    insert into public.retention_queue (
      customer_id, client_id, vehicle_id, service_history_id, appointment_id,
      reminder_type, status, scheduled_for, target_km, payload
    ) values (
      v_customer, v_client, NEW.vehicle_id, NEW.id, v_appointment,
      'google_review', 'queued', v_review_at, null, v_payload
    )
    on conflict (service_history_id, reminder_type) do nothing;

    insert into public.retention_queue (
      customer_id, client_id, vehicle_id, service_history_id, appointment_id,
      reminder_type, status, scheduled_for, target_km, payload
    ) values (
      v_customer, v_client, NEW.vehicle_id, NEW.id, v_appointment,
      'pms_due', 'queued', v_pms_at, v_target_km, v_payload
    )
    on conflict (service_history_id, reminder_type) do nothing;
  exception when others then
    raise warning 'enqueue_retention_reminders failed for service_history %: %', NEW.id, sqlerrm;
  end;

  return NEW;
end;
$$;

drop trigger if exists trg_enqueue_retention_reminders on public.service_history;
create trigger trg_enqueue_retention_reminders
  after insert on public.service_history
  for each row execute function public.enqueue_retention_reminders();

alter table public.retention_queue enable row level security;

drop policy if exists retention_queue_staff_select on public.retention_queue;
create policy retention_queue_staff_select
  on public.retention_queue for select
  using (public.is_shop_staff());

drop policy if exists retention_queue_staff_update on public.retention_queue;
create policy retention_queue_staff_update
  on public.retention_queue for update
  using (public.is_shop_staff())
  with check (public.is_shop_staff());

revoke all on public.retention_queue from anon;
grant select, update on public.retention_queue to authenticated;
grant all on public.retention_queue to service_role;
