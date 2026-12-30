create or replace function attendance.with_schedule(action text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,attendance as $$
declare
 u uuid:=auth.uid(); d date; monday date; a time; b time; viewer_role text;
begin
 if action='setRole' then
   perform 1 from options where id=1 for update;
   if not exists(select from people where id=u and role='admin') then
     raise exception '관리자만 권한을 변경할 수 있습니다.';
   end if;
   if (p->>'role' in ('admin','member','temporary')) is not true then
     raise exception '권한을 확인하세요.';
   end if;
   update people set role=p->>'role'
     where id=(p->>'id')::uuid and id<>u and role in ('admin','member','temporary');
   if not found then raise exception '다른 승인된 사용자만 변경할 수 있습니다.'; end if;
   return attendance.with_leave('read','{}');
 end if;
 if action is null or action not in ('schedule.read','schedule.week','schedule.day','schedule.reset') then
   return attendance.with_leave(action,p);
 end if;
 select role into viewer_role from people where id=u and role in ('member','admin','temporary');
 if not found then
   raise exception '가입 승인이 필요합니다.';
 end if;
 d:=(p->>'day')::date;
 if d is null or not isfinite(d) then raise exception '날짜를 확인하세요.'; end if;
 monday:=d-extract(isodow from d)::int+1;
 if action <> 'schedule.read' and
    monday < date_trunc('week', statement_timestamp() at time zone 'Asia/Seoul')::date then
   raise exception '이전 주 일정은 수정할 수 없습니다.';
 end if;
 if action='schedule.reset' then
   delete from schedules where owner=u and day=d and not weekly;
 elsif action in ('schedule.week','schedule.day') then
   a:=(p->>'start')::time; b:=(p->>'end')::time;
   if (a<b and b<time '24:00') is not true then raise exception '종료 시간을 시작 시간 이후로 설정하세요.'; end if;
   insert into schedules(owner,day,weekly,starts,ends,lunch) values(u,case when action='schedule.week' then monday else d end,action='schedule.week',a,b,coalesce((p->>'lunch')::boolean,true))
   on conflict(owner,day,weekly) do update set starts=excluded.starts,ends=excluded.ends,lunch=excluded.lunch;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,
   'lunch',coalesce(w.lunch,true),'dailyLunch',coalesce(x.lunch,'{}'),
   'base',w.hours,'days',coalesce(x.days,'{}'),
   'leave',coalesce(v.totals,'{}'),'leaveSlots',coalesce(v.slots,'{}'))
   order by t.id=u desc,t.name,t.id)
 from people t left join lateral (
   select jsonb_object_agg(day,total) totals,jsonb_object_agg(day,parts) slots from (
     select day,sum(units) total,jsonb_agg(jsonb_build_object('slot',slot,'units',units) order by slot) parts
     from leave_requests
     where owner=t.id and day between monday and monday+6 and state in ('approved','cancel')
     group by day
   ) grouped
 ) v on true left join lateral (
   select lunch,to_char(starts,'HH24:MI')||'–'||to_char(ends,'HH24:MI') hours
   from schedules where owner=t.id and weekly and day<=monday order by day desc limit 1
 ) w on true left join lateral (
   select jsonb_object_agg(day,lunch) lunch,jsonb_object_agg(day,to_char(starts,'HH24:MI')||'–'||to_char(ends,'HH24:MI')) days
   from schedules where owner=t.id and not weekly and day between monday and monday+6
 ) x on true
 where t.role='member'
    or (viewer_role in ('admin','temporary') and t.role in ('admin','temporary'))), '[]'::jsonb);
end $$;

-- Preserve installed leave and optional notification functions and their grants.
do $migration$
declare
  definition text;
begin
  definition := pg_get_functiondef('attendance.with_leave(text,jsonb)'::regprocedure);
  execute replace(definition, $old$role in ('member','admin')$old$, $new$role in ('member','admin','temporary')$new$);
  if to_regprocedure('attendance.inbox(text,jsonb)') is not null then
    definition := pg_get_functiondef('attendance.inbox(text,jsonb)'::regprocedure);
    execute replace(definition, $old$role in ('admin','member')$old$, $new$role in ('admin','member','temporary')$new$);
  end if;
end $migration$;
