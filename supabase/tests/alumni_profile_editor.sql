-- Run after the alumni profile editor migration. All fixtures roll back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  profile_id uuid;
  other_profile uuid;
  photo text;
  next_photo text;
  first_version timestamptz;
  edited_version timestamptz;
  saved jsonb;
  entry_id uuid;
  stale_rejected boolean := false;
  other_photo_rejected boolean := false;
  invalid_history_rejected boolean := false;
  payload jsonb;
begin
  insert into auth.users (id, email, email_confirmed_at, is_anonymous)
    values (owner_id, owner_id || '@example.com', now(), false),
           (other_id, other_id || '@example.com', now(), false);
  insert into auth.identities (provider_id, user_id, provider, identity_data)
    select id::text, id, 'google', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true)
    from auth.users where id in (owner_id, other_id);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', other_id, 'role', 'authenticated')::text, true);
  other_profile := (public.start_my_alumni_profile()->>'profileId')::uuid;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
  profile_id := (public.start_my_alumni_profile()->>'profileId')::uuid;
  first_version := (public.get_my_alumni_profile()#>>'{profile,updated_at}')::timestamptz;
  photo := profile_id || '/first.png';
  next_photo := profile_id || '/replacement.png';
  insert into storage.objects (bucket_id, name) values ('alumni-headshots', photo), ('alumni-headshots', next_photo),
    ('alumni-headshots', other_profile || '/other.png');
  payload := jsonb_build_object(
    'profile', jsonb_build_object('first_name', ' Alex ', 'last_name', 'Rivera', 'contact_email', 'alex@example.com',
      'graduation_year', 2020, 'headshot_path', photo, 'past_eboard_positions', jsonb_build_array('Treasurer')),
    'location', '{"city":"Ithaca","region":"NY","country_code":"US"}'::jsonb,
    'education', '[{"school":"Cornell","degree":"BS","start_month":"2016-09-01"}]'::jsonb,
    'experience', '[{"organization":"Example","role":"Engineer","start_month":"2020-06-01"}]'::jsonb
  );

  saved := public.save_my_alumni_profile(payload, first_version);
  if saved#>>'{profile,first_name}' is distinct from 'Alex'
      or saved#>>'{profile,is_draft}' is distinct from 'false'
      or saved#>>'{experience,0,role}' is distinct from 'Engineer' then
    raise exception 'Saving did not complete the expected profile';
  end if;
  entry_id := (saved#>>'{education,0,id}')::uuid;
  edited_version := (saved#>>'{profile,updated_at}')::timestamptz;

  begin
    perform public.save_my_alumni_profile(payload, first_version);
  exception when serialization_failure then stale_rejected := true;
  end;
  if not stale_rejected then raise exception 'Stale form was accepted'; end if;

  begin
    perform public.save_my_alumni_profile(
      jsonb_set(payload, '{profile,headshot_path}', to_jsonb(other_profile || '/other.png')), edited_version);
  exception when insufficient_privilege then other_photo_rejected := true;
  end;
  if not other_photo_rejected then raise exception 'Another alum photo was accepted'; end if;

  begin
    perform public.save_my_alumni_profile(jsonb_set(payload, '{education,0,end_month}', '"2015-01-01"'), edited_version);
  exception when invalid_parameter_value then invalid_history_rejected := true;
  end;
  if not invalid_history_rejected then raise exception 'Invalid education dates were accepted'; end if;
  if (public.get_my_alumni_profile()#>>'{profile,updated_at}')::timestamptz is distinct from edited_version then
    raise exception 'A failed save changed the profile';
  end if;

  payload := jsonb_set(payload, '{education,0,id}', to_jsonb(entry_id));
  payload := jsonb_set(payload, '{education,0,degree}', '"MS"');
  payload := jsonb_set(payload, '{experience}', '[]');
  payload := jsonb_set(payload, '{profile,headshot_path}', to_jsonb(next_photo));
  payload := jsonb_set(payload, '{location,city}', '" ithaca "');
  saved := public.save_my_alumni_profile(payload, edited_version);
  if saved#>>'{profile,headshot_path}' is distinct from next_photo
      or (saved#>>'{education,0,id}')::uuid is distinct from entry_id
      or saved#>>'{education,0,degree}' is distinct from 'MS'
      or jsonb_array_length(saved->'experience') <> 0
      or saved#>>'{location,city}' is distinct from 'Ithaca' then
    raise exception 'Photo, history, or the canonical city did not save as expected';
  end if;

  if private.can_access_alumni_headshot(next_photo, true)
      or not private.can_access_alumni_headshot(photo, true) then
    raise exception 'Photo cleanup permissions do not protect the active photo';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', other_id, 'role', 'authenticated')::text, true);
  if (public.get_my_alumni_profile()#>>'{profile,id}')::uuid is distinct from other_profile
      or private.can_access_alumni_headshot(photo, false)
      or has_function_privilege('anon', 'public.get_my_alumni_profile()', 'EXECUTE')
      or has_function_privilege('anon', 'public.save_my_alumni_profile(jsonb,timestamptz)', 'EXECUTE') then
    raise exception 'The editor or photo permissions are not scoped to the owner';
  end if;
end;
$$;
rollback;
select 'PASS: alumni profile save, histories, location, photo ownership, and stale saves' as result;
