-- Keep existing workplace coordinates and settings; introduce configurable radius and address.
update attendance.options set config = jsonb_build_object('radius',200,'address','') || config
where id=1;
create or replace function attendance.run(action text, p jsonb)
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
