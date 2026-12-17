-- Comment DM: run this once in Supabase (SQL Editor > New query > paste > Run).
-- FIRST replace the three values below with your own.

create temp table my_details as select
  'https://YOUR-PROJECT.supabase.co' as project_url,  -- your Supabase project URL
  'you@example.com'                  as email,        -- the email you will sign in with
  'YOUR-INSTAGRAM-ID'                as instagram_id; -- number shown under your account in Meta Business settings

do $$ begin
  if exists (select 1 from my_details where project_url like '%YOUR-PROJECT%' or email = 'you@example.com' or instagram_id !~ '^[0-9]+$')
  then raise exception 'Replace the three values at the top of this file, then run it again.';
  end if;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.rules (
  id bigint generated always as identity primary key,
  source text not null default 'comment' check (source in ('comment','dm')),
  keyword text not null check (length(trim(keyword)) > 0),
  post_url text,                      -- empty = the 5 latest posts
  dm_text text not null check (length(trim(dm_text)) > 0),
  public_reply text,
  active boolean not null default false,
  created_at timestamptz not null default now()  -- older messages are ignored
);

create table public.dm_log (
  comment_id text primary key,
  rule_id bigint references public.rules(id) on delete set null,
  post_id text,
  username text,
  comment_text text,
  status text not null default 'sending',
  error text,
  created_at timestamptz not null default now()
);

create table public.settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

-- only the emails listed here can use the web app
create table public.admins (email text primary key);

alter table public.rules enable row level security;
alter table public.dm_log enable row level security;
alter table public.settings enable row level security;
alter table public.admins enable row level security;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where lower(email) = lower(auth.jwt() ->> 'email'))
$$;

create policy admin_rules on public.rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy admin_log on public.dm_log for select to authenticated using (public.is_admin());
-- the token and cron secret stay unreadable from the browser
create policy admin_status on public.settings for select to authenticated
  using (key = 'last_run' and public.is_admin());

create function public.rules_on_activate() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.active and not old.active then new.created_at = now(); end if;
  return new;
end $$;
create trigger rules_on_activate before update on public.rules
  for each row execute function public.rules_on_activate();

insert into public.settings (key, value)
values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
alter table public.rules add column button_url text, add column button_label text;

-- the web app signs in as "authenticated"; the function uses "service_role"
grant select, insert, update, delete on public.rules to authenticated;
grant select on public.dm_log, public.settings to authenticated;
grant all on public.rules, public.dm_log, public.settings, public.admins to service_role;

-- your details
insert into public.admins (email) select email from my_details;
insert into public.settings (key, value) select 'ig_user_id', instagram_id from my_details;
insert into public.settings (key, value) select 'project_url', rtrim(project_url, '/') from my_details;

-- check Instagram once a minute
select cron.schedule('comment-dm-poll', '* * * * *', $$
  select net.http_post(
    url := (select value from public.settings where key='project_url') || '/functions/v1/comment-dm',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-secret',(select value from public.settings where key='cron_secret')),
    body := '{}'::jsonb
  );
$$);
