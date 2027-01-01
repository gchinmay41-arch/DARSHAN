insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('greenconnect-photos', 'greenconnect-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function public.can_upload_photo(p_name text) returns boolean language plpgsql security definer set search_path = public, storage as $$
declare m text[] := regexp_match(p_name, '^(reports|updates)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f-]{36}\.(jpg|png|webp)$');
  rid uuid; pending int;
begin
  if m is null then return false; end if;
  rid := m[2]::uuid;
  if m[1] = 'reports' then
    return is_resident() and not exists (select 1 from blocked_users where user_id = auth.uid())
      and exists (select 1 from reports where id = rid and reported_by_user_id = auth.uid() and not is_deleted and submitted_at > now() - interval '1 hour')
      and not exists (select 1 from storage.objects where bucket_id = 'greenconnect-photos' and name like 'reports/' || rid || '/%');
  end if;
  -- volunteer: must hold the report, have a recent update, and have fewer than 4 files not yet recorded
  select count(*) into pending from storage.objects o where o.bucket_id = 'greenconnect-photos' and o.name like 'updates/' || rid || '/%'
    and not exists (select 1 from photo_records p where p.storage_path = o.name);
  return holds_report(rid) and pending < 4 and exists (select 1 from progress_updates where report_id = rid
    and lower(volunteer_username) = lower(claim_username()) and created_at > now() - interval '1 hour');
end $$;
revoke execute on function public.can_upload_photo(text) from public, anon;
grant execute on function public.can_upload_photo(text) to authenticated;

create policy gc_upload on storage.objects for insert to authenticated with check (bucket_id = 'greenconnect-photos' and public.can_upload_photo(name));
create policy gc_admin_read on storage.objects for select to authenticated using (bucket_id = 'greenconnect-photos' and public.is_admin());
create policy gc_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'greenconnect-photos' and public.is_admin());

-- live readiness check used by the frontend
create function public.backend_health() returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
            and relname in ('reports','volunteers','blocked_volunteers','blocked_users','acceptances','progress_updates','status_history','photo_records','activity_log','login_attempts')) = 10
     and exists (select 1 from storage.buckets where id = 'greenconnect-photos')
     and (select count(*) from pg_policies where schemaname = 'storage' and policyname in ('gc_upload','gc_admin_read','gc_admin_delete')) = 3
$$;
revoke execute on function public.backend_health() from public;
grant execute on function public.backend_health() to anon, authenticated;
