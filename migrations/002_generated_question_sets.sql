create table if not exists generated_question_sets (
  id text primary key,
  region_id text not null,
  mode text not null,
  focus_key text not null,
  student_prompt text not null,
  custom_focus text not null,
  exam_track text not null default 'all',
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists generated_question_sets_lookup
  on generated_question_sets (region_id, mode, focus_key);
