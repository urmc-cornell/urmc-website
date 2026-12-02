-- The editor works against the profile linked to the current Auth account.
create function private.current_alumni_profile_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select alumni_profile_id from private.alumni_profile_logins where auth_user_id = auth.uid();
$$;

create function private.can_access_alumni_headshot(p_path text, p_delete boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.alumni_profiles p where p.id = private.current_alumni_profile_id()
      and split_part(p_path, '/', 1) = p.id::text
      and (not p_delete or p.headshot_path is distinct from p_path)
  );
$$;

revoke all on function private.current_alumni_profile_id(), private.can_access_alumni_headshot(text,boolean)
  from public, anon, authenticated;
grant execute on function private.can_access_alumni_headshot(text,boolean) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('alumni-headshots', 'alumni-headshots', false, 5242880,
        array['image/jpeg','image/png','image/webp']);

create policy alumni_headshots_boundary on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'alumni-headshots' or private.can_access_alumni_headshot(name, false))
  with check (bucket_id <> 'alumni-headshots' or private.can_access_alumni_headshot(name, false));
create policy alumni_headshots_no_anon on storage.objects as restrictive for all to anon
  using (bucket_id <> 'alumni-headshots') with check (bucket_id <> 'alumni-headshots');
create policy alumni_headshots_no_overwrite on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'alumni-headshots') with check (bucket_id <> 'alumni-headshots');
create policy alumni_headshots_delete_boundary on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'alumni-headshots' or private.can_access_alumni_headshot(name, true));
create policy alumni_headshots_read_own on storage.objects for select to authenticated
  using (bucket_id = 'alumni-headshots' and private.can_access_alumni_headshot(name, false));
create policy alumni_headshots_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'alumni-headshots' and private.can_access_alumni_headshot(name, false));
create policy alumni_headshots_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'alumni-headshots' and private.can_access_alumni_headshot(name, true));

create function public.get_my_alumni_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile', jsonb_build_object(
      'id', p.id, 'is_draft', p.is_draft, 'updated_at', p.updated_at,
      'first_name', p.first_name, 'last_name', p.last_name, 'contact_email', p.contact_email,
      'graduation_year', p.graduation_year, 'headshot_path', p.headshot_path,
      'past_eboard_positions', p.past_eboard_positions, 'linkedin_url', p.linkedin_url,
      'github_url', p.github_url, 'website_url', p.website_url
    ),
    'location', case when l.id is not null then jsonb_build_object('city', l.city, 'region', l.region, 'country_code', l.country_code) end,
    'education', coalesce((select jsonb_agg(to_jsonb(e) - 'alumni_profile_id' order by e.start_month desc nulls last, e.id)
      from public.alumni_education e where e.alumni_profile_id = p.id), '[]'::jsonb),
    'experience', coalesce((select jsonb_agg(to_jsonb(e) - 'alumni_profile_id' order by e.start_month desc nulls last, e.id)
      from public.alumni_experience e where e.alumni_profile_id = p.id), '[]'::jsonb)
  )
  from public.alumni_profiles p left join public.alumni_locations l on l.id = p.location_id
  where p.id = private.current_alumni_profile_id();
$$;

