-- Digital Vehicle Health / Safety Check: replaces the paper checklist.
-- The technician fills it on their phone for every job; the customer gets a
-- public link (/inspection/$id) with the results and photos.

create table if not exists public.vehicle_inspections (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid references public.bills(id) on delete set null,
  tech_job_id uuid references public.tech_jobs(id) on delete set null,
  home_service_booking_id uuid references public.home_service_bookings(id) on delete set null,
  inspected_by uuid references public.staff(id) on delete set null,
  technician_name text,
  client_name text,
  client_contact text,
  vehicle_description text,
  plate_number text,
  odometer_km int,
  -- { "<item key>": { "status": "ok"|"watch"|"urgent", "mm": n, "psi": n, "dot": "WWYY", "note": "", "photos": ["path"] } }
  results jsonb not null default '{}'::jsonb,
  -- [{ "x": 0..1, "y": 0..1, "note": "", "photo": "path" }] pins on the car outline
  damage jsonb not null default '[]'::jsonb,
  comments text,
  ok_count int not null default 0,
  watch_count int not null default 0,
  urgent_count int not null default 0,
  template_version int not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists idx_inspections_plate on public.vehicle_inspections(upper(plate_number), created_at desc);
create index if not exists idx_inspections_bill on public.vehicle_inspections(bill_id);

alter table public.vehicle_inspections enable row level security;
drop policy if exists inspections_staff_all on public.vehicle_inspections;
create policy inspections_staff_all on public.vehicle_inspections for all
  using (public.is_shop_staff()) with check (public.is_shop_staff());
grant select, insert, update, delete on public.vehicle_inspections to authenticated;
grant all on public.vehicle_inspections to service_role;

-- Public read for the link sent to the customer (unguessable uuid).
create or replace function public.get_public_inspection(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.vehicle_inspections;
begin
  select * into v from public.vehicle_inspections where id = p_id;
  if v.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'inspection', jsonb_build_object(
    'id', v.id, 'client_name', v.client_name, 'vehicle_description', v.vehicle_description,
    'plate_number', v.plate_number, 'odometer_km', v.odometer_km, 'technician_name', v.technician_name,
    'results', v.results, 'damage', v.damage, 'comments', v.comments,
    'ok_count', v.ok_count, 'watch_count', v.watch_count, 'urgent_count', v.urgent_count,
    'created_at', v.created_at
  ));
end;
$$;
revoke all on function public.get_public_inspection(uuid) from public;
grant execute on function public.get_public_inspection(uuid) to anon, authenticated;

-- Photos: public bucket (paths sit under the inspection's uuid, so they're
-- unguessable); only shop staff can upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inspection-photos', 'inspection-photos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists inspection_photos_staff_insert on storage.objects;
create policy inspection_photos_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'inspection-photos' and public.is_shop_staff());
drop policy if exists inspection_photos_staff_delete on storage.objects;
create policy inspection_photos_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'inspection-photos' and public.is_shop_staff());
