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
 reviewer uuid, decided timestamptz, note text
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
create function attendance.resolve(q attendance.requests, actor uuid, verdict text, memo text)
returns void language plpgsql set search_path=attendance,pg_temp as $$
declare other_time timestamptz;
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
end $$;

create function attendance.run(action text, p jsonb)
returns jsonb language plpgsql security definer set search_path=attendance,pg_temp as $$
declare
 u uuid:=auth.uid(); me people; opt options; cfg jsonb; boss boolean;
 d date:=(now() at time zone 'Asia/Seoul')::date;
 k text:=p->>'kind'; m text:=p->>'mode'; sim boolean:=coalesce((p->>'mock')::boolean,false);
 target timestamptz:=now(); prior logs; req requests; msg text:=btrim(p->>'reason');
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
 if k='out' and not exists(select 1 from logs where owner=u and day=d and mock=sim and kind='in' and at<target) then raise exception '출근 시각을 먼저 확인해 주세요.'; end if;
 if k='in' and exists(select 1 from logs where owner=u and day=d and mock=sim and kind='out' and at<=target) then raise exception '퇴근 시각보다 앞서야 합니다.'; end if;
 if m='gps' then
 insert into logs(owner,day,kind,at,office,mode,mock) values(u,d,k,target,cfg->>'office',m,sim);
 else
 if coalesce(length(msg),0) not between 1 and 200 then raise exception '사유를 200자 이내로 입력해 주세요.'; end if;
 insert into requests(owner,day,kind,at,old,office,mode,mock,reason,state)
 values(u,d,k,target,prior.at,coalesce(prior.office,cfg->>'office'),m,sim,msg,'pending') returning * into req;
 if (cfg->>m)::boolean is false then perform resolve(req,u,'auto',null); end if;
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
