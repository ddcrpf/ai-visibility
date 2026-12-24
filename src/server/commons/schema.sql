-- Public shared-answer prototype. Separate from quickstart tables and from supabase/migrations.
-- Three evidence types live in three tables and are never pooled.

create table if not exists commons_example_answers (
  id text primary key,
  schema_version text not null,
  question_id text not null,
  question_version integer not null,
  question_text text not null,
  question_kind text not null,
  answer_text text not null,
  assistant text not null,
  city_id text not null,
  city_name text not null,
  country_code text not null,
  country_name text not null,
  answered_on date not null,
  evidence_type text not null check (evidence_type = 'example'),
  labels jsonb,
  labels_version text,
  labelled_by text,
  judge_labels jsonb,
  judge_labels_version text,
  moderation_status text not null,
  moderation_reason text,
  delete_code_hash text,
  unknown_brands_pending boolean not null default false,
  signed_in text,
  consent_notice_version text,
  model_name text,
  headline_rule text not null default 'top-pick-v1'
);

create table if not exists commons_volunteer_answers (
  id text primary key,
  schema_version text not null,
  question_id text not null,
  question_version integer not null,
  question_text text not null,
  question_kind text not null,
  answer_text text not null,
  assistant text not null,
  city_id text not null,
  city_name text not null,
  country_code text not null,
  country_name text not null,
  answered_on date not null,
  evidence_type text not null check (evidence_type = 'volunteer'),
  labels jsonb,
  labels_version text,
  labelled_by text,
  judge_labels jsonb,
  judge_labels_version text,
  moderation_status text not null,
  moderation_reason text,
  delete_code_hash text,
  unknown_brands_pending boolean not null default false,
  signed_in text,
  consent_notice_version text,
  model_name text,
  headline_rule text not null default 'top-pick-v1'
);

create table if not exists commons_api_answers (
  id text primary key,
  schema_version text not null,
  question_id text not null,
  question_version integer not null,
  question_text text not null,
  question_kind text not null,
  answer_text text not null,
  assistant text not null,
  city_id text not null,
  city_name text not null,
  country_code text not null,
  country_name text not null,
  answered_on date not null,
  evidence_type text not null check (evidence_type = 'api'),
  labels jsonb,
  labels_version text,
  labelled_by text,
  judge_labels jsonb,
  judge_labels_version text,
  moderation_status text not null,
  moderation_reason text,
  delete_code_hash text,
  unknown_brands_pending boolean not null default false,
  signed_in text,
  consent_notice_version text,
  model_name text,
  headline_rule text not null default 'top-pick-v1'
);

alter table commons_example_answers add column if not exists signed_in text;
alter table commons_example_answers add column if not exists consent_notice_version text;
alter table commons_example_answers add column if not exists model_name text;
alter table commons_example_answers add column if not exists headline_rule text not null default 'top-pick-v1';
alter table commons_volunteer_answers add column if not exists signed_in text;
alter table commons_volunteer_answers add column if not exists consent_notice_version text;
alter table commons_volunteer_answers add column if not exists model_name text;
alter table commons_volunteer_answers add column if not exists headline_rule text not null default 'top-pick-v1';
alter table commons_api_answers add column if not exists signed_in text;
alter table commons_api_answers add column if not exists consent_notice_version text;
alter table commons_api_answers add column if not exists model_name text;
alter table commons_api_answers add column if not exists headline_rule text not null default 'top-pick-v1';
alter table commons_example_answers add column if not exists review_flag text;
alter table commons_volunteer_answers add column if not exists review_flag text;
alter table commons_api_answers add column if not exists review_flag text;
alter table commons_example_answers add column if not exists answer_hash text;
alter table commons_volunteer_answers add column if not exists answer_hash text;
alter table commons_api_answers add column if not exists answer_hash text;

create index if not exists commons_example_question_idx on commons_example_answers (question_id, moderation_status);
create index if not exists commons_volunteer_question_idx on commons_volunteer_answers (question_id, moderation_status);
create index if not exists commons_api_question_idx on commons_api_answers (question_id, moderation_status);
create table if not exists commons_approved_brands (
  question_id text not null,
  name text not null,
  primary key (question_id, name)
);

create index if not exists commons_example_delete_idx on commons_example_answers (delete_code_hash);
create index if not exists commons_volunteer_delete_idx on commons_volunteer_answers (delete_code_hash);
create index if not exists commons_example_answer_hash_idx on commons_example_answers (answer_hash);
create index if not exists commons_volunteer_answer_hash_idx on commons_volunteer_answers (answer_hash);
create index if not exists commons_api_answer_hash_idx on commons_api_answers (answer_hash);
create index if not exists commons_example_burst_idx on commons_example_answers (question_id, city_id, answered_on);
create index if not exists commons_volunteer_burst_idx on commons_volunteer_answers (question_id, city_id, answered_on);
create index if not exists commons_api_burst_idx on commons_api_answers (question_id, city_id, answered_on);
