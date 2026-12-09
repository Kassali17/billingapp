-- Run once in the Supabase SQL Editor.
create table if not exists public.store_data (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.store_data enable row level security;

drop policy if exists "Users can read their own shop data" on public.store_data;
create policy "Users can read their own shop data" on public.store_data
  for select to authenticated using (auth.uid() = owner_id);

drop policy if exists "Users can create their own shop data" on public.store_data;
create policy "Users can create their own shop data" on public.store_data
  for insert to authenticated with check (auth.uid() = owner_id);

drop policy if exists "Users can update their own shop data" on public.store_data;
create policy "Users can update their own shop data" on public.store_data
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_data') then
    alter publication supabase_realtime add table public.store_data;
  end if;
end $$;
