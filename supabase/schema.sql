-- Sané Beauty cloud database.
-- Run this entire file once in the Supabase SQL Editor.
-- Each salon entity has its own table. Flexible entity fields are stored in JSONB,
-- allowing the app to evolve while keeping ownership and access control consistent.

begin;

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  revision bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.sync_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

do $$
declare
  t text;
begin
  foreach t in array array[
    'clients', 'hair_profiles', 'patch_tests', 'categories', 'services',
    'service_price_history', 'appointments', 'appointment_services',
    'service_records', 'color_formulas', 'formula_items', 'photos',
    'products', 'stock_movements', 'payments', 'invoices', 'expenses',
    'expense_categories', 'settings'
  ]
  loop
    execute format($f$
      create table if not exists public.%I (
        user_id uuid not null references auth.users(id) on delete cascade,
        id text not null,
        data jsonb not null default '{}'::jsonb,
        deleted boolean not null default false,
        revision bigint not null default 0,
        updated_at timestamptz not null default now(),
        primary key (user_id, id)
      )
    $f$, t);
    execute format('create index if not exists %I on public.%I (user_id, revision)', t || '_revision_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_read on public.%I', t);
    execute format('create policy owner_read on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

alter table public.users enable row level security;
alter table public.sync_operations enable row level security;
drop policy if exists owner_read on public.users;
create policy owner_read on public.users for select to authenticated using (id = (select auth.uid()));
revoke all on public.users from anon, authenticated;
grant select on public.users to authenticated;
revoke all on public.sync_operations from anon, authenticated;

-- Apply a batch atomically. Locking the owner's profile serializes writes
-- across devices and gives every change a unique, ordered revision.
create or replace function public.sane_push(
  p_operation text,
  p_changes jsonb,
  p_initialize boolean default false
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  rev bigint;
  change jsonb;
  t text;
  item_id text;
  allowed text[] := array[
    'clients', 'hair_profiles', 'patch_tests', 'categories', 'services',
    'service_price_history', 'appointments', 'appointment_services',
    'service_records', 'color_formulas', 'formula_items', 'photos',
    'products', 'stock_movements', 'payments', 'invoices', 'expenses',
    'expense_categories', 'settings'
  ];
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;
  if p_operation is null or length(p_operation) = 0 then
    raise exception 'Operation ID required';
  end if;
  if jsonb_typeof(p_changes) <> 'array' then
    raise exception 'Changes must be an array';
  end if;

  insert into public.users (id, email, name)
  select u.id, u.email, coalesce(u.raw_user_meta_data ->> 'name', '')
  from auth.users u where u.id = uid
  on conflict (id) do nothing;

  select revision into rev from public.users where id = uid for update;

  if exists (select 1 from public.sync_operations where user_id = uid and id = p_operation) then
    return rev;
  end if;

  if p_initialize and exists (
    select 1 from public.settings where user_id = uid and deleted = false
  ) then
    return rev;
  end if;

  for change in select value from jsonb_array_elements(p_changes)
  loop
    t := change ->> 'table';
    item_id := change ->> 'id';
    if t is null or not (t = any(allowed)) then
      raise exception 'Unknown table: %', t;
    end if;
    if item_id is null or length(item_id) = 0 then
      raise exception 'Record ID required';
    end if;

    -- Older clients or restored backups must not reintroduce sample records.
    if jsonb_typeof(change -> 'value') = 'object'
       and coalesce(change -> 'value' ->> 'demo', 'false') = 'true' then
      change := jsonb_set(change, '{value}', 'null'::jsonb);
    end if;

    if jsonb_typeof(change -> 'value') is not null
       and jsonb_typeof(change -> 'value') not in ('object', 'null') then
      raise exception 'Record value must be an object or null';
    end if;

    rev := rev + 1;
    execute format(
      'insert into public.%I (user_id, id, data, deleted, revision, updated_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (user_id, id) do update
       set data = excluded.data, deleted = excluded.deleted,
           revision = excluded.revision, updated_at = now()',
      t
    ) using
      uid,
      item_id,
      case when jsonb_typeof(change -> 'value') = 'null' or change -> 'value' is null
        then '{}'::jsonb else change -> 'value' end,
      (jsonb_typeof(change -> 'value') = 'null' or change -> 'value' is null),
      rev;
  end loop;

  update public.users set revision = rev where id = uid;
  insert into public.sync_operations (user_id, id) values (uid, p_operation);
  return rev;
end;
$$;

-- Return incremental changes, including deletion tombstones.
create or replace function public.sane_pull(
  p_since bigint default 0,
  p_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  t text;
  query text := '';
  result jsonb;
  lim integer := greatest(1, least(coalesce(p_limit, 200), 500));
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;

  foreach t in array array[
    'clients', 'hair_profiles', 'patch_tests', 'categories', 'services',
    'service_price_history', 'appointments', 'appointment_services',
    'service_records', 'color_formulas', 'formula_items', 'photos',
    'products', 'stock_movements', 'payments', 'invoices', 'expenses',
    'expense_categories', 'settings'
  ]
  loop
    if query <> '' then query := query || ' union all '; end if;
    query := query || format(
      'select %L::text as table_name, id, data, deleted, revision
       from public.%I where user_id = $1 and revision > $2',
      t, t
    );
  end loop;

  execute format(
    'with page as (
       select * from (%s) combined order by revision asc limit $3
     )
     select jsonb_build_object(
       ''rows'', coalesce((
         select jsonb_agg(jsonb_build_object(
           ''table'', table_name, ''id'', id, ''data'', data, ''deleted'', deleted
         ) order by revision) from page
       ), ''[]''::jsonb),
       ''revision'', coalesce((select max(revision) from page), $2),
       ''more'', (select count(*) from page) = $3
     )',
    query
  ) into result using uid, coalesce(p_since, 0), lim;

  return result;
end;
$$;

revoke all on function public.sane_push(text, jsonb, boolean) from public, anon;
revoke all on function public.sane_pull(bigint, integer) from public, anon;
grant execute on function public.sane_push(text, jsonb, boolean) to authenticated;
grant execute on function public.sane_pull(bigint, integer) to authenticated;

-- Create a profile whenever a user registers.
create or replace function public.sane_create_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.users (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.sane_create_user_profile() from public, anon, authenticated;

drop trigger if exists sane_on_auth_user_created on auth.users;
create trigger sane_on_auth_user_created
  after insert on auth.users
  for each row execute function public.sane_create_user_profile();

insert into public.users (id, email, name)
select u.id, u.email, coalesce(u.raw_user_meta_data ->> 'name', '')
from auth.users u
on conflict (id) do nothing;

-- Remove sample data left by earlier versions. Tombstones propagate deletion
-- to other devices. Real records are preserved.
do $$
declare
  owner_row record;
  t text;
  rec record;
  rev bigint;
begin
  create temporary table if not exists sane_removed (
    table_name text not null,
    id text not null,
    primary key (table_name, id)
  ) on commit drop;

  for owner_row in select id from public.users for update
  loop
    truncate table sane_removed;

    foreach t in array array[
      'clients', 'hair_profiles', 'patch_tests', 'categories', 'services',
      'service_price_history', 'appointments', 'appointment_services',
      'service_records', 'color_formulas', 'formula_items', 'photos',
      'products', 'stock_movements', 'payments', 'invoices', 'expenses',
      'expense_categories', 'settings'
    ]
    loop
      execute format(
        'insert into sane_removed(table_name, id)
         select %L, id from public.%I
         where user_id = $1 and deleted = false and data ->> ''demo'' = ''true''
         on conflict do nothing', t, t
      ) using owner_row.id;
    end loop;

    if not exists (select 1 from sane_removed) then
      continue;
    end if;

    foreach t in array array[
      'hair_profiles', 'patch_tests', 'appointments', 'service_records', 'photos', 'payments', 'invoices'
    ]
    loop
      execute format(
        'insert into sane_removed(table_name, id)
         select %L, x.id from public.%I x
         where x.user_id = $1 and x.deleted = false
           and x.data ->> ''clientId'' in (select id from sane_removed where table_name = ''clients'')
         on conflict do nothing', t, t
      ) using owner_row.id;
    end loop;

    insert into sane_removed
      select 'appointment_services', x.id from public.appointment_services x
      where x.user_id = owner_row.id and not x.deleted
        and x.data ->> 'appointmentId' in (select id from sane_removed where table_name = 'appointments')
      on conflict do nothing;

    foreach t in array array['color_formulas', 'formula_items', 'photos', 'payments']
    loop
      execute format(
        'insert into sane_removed(table_name, id)
         select %L, x.id from public.%I x
         where x.user_id = $1 and x.deleted = false
           and x.data ->> ''recordId'' in (select id from sane_removed where table_name = ''service_records'')
         on conflict do nothing', t, t
      ) using owner_row.id;
    end loop;

    insert into sane_removed
      select 'payments', x.id from public.payments x
      where x.user_id = owner_row.id and not x.deleted
        and x.data ->> 'appointmentId' in (select id from sane_removed where table_name = 'appointments')
      on conflict do nothing;

    insert into sane_removed
      select 'formula_items', x.id from public.formula_items x
      where x.user_id = owner_row.id and not x.deleted
        and x.data ->> 'formulaId' in (select id from sane_removed where table_name = 'color_formulas')
      on conflict do nothing;

    insert into sane_removed
      select 'stock_movements', x.id from public.stock_movements x
      where x.user_id = owner_row.id and not x.deleted
        and x.data ->> 'productId' in (select id from sane_removed where table_name = 'products')
      on conflict do nothing;

    insert into sane_removed
      select 'expenses', x.id from public.expenses x
      where x.user_id = owner_row.id and not x.deleted
        and x.data ->> 'recurringParentId' in (select id from sane_removed where table_name = 'expenses')
      on conflict do nothing;

    select revision into rev from public.users where id = owner_row.id;

    for rec in select table_name, id from sane_removed
    loop
      rev := rev + 1;
      execute format(
        'update public.%I set data = ''{}''::jsonb, deleted = true, revision = $3, updated_at = now()
         where user_id = $1 and id = $2',
        rec.table_name
      ) using owner_row.id, rec.id, rev;
    end loop;

    -- Detach surviving real formula entries from removed sample products.
    for rec in
      select f.id from public.formula_items f
      where f.user_id = owner_row.id and not f.deleted
        and f.data ->> 'productId' in (select id from sane_removed where table_name = 'products')
    loop
      rev := rev + 1;
      update public.formula_items
      set data = jsonb_set(data, '{productId}', '""'::jsonb),
          revision = rev, updated_at = now()
      where user_id = owner_row.id and id = rec.id;
    end loop;

    update public.users set revision = rev where id = owner_row.id;
  end loop;

  drop table sane_removed;
end $$;

-- Helpful indexes for querying a salon's active records.
do $$
declare
  t text;
begin
  foreach t in array array[
    'hair_profiles', 'patch_tests', 'appointments', 'service_records', 'photos', 'payments', 'invoices'
  ]
  loop
    execute format(
      'create index if not exists %I on public.%I (user_id, (data ->> ''clientId'')) where deleted = false',
      t || '_client_idx', t
    );
  end loop;
end $$;

-- Allows the app to verify that the database schema is installed.
create or replace function public.sane_health()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  return jsonb_build_object('ready', true, 'schema_version', 3);
end;
$$;

revoke all on function public.sane_health() from public, anon;
grant execute on function public.sane_health() to authenticated;

-- One realtime notification per transaction tells other devices to pull changes.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'users'
  ) then
    alter publication supabase_realtime add table public.users;
  end if;
end $$;

-- Refresh the Supabase API schema cache.
notify pgrst, 'reload schema';

commit;
