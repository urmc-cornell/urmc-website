-- Keep the existing hook name so projects using it retain their configuration.
-- Student access is still checked by private.verified_cornell_netid.
create or replace function public.before_user_created_cornell(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if coalesce(event->'user'->'app_metadata'->>'provider', '') <> 'google'
     or nullif(btrim(event->'user'->>'email'), '') is null
     or coalesce(event->'user'->>'is_anonymous', 'false') <> 'false' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'Please sign in with a Google account.'));
  end if;
  return '{}'::jsonb;
end;
$$;
