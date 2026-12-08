#!/bin/bash
# Ensures the non-superuser Postgres role wayofexile_app owns the app database and objects.
set -euo pipefail
cd "${WAYOFEXILE_BASE:-/srv/wayofexile-web}"
dc=${1:-deploy/dc}

env_value() { sed -n "s/^$2=//p" "$1" | tail -n 1; }
db=$(env_value .env DB_DATABASE)
db=${db:-wayofexile}
password=$(env_value .env DB_PASSWORD)
admin=$(env_value .db-admin.env DB_ADMIN_PASSWORD)
[ -n "$password" ] || { echo "db-app-role: no DB_PASSWORD in $PWD/.env" >&2; exit 1; }
[ -n "$admin" ] || { echo "db-app-role: no DB_ADMIN_PASSWORD in $PWD/.db-admin.env" >&2; exit 1; }
[ "$admin" != "$password" ] || { echo "db-app-role: DB_ADMIN_PASSWORD must differ from DB_PASSWORD" >&2; exit 1; }

sql=$(cat <<'SQL'
do $$
begin
  if not exists (select from pg_roles where rolname = 'wayofexile_app') then
    create role wayofexile_app login nosuperuser nocreatedb nocreaterole;
  end if;
end $$;
alter role wayofexile_app password :'pw';
alter role postgres password :'admin';
alter database :"db" owner to wayofexile_app;
begin;
set local lock_timeout = '10s';
do $$
declare
  stmt text;
begin
  for stmt in
    with app_schemas as (
      select n.oid, n.nspname from pg_namespace n
      where n.nspname not like 'pg\_%' and n.nspname <> 'information_schema'
        and not exists (select from pg_depend d where d.classid = 'pg_namespace'::regclass and d.objid = n.oid and d.deptype = 'e')
    )
    select format('alter schema %I owner to wayofexile_app', s.nspname) from app_schemas s join pg_namespace n on n.oid = s.oid
    where n.nspowner = 'postgres'::regrole
    union all
    select format('alter table %I.%I owner to wayofexile_app', n.nspname, c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relowner = 'postgres'::regrole and c.relkind in ('r', 'p', 'f', 'v', 'm', 'S')
      and n.nspname not like 'pg\_%' and n.nspname <> 'information_schema'
      and not exists (select from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
      and not (c.relkind = 'S' and exists (select from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype in ('a', 'i')))
    union all
    select format('alter routine %s owner to wayofexile_app', p.oid::regprocedure) from pg_proc p join app_schemas s on s.oid = p.pronamespace
    where p.proowner = 'postgres'::regrole
      and not exists (select from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
    union all
    select format('alter %s %s owner to wayofexile_app', case t.typtype when 'd' then 'domain' else 'type' end, t.oid::regtype)
    from pg_type t join app_schemas s on s.oid = t.typnamespace
    where t.typowner = 'postgres'::regrole and t.typtype in ('e', 'd', 'r', 'c')
      and (t.typtype <> 'c' or (select c.relkind from pg_class c where c.oid = t.typrelid) = 'c')
      and not exists (select from pg_depend d where d.classid = 'pg_type'::regclass and d.objid = t.oid and d.deptype = 'e')
  loop
    execute stmt;
  end loop;
end $$;
commit;
SQL
)

if "$dc" ps --status running --services 2>/dev/null | grep -qx postgres; then
  "$dc" exec -T postgres psql -X -v ON_ERROR_STOP=1 -v db="$db" -v pw="$password" -v admin="$admin" -U postgres -d "$db" <<<"$sql"
else
  echo "db-app-role: local Postgres is not running" >&2
  exit 1
fi
