-- مخطط قاعدة بيانات «بيننا» (PostgreSQL / Supabase / Railway)
create table if not exists sessions (
  id uuid primary key,
  invite_hash bytea unique,            -- يُمسح فور انضمام الطرف الثاني
  invite_enc bytea,
  created_at timestamptz not null default now(),
  last_active timestamptz not null default now(),
  revealed_at timestamptz              -- أول مرة فُتحت فيها النتائج؛ بعدها تُقفل الإجابات
);
-- عرض النتائج لمنشئ الجلسة أولًا، بعلم الطرف الثاني وموافقته قبل الانضمام
alter table sessions add column if not exists owner_first boolean not null default false;
alter table sessions add column if not exists released_at timestamptz;
create table if not exists participants (
  id uuid primary key,
  session_id uuid not null references sessions(id) on delete cascade,
  slot char(1) not null check (slot in ('a','b')),
  role char(1) not null check (role in ('m','f')),
  code_hash bytea not null unique,
  pin_salt bytea not null,
  pin_hash bytea not null,
  failed int not null default 0,
  locked_until timestamptz,
  completed_at timestamptz,
  consent_at timestamptz,
  share_looks boolean not null default false,
  unique (session_id, slot),
  unique (session_id, role)
);
create table if not exists tokens (
  hash bytea primary key,
  participant_id uuid not null references participants(id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists answers (
  participant_id uuid not null references participants(id) on delete cascade,
  question_id text not null,
  payload bytea not null,              -- AES-256-GCM
  updated_at timestamptz not null default now(),
  primary key (participant_id, question_id)
);
create table if not exists topics (
  id uuid primary key,
  session_id uuid not null references sessions(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  payload bytea not null,
  created_at timestamptz not null default now()
);
create table if not exists marks (
  session_id uuid not null references sessions(id) on delete cascade,
  item text not null,
  primary key (session_id, item)
);
create index if not exists tokens_participant on tokens(participant_id);
create index if not exists topics_session on topics(session_id);
create index if not exists sessions_active on sessions(last_active);

-- عند الاستضافة على Supabase: إغلاق الواجهة العامة (anon/authenticated) بالكامل.
-- لا توجد سياسات عمدًا، فلا وصول إلا عبر خادم التطبيق.
alter table sessions enable row level security;
alter table participants enable row level security;
alter table tokens enable row level security;
alter table answers enable row level security;
alter table topics enable row level security;
alter table marks enable row level security;
