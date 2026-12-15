-- Owner price audit foundation. No existing product prices are changed.
begin;
create table if not exists public.bf_price_change_history (
 id bigint generated always as identity primary key,
 batch_id uuid not null,
 actor_id uuid not null,
 sku text not null,
 old_price_cents integer not null check (old_price_cents > 0),
 new_price_cents integer not null check (new_price_cents > 0),
 changed_at timestamptz not null default now(),
 constraint bf_price_history_changed check (old_price_cents <> new_price_cents),
 unique (batch_id, sku)
);
alter table public.bf_price_change_history enable row level security;
revoke all on public.bf_price_change_history from public, anon, authenticated;
grant select, insert on public.bf_price_change_history to service_role;
create index if not exists bf_price_history_sku_date_idx on public.bf_price_change_history (sku, changed_at desc);
commit;
