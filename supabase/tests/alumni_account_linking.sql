-- Run after the alumni tables and account-linking migration. Fixtures roll back.
begin;
do $$
declare
  cornell_id uuid := gen_random_uuid();
  personal_id uuid := gen_random_uuid();
  fresh_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  other_cornell_id uuid := gen_random_uuid();
  member uuid;
  netid text := 'zt' || regexp_replace(gen_random_uuid()::text, '[^0-9]', '', 'g');
  cornell_email text := netid || '@cornell.edu';
  profile uuid;
  fresh_profile uuid;
  token text := repeat('a', 64);
  expired_token text := repeat('b', 64);
  competing_token text := repeat('c', 64);
begin
  insert into public.members (netid, first_name, last_name)
    values (netid, 'Test', 'Alum') returning id into member;

  -- Insert real-format Auth fixtures so the same Google verification is exercised.
  insert into auth.users (id, email, email_confirmed_at, is_anonymous)
    values (cornell_id, cornell_email, now(), false),
           (personal_id, personal_id || '@example.com', now(), false),
           (fresh_id, fresh_id || '@example.com', now(), false),
           (outsider_id, outsider_id || '@example.com', now(), false),
           (other_cornell_id, 'zt' || regexp_replace(other_cornell_id::text, '[^0-9]', '', 'g') || '@cornell.edu', now(), false);
  insert into auth.identities (provider_id, user_id, provider, identity_data)
    select id::text, id, 'google', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true)
    from auth.users where id in (cornell_id, personal_id, fresh_id, outsider_id, other_cornell_id);

  if has_function_privilege('anon', 'public.get_my_alumni_account()', 'EXECUTE')
      or has_function_privilege('authenticated', 'public.begin_alumni_cornell_claim(uuid,text,text)', 'EXECUTE')
      or not has_function_privilege('service_role', 'public.begin_alumni_cornell_claim(uuid,text,text)', 'EXECUTE') then
    raise exception 'Unexpected RPC grants';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', personal_id, 'role', 'authenticated')::text, true);
  if public.get_my_alumni_account()->>'profileId' is not null then
    raise exception 'Personal login should wait for the start or claim choice';
  end if;

  if not public.begin_alumni_cornell_claim(personal_id, upper(cornell_email), token)
      or not public.begin_alumni_cornell_claim(personal_id, cornell_email, expired_token)
      or not public.begin_alumni_cornell_claim(outsider_id, cornell_email, competing_token) then
    raise exception 'Claims were not issued';
  end if;
  update private.alumni_cornell_claims set requested_at = now() - interval '31 minutes'
    where token_hash = sha256(convert_to(expired_token, 'UTF8'));

  begin
    perform public.confirm_alumni_cornell_claim(expired_token);
    raise exception 'Expired claim accepted';
  exception when invalid_parameter_value then null;
  end;

  -- Bind the link to its initiator and leave it usable after a wrong-session attempt.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', outsider_id, 'role', 'authenticated')::text, true);
  begin
    perform public.confirm_alumni_cornell_claim(token);
    raise exception 'Another account used the claim';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', personal_id, 'role', 'authenticated')::text, true);
  profile := (public.confirm_alumni_cornell_claim(token)->>'profileId')::uuid;
  if profile is null
      or (select member_id from public.alumni_profiles where id = profile) is distinct from member
      or (public.get_my_alumni_account()->>'profileId')::uuid is distinct from profile then
    raise exception 'Personal login did not claim the member draft';
  end if;
  begin
    perform public.confirm_alumni_cornell_claim(token);
    raise exception 'A consumed claim was reused';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', outsider_id, 'role', 'authenticated')::text, true);
  begin
    perform public.confirm_alumni_cornell_claim(competing_token);
    raise exception 'Competing claim replaced the personal owner';
  exception when unique_violation then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', cornell_id, 'role', 'authenticated')::text, true);
  if (public.get_my_alumni_account()->>'profileId')::uuid is distinct from profile then
    raise exception 'Cornell and personal logins did not resolve to the same profile';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', fresh_id, 'role', 'authenticated')::text, true);
  fresh_profile := (public.start_my_alumni_profile()->>'profileId')::uuid;
  if fresh_profile is null or fresh_profile = profile
      or (public.start_my_alumni_profile()->>'profileId')::uuid is distinct from fresh_profile
      or not exists (select from public.alumni_profiles where id = fresh_profile and is_draft and member_id is null) then
    raise exception 'Starting fresh should create one unlinked draft';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', other_cornell_id, 'role', 'authenticated')::text, true);
  fresh_profile := (public.get_my_alumni_account()->>'profileId')::uuid;
  if not exists (select from public.alumni_profiles where id = fresh_profile and is_draft and member_id is null) then
    raise exception 'Cornell account without a member should get an unlinked draft';
  end if;
end;
$$;
rollback;
select 'PASS: alumni profile creation, shared login, and Cornell claim ownership and expiry' as result;
