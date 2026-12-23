-- One row that a scheduled job touches, so the free project counts as in use and is not paused.
create table if not exists public.heartbeat (
  id smallint primary key default 1 check (id = 1),
  at timestamptz not null default now(),
  beats bigint not null default 0
);
insert into public.heartbeat (id) values (1) on conflict (id) do nothing;
-- no policies: nobody reads or writes it directly, only through the function below
alter table public.heartbeat enable row level security;
revoke all on public.heartbeat from anon, authenticated;

create or replace function public.keep_awake() returns timestamptz
language sql security definer set search_path = '' as $$
  update public.heartbeat set at = now(), beats = beats + 1 where id = 1 returning at;
$$;
revoke all on function public.keep_awake() from public, authenticated;
grant execute on function public.keep_awake() to anon;
