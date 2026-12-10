-- Persistent brute-force lockout for /submit passcode attempts (hashed IPs only, 3 failures -> 15-minute lock).
create table if not exists public.community_auth_lockouts (
  ip_hash text primary key,
  fails integer not null default 0,
  locked_until_ms bigint,
  window_reset_at_ms bigint not null,
  updated_at timestamptz not null default now()
);

alter table public.community_auth_lockouts enable row level security;
