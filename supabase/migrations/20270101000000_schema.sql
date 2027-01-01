-- GreenConnect Bengaluru: tables, constraints, triggers, RLS, RPCs
create sequence public.report_code_seq;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  report_code text not null unique default ('GC-' || lpad(nextval('public.report_code_seq')::text, 5, '0')),
  title text not null check (char_length(title) between 4 and 120),
  category text not null check (category in ('Damaged or fallen tree','Dry or unhealthy plant','Damaged or neglected planter','Litter near a green space','Blocked or damaged tree pit','Watering or maintenance concern','Other urban greening issue')),
  description text not null check (char_length(description) between 10 and 2000),
  location_text text not null check (char_length(location_text) between 3 and 200),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  is_approximate boolean not null default false,
  date_noticed date,
  submitted_at timestamptz not null default now(),
  status text not null default 'Submitted' check (status in ('Submitted','Under Review','Verified','Action Planned','Resolved','Closed')),
  admin_note text check (char_length(admin_note) <= 2000),
  public_photo_consent boolean not null check (public_photo_consent),
  no_faces_consent boolean not null check (no_faces_consent),
  reported_by_user_id uuid references auth.users(id) on delete set null,
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  deleted_by text,
  is_demo boolean not null default false,
  check ((latitude is null) = (longitude is null))
);
create index on public.reports (submitted_at desc);
create index on public.reports (reported_by_user_id, submitted_at);

-- secure profile data for the password roles (no passwords, ever)
create table public.volunteers (
  username_key text primary key,
  display_username text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create table public.blocked_volunteers (username_key text primary key, reason text, blocked_at timestamptz not null default now());
create table public.blocked_users (user_id uuid primary key references auth.users(id) on delete cascade, reason text, blocked_at timestamptz not null default now());

create table public.acceptances (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  volunteer_username text not null check (char_length(volunteer_username) between 3 and 30),
  accepted_at timestamptz not null default now(),
  active boolean not null default true,
  ended_at timestamptz,
  end_reason text check (end_reason in ('withdrawn','revoked','reassigned'))
);
create unique index one_active_holder on public.acceptances (report_id) where active;
create index on public.acceptances (lower(volunteer_username)) where active;

create table public.progress_updates (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  volunteer_username text not null,
  notes text not null check (char_length(notes) between 5 and 2000),
  visited_location boolean not null check (visited_location),
  created_at timestamptz not null default now(),
  is_deleted boolean not null default false,
  is_demo boolean not null default false
);
create index on public.progress_updates (report_id, created_at desc);

create table public.status_history (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  previous_status text,
  new_status text not null,
  admin_username text not null,
  note text,
  changed_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create index on public.status_history (report_id, changed_at desc);

create table public.photo_records (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  progress_update_id uuid references public.progress_updates(id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 5242880),
  uploaded_by_role text not null check (uploaded_by_role in ('resident','volunteer')),
  uploaded_at timestamptz not null default now(),
  is_deleted boolean not null default false
);
create index on public.photo_records (report_id);

create table public.activity_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  action text not null,
  actor_label text not null,
  report_code text,
  details text
);
create table public.login_attempts (
  ip text primary key,
  failures int not null default 0,
  last_failure timestamptz not null default now(),
  locked_until timestamptz
);

-- ---------- identity helpers ----------
create function public.claim_username() returns text language sql stable as
$$ select auth.jwt()->>'username' $$;
create function public.is_admin() returns boolean language sql stable as
$$ select coalesce(auth.jwt()->>'app_role' = 'admin', false) $$;
create function public.is_volunteer() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth.jwt()->>'app_role' = 'volunteer', false)
     and not exists (select 1 from blocked_volunteers where username_key = lower(auth.jwt()->>'username')) $$;
create function public.is_resident() returns boolean language sql stable as
$$ select auth.uid() is not null and auth.jwt()->>'app_role' is null
     and coalesce((auth.jwt()->'app_metadata'->'providers') ? 'google', false) $$;
create function public.report_visible(p uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from reports where id = p and (not is_deleted or is_admin() or reported_by_user_id = auth.uid())) $$;
create function public.holds_report(p uuid) returns boolean language sql stable security definer set search_path = public as
$$ select is_volunteer() and exists (select 1 from acceptances a join reports r on r.id = a.report_id
     where a.report_id = p and a.active and not r.is_deleted and lower(a.volunteer_username) = lower(claim_username())) $$;

