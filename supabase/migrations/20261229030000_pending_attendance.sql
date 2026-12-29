drop trigger if exists guard_checkin_request on attendance.requests;
drop trigger if exists guard_checkin_log on attendance.logs;
drop function if exists attendance.guard_checkin();
alter table attendance.requests add column if not exists auto_after_in boolean not null default false;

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

create or replace function attendance.event_alert() returns trigger language plpgsql security definer set search_path=attendance,pg_temp as $$
declare label text; person text;
begin
 if tg_table_name='people' then
   if tg_op='INSERT' and new.role='pending' then
     insert into alerts(recipient,event,body,destination)
     select id,'signup:'||new.id,new.name||'님이 가입했습니다. 승인을 확인해 주세요.','관리자' from people where role='admin';
   elsif tg_op='UPDATE' and old.role='pending' and new.role='member' then
     insert into alerts(recipient,event,body,destination) values(new.id,'member:'||new.id,'가입이 승인되었습니다. 출퇴근을 기록할 수 있습니다.','홈');
   end if;
 elsif not new.mock then
   label:=case new.kind when 'in' then '출근' else '퇴근' end ||case new.mode when 'gps' then ' GPS 등록' when 'edit' then ' 기록 정정' else ' 대체 등록' end;
   if tg_op='INSERT' and new.auto_after_in then return new;
   elsif tg_op='INSERT' then
     select name into person from people where id=new.owner;
     insert into alerts(recipient,event,body,destination)
     select id,'apply:'||new.id,person||'님이 '||label||'을 신청했습니다. ('||new.day||')','관리자' from people where role='admin';
   elsif old.state='pending' and new.state in ('approved','rejected') then
     insert into alerts(recipient,event,body,destination) values(new.owner,'decision:'||new.id,new.day||' '||label||' 신청이 '||case new.state when 'approved' then '승인' else '반려' end||'되었습니다.','신청 내역');
   end if;
 end if;
 return new;
end $$;
revoke all on function attendance.event_alert() from public,anon,authenticated;
