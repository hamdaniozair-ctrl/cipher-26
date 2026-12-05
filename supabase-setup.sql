-- Cipher 26 leaderboard table.
-- Paste this whole file into Supabase → SQL Editor → New query, then click Run.

create table if not exists public.scores (
  id bigint generated always as identity primary key,
  name text not null check (name ~ '^[A-Z]{3}$'),             -- three capital letters
  ms integer not null check (ms between 1000 and 3600000),     -- 1 second to 1 hour
  created_at timestamptz not null default now()
);

create index if not exists scores_fastest_idx on public.scores (ms, created_at);

-- Row level security: visitors to the website can read scores and add a score.
-- They cannot edit or delete anything.
alter table public.scores enable row level security;

drop policy if exists "Anyone can read scores" on public.scores;
create policy "Anyone can read scores"
  on public.scores for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can add a score" on public.scores;
create policy "Anyone can add a score"
  on public.scores for insert
  to anon, authenticated
  with check (true);

-- Table permissions for the public key: read everything, insert only name and time.
revoke all on public.scores from anon, authenticated;
grant select on public.scores to anon, authenticated;
grant insert (name, ms) on public.scores to anon, authenticated;
