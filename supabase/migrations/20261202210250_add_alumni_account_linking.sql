-- An account can claim a profile before completing the editor.
alter table public.alumni_profiles
  add column is_draft boolean not null default false,
  alter column first_name drop not null,
  alter column last_name drop not null,
  alter column graduation_year drop not null,
  alter column headshot_path drop not null,
  alter column contact_email drop not null,
  alter column location_id drop not null,
  add constraint alumni_profile_complete_fields check (is_draft or (
    first_name is not null and last_name is not null and graduation_year is not null
    and headshot_path is not null and contact_email is not null and location_id is not null
  ));

create table private.alumni_profile_logins (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  alumni_profile_id uuid not null references public.alumni_profiles(id) on delete cascade,
  login_kind text not null check (login_kind in ('cornell', 'personal')),
  unique (alumni_profile_id, login_kind)
);

create table private.alumni_cornell_claims (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  requested_at timestamptz not null default now(),
  consumed_at timestamptz
);
create index alumni_cornell_claims_user_idx on private.alumni_cornell_claims (auth_user_id, requested_at);
create index alumni_cornell_claims_member_idx on private.alumni_cornell_claims (member_id, requested_at);
alter table private.alumni_profile_logins enable row level security;
alter table private.alumni_cornell_claims enable row level security;
revoke all on private.alumni_profile_logins, private.alumni_cornell_claims from public, anon, authenticated;

-- Serialize changes for one login. Use Google-owned identity data, the same
-- trust boundary as the student linker.
create function private.lock_alumni_google_login(p_user_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from auth.users u
    where u.id = p_user_id and u.deleted_at is null
      and not coalesce(u.is_anonymous, false) and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= now())
      and exists (
        select from auth.identities i where i.user_id = u.id and i.provider = 'google'
          and i.identity_data->>'email_verified' = 'true'
          and lower(i.identity_data->>'email') = lower(u.email)
      )
    for no key update;
  if not found then
    raise exception 'Sign in with a verified Google account first.' using errcode = '42501';
  end if;
end;
$$;

create function private.resolve_alumni_account(p_start_fresh boolean) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_profile uuid;
  v_member uuid;
  v_netid text;
  v_kind text;
begin
  perform private.lock_alumni_google_login(v_uid);
  select alumni_profile_id into v_profile from private.alumni_profile_logins where auth_user_id = v_uid;

  if v_profile is null then
    v_netid := private.verified_cornell_netid(v_uid);
    if v_netid is null and not p_start_fresh then
      return jsonb_build_object('profileId', null);
    end if;

    v_kind := case when v_netid is null then 'personal' else 'cornell' end;
    if v_netid is not null then
      select id into v_member from public.members where lower(btrim(netid)) = v_netid
        and lower(btrim(netid)) ~ '^[a-z]{2,3}[0-9]+$' for no key update;

      if v_member is not null then
        select id into v_profile from public.alumni_profiles where member_id = v_member;
      end if;
    end if;

    if v_profile is null then
      insert into public.alumni_profiles (member_id, is_draft) values (v_member, true) returning id into v_profile;
    end if;

    insert into private.alumni_profile_logins (auth_user_id, alumni_profile_id, login_kind)
      values (v_uid, v_profile, v_kind);
  end if;
  return jsonb_build_object('profileId', v_profile);
end;
$$;

create function public.get_my_alumni_account() returns jsonb
language sql security definer set search_path = '' as $$
  select private.resolve_alumni_account(false);
$$;

create function public.start_my_alumni_profile() returns jsonb
language sql security definer set search_path = '' as $$
  select private.resolve_alumni_account(true);
$$;

-- Called only by the mail function after validating the caller's bearer token.
-- False deliberately covers unknown, already claimed and rate-limited records.
create function public.begin_alumni_cornell_claim(p_user_id uuid, p_email text, p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_member uuid;
  v_now timestamptz := clock_timestamp();
begin
  perform private.lock_alumni_google_login(p_user_id);
  if v_email is null or v_email !~ '^[a-z]{2,3}[0-9]+@cornell[.]edu$'
      or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  if exists (select from private.alumni_profile_logins where auth_user_id = p_user_id)
      or private.verified_cornell_netid(p_user_id) is not null
      or (select count(*) from private.alumni_cornell_claims
          where auth_user_id = p_user_id and requested_at > v_now - interval '1 hour') >= 3 then
    return false;
  end if;

  select id into v_member from public.members where lower(btrim(netid)) = split_part(v_email, '@', 1)
    and lower(btrim(netid)) ~ '^[a-z]{2,3}[0-9]+$' for no key update;
  if v_member is null then return false; end if;

  if exists (
    select from public.alumni_profiles p join private.alumni_profile_logins l on l.alumni_profile_id = p.id
    where p.member_id = v_member and l.login_kind = 'personal'
  ) or (select count(*) from private.alumni_cornell_claims
        where member_id = v_member and requested_at > v_now - interval '1 hour') >= 3 then
    return false;
  end if;

  insert into private.alumni_cornell_claims (token_hash, auth_user_id, member_id, requested_at)
    values (sha256(convert_to(p_token, 'UTF8')), p_user_id, v_member, v_now);
  return true;
end;
$$;

create function public.confirm_alumni_cornell_claim(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_hash bytea;
  v_member uuid;
  v_profile uuid;
begin
  perform private.lock_alumni_google_login(v_uid);
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'This claim link is invalid or expired.' using errcode = '22023';
  end if;
  v_hash := sha256(convert_to(p_token, 'UTF8'));
  select c.member_id into v_member from private.alumni_cornell_claims c
    where c.token_hash = v_hash and c.auth_user_id = v_uid and c.consumed_at is null
      and c.requested_at > clock_timestamp() - interval '30 minutes';
  if v_member is null then
    raise exception 'This claim link is invalid or expired. Open it while signed in with the account that requested it.' using errcode = '22023';
  end if;

  perform 1 from public.members where id = v_member for no key update;
  if not found then
    raise exception 'This claim link is invalid or expired.' using errcode = '22023';
  end if;

  if exists (select from private.alumni_profile_logins where auth_user_id = v_uid)
      or private.verified_cornell_netid(v_uid) is not null then
    raise exception 'This account already has an alumni profile.' using errcode = '23505';
  end if;

  select id into v_profile from public.alumni_profiles where member_id = v_member;
  if v_profile is null then
    insert into public.alumni_profiles (member_id, is_draft) values (v_member, true) returning id into v_profile;
  elsif exists (select from private.alumni_profile_logins
      where alumni_profile_id = v_profile and login_kind = 'personal') then
    raise exception 'This alumni profile has already been claimed.' using errcode = '23505';
  end if;

  insert into private.alumni_profile_logins (auth_user_id, alumni_profile_id, login_kind)
    values (v_uid, v_profile, 'personal');
  update private.alumni_cornell_claims set consumed_at = clock_timestamp() where token_hash = v_hash;
  return jsonb_build_object('profileId', v_profile);
end;
$$;

revoke all on function private.lock_alumni_google_login(uuid), private.resolve_alumni_account(boolean)
  from public, anon, authenticated;
revoke all on function public.get_my_alumni_account(), public.start_my_alumni_profile(),
  public.confirm_alumni_cornell_claim(text), public.begin_alumni_cornell_claim(uuid,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_alumni_account(), public.start_my_alumni_profile(),
  public.confirm_alumni_cornell_claim(text) to authenticated;
grant execute on function public.begin_alumni_cornell_claim(uuid,text,text) to service_role;
notify pgrst, 'reload schema';
