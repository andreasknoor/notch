-- Run once in the Neon project (npm run db:setup). No migrations at runtime.
create table if not exists accounts (
  id text primary key,                          -- sha256(key); the key itself is never stored
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists changes (
  seq bigserial primary key,
  account_id text not null references accounts on delete cascade,
  entity text not null,
  entity_id text not null,
  updated_at text collate "C" not null,         -- HLC, compared byte by byte
  payload jsonb not null,
  device_id text not null,
  unique (account_id, entity, entity_id)
);

create index if not exists changes_account_seq on changes (account_id, seq);
