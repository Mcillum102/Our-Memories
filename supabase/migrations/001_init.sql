-- 我们的回忆: schema, Row Level Security, realtime, private photo bucket.
-- Already applied to the project; kept here so the setup can be recreated.

-- Allowlist of the people who may use the site (managed from the SQL editor only)
create table if not exists public.members (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;
create policy "no api access" on public.members for all to authenticated using (false) with check (false);

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.members m
    where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- One document table per collection (data = the record as JSON)
do $$
declare t text;
begin
  foreach t in array array['photos','items','quiz','notes','wishes','ledger'] loop
    execute format($f$
      create table if not exists public.%I (
        id uuid primary key default gen_random_uuid(),
        data jsonb not null default '{}'::jsonb,
        created_by uuid default auth.uid(),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )$f$, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('create policy "members insert" on public.%I for insert to authenticated with check (public.is_member())', t);
    execute format('create policy "members update" on public.%I for update to authenticated using (public.is_member()) with check (public.is_member())', t);
    execute format('create policy "members delete" on public.%I for delete to authenticated using (public.is_member())', t);
    execute format('create index if not exists %I on public.%I (created_at)', t || '_created_idx', t);
  end loop;
end $$;

create table if not exists public.settings (
  key text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
create policy "members read" on public.settings for select to authenticated using (public.is_member());
create policy "members insert" on public.settings for insert to authenticated with check (public.is_member());
create policy "members update" on public.settings for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "members delete" on public.settings for delete to authenticated using (public.is_member());

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['photos','items','quiz','notes','wishes','ledger','settings'] loop
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

alter publication supabase_realtime add table public.photos, public.items, public.quiz, public.notes, public.wishes, public.ledger, public.settings;

-- Private photo bucket, members only (the app uses signed URLs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/gif','image/heic'])
on conflict (id) do nothing;
create policy "members read photos" on storage.objects for select to authenticated using (bucket_id = 'photos' and public.is_member());
create policy "members upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and public.is_member());
create policy "members delete photos" on storage.objects for delete to authenticated using (bucket_id = 'photos' and public.is_member());
