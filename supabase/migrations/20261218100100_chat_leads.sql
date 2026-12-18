-- Stage 3: website FAQ chat leads.
-- Qualified chats are stored here (and, when the visitor asked to book a slot
-- on a real date, also as a pending appointment). Shop alerts are Telegram only.

create table if not exists public.chat_leads (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  customer_name text not null,
  phone text,
  email text,
  vehicle_make text,
  vehicle_model text,
  vehicle_year integer,
  vehicle_summary text,
  service_needed text,
  preferred_datetime text,
  wants_booking boolean not null default false,
  transcript jsonb not null default '[]'::jsonb,
  customer_id uuid references public.customers(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'contacted', 'booked', 'closed')),
  telegram_sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chat_leads_session_id_unique unique (session_id)
);

create index if not exists chat_leads_created_idx on public.chat_leads (created_at desc);

drop trigger if exists trg_chat_leads_updated_at on public.chat_leads;
create trigger trg_chat_leads_updated_at
  before update on public.chat_leads
  for each row execute function public.ctech_set_updated_at();

alter table public.chat_leads enable row level security;

drop policy if exists chat_leads_staff_select on public.chat_leads;
create policy chat_leads_staff_select
  on public.chat_leads for select
  using (public.is_shop_staff());

drop policy if exists chat_leads_staff_update on public.chat_leads;
create policy chat_leads_staff_update
  on public.chat_leads for update
  using (public.is_shop_staff())
  with check (public.is_shop_staff());

revoke all on public.chat_leads from anon;
grant select, update on public.chat_leads to authenticated;
grant all on public.chat_leads to service_role;
