begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
select plan(4);

insert into auth.users(id, email) values
  ('11111111-1111-4111-8111-111111111111', 'api-key-owner@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'api-key-other@example.com')
on conflict(id) do nothing;

insert into public.external_api_keys(id, owner_id, name, key_prefix, token_hash) values
  (
    'aa000000-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    'Instinct agent',
    'gmx_pat_123456',
    repeat('a', 64)
  );

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select is(
  (select count(*)::integer from public.external_api_keys where id = 'aa000000-0000-4000-8000-000000000001'),
  1,
  'owner can read own API key metadata'
);
select throws_ok(
  $$select token_hash from public.external_api_keys where id = 'aa000000-0000-4000-8000-000000000001'$$,
  '42501',
  null,
  'token_hash is not selectable by authenticated clients'
);

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"ce000000-0000-4000-8000-000000000001"}', true);
select is(
  (select count(*)::integer from public.external_api_keys where id = 'aa000000-0000-4000-8000-000000000001'),
  0,
  'OAuth clients cannot list API keys'
);

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
select is(
  (select count(*)::integer from public.external_api_keys where id = 'aa000000-0000-4000-8000-000000000001'),
  0,
  'API key rows are isolated by owner'
);

select * from finish();
rollback;
