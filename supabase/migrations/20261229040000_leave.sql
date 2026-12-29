create table attendance.leave_settings (
 id int primary key check(id=1),
 enabled int[] not null default '{}'
);
insert into attendance.leave_settings(id) values(1);
create table attendance.leave_grants (
 owner uuid primary key references attendance.people on delete cascade,
 units int not null check(units between 0 and 40000)
);
create table attendance.leave_requests (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references attendance.people on delete cascade,
 day date not null, units int not null check(units in (1,2,4)),
 slot int not null check(slot>=0 and slot+units<=4 and slot%units=0),
 state text not null default 'pending', reason text, created timestamptz default now()
);
create index leave_owner on attendance.leave_requests(owner,day);
create table attendance.leave_events (
 actor uuid not null, operation text not null, detail jsonb not null, stamp timestamptz default now()
);
revoke all on attendance.leave_settings, attendance.leave_grants, attendance.leave_requests, attendance.leave_events from public,anon,authenticated;
alter table attendance.leave_settings enable row level security;
alter table attendance.leave_grants enable row level security;
alter table attendance.leave_requests enable row level security;
alter table attendance.leave_events enable row level security;

create function attendance.with_leave(action text,p jsonb)
returns jsonb language plpgsql security definer set search_path=attendance,pg_temp as $$
declare
 result jsonb; u uuid:=auth.uid(); boss boolean; target uuid; n int; s int; d date;
 allowed int[]; r leave_requests; next_state text; why text;
begin
 -- attendance.run holds the singleton options row lock through this transaction.
 if action like 'leave.%' then
   result:=attendance.run('read','{}');
 else
   result:=attendance.run(action,p);
 end if;
 if (result#>>'{me,role}') is null or result#>>'{me,role}'='pending' then
   if action like 'leave.%' then raise exception '가입 승인이 필요합니다.'; end if;
   return result;
 end if;
 boss:=result#>>'{me,role}'='admin';
 select enabled into allowed from leave_settings where id=1 for update;
 if action like 'leave.%' then
   if action='leave.settings' and boss then
     if jsonb_typeof(p->'enabled') is distinct from 'array' then raise exception '휴가 유형을 선택하세요.'; end if;
     allowed:=array(select distinct value::int from jsonb_array_elements_text(p->'enabled'));
     if not allowed <@ array[1,2,4] then raise exception '잘못된 휴가 유형입니다.'; end if;
     update leave_settings set enabled=allowed;
   elsif action='leave.grant' and boss then
     target:=(p->>'owner')::uuid; n:=(p->>'units')::int;
     if not exists(select from people where id=target and role in ('member','admin')) then raise exception '직원을 확인하세요.'; end if;
     if coalesce((select units from leave_grants where owner=target),0) is distinct from (p->>'previous')::int then raise exception '부여량이 변경되었습니다. 새로고침하세요.'; end if;
     if n < (select coalesce(sum(units),0) from leave_requests where owner=target and state in ('pending','approved','cancel')) then raise exception '신청·승인분보다 적게 설정할 수 없습니다.'; end if;
     insert into leave_grants values(target,n) on conflict(owner) do update set units=excluded.units;
   elsif action='leave.apply' then
     n:=(p->>'units')::int; s:=(p->>'slot')::int; d:=(p->>'day')::date;
     if (n=any(allowed)) is not true then raise exception '허용되지 않은 휴가 유형입니다.'; end if;
     if d is null or not isfinite(d) or d<(now() at time zone 'Asia/Seoul')::date then raise exception '오늘 이후 날짜를 선택하세요.'; end if;
     if s is null or s<0 or s>4-n or s%n<>0 or (n=1 and s not in (0,3)) then raise exception '잘못된 휴가 구간입니다.'; end if;
     if exists(select from leave_requests where owner=u and day=d and state in ('pending','approved','cancel') and slot<s+n and slot+units>s) then raise exception '이미 신청한 구간과 겹칩니다.'; end if;
     if n+(select coalesce(sum(units),0) from leave_requests where owner=u and state in ('pending','approved','cancel')) > coalesce((select units from leave_grants where owner=u),0) then raise exception '휴가 잔액이 부족합니다.'; end if;
     insert into leave_requests(owner,day,units,slot) values(u,d,n,s) returning * into r;
   elsif action='leave.change' then
     select * into r from leave_requests where id=(p->>'id')::uuid for update;
     next_state:=case
       when r.owner=u and r.state='pending' and p->>'op'='withdraw' then 'withdrawn'
       when r.owner=u and r.state='approved' and p->>'op'='cancel' and r.day>=(now() at time zone 'Asia/Seoul')::date then 'cancel'
       when boss and r.state='pending' and p->>'op'='accept' then 'approved'
       when boss and r.state='pending' and p->>'op'='reject' then 'rejected'
       when boss and r.state='cancel' and p->>'op'='accept' then 'cancelled'
       when boss and r.state='cancel' and p->>'op'='reject' then 'approved' end;
     if next_state is null then raise exception '처리할 수 없는 신청입니다.'; end if;
     if p->>'op'='reject' then
       why:=nullif(trim(p->>'reason'),'');
       if why is null then raise exception '반려 사유를 입력하세요.'; end if;
     end if;
     update leave_requests set state=next_state,reason=why where id=r.id;
   else raise exception '권한이 없습니다.'; end if;
   insert into leave_events(actor,operation,detail) values(u,action,p||jsonb_build_object('request',r.id,'result',next_state));
 end if;
 return result||jsonb_build_object('leave',jsonb_build_object('enabled',allowed,
 'grants',coalesce((select jsonb_object_agg(owner,units) from leave_grants where boss or owner=u),'{}'),
 'items',coalesce((select jsonb_agg(t order by created desc) from leave_requests t where boss or owner=u),'[]')));
end $$;
revoke all on function attendance.with_leave(text,jsonb) from public,anon;
grant execute on function attendance.with_leave(text,jsonb) to authenticated;
create or replace function public.inout(action text,p jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select attendance.with_leave(action,p) $$;
