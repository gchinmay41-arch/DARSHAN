-- Minimal stand-ins for what Supabase provides. Local tests only.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; create role authenticated; create role service_role bypassrls; end if;
end $$;
create schema auth; create schema storage;
create table auth.users(id uuid primary key, email text, created_at timestamptz default now(), raw_app_meta_data jsonb);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select, insert, delete on storage.objects to authenticated;
-- mimic Supabase's permissive default privileges so the migration's revokes are really tested
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
