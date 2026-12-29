-- Preserve the installed RPC and its grants, changing only the singleton update.
do $migration$
declare
  definition text := pg_get_functiondef('attendance.with_leave(text,jsonb)'::regprocedure);
  old_sql constant text := 'update leave_settings set enabled=allowed;';
  new_sql constant text := 'update leave_settings set enabled=allowed where id=1;';
begin
  if strpos(definition, old_sql) > 0 then
    execute replace(definition, old_sql, new_sql);
  elsif strpos(definition, new_sql) = 0 then
    raise exception 'Unexpected leave settings function definition';
  end if;
end
$migration$;
