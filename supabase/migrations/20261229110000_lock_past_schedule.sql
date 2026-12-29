create or replace function attendance.with_schedule(action text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,attendance as $$
declare
 u uuid:=auth.uid(); d date; monday date; a time; b time;
begin
 if action is null or action not in ('schedule.read','schedule.week','schedule.day','schedule.reset') then
   return attendance.with_leave(action,p);
 end if;
 if not exists(select from people where id=u and role in ('member','admin')) then
   raise exception '가입 승인이 필요합니다.';
 end if;
 d:=(p->>'day')::date;
 if d is null or not isfinite(d) then raise exception '날짜를 확인하세요.'; end if;
 monday:=d-extract(isodow from d)::int+1;
 if action <> 'schedule.read' and
    (case when action='schedule.week' then monday else d end) < (statement_timestamp() at time zone 'Asia/Seoul')::date then
   raise exception '지난 일정은 수정할 수 없습니다.';
 end if;
 if action='schedule.reset' then
   delete from schedules where owner=u and day=d and not weekly;
 elsif action in ('schedule.week','schedule.day') then
   a:=(p->>'start')::time; b:=(p->>'end')::time;
   if (a<b and b<time '24:00') is not true then raise exception '종료 시간을 시작 시간 이후로 설정하세요.'; end if;
   insert into schedules(owner,day,weekly,starts,ends,lunch) values(u,case when action='schedule.week' then monday else d end,action='schedule.week',a,b,coalesce((p->>'lunch')::boolean,true))
   on conflict(owner,day,weekly) do update set starts=excluded.starts,ends=excluded.ends,lunch=excluded.lunch;
 end if;
 return (select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,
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
 ) x on true where t.role in ('member','admin'));
end $$;
revoke all on function attendance.with_schedule(text,jsonb) from public,anon;
grant execute on function attendance.with_schedule(text,jsonb) to authenticated;