create function public.log_activity(p_action text, p_actor text, p_report uuid, p_details text default null)
returns void language sql security definer set search_path = public as
$$ insert into activity_log(action, actor_label, report_code, details)
   values (p_action, p_actor, (select report_code from reports where id = p_report), p_details) $$;

-- ---------- triggers ----------
create function public.tg_report_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.jwt()->>'app_role' is not null or auth.uid() is null then return new; end if; -- trusted/admin paths
  perform pg_advisory_xact_lock(hashtext('report:' || auth.uid()::text));
  if exists (select 1 from blocked_users where user_id = auth.uid()) then
    raise exception 'Your account is blocked from submitting reports.';
  end if;
  if (select count(*) from reports where reported_by_user_id = auth.uid()
        and (submitted_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) >= 5 then
    raise exception 'Daily limit reached: 5 reports per day.';
  end if;
  new.submitted_at := now(); new.status := 'Submitted'; new.is_deleted := false; new.is_demo := false;
  return new;
end $$;
create trigger report_insert before insert on public.reports for each row execute function public.tg_report_insert();

create function public.tg_report_logged() returns trigger language plpgsql security definer set search_path = public as $$
begin perform log_activity('report_submitted', case when new.is_demo then 'Admin' else 'Resident' end, new.id); return new; end $$;
create trigger report_logged after insert on public.reports for each row execute function public.tg_report_logged();

create function public.tg_accept() returns trigger language plpgsql security definer set search_path = public as $$
declare k text := lower(btrim(new.volunteer_username));
begin
  new.volunteer_username := btrim(new.volunteer_username);
  new.active := true; new.accepted_at := now(); new.ended_at := null; new.end_reason := null;
  perform pg_advisory_xact_lock(hashtext('vol:' || k));  -- serialises the 5-report cap
  perform 1 from reports where id = new.report_id and not is_deleted for update;
  if not found then raise exception 'Report is not available.'; end if;
  if exists (select 1 from blocked_volunteers where username_key = k) then raise exception 'This volunteer is blocked.'; end if;
  if exists (select 1 from acceptances where report_id = new.report_id and active) then raise exception 'This report has already been accepted.'; end if;
  if (select count(*) from acceptances where active and lower(volunteer_username) = k) >= 5 then
    raise exception 'A volunteer can hold at most 5 reports.';
  end if;
  insert into volunteers(username_key, display_username) values (k, new.volunteer_username)
    on conflict (username_key) do update set last_seen = now();
  perform log_activity('report_accepted', case when is_admin() then 'Admin: ' || claim_username() else 'Volunteer: ' || new.volunteer_username end,
    new.report_id, new.volunteer_username);
  return new;
end $$;
create trigger accept_check before insert on public.acceptances for each row execute function public.tg_accept();

create function public.tg_progress() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.jwt()->>'app_role' = 'volunteer' then
    new.volunteer_username := claim_username(); new.created_at := now(); new.is_deleted := false; new.is_demo := false;
  end if;
  perform log_activity('progress_posted', 'Volunteer: ' || new.volunteer_username, new.report_id);
  return new;
end $$;
create trigger progress_insert before insert on public.progress_updates for each row execute function public.tg_progress();

create function public.tg_photo() returns trigger language plpgsql security definer set search_path = public, storage as $$
declare meta jsonb;
begin
  if new.storage_path !~ ('^' || case when new.progress_update_id is null then 'reports/' else 'updates/' end
       || new.report_id || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then raise exception 'Invalid photo path.'; end if;
  select metadata into meta from storage.objects where bucket_id = 'greenconnect-photos' and name = new.storage_path;
  if meta is null then raise exception 'Uploaded file not found.'; end if;
  -- size and type come from Storage, not from the browser
  new.mime_type := meta->>'mimetype'; new.file_size_bytes := (meta->>'size')::bigint;
  new.uploaded_by_role := case when new.progress_update_id is null then 'resident' else 'volunteer' end;
  new.uploaded_at := now(); new.is_deleted := false;
  perform pg_advisory_xact_lock(hashtext('photo:' || coalesce(new.progress_update_id, new.report_id)::text));
  if (select count(*) from photo_records where report_id = new.report_id and progress_update_id is not distinct from new.progress_update_id)
      >= (case when new.progress_update_id is null then 1 else 4 end) then raise exception 'Photo limit reached.'; end if;
  return new;
end $$;
create trigger photo_insert before insert on public.photo_records for each row execute function public.tg_photo();

-- ---------- grants + RLS ----------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['reports','volunteers','blocked_volunteers','blocked_users','acceptances','progress_updates','status_history','photo_records','activity_log','login_attempts']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

grant select on public.acceptances, public.progress_updates, public.status_history, public.photo_records to anon, authenticated;
grant select on public.reports, public.activity_log to authenticated;
grant insert (title, category, description, location_text, latitude, longitude, is_approximate, date_noticed, public_photo_consent, no_faces_consent, reported_by_user_id) on public.reports to authenticated;
grant usage on sequence public.report_code_seq to authenticated;
grant insert (report_id, volunteer_username, active) on public.acceptances to authenticated;
grant insert (report_id, volunteer_username, notes, visited_location) on public.progress_updates to authenticated;
grant insert (report_id, progress_update_id, storage_path, mime_type, file_size_bytes, uploaded_by_role) on public.photo_records to authenticated;

create policy read_own_or_admin on public.reports for select to authenticated using (is_admin() or (is_resident() and reported_by_user_id = auth.uid()));
create policy resident_insert on public.reports for insert to authenticated with check (is_resident() and reported_by_user_id = auth.uid());
create policy read_visible on public.acceptances for select using (report_visible(report_id));
create policy volunteer_accept on public.acceptances for insert to authenticated
  with check (is_volunteer() and lower(volunteer_username) = lower(claim_username()) and active);
create policy read_visible on public.progress_updates for select using (is_admin() or (not is_deleted and report_visible(report_id)));
create policy holder_insert on public.progress_updates for insert to authenticated
  with check (holds_report(report_id) and volunteer_username = claim_username() and visited_location);
create policy read_visible on public.status_history for select using (report_visible(report_id));
create policy read_visible on public.photo_records for select using (is_admin() or (not is_deleted and report_visible(report_id)
  and (progress_update_id is null or exists (select 1 from public.progress_updates u where u.id = progress_update_id and not u.is_deleted))));
create policy owner_insert on public.photo_records for insert to authenticated with check (
  (progress_update_id is null and is_resident() and exists (select 1 from public.reports r where r.id = report_id and r.reported_by_user_id = auth.uid()))
  or (progress_update_id is not null and holds_report(report_id) and exists (select 1 from public.progress_updates u
      where u.id = progress_update_id and u.report_id = photo_records.report_id and lower(u.volunteer_username) = lower(claim_username()))));
create policy admin_read on public.activity_log for select to authenticated using (is_admin());

-- public view: never exposes the reporter. Runs as owner on purpose, so it filters deleted rows itself.
create view public.public_reports as
  select id, report_code, title, category, description, location_text, latitude, longitude, is_approximate,
         date_noticed, submitted_at, status, admin_note, is_deleted, is_demo
  from public.reports where not is_deleted;
revoke all on public.public_reports from anon, authenticated;
grant select on public.public_reports to anon, authenticated;

-- ---------- RPCs ----------
create function public.require_admin() returns text language plpgsql stable as $$
begin if not public.is_admin() then raise exception 'Admin access required.' using errcode = '42501'; end if;
  return public.claim_username(); end $$;

create function public.end_acceptance(p_report uuid, p_reason text) returns text language sql security definer set search_path = public as
$$ update acceptances set active = false, ended_at = now(), end_reason = p_reason where report_id = p_report and active returning volunteer_username $$;

create function public.volunteer_withdraw(p_report_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not holds_report(p_report_id) then raise exception 'You do not hold this report.' using errcode = '42501'; end if;
  perform end_acceptance(p_report_id, 'withdrawn');
  perform log_activity('acceptance_withdrawn', 'Volunteer: ' || claim_username(), p_report_id);
end $$;

create function public.admin_change_status(p_report_id uuid, p_new_status text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin(); old text;
begin
  select status into old from reports where id = p_report_id and not is_deleted for update;
  if not found then raise exception 'Report not found.'; end if;
  update reports set status = p_new_status, admin_note = coalesce(nullif(btrim(p_note), ''), admin_note) where id = p_report_id;
  insert into status_history(report_id, previous_status, new_status, admin_username, note, is_demo)
    select id, old, p_new_status, a, nullif(btrim(p_note), ''), is_demo from reports where id = p_report_id;
  perform log_activity('status_changed', 'Admin: ' || a, p_report_id, old || ' -> ' || p_new_status);
end $$;

create function public.admin_assign_acceptance(p_report_id uuid, p_volunteer_username text) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin(); old text;
begin
  if char_length(btrim(coalesce(p_volunteer_username, ''))) not between 3 and 30 then raise exception 'Username must be 3 to 30 characters.'; end if;
  old := end_acceptance(p_report_id, 'reassigned');  -- rolled back if the insert below fails
  insert into acceptances(report_id, volunteer_username) values (p_report_id, p_volunteer_username);
  perform log_activity('acceptance_assigned', 'Admin: ' || a, p_report_id, coalesce(old || ' -> ', '') || btrim(p_volunteer_username));
end $$;

create function public.admin_revoke_acceptance(p_report_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin(); old text;
begin
  old := end_acceptance(p_report_id, 'revoked');
  if old is null then raise exception 'No active acceptance.'; end if;
  perform log_activity('acceptance_revoked', 'Admin: ' || a, p_report_id, old);
end $$;

create function public.admin_soft_delete_report(p_report_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin();
begin
  update reports set is_deleted = true, deleted_at = now(), deleted_by = a where id = p_report_id and not is_deleted;
  if not found then raise exception 'Report not found.'; end if;
  perform end_acceptance(p_report_id, 'revoked');  -- frees the volunteer's slot
  perform log_activity('report_deleted', 'Admin: ' || a, p_report_id);
end $$;

create function public.admin_restore_report(p_report_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin();
begin
  update reports set is_deleted = false, deleted_at = null, deleted_by = null where id = p_report_id and is_deleted;
  if not found then raise exception 'Removed report not found.'; end if;
  perform log_activity('report_restored', 'Admin: ' || a, p_report_id);
end $$;

create function public.admin_permanent_delete_report(p_report_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin();
begin
  perform 1 from reports where id = p_report_id and is_deleted;
  if not found then raise exception 'Only removed reports can be permanently deleted.'; end if;
  perform log_activity('report_permanently_deleted', 'Admin: ' || a, p_report_id);
  delete from reports where id = p_report_id;
end $$;

create function public.admin_delete_progress_update(p_update_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin(); r uuid;
begin
  update progress_updates set is_deleted = true where id = p_update_id and not is_deleted returning report_id into r;
  if r is null then raise exception 'Update not found.'; end if;
  update photo_records set is_deleted = true where progress_update_id = p_update_id;
  perform log_activity('progress_deleted', 'Admin: ' || a, r);
end $$;

create function public.admin_set_volunteer_blocked(p_username text, p_blocked boolean, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin(); k text := lower(btrim(p_username));
begin
  if p_blocked then insert into blocked_volunteers(username_key, reason) values (k, p_reason) on conflict (username_key) do update set reason = excluded.reason;
  else delete from blocked_volunteers where username_key = k; end if;
  perform log_activity(case when p_blocked then 'volunteer_blocked' else 'volunteer_unblocked' end, 'Admin: ' || a, null, k);
end $$;

create function public.admin_set_user_blocked(p_user_id uuid, p_blocked boolean, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare a text := require_admin();
begin
  if p_blocked then insert into blocked_users(user_id, reason) values (p_user_id, p_reason) on conflict (user_id) do update set reason = excluded.reason;
  else delete from blocked_users where user_id = p_user_id; end if;
  perform log_activity(case when p_blocked then 'user_blocked' else 'user_unblocked' end, 'Admin: ' || a, null, p_user_id::text);
end $$;

create function public.admin_list_users() returns table(user_id uuid, email text, created_at timestamptz, report_count bigint, is_blocked boolean)
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  return query select u.id, u.email::text, u.created_at,
    (select count(*) from reports r where r.reported_by_user_id = u.id),
    exists (select 1 from blocked_users b where b.user_id = u.id)
  from auth.users u where coalesce((u.raw_app_meta_data->'providers') ? 'google', false) order by u.created_at desc;
end $$;

create function public.admin_list_volunteers() returns table(display_username text, active_accepted bigint, total_accepted bigint, update_count bigint, is_blocked boolean)
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  return query select v.display_username,
    (select count(*) from acceptances a where lower(a.volunteer_username) = v.username_key and a.active),
    (select count(*) from acceptances a where lower(a.volunteer_username) = v.username_key),
    (select count(*) from progress_updates p where lower(p.volunteer_username) = v.username_key),
    exists (select 1 from blocked_volunteers b where b.username_key = v.username_key)
  from volunteers v order by v.last_seen desc;
end $$;

create function public.admin_load_demo_data() returns int language plpgsql security definer set search_path = public as $$
declare a text := require_admin();
begin
  if exists (select 1 from reports where is_demo) then return 0; end if;
  insert into reports(title, category, description, location_text, latitude, longitude, is_approximate, public_photo_consent, no_faces_consent, is_demo)
  values ('Demo: fallen branch near gate','Damaged or fallen tree','Demo record: a large branch is blocking part of the path.','Demo campus, East Gate',12.9716,77.5946,true,true,true,true),
         ('Demo: dry saplings','Dry or unhealthy plant','Demo record: several saplings look dry and need water.','Demo campus, Library lawn',12.9721,77.5950,true,true,true,true),
         ('Demo: litter by planters','Litter near a green space','Demo record: litter collecting around the planters.','Demo campus, Canteen side',null,null,false,true,true,true);
  perform log_activity('demo_loaded', 'Admin: ' || a, null);
  return 3;
end $$;

create function public.admin_delete_demo_data() returns int language plpgsql security definer set search_path = public as $$
declare a text := require_admin(); n int;
begin
  delete from reports where is_demo; get diagnostics n = row_count;
  perform log_activity('demo_deleted', 'Admin: ' || a, null, n::text);
  return n;
end $$;

-- ---------- login lockout (service_role only) ----------
-- Each attempt is counted BEFORE the password check, so parallel guesses cannot exceed the limit.
create function public.login_begin(p_ip text) returns boolean language plpgsql security definer set search_path = public as $$
declare r login_attempts;
begin
  insert into login_attempts(ip) values (p_ip) on conflict (ip) do nothing;
  select * into r from login_attempts where ip = p_ip for update;
  if r.locked_until > now() then return false; end if;
  if r.locked_until is not null or r.last_failure < now() - interval '15 minutes' then r.failures := 0; end if;
  r.failures := r.failures + 1;
  update login_attempts set failures = r.failures, last_failure = now(),
    locked_until = case when r.failures >= 5 then now() + interval '15 minutes' end where ip = p_ip;
  return true;
end $$;
-- success refunds only its own attempt, so a volunteer login cannot reset admin guessing
create function public.login_succeeded(p_ip text, p_role text, p_username text) returns boolean language plpgsql security definer set search_path = public as $$
declare k text := lower(p_username);
begin
  update login_attempts set failures = greatest(failures - 1, 0), locked_until = null where ip = p_ip;
  if p_role = 'volunteer' then
    if exists (select 1 from blocked_volunteers where username_key = k) then return false; end if;
    insert into volunteers(username_key, display_username) values (k, p_username) on conflict (username_key) do update set last_seen = now();
  end if;
  return true;
end $$;
create function public.login_failed(p_ip text) returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from login_attempts where ip = p_ip and locked_until > now())
     and not exists (select 1 from activity_log where action = 'login_lockout' and details = p_ip and created_at > now() - interval '15 minutes') then
    perform log_activity('login_lockout', 'System', null, p_ip);
  end if;
end $$;

-- function execution is opt-in
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.claim_username(), public.is_admin(), public.is_volunteer(), public.is_resident(),
  public.report_visible(uuid), public.holds_report(uuid) to anon, authenticated;
grant execute on function public.require_admin(), public.volunteer_withdraw(uuid), public.admin_change_status(uuid,text,text),
  public.admin_assign_acceptance(uuid,text), public.admin_revoke_acceptance(uuid), public.admin_soft_delete_report(uuid),
  public.admin_restore_report(uuid), public.admin_permanent_delete_report(uuid), public.admin_delete_progress_update(uuid),
  public.admin_set_volunteer_blocked(text,boolean,text), public.admin_set_user_blocked(uuid,boolean,text),
  public.admin_list_users(), public.admin_list_volunteers(), public.admin_load_demo_data(), public.admin_delete_demo_data() to authenticated;
grant execute on function public.login_begin(text), public.login_succeeded(text,text,text), public.login_failed(text) to service_role;
