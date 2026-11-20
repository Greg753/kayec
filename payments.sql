-- Run after schema.sql. Stores every donation attempt; only the Edge Functions (service role) write to it.
create table donations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null,
  frequency text not null check (frequency in ('One-time','Monthly')),
  provider text not null check (provider in ('mpesa','stripe')),
  status text not null default 'pending' check (status in ('pending','paid','failed','cancelled')),
  provider_ref text,
  receipt text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index donations_provider_ref on donations (provider, provider_ref) where provider_ref is not null;
create index donations_phone_recent on donations (phone, created_at);
alter table donations enable row level security;
-- No insert/update policies: browsers can never write here. Admins can read.
create policy "donations admin read" on donations for select to authenticated using (is_admin());
