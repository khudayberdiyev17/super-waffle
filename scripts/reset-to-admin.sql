-- Empties the Edunis database except the owner admin (an ADMIN without a staff role), finance
-- accounts/categories and settings. Take a backup first (deploy/backup.sh). On the server:
--   docker compose exec -T db psql -U edunis -d edunis -v ON_ERROR_STOP=1 < scripts/reset-to-admin.sql
begin;
do $$
declare keep text[] := array['_prisma_migrations','User','StaffRole','CashAccount','FinanceCategory','Setting']; list text;
begin
  if (select count(*) from "User" where role='ADMIN' and "staffRoleId" is null) <> 1 then
    raise exception 'expected exactly one owner admin';
  end if;
  select string_agg(format('%I', tablename), ', ') into list from pg_tables where schemaname='public' and tablename <> all(keep);
  execute 'truncate table ' || list;
end $$;
delete from "User" where not (role='ADMIN' and "staffRoleId" is null);
delete from "StaffRole";
commit;
