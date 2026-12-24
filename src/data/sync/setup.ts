/**
 * Run once in the SQL editor of a Supabase project. Safe to run again.
 * Records are stored as JSON, so a new version of the app never needs a new script.
 */
export const SETUP_SQL = `-- Freelancer Tracker: online sync setup. Run it once. Running it again changes nothing.
create table if not exists public.tracker_records (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  table_name text not null,
  record_id text not null,
  data jsonb not null,
  file text,
  schema_version integer not null,
  updated_at timestamptz not null,
  seq bigint not null default 0,
  primary key (owner_id, table_name, record_id)
);
create index if not exists tracker_records_owner_seq on public.tracker_records (owner_id, seq);
create sequence if not exists public.tracker_records_seq;

-- The newest change wins, and every saved change gets the next number, so phones can ask for what they missed.
create or replace function public.tracker_records_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.updated_at > now() + interval '1 day' then
    raise exception 'The date on this phone is wrong. Set it to automatic and sync again.';
  end if;
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  new.seq := nextval('public.tracker_records_seq');
  return new;
end $$;
drop trigger if exists tracker_records_stamp on public.tracker_records;
create trigger tracker_records_stamp before insert or update on public.tracker_records
  for each row execute function public.tracker_records_stamp();

-- Each signed-in person reaches only their own records. Without signing in, nobody reaches any.
alter table public.tracker_records enable row level security;
drop policy if exists "Read own records" on public.tracker_records;
create policy "Read own records" on public.tracker_records for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists "Add own records" on public.tracker_records;
create policy "Add own records" on public.tracker_records for insert to authenticated
  with check (owner_id = (select auth.uid()));
drop policy if exists "Change own records" on public.tracker_records;
create policy "Change own records" on public.tracker_records for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.tracker_records from anon, authenticated;
grant select, insert, update on public.tracker_records to authenticated;
revoke all on sequence public.tracker_records_seq from anon;
grant usage on sequence public.tracker_records_seq to authenticated;
notify pgrst, 'reload schema';
`
