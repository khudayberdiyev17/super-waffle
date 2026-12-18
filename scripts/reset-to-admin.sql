-- Empties the Edunis database except the owner admin, finance accounts/categories and settings.
begin;
do $$
declare keep text[] := array['_prisma_migrations','User','StaffRole','CashAccount','FinanceCategory','Setting']; list text;
begin
  select string_agg(format('%I', tablename), ', ') into list from pg_tables where schemaname='public' and tablename <> all(keep);
  execute 'truncate table ' || list;
end $$;
delete from "User" where not (role='ADMIN' and "staffRoleId" is null and phone='+998900000001');
delete from "StaffRole";
commit;
