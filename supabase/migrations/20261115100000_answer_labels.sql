-- Recommendation labels for a selected observation. One row per answer and
-- labels version; the first label recorded for a version is kept, so a snapshot can always be reproduced.
create table public.measurement_answer_labels (
  task_id uuid not null references public.measurement_observations(task_id) on delete cascade,
  labels_version text not null check (length(labels_version) between 1 and 40),
  model text not null check (length(model) between 1 and 120),
  labels jsonb not null check (jsonb_typeof(labels)='object'),
  labelled_at timestamptz not null default clock_timestamp(),
  primary key (task_id, labels_version)
);

alter table public.measurement_answer_labels enable row level security;
revoke all on public.measurement_answer_labels from public, anon, authenticated, service_role;
grant select on public.measurement_answer_labels to service_role;

create function app_private.record_answer_labels(p_task_id uuid, p_labels_version text, p_model text, p_labels jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_task_id is null or p_labels_version is null or p_model is null or jsonb_typeof(p_labels) is distinct from 'object' then
    raise exception 'Invalid answer labels' using errcode='22023';
  end if;
  if not exists(select 1 from public.measurement_observations where task_id=p_task_id) then
    raise exception 'Unknown observation' using errcode='P0002';
  end if;
  insert into public.measurement_answer_labels(task_id, labels_version, model, labels)
    values (p_task_id, p_labels_version, p_model, p_labels)
    on conflict (task_id, labels_version) do nothing;
  return found;
end;
$$;
revoke all on function app_private.record_answer_labels(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function app_private.record_answer_labels(uuid,text,text,jsonb) to service_role;

create function public.record_answer_labels(p_task_id uuid, p_labels_version text, p_model text, p_labels jsonb)
returns boolean language sql security definer set search_path = '' as $$
  select app_private.record_answer_labels(p_task_id, p_labels_version, p_model, p_labels)
$$;
revoke all on function public.record_answer_labels(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.record_answer_labels(uuid,text,text,jsonb) to service_role;
