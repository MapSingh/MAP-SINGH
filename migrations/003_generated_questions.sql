create table if not exists generated_questions (
  id text primary key,
  region_id text not null,
  mode text not null,
  focus_key text not null,
  exam_track text not null default 'all',
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists generated_questions_lookup
  on generated_questions (region_id, mode, focus_key);
