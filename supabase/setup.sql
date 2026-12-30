create schema attendance;
revoke all on schema attendance from public,anon,authenticated;
create table attendance.people(
 id uuid primary key references auth.users on delete cascade,
 name text not null, email text not null, role text default 'pending',
 terms text, accepted timestamptz, gps boolean default false, gps_at timestamptz
);
create table attendance.options(
 id int primary key check(id=1), code text, mock boolean default false,
 config jsonb not null
);
insert into attendance.options values(1,null,false,'{"office":"","lat":null,"lng":null,"fallback":true,"edit":true,"company":"","contact":"","mail":"","days":null,"revision":0,"radius":200,"address":""}');
create table attendance.logs(
 id uuid primary key default gen_random_uuid(), owner uuid not null references attendance.people on delete cascade,
 day date not null, kind text not null check(kind in ('in','out')), at timestamptz not null,
 office text not null, mode text not null, mock boolean not null,
 unique(owner,day,kind,mock)
);
create table attendance.requests(
 id uuid primary key default gen_random_uuid(), owner uuid not null references attendance.people on delete cascade,
 day date not null, kind text not null check(kind in ('in','out')), at timestamptz not null, old timestamptz,
 office text not null, mode text not null, mock boolean not null,
 reason text not null, state text not null, created timestamptz default now(),
 reviewer uuid, decided timestamptz, note text, auto_after_in boolean not null default false
);
create unique index one_pending on attendance.requests(owner,day,kind,mock) where state='pending';
create table attendance.consents(
 owner uuid references attendance.people on delete cascade, version text, gps boolean, stamp timestamptz default now()
);
alter table attendance.people enable row level security;
alter table attendance.options enable row level security;
alter table attendance.logs enable row level security;
alter table attendance.requests enable row level security;
alter table attendance.consents enable row level security;

-- Serialize decisions and validate the final pair before changing an effective record.
create or replace function attendance.resolve(q attendance.requests, actor uuid, verdict text, memo text)
returns void language plpgsql set search_path=attendance,pg_temp as $$
declare other_time timestamptz; checkout requests;
begin
 if verdict in ('approved','auto') then
 select at into other_time from logs where owner=q.owner and day=q.day and mock=q.mock and kind<>q.kind;
 if (q.kind='out' and (other_time is null or q.at<=other_time)) or
 (q.kind='in' and q.at>=other_time) then raise exception '출근과 퇴근 순서를 확인해 주세요.'; end if;
 insert into logs(owner,day,kind,at,office,mode,mock)
 values(q.owner,q.day,q.kind,q.at,q.office,q.mode,q.mock)
 on conflict(owner,day,kind,mock) do update set at=excluded.at, mode=excluded.mode;
 end if;
 update requests set state=verdict,reviewer=actor,decided=now(),note=left(memo,200) where id=q.id;
 if q.kind='in' and q.old is null then
   select * into checkout from requests where owner=q.owner and day=q.day and mock=q.mock
     and kind='out' and state='pending' and old is null;
   if found then
     if verdict='rejected' then
       perform resolve(checkout,actor,'rejected','출근 신청이 반려되어 퇴근 신청도 반려되었습니다.');
     elsif checkout.auto_after_in then
       perform resolve(checkout,actor,'auto',null);
     end if;
   end if;
 end if;
end $$;

create or replace function attendance.run(action text, p jsonb)
returns jsonb language plpgsql security definer set search_path=attendance,pg_temp as $$
declare
 u uuid:=auth.uid(); me people; opt options; cfg jsonb; boss boolean;
 d date:=(now() at time zone 'Asia/Seoul')::date;
 k text:=p->>'kind'; m text:=p->>'mode'; sim boolean:=coalesce((p->>'mock')::boolean,false);
 target timestamptz:=now(); prior logs; req requests; missing date; strict_start timestamptz; awaiting_in boolean:=false; msg text:=btrim(p->>'reason');
 ver constant text:='2.0'; 
