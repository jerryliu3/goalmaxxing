-- Personal API keys allow personal agents and HTTP/MCP clients that cannot
-- complete browser OAuth (for example, static bearer-token tools) to call
-- /api/v1 and /api/mcp with revocable, hashed credentials.
create table public.external_api_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  key_prefix text not null check (char_length(key_prefix) between 8 and 24),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz
);

create index external_api_keys_owner_created_idx
  on public.external_api_keys (owner_id, created_at desc);

alter table public.external_api_keys enable row level security;

create policy external_api_keys_read on public.external_api_keys
  for select to authenticated using (
    owner_id = (select auth.uid()) and (select auth.jwt()->>'client_id') is null
  );

revoke all on public.external_api_keys from anon, authenticated;
grant select (id, owner_id, name, key_prefix, created_at, last_used_at, expires_at, revoked_at)
  on public.external_api_keys to authenticated;
grant all on public.external_api_keys to service_role;