create function public.save_my_alumni_profile(p_data jsonb, p_expected_updated_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.alumni_profiles%rowtype;
  v_fields jsonb := p_data->'profile';
  v_education jsonb := p_data->'education';
  v_experience jsonb := p_data->'experience';
  v_first text := nullif(btrim(v_fields->>'first_name'), '');
  v_last text := nullif(btrim(v_fields->>'last_name'), '');
  v_email text := nullif(btrim(v_fields->>'contact_email'), '');
  v_year text := v_fields->>'graduation_year';
  v_photo text := v_fields->>'headshot_path';
  v_positions text[];
  v_url text;
  v_city text := nullif(regexp_replace(btrim(p_data#>>'{location,city}'), '[[:space:]]+', ' ', 'g'), '');
  v_region text := nullif(regexp_replace(btrim(p_data#>>'{location,region}'), '[[:space:]]+', ' ', 'g'), '');
  v_country text := upper(btrim(p_data#>>'{location,country_code}'));
  v_location uuid;
  v_kind text;
  v_history jsonb;
  v_entry jsonb;
  v_start text;
  v_end text;
  v_required_keys text[];
begin
  perform private.lock_alumni_google_login(auth.uid());
  select * into v_profile from public.alumni_profiles where id = private.current_alumni_profile_id() for update;
  if not found then raise exception 'An alumni profile is required.' using errcode = '42501'; end if;
  if v_profile.updated_at is distinct from p_expected_updated_at then
    raise exception 'This profile changed. Reload the page before saving again.' using errcode = '40001';
  end if;

  if jsonb_typeof(v_fields) is distinct from 'object'
      or jsonb_typeof(v_fields->'past_eboard_positions') is distinct from 'array'
      or jsonb_typeof(v_education) is distinct from 'array'
      or jsonb_typeof(v_experience) is distinct from 'array'
      or octet_length(p_data::text) > 65536 then
    raise exception 'The alumni profile data is invalid.' using errcode = '22023';
  end if;
  if v_first is null or length(v_first) > 100 or v_last is null or length(v_last) > 100
      or v_email is null or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      or v_year is null or v_year !~ '^[0-9]{4}$' then
    raise exception 'Enter your name, contact email, and a four-digit graduation year.' using errcode = '22023';
  end if;
  if v_year::integer not between 1900 and extract(year from current_date)::integer + 15 then
    raise exception 'Enter a valid graduation year.' using errcode = '22023';
  end if;
  if v_city is null or length(v_city) > 100 or length(v_region) > 100
      or v_country is null or v_country !~ '^[A-Z]{2}$' then
    raise exception 'Enter your city and a two-letter country code.' using errcode = '22023';
  end if;
  if v_photo is null then
    raise exception 'Add a profile photo.' using errcode = '22023';
  end if;
  if v_photo is distinct from v_profile.headshot_path then
    if not private.can_access_alumni_headshot(v_photo, false) then
      raise exception 'Choose a photo uploaded to this alumni profile.' using errcode = '42501';
    end if;
    perform 1 from storage.objects where bucket_id = 'alumni-headshots' and name = v_photo for key share;
    if not found then raise exception 'The profile photo upload is missing.' using errcode = '22023'; end if;
  end if;

  select coalesce(array_agg(btrim(position)), '{}'::text[]) into v_positions
    from jsonb_array_elements_text(v_fields->'past_eboard_positions') as positions(position)
    where nullif(btrim(position), '') is not null;
  if cardinality(v_positions) > 20 or exists (select from unnest(v_positions) x where length(x) > 100) then
    raise exception 'Enter up to 20 past e-board positions.' using errcode = '22023';
  end if;
  foreach v_url in array array[v_fields->>'linkedin_url', v_fields->>'github_url', v_fields->>'website_url'] loop
    if nullif(btrim(v_url), '') is not null and (length(v_url) > 2048 or btrim(v_url) !~* '^https?://[^[:space:]]+$') then
      raise exception 'Profile links must start with https:// or http://.' using errcode = '22023';
    end if;
  end loop;

  foreach v_kind in array array['education','experience'] loop
    v_history := p_data->v_kind;
    v_required_keys := case when v_kind = 'education' then array['school','degree'] else array['organization','role'] end;
    if jsonb_array_length(v_history) > 30 then
      raise exception 'Add up to 30 entries per section.' using errcode = '22023';
    end if;
    foreach v_entry in array array(select jsonb_array_elements(v_history)) loop
      if exists (select from unnest(v_required_keys) k
          where nullif(btrim(v_entry->>k), '') is null or length(v_entry->>k) > 200) then
        raise exception 'Fill in both text fields for each education or experience entry.' using errcode = '22023';
      end if;
      v_start := v_entry->>'start_month';
      v_end := v_entry->>'end_month';
      if (v_start is not null and v_start !~ '^[0-9]{4}-(0[1-9]|1[0-2])-01$')
          or (v_end is not null and v_end !~ '^[0-9]{4}-(0[1-9]|1[0-2])-01$')
          or v_end < v_start then
        raise exception 'Enter valid months and place the end month after or at the start month.' using errcode = '22023';
      end if;
    end loop;
  end loop;

  -- Serialize lookups for the same city, even when no row exists yet.
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(lower(v_city), lower(v_region), v_country)::text, 0));
  select id into v_location from public.alumni_locations l
    where lower(regexp_replace(btrim(l.city), '[[:space:]]+', ' ', 'g')) = lower(v_city)
      and nullif(lower(regexp_replace(btrim(l.region), '[[:space:]]+', ' ', 'g')), '') is not distinct from lower(v_region)
      and upper(btrim(l.country_code)) = v_country
    order by id limit 1;
  if v_location is null then
    insert into public.alumni_locations (city, region, country_code) values (v_city, v_region, v_country) returning id into v_location;
  end if;

  -- Reject IDs from another profile. Retain IDs for existing entries during edits.
  if exists (select from jsonb_to_recordset(v_education) x(id uuid) where x.id is not null
      and not exists (select from public.alumni_education e where e.id = x.id and e.alumni_profile_id = v_profile.id))
    or exists (select from jsonb_to_recordset(v_experience) x(id uuid) where x.id is not null
      and not exists (select from public.alumni_experience e where e.id = x.id and e.alumni_profile_id = v_profile.id)) then
    raise exception 'An entry does not belong to this alumni profile.' using errcode = '42501';
  end if;

  delete from public.alumni_education e where e.alumni_profile_id = v_profile.id
    and not exists (select from jsonb_to_recordset(v_education) x(id uuid) where x.id = e.id);
  insert into public.alumni_education (id, alumni_profile_id, school, degree, start_month, end_month)
    select coalesce(x.id, gen_random_uuid()), v_profile.id, btrim(x.school), btrim(x.degree), x.start_month, x.end_month
    from jsonb_to_recordset(v_education) x(id uuid, school text, degree text, start_month date, end_month date)
    on conflict (id) do update set school=excluded.school, degree=excluded.degree, start_month=excluded.start_month, end_month=excluded.end_month;

  delete from public.alumni_experience e where e.alumni_profile_id = v_profile.id
    and not exists (select from jsonb_to_recordset(v_experience) x(id uuid) where x.id = e.id);
  insert into public.alumni_experience (id, alumni_profile_id, organization, role, start_month, end_month)
    select coalesce(x.id, gen_random_uuid()), v_profile.id, btrim(x.organization), btrim(x.role), x.start_month, x.end_month
    from jsonb_to_recordset(v_experience) x(id uuid, organization text, role text, start_month date, end_month date)
    on conflict (id) do update set organization=excluded.organization, role=excluded.role,
      start_month=excluded.start_month, end_month=excluded.end_month;

  update public.alumni_profiles set first_name=v_first, last_name=v_last, contact_email=v_email,
    graduation_year=v_year::integer, headshot_path=v_photo, location_id=v_location, past_eboard_positions=v_positions,
    linkedin_url=nullif(btrim(v_fields->>'linkedin_url'), ''), github_url=nullif(btrim(v_fields->>'github_url'), ''),
    website_url=nullif(btrim(v_fields->>'website_url'), ''), is_draft=false, updated_at=clock_timestamp()
  where id = v_profile.id;

  return public.get_my_alumni_profile();
end;
$$;

revoke all on function public.get_my_alumni_profile(), public.save_my_alumni_profile(jsonb,timestamptz)
  from public, anon, authenticated;
grant execute on function public.get_my_alumni_profile(), public.save_my_alumni_profile(jsonb,timestamptz) to authenticated;
notify pgrst, 'reload schema';