begin
 if u is null then raise exception '로그인이 필요합니다.'; end if;
 select * into opt from options where id=1 for update;
 cfg:=opt.config;
 if action in ('record','approveUser') and coalesce(cfg->>'office','')='' then
 raise exception '관리자가 근무지 및 개인정보 설정을 먼저 저장해야 합니다.'; end if;
 if action='record' and not opt.mock and p->>'revision' is distinct from cfg->>'revision' then
 raise exception '근무지 설정이 변경되었습니다. 새로고침 후 다시 시도해 주세요.'; end if;
 select * into me from people where id=u;
 if not found then raise exception '초대 가입이 필요합니다.'; end if;
 if me.role='pending' then return jsonb_build_object('me',me,'cfg',attendance.notice()); end if;
 boss:=me.role='admin';
 if action='gps' then
 update people set gps=(p->>'gps')::boolean,gps_at=now() where id=u returning * into me;
 insert into consents values(u,ver,me.gps,now());
 elsif action='approveUser' and boss then
 update people set role='member' where id=(p->>'id')::uuid and role='pending';
 elsif action='config' and boss then
 if not (p ?& array['lat','lng','office','fallback','edit','company','contact','mail','days'])
 or not coalesce((p->>'lat')::float between -90 and 90 and (p->>'lng')::float between -180 and 180
 and (p->>'days')::int between 1 and 3650 and length(trim(p->>'office'))>0
 and jsonb_typeof(p->'fallback')='boolean' and jsonb_typeof(p->'edit')='boolean',false)
 then raise exception '설정값을 확인해 주세요.'; end if;
 if jsonb_typeof(p->'lat')<>'number' or jsonb_typeof(p->'lng')<>'number'
 or nullif(trim(p->>'company'),'') is null or nullif(trim(p->>'contact'),'') is null
 or not coalesce(p->>'mail' ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$',false)
 then raise exception '회사 정보, 좌표와 문의 이메일을 확인해 주세요.'; end if;
 if p ? 'radius' then
  if jsonb_typeof(p->'radius') is distinct from 'number' then raise exception '출퇴근 허용 반경을 확인해 주세요.'; end if;
  if not ((p->>'radius')::numeric between 10 and 5000 and (p->>'radius')::numeric=trunc((p->>'radius')::numeric)) then
   raise exception '출퇴근 허용 반경은 10~5000m 사이의 정수여야 합니다.'; end if;
 end if;
 if p ? 'address' and (jsonb_typeof(p->'address') is distinct from 'string' or length(p->>'address')>200) then
  raise exception '근무지 주소를 확인해 주세요.'; end if;
 cfg:=jsonb_build_object('office',trim(p->>'office'),'lat',p->'lat','lng',p->'lng',
 'radius',coalesce((p->>'radius')::int,(cfg->>'radius')::int,200),
 'address',case when p ? 'address' then trim(p->>'address') when p->'lat'=cfg->'lat' and p->'lng'=cfg->'lng' then coalesce(cfg->>'address','') else '' end,
 'fallback',p->'fallback','edit',p->'edit','company',trim(p->>'company'),
 'contact',trim(p->>'contact'),'mail',p->>'mail','days',(p->>'days')::int,
 'revision',coalesce((cfg->>'revision')::int,0)+1);
 update options set config=cfg where id=1;
 elsif action='decide' and boss then
 select * into req from requests where id=(p->>'id')::uuid and state='pending';
 if not found then raise exception '이미 처리한 요청입니다.'; end if;
 perform resolve(req,u,case when (p->>'ok')::boolean then 'approved' else 'rejected' end,p->>'note');
 elsif action='record' then
 target:=clock_timestamp();
 if sim and not opt.mock then raise exception '모의 인증을 사용할 수 없습니다.'; end if;
 if m='edit' then
 d:=(p->>'day')::date;
 target:=(d+(p->>'time')::time) at time zone 'Asia/Seoul';
 if target>now() or (target at time zone 'Asia/Seoul')::date<>d then raise exception '미래 시각으로 정정할 수 없습니다.'; end if;
 elsif m='gps' then
 if not sim and me.gps is not true then raise exception '위치 이용 동의를 확인해 주세요.'; end if;
 if p->>'office' is distinct from cfg->>'office' then raise exception '근무지를 다시 확인해 주세요.'; end if;
 elsif m is distinct from 'fallback' then raise exception '유효하지 않은 방식입니다.'; end if;
 select * into prior from logs where owner=u and day=d and mock=sim and kind=k;
 if found and m<>'edit' then raise exception '이미 등록했습니다.'; end if;
 if exists(select 1 from requests where owner=u and day=d and mock=sim and kind=k and state='pending') then raise exception '승인 대기 중입니다.'; end if;
 -- Check earlier days at submission only. A later shift must never block approval.
 if k='in' and prior.id is null then
   select i.day into missing from logs i where i.owner=u and i.mock=sim and i.kind='in' and i.day<d
     and not exists (select 1 from logs o where o.owner=u and o.mock=sim and o.day=i.day and o.kind='out')
     and not exists (select 1 from requests r where r.owner=u and r.mock=sim and r.day=i.day
       and r.kind='out' and r.state='pending')
     order by i.day desc limit 1;
   if missing is not null then
     raise exception '% 퇴근 기록이 없습니다. 먼저 퇴근 시각을 정정해 주세요.',missing;
   end if;
 end if;
 if k='out' then
   select at into strict_start from logs where owner=u and day=d and mock=sim and kind='in';
   if not found then
     select at into strict_start from requests where owner=u and day=d and mock=sim
       and kind='in' and old is null and state='pending';
     awaiting_in:=found;
   end if;
   if strict_start is null or strict_start>=target then raise exception '출근 시각을 먼저 확인해 주세요.'; end if;
 end if;
 if k='in' and exists(select 1 from logs where owner=u and day=d and mock=sim and kind='out' and at<=target) then raise exception '퇴근 시각보다 앞서야 합니다.'; end if;
 if m='gps' and not awaiting_in then
 insert into logs(owner,day,kind,at,office,mode,mock) values(u,d,k,target,cfg->>'office',m,sim);
 else
 if m='gps' then msg:='출근 승인 대기 중 GPS 퇴근'; end if;
 if coalesce(length(msg),0) not between 1 and 200 then raise exception '사유를 200자 이내로 입력해 주세요.'; end if;
 insert into requests(owner,day,kind,at,old,office,mode,mock,reason,state,auto_after_in)
 values(u,d,k,target,prior.at,coalesce(prior.office,cfg->>'office'),m,sim,msg,'pending',awaiting_in and (m='gps' or (cfg->>m)::boolean is false)) returning * into req;
 if not awaiting_in and (cfg->>m)::boolean is false then perform resolve(req,u,'auto',null); end if;
 end if;
 elsif action<>'read' then raise exception '권한이 없습니다.'; end if;
 return jsonb_build_object('me',me,'cfg',cfg,'mock',opt.mock,
 'users',(select coalesce(jsonb_agg(t),'[]') from people t where boss or id=u),
 'logs',(select coalesce(jsonb_agg(l order by at desc),'[]') from logs l where boss or owner=u),
 'requests',(select coalesce(jsonb_agg(r order by created desc),'[]') from requests r where boss or owner=u),
 'consents',(select jsonb_agg(c order by stamp desc) from consents c where owner=u));
end $$;
grant usage on schema attendance to authenticated;
revoke all on all functions in schema attendance from public,anon,authenticated;
grant execute on function attendance.run(text,jsonb) to authenticated;
create function public.inout(action text,p jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select attendance.run(action,p) $$;
revoke all on function public.inout(text,jsonb) from public,anon;
grant execute on function public.inout(text,jsonb) to authenticated;
create function attendance.notice() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('company',config->>'company','contact',config->>'contact','mail',config->>'mail','days',config->'days') from attendance.options where id=1
$$;
grant usage on schema attendance to anon;
revoke all on function attendance.notice() from public;
grant execute on function attendance.notice() to anon,authenticated;
create function public.inout_notice() returns jsonb language sql stable security invoker set search_path='' as $$select attendance.notice()$$;
revoke all on function public.inout_notice() from public;
grant execute on function public.inout_notice() to anon,authenticated;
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
     update leave_settings set enabled=allowed where id=1;
   elsif action='leave.grant' and boss then
     target:=(p->>'owner')::uuid; n:=(p->>'units')::int;
     if not exists(select from people where id=target and role in ('member','admin','temporary')) then raise exception '직원을 확인하세요.'; end if;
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
create table attendance.schedules (
 owner uuid references attendance.people(id) on delete cascade,
 day date check(isfinite(day)),
 weekly boolean,
 lunch boolean not null default true,
 starts time not null,
 ends time not null,
 primary key(owner,day,weekly),
 check(not weekly or extract(isodow from day)=1),
 check(starts<ends and ends<time '24:00')
);
alter table attendance.schedules enable row level security;
revoke all on attendance.schedules from public,anon,authenticated;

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
revoke all on function attendance.with_schedule(text,jsonb) from public,anon;
grant execute on function attendance.with_schedule(text,jsonb) to authenticated;
create or replace function public.inout(action text,p jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select attendance.with_schedule(action,p) $$;
