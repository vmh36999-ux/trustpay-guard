-- TrustPay Guard: schema khởi tạo
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'user' check (role in ('user','seller','admin')),
  created_at timestamptz default now()
);

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('text','url','bill','account')),
  risk_level text not null check (risk_level in ('safe','suspicious','dangerous')),
  scam_type text,
  confidence numeric(3,2),
  signals jsonb default '[]',
  created_at timestamptz default now()
);
create index on public.scans (created_at desc);
create index on public.scans (scam_type);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('account','phone','url')),
  target_hash text not null,
  target_hint text,
  scam_type text,
  note text,
  created_at timestamptz default now(),
  unique (reporter_id, target_type, target_hash)
);
create index on public.reports (target_type, target_hash);

create table public.family_requests (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  requester_id uuid references auth.users(id) on delete set null,
  summary text not null,
  risk_level text not null,
  reasons jsonb default '[]',
  status text not null default 'pending' check (status in ('pending','confirmed_safe','stop')),
  responder_note text,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  responded_at timestamptz,
  created_at timestamptz default now()
);

create view public.v_report_counts as
select target_type, target_hash, max(target_hint) as hint,
       count(distinct reporter_id) as reporters, max(created_at) as last_reported
from public.reports group by 1,2;

-- Tự tạo profile khi có user mới
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, split_part(new.email,'@',1))
  on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- RLS (ghi/đọc nhạy cảm đi qua server bằng service role)
alter table public.profiles enable row level security;
alter table public.scans enable row level security;
alter table public.reports enable row level security;
alter table public.family_requests enable row level security;

create policy "own profile" on public.profiles for select using (auth.uid() = id);
create policy "own scans" on public.scans for select using (auth.uid() = user_id);
create policy "own reports insert" on public.reports for insert with check (auth.uid() = reporter_id);
