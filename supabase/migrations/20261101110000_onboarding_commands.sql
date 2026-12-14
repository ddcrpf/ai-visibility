-- Service-role onboarding commands. Identity (user and organization ids) comes from the trusted server session;
-- every command re-checks membership itself and never trusts a client-supplied organization as membership.

-- True for a JSON string with a character outside the set String.prototype.trim removes (mirrors isText in
-- study-definition.ts exactly, independent of the database locale).
create function app_private.is_study_text(p_value jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p_value) = 'string'
    and (p_value #>> '{}') ~ '[^\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]', false)
$$;
revoke all on function app_private.is_study_text(jsonb) from public, anon, authenticated, service_role;

-- { id, name, aliases: string[] } (mirrors parseEntity).
create function app_private.is_study_entity(p_value jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_value) is distinct from 'object' then return false; end if;
  if not app_private.is_study_text(p_value->'id') or not app_private.is_study_text(p_value->'name') then return false; end if;
  if jsonb_typeof(p_value->'aliases') is distinct from 'array' then return false; end if;
  return not exists (select 1 from jsonb_array_elements(p_value->'aliases') a where jsonb_typeof(a) <> 'string');
end;
$$;
revoke all on function app_private.is_study_entity(jsonb) from public, anon, authenticated, service_role;

-- { id, text, intentId, kind: discovery | recognition } (mirrors parseQuestion).
create function app_private.is_study_question(p_value jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_value) is distinct from 'object' then return false; end if;
  if not app_private.is_study_text(p_value->'id') or not app_private.is_study_text(p_value->'text')
     or not app_private.is_study_text(p_value->'intentId') then
    return false;
  end if;
  return coalesce(p_value->'kind' in ('"discovery"'::jsonb, '"recognition"'::jsonb), false);
end;
$$;
revoke all on function app_private.is_study_question(jsonb) from public, anon, authenticated, service_role;

-- True when p_value is an array of p_min..p_max items that all satisfy the named check.
create function app_private.is_study_array(p_value jsonb, p_min integer, p_max integer, p_item text)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_value) is distinct from 'array' or jsonb_array_length(p_value) not between p_min and p_max then
    return false;
  end if;
  return not exists (
    select 1 from jsonb_array_elements(p_value) item
    where not case p_item
      when 'entity' then app_private.is_study_entity(item)
      when 'question' then app_private.is_study_question(item)
      else app_private.is_study_text(item)
    end
  );
end;
$$;
revoke all on function app_private.is_study_array(jsonb, integer, integer, text) from public, anon, authenticated, service_role;

-- parseStudyDefinition plus the onboarding limits: 1..20 questions, 0..10 competitors, 1..3 integral
-- repetitions and at least one target key.
create function app_private.is_valid_study_definition(p_definition jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_definition) is distinct from 'object' then return false; end if;
  if not app_private.is_study_text(p_definition->'market') or not app_private.is_study_text(p_definition->'language') then
    return false;
  end if;
  if jsonb_typeof(p_definition->'repetitions') is distinct from 'number' then return false; end if;
  if (p_definition->>'repetitions')::numeric not in (1, 2, 3) then return false; end if;
  return app_private.is_study_entity(p_definition->'brand')
    and app_private.is_study_array(p_definition->'competitors', 0, 10, 'entity')
    and app_private.is_study_array(p_definition->'questions', 1, 20, 'question')
    and app_private.is_study_array(p_definition->'targetKeys', 1, 2147483647, 'text');
end;
$$;
revoke all on function app_private.is_valid_study_definition(jsonb) from public, anon, authenticated, service_role;

create function app_private.is_valid_name(p_value text, p_max integer)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_value ~ '[^[:space:]]' and length(p_value) <= p_max, false)
$$;
revoke all on function app_private.is_valid_name(text, integer) from public, anon, authenticated, service_role;

-- Creates the organization and its owner on first sign-in. The per-organization advisory lock serializes two
-- concurrent first sign-ins: the second waits, sees the created organization and is rejected unless it is
-- the same user. An existing organization is returned only to an active member.
create function public.onboard_organization(p_clerk_org_id text, p_clerk_user_id text, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app_private.is_valid_name(p_clerk_org_id, 200) or not app_private.is_valid_name(p_clerk_user_id, 200)
     or not app_private.is_valid_name(p_name, 200) then
    raise exception 'Invalid onboarding request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_clerk_org_id));
  select id into v_id from public.organizations where clerk_organization_id = p_clerk_org_id;
  if v_id is null then
    insert into public.organizations(clerk_organization_id, name) values (p_clerk_org_id, btrim(p_name)) returning id into v_id;
    insert into app_private.memberships(organization_id, clerk_user_id, role) values (v_id, p_clerk_user_id, 'owner');
    return v_id;
  end if;
  if not exists (
    select 1 from app_private.memberships
    where organization_id = v_id and clerk_user_id = p_clerk_user_id and active
  ) then
    raise exception 'Not a member of this organization' using errcode = '42501';
  end if;
  return v_id;
end;
$$;
revoke all on function public.onboard_organization(text, text, text) from public, anon, authenticated;
grant execute on function public.onboard_organization(text, text, text) to service_role;

-- Creates brand, study and the first immutable study version in one transaction for an active member.
create function public.create_study_version(
  p_organization_id uuid, p_actor_id text, p_brand_name text, p_study_name text, p_definition jsonb
) returns table(brand_id uuid, study_id uuid, study_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare v_brand uuid; v_study uuid; v_version uuid;
begin
  if not exists (
    select 1 from app_private.memberships m
    where m.organization_id = p_organization_id and m.clerk_user_id = p_actor_id and m.active
  ) then
    raise exception 'Not a member of this organization' using errcode = '42501';
  end if;
  if not app_private.is_valid_name(p_brand_name, 200) or not app_private.is_valid_name(p_study_name, 200)
     or not app_private.is_valid_study_definition(p_definition) then
    raise exception 'Invalid study definition' using errcode = '22023';
  end if;
  insert into public.brands(organization_id, name) values (p_organization_id, btrim(p_brand_name)) returning id into v_brand;
  insert into public.studies(organization_id, brand_id, name)
    values (p_organization_id, v_brand, btrim(p_study_name)) returning id into v_study;
  insert into public.study_versions(organization_id, study_id, panel_version, method_version, definition)
    values (p_organization_id, v_study, 'panel-v1', 'method-v1', p_definition) returning id into v_version;
  return query select v_brand, v_study, v_version;
end;
$$;
revoke all on function public.create_study_version(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_study_version(uuid, text, text, text, jsonb) to service_role;
