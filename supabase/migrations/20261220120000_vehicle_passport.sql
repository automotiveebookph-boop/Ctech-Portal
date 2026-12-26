-- Permanent, passwordless Vehicle Passport.
--
-- One unguessable token per normalized plate so a windshield / receipt QR
-- stays valid across visits. Existing cars are backfilled. New vehicles and
-- shop-floor releases get a token automatically.
--
-- Public pages read only through get_vehicle_passport (SECURITY DEFINER).
-- The payload never includes a full phone number, email, or home address.

create or replace function public.ctech_normalize_plate(p_plate text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_plate, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create or replace function public.ctech_new_passport_token()
returns text
language sql
as $$
  select lower(replace(gen_random_uuid()::text, '-', ''));
$$;

create or replace function public.ctech_first_name(p_name text)
returns text
language plpgsql
immutable
as $$
declare
  v_tokens text[];
  v_i int := 1;
  v_token text;
begin
  v_tokens := regexp_split_to_array(trim(coalesce(p_name, '')), '\s+');
  if v_tokens is null or array_length(v_tokens, 1) is null then
    return '';
  end if;
  while v_i < array_length(v_tokens, 1)
    and lower(regexp_replace(v_tokens[v_i], '[.'']', '', 'g')) in
      ('mr', 'mrs', 'ms', 'miss', 'sir', 'maam', 'madam', 'dr', 'engr', 'atty')
  loop
    v_i := v_i + 1;
  end loop;
  v_token := v_tokens[v_i];
  return coalesce(v_token, '');
end;
$$;

create or replace function public.ctech_mask_phone(p_phone text)
returns text
language plpgsql
immutable
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 4 then
    return null;
  end if;
  return '•••• ' || right(v_digits, 4);
end;
$$;

create table if not exists public.vehicle_passports (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid references public.vehicles(id) on delete set null,
  plate_normalized text not null,
  passport_token text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicle_passports_plate_key unique (plate_normalized),
  constraint vehicle_passports_token_key unique (passport_token),
  constraint vehicle_passports_plate_chk check (length(plate_normalized) >= 3),
  constraint vehicle_passports_token_chk check (length(passport_token) >= 16)
);

create unique index if not exists vehicle_passports_vehicle_uidx
  on public.vehicle_passports (vehicle_id)
  where vehicle_id is not null;

create index if not exists vehicle_passports_vehicle_idx
  on public.vehicle_passports (vehicle_id);

drop trigger if exists trg_vehicle_passports_updated_at on public.vehicle_passports;
create trigger trg_vehicle_passports_updated_at
  before update on public.vehicle_passports
  for each row execute function public.ctech_set_updated_at();

alter table public.vehicle_passports enable row level security;

drop policy if exists vehicle_passports_staff_select on public.vehicle_passports;
create policy vehicle_passports_staff_select
  on public.vehicle_passports for select
  to authenticated
  using (public.is_shop_staff());

revoke all on public.vehicle_passports from anon, public;
grant select on public.vehicle_passports to authenticated;
grant all on public.vehicle_passports to service_role;

create or replace function public.ctech_ensure_passport_row(
  p_vehicle_id uuid,
  p_plate text
)
returns public.vehicle_passports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plate text;
  v_row public.vehicle_passports%rowtype;
  v_vehicle uuid;
begin
  v_vehicle := p_vehicle_id;
  v_plate := public.ctech_normalize_plate(p_plate);

  if v_vehicle is not null then
    select public.ctech_normalize_plate(plate_number)
      into v_plate
      from public.vehicles
     where id = v_vehicle;
    if v_plate is null or length(v_plate) < 3 then
      v_plate := public.ctech_normalize_plate(p_plate);
    end if;
  elsif length(v_plate) >= 3 then
    select id into v_vehicle
      from public.vehicles
     where public.ctech_normalize_plate(plate_number) = v_plate
       and coalesce(status, 'active') <> 'archived'
     order by updated_at desc nulls last, created_at desc
     limit 1;
  end if;

  if v_plate is null or length(v_plate) < 3 then
    raise exception 'A plate number is required for a vehicle passport';
  end if;

  select * into v_row
    from public.vehicle_passports
   where plate_normalized = v_plate
   limit 1;

  if found then
    if v_vehicle is not null and v_row.vehicle_id is distinct from v_vehicle then
      update public.vehicle_passports
         set vehicle_id = v_vehicle
       where id = v_row.id
         and (vehicle_id is null or vehicle_id = v_vehicle)
      returning * into v_row;
    end if;
    return v_row;
  end if;

  if v_vehicle is not null then
    select * into v_row
      from public.vehicle_passports
     where vehicle_id = v_vehicle
     limit 1;
    if found then
      update public.vehicle_passports
         set plate_normalized = v_plate
       where id = v_row.id
      returning * into v_row;
      return v_row;
    end if;
  end if;

  insert into public.vehicle_passports (vehicle_id, plate_normalized, passport_token)
  values (v_vehicle, v_plate, public.ctech_new_passport_token())
  on conflict (plate_normalized) do update
    set vehicle_id = coalesce(public.vehicle_passports.vehicle_id, excluded.vehicle_id)
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.ensure_vehicle_passport(
  p_vehicle_id uuid default null,
  p_plate text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.vehicle_passports%rowtype;
begin
  if not public.is_shop_staff() then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  begin
    v_row := public.ctech_ensure_passport_row(p_vehicle_id, p_plate);
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'plate');
  end;
  return jsonb_build_object(
    'ok', true,
    'token', v_row.passport_token,
    'vehicleId', v_row.vehicle_id,
    'plate', v_row.plate_normalized
  );
end;
$$;

create or replace function public.ctech_vehicle_passport_from_vehicle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.ctech_ensure_passport_row(NEW.id, NEW.plate_number);
  exception when others then
    raise warning 'vehicle passport was not created for vehicle %: %', NEW.id, sqlerrm;
  end;
  return NEW;
end;
$$;

drop trigger if exists trg_vehicle_passport_on_vehicle on public.vehicles;
create trigger trg_vehicle_passport_on_vehicle
  after insert or update of plate_number, status on public.vehicles
  for each row execute function public.ctech_vehicle_passport_from_vehicle();

create or replace function public.ctech_vehicle_passport_from_floor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.ctech_ensure_passport_row(NEW.vehicle_id, NEW.plate_number);
  exception when others then
    raise warning 'vehicle passport was not created for floor job %: %', NEW.id, sqlerrm;
  end;
  return NEW;
end;
$$;

drop trigger if exists trg_vehicle_passport_on_floor on public.floor_jobs;
create trigger trg_vehicle_passport_on_floor
  after insert or update of vehicle_id, plate_number on public.floor_jobs
  for each row execute function public.ctech_vehicle_passport_from_floor();

-- Backfill every car already on file.
insert into public.vehicle_passports (vehicle_id, plate_normalized, passport_token)
select distinct on (public.ctech_normalize_plate(v.plate_number))
       v.id,
       public.ctech_normalize_plate(v.plate_number),
       public.ctech_new_passport_token()
  from public.vehicles v
 where length(public.ctech_normalize_plate(v.plate_number)) >= 3
 order by public.ctech_normalize_plate(v.plate_number),
          case when coalesce(v.status, 'active') = 'archived' then 1 else 0 end,
          v.updated_at desc nulls last,
          v.created_at desc
on conflict (plate_normalized) do nothing;

create or replace function public.ctech_passport_visit_status(
  p_vehicle_id uuid,
  p_plate text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plate text := public.ctech_normalize_plate(p_plate);
  v_job public.job_orders%rowtype;
  v_tech public.tech_jobs%rowtype;
  v_floor public.floor_jobs%rowtype;
  v_insp_at timestamptz;
  v_status text := 'Completed';
  v_step text := 'completed';
  v_at timestamptz;
  v_active boolean := false;
begin
  select * into v_job
    from public.job_orders
   where status in ('arrived', 'in_progress', 'waiting_parts', 'done')
     and (
       (p_vehicle_id is not null and vehicle_id = p_vehicle_id)
       or (length(v_plate) >= 3 and public.ctech_normalize_plate(plate_number) = v_plate)
     )
   order by coalesce(updated_at, created_at) desc
   limit 1;

  if found then
    v_active := true;
    v_at := coalesce(v_job.updated_at, v_job.created_at);
    if v_job.status = 'arrived' then
      select max(created_at) into v_insp_at
        from public.vehicle_inspections
       where (
         length(v_plate) >= 3
         and public.ctech_normalize_plate(plate_number) = v_plate
       )
         and created_at >= coalesce(v_job.created_at, now() - interval '2 days');
      if v_insp_at is not null then
        v_status := 'Inspecting';
        v_step := 'inspecting';
        v_at := v_insp_at;
      else
        v_status := 'Checked In';
        v_step := 'checked_in';
      end if;
    elsif v_job.status in ('in_progress', 'waiting_parts') then
      v_status := 'Working';
      v_step := 'working';
    elsif v_job.status = 'done' then
      v_status := 'Ready for Pickup';
      v_step := 'ready';
    end if;
  else
    select * into v_tech
      from public.tech_jobs
     where status in ('assigned', 'accepted', 'on_the_way', 'in_progress')
       and length(v_plate) >= 3
       and public.ctech_normalize_plate(plate_number) = v_plate
     order by updated_at desc
     limit 1;
    if found then
      v_active := true;
      v_at := coalesce(v_tech.updated_at, v_tech.created_at);
      if v_tech.status = 'in_progress' then
        v_status := 'Working';
        v_step := 'working';
      else
        v_status := 'Checked In';
        v_step := 'checked_in';
      end if;
    elsif exists (
      select 1 from public.appointments a
       where a.status = 'confirmed'
         and a.preferred_date = (now() at time zone 'Asia/Manila')::date
         and p_vehicle_id is not null
         and a.vehicle_id = p_vehicle_id
    ) then
      v_active := true;
      v_status := 'Checked In';
      v_step := 'checked_in';
      v_at := now();
    else
      select * into v_floor
        from public.floor_jobs
       where (
         (p_vehicle_id is not null and vehicle_id = p_vehicle_id)
         or (length(v_plate) >= 3 and public.ctech_normalize_plate(plate_number) = v_plate)
       )
       order by released_at desc
       limit 1;
      if found then
        v_status := 'Completed';
        v_step := 'completed';
        v_at := v_floor.released_at;
      else
        select * into v_job
          from public.job_orders
         where status in ('released', 'done')
           and (
             (p_vehicle_id is not null and vehicle_id = p_vehicle_id)
             or (length(v_plate) >= 3 and public.ctech_normalize_plate(plate_number) = v_plate)
           )
         order by coalesce(released_at, updated_at, created_at) desc
         limit 1;
        if found then
          v_status := case when v_job.status = 'done' then 'Ready for Pickup' else 'Completed' end;
          v_step := case when v_job.status = 'done' then 'ready' else 'completed' end;
          v_at := coalesce(v_job.released_at, v_job.updated_at, v_job.created_at);
          v_active := v_job.status = 'done';
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'label', v_status,
    'step', v_step,
    'active', v_active,
    'at', v_at
  );
end;
$$;

create or replace function public.get_vehicle_passport(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pass public.vehicle_passports%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_customer public.customers%rowtype;
  v_floor public.floor_jobs%rowtype;
  v_insp public.vehicle_inspections%rowtype;
  v_owner text := '';
  v_phone_mask text;
  v_model text;
  v_year int;
  v_plate text;
  v_history jsonb := '[]'::jsonb;
  v_spend numeric := 0;
  v_next_date date;
  v_next_km int;
  v_inspection jsonb := null;
  v_items jsonb := '[]'::jsonb;
  v_photos jsonb := '[]'::jsonb;
  v_visit jsonb;
  v_has_floor boolean := false;
  v_has_insp boolean := false;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_pass
    from public.vehicle_passports
   where passport_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  if v_pass.vehicle_id is not null then
    select * into v_vehicle from public.vehicles where id = v_pass.vehicle_id;
  end if;
  if v_vehicle.id is null then
    select * into v_vehicle
      from public.vehicles
     where public.ctech_normalize_plate(plate_number) = v_pass.plate_normalized
     order by case when coalesce(status, 'active') = 'archived' then 1 else 0 end,
              updated_at desc nulls last
     limit 1;
  end if;

  if v_vehicle.customer_id is not null then
    select * into v_customer from public.customers where id = v_vehicle.customer_id;
  end if;

  select * into v_floor
    from public.floor_jobs
   where (v_vehicle.id is not null and vehicle_id = v_vehicle.id)
      or public.ctech_normalize_plate(plate_number) = v_pass.plate_normalized
   order by released_at desc
   limit 1;
  v_has_floor := found;

  select * into v_insp
    from public.vehicle_inspections
   where public.ctech_normalize_plate(plate_number) = v_pass.plate_normalized
   order by created_at desc
   limit 1;
  v_has_insp := found;

  v_owner := public.ctech_first_name(coalesce(nullif(trim(v_customer.full_name), ''), v_floor.customer_name, v_insp.client_name));
  v_phone_mask := public.ctech_mask_phone(coalesce(v_customer.phone, v_floor.customer_phone, v_insp.client_contact));
  v_plate := coalesce(nullif(trim(v_vehicle.plate_number), ''), v_floor.plate_number, v_insp.plate_number, v_pass.plate_normalized);
  v_year := v_vehicle.year;
  v_model := trim(concat_ws(' ', nullif(v_vehicle.year::text, ''), nullif(v_vehicle.make, ''), nullif(v_vehicle.model, '')));
  if v_model = '' then
    v_model := coalesce(v_floor.vehicle_model, v_insp.vehicle_description, 'Vehicle');
  end if;

  -- Latest multi-point report: prefer the newer of floor_jobs vs vehicle_inspections.
  if v_has_floor and (not v_has_insp or v_floor.released_at >= v_insp.created_at) then
    if jsonb_typeof(v_floor.photos) = 'array' then
      select coalesce(jsonb_agg(p), '[]'::jsonb)
        into v_photos
        from jsonb_array_elements(v_floor.photos) p
       where coalesce(p->>'kind', 'repair') <> 'scan';
    end if;
    v_inspection := jsonb_build_object(
      'source', 'floor',
      'inspectToken', v_floor.public_token,
      'inspectionId', null,
      'inspectedAt', v_floor.released_at,
      'summary', v_floor.summary_taglish,
      'concern', v_floor.concern,
      'fixNote', v_floor.fix_note,
      'items', coalesce(v_floor.inspection, '[]'::jsonb),
      'photos', v_photos
    );
  elsif v_has_insp then
    select coalesce(jsonb_agg(jsonb_build_object(
      'key', e.key,
      'group', 'health',
      'label', e.key,
      'status', case e.value->>'status'
        when 'ok' then 'good'
        when 'watch' then 'watch'
        when 'urgent' then 'urgent'
        else 'na'
      end,
      'note', coalesce(e.value->>'note', ''),
      'photo', case
        when jsonb_typeof(e.value->'photos') = 'array' and jsonb_array_length(e.value->'photos') > 0
          then jsonb_build_object('id', e.key, 'path', e.value->'photos'->>0, 'kind', 'repair')
        else null
      end
    )), '[]'::jsonb)
      into v_items
      from jsonb_each(coalesce(v_insp.results, '{}'::jsonb)) e;
    v_inspection := jsonb_build_object(
      'source', 'health_check',
      'inspectToken', null,
      'inspectionId', v_insp.id,
      'inspectedAt', v_insp.created_at,
      'summary', v_insp.comments,
      'concern', null,
      'fixNote', null,
      'items', v_items,
      'photos', '[]'::jsonb,
      'odometerKm', v_insp.odometer_km
    );
  end if;

  -- Chronological visits with matched bill totals when available.
  with visits as (
    select
      sh.id::text as id,
      sh.service_date as visit_date,
      sh.odometer_km,
      sh.service_performed as services,
      coalesce(
        b.total_amount,
        sh.total_cost,
        coalesce(sh.parts_cost, 0) + coalesce(sh.labor_cost, 0)
      ) as visit_total,
      sh.job_order_number as reference,
      'history'::text as source
    from public.service_history sh
    left join public.bills b
      on b.service_history_id = sh.id
     and b.status <> 'void'
    where v_vehicle.id is not null
      and sh.vehicle_id = v_vehicle.id

    union all

    select
      fj.id::text,
      (fj.released_at at time zone 'Asia/Manila')::date,
      v_vehicle.current_km,
      coalesce(nullif(fj.fix_note, ''), nullif(fj.concern, ''), 'Shop floor visit'),
      coalesce(b.total_amount, sh.total_cost, coalesce(sh.parts_cost, 0) + coalesce(sh.labor_cost, 0), 0),
      'FL-' || upper(substr(fj.public_token, 1, 6)),
      'floor'
    from public.floor_jobs fj
    left join public.service_history sh on sh.id = fj.service_history_id
    left join public.bills b on b.service_history_id = fj.service_history_id and b.status <> 'void'
    where (
        (v_vehicle.id is not null and fj.vehicle_id = v_vehicle.id)
        or public.ctech_normalize_plate(fj.plate_number) = v_pass.plate_normalized
      )
      and fj.service_history_id is null

    union all

    select
      b.id::text,
      (b.created_at at time zone 'Asia/Manila')::date,
      b.odometer_km,
      coalesce(nullif(b.notes, ''), 'Walk-in bill ' || coalesce(b.bill_no, '')),
      b.total_amount,
      b.bill_no,
      'bill'
    from public.bills b
    where b.status <> 'void'
      and b.service_history_id is null
      and (
        (v_vehicle.id is not null and b.vehicle_id = v_vehicle.id)
        or public.ctech_normalize_plate(b.plate_number) = v_pass.plate_normalized
      )
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'date', visit_date,
      'odometerKm', odometer_km,
      'services', services,
      'total', visit_total,
      'reference', reference,
      'source', source
    ) order by visit_date desc, id desc), '[]'::jsonb),
    coalesce(sum(visit_total), 0)
    into v_history, v_spend
    from visits;

  -- Next PMS: latest floor date, else retention reminder, else +6 months / interval km.
  if v_has_floor then
    v_next_date := v_floor.next_pms_date;
  end if;
  if v_next_date is null and v_vehicle.id is not null then
    select (scheduled_for at time zone 'Asia/Manila')::date, target_km
      into v_next_date, v_next_km
      from public.retention_queue
     where vehicle_id = v_vehicle.id
       and reminder_type = 'pms_due'
       and status in ('queued', 'paused', 'sent')
     order by scheduled_for desc
     limit 1;
  end if;
  if v_next_date is null and v_vehicle.last_service_date is not null then
    v_next_date := (v_vehicle.last_service_date + interval '6 months')::date;
  end if;
  if v_next_km is null and v_vehicle.id is not null then
    v_next_km := coalesce(v_vehicle.last_service_km, v_vehicle.current_km, 0)
      + coalesce(v_vehicle.pms_interval_km, 5000);
  end if;

  v_visit := public.ctech_passport_visit_status(v_vehicle.id, v_plate);

  return jsonb_build_object(
    'ok', true,
    'passport', jsonb_build_object(
      'token', v_pass.passport_token,
      'plateNumber', v_plate,
      'vehicleModel', v_model,
      'year', v_year,
      'make', v_vehicle.make,
      'model', v_vehicle.model,
      'ownerLabel', v_owner,
      'phoneMasked', v_phone_mask,
      'currentKm', v_vehicle.current_km,
      'visit', v_visit,
      'inspection', v_inspection,
      'history', v_history,
      'totalSpend', v_spend,
      'nextPmsDate', v_next_date,
      'nextPmsKm', v_next_km,
      'bookingUrl', 'https://www.ctechautomotiveph.com'
    )
  );
end;
$$;

revoke all on function public.ctech_normalize_plate(text) from public, anon, authenticated;
revoke all on function public.ctech_new_passport_token() from public, anon, authenticated;
revoke all on function public.ctech_first_name(text) from public, anon, authenticated;
revoke all on function public.ctech_mask_phone(text) from public, anon, authenticated;
revoke all on function public.ctech_ensure_passport_row(uuid, text) from public, anon, authenticated;
revoke all on function public.ctech_passport_visit_status(uuid, text) from public, anon, authenticated;
revoke all on function public.ensure_vehicle_passport(uuid, text) from public, anon;
revoke all on function public.get_vehicle_passport(text) from public, anon, authenticated;

grant execute on function public.ensure_vehicle_passport(uuid, text) to authenticated, service_role;
grant execute on function public.get_vehicle_passport(text) to anon, authenticated, service_role;
