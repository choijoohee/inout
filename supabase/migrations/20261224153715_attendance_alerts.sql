create table attendance.alerts(
 id uuid primary key default gen_random_uuid(),
 recipient uuid not null references attendance.people on delete cascade,
 event text not null, body text not null, destination text not null,
 created timestamptz not null default now(), seen boolean not null default false,
 unique(recipient,event)
);
create index alerts_recent on attendance.alerts(recipient,created desc);
create table attendance.reminders(
 owner uuid primary key references attendance.people on delete cascade,
 starts time, ends time, weekdays int[] not null
);
create table attendance.devices(
 endpoint text primary key, owner uuid not null references attendance.people on delete cascade,
 subscription jsonb not null, registered timestamptz default now()
);
create index devices_user on attendance.devices(owner);
create table attendance.outbox(
 id uuid primary key default gen_random_uuid(),
 alert uuid references attendance.alerts on delete cascade,
 device text references attendance.devices on delete cascade,
 attempts int default 0, available timestamptz default now()
);
create table attendance.dispatch(
 singleton boolean primary key default true check(singleton), secret uuid default gen_random_uuid(), keys jsonb
);
insert into attendance.dispatch default values;
alter table attendance.alerts enable row level security;
alter table attendance.reminders enable row level security;
alter table attendance.devices enable row level security;
alter table attendance.outbox enable row level security;
alter table attendance.dispatch enable row level security;
revoke all on attendance.alerts,attendance.reminders,attendance.devices,attendance.outbox,attendance.dispatch from public,anon,authenticated;

create function attendance.queue_push() returns trigger language plpgsql security definer set search_path=attendance,pg_temp as $$
begin
 insert into outbox(alert,device) select new.id,endpoint from devices where owner=new.recipient;
 return new;
end $$;
create trigger queue_push after insert on attendance.alerts for each row execute function attendance.queue_push();

create function attendance.event_alert() returns trigger language plpgsql security definer set search_path=attendance,pg_temp as $$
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
   label:=case new.kind when 'in' then '출근' else '퇴근' end ||case new.mode when 'edit' then ' 기록 정정' else ' 대체 등록' end;
   if tg_op='INSERT' then
     select name into person from people where id=new.owner;
     insert into alerts(recipient,event,body,destination)
     select id,'apply:'||new.id,person||'님이 '||label||'을 신청했습니다. ('||new.day||')','관리자' from people where role='admin';
   elsif old.state='pending' and new.state in ('approved','rejected') then
     insert into alerts(recipient,event,body,destination) values(new.owner,'decision:'||new.id,new.day||' '||label||' 신청이 '||case new.state when 'approved' then '승인' else '반려' end||'되었습니다.','신청 내역');
   end if;
 end if;
 return new;
end $$;
create trigger member_alert after insert or update of role on attendance.people for each row execute function attendance.event_alert();
create trigger request_alert after insert or update of state on attendance.requests for each row execute function attendance.event_alert();

create function attendance.remind(tick timestamptz) returns void language sql security definer set search_path=attendance,pg_temp as $$
 with clock as (select date_trunc('minute',tick at time zone 'Asia/Seoul')+interval '10 minutes' as due)
 insert into alerts(recipient,event,body,destination)
 select r.owner,'time:'||k||':'||due::date,case k when 'in' then '출근' else '퇴근' end||' 10분 전입니다. ('||to_char(due,'HH24:MI')||')','홈'
 from reminders r cross join clock cross join lateral(values ('in',r.starts),('out',r.ends)) s(k,at_time)
 where extract(isodow from due)::int=any(r.weekdays) and at_time=due::time
 and not exists(select 1 from logs where owner=r.owner and not mock and day=due::date and kind=k)
 and not exists(select 1 from requests where owner=r.owner and not mock and day=due::date and kind=k and state='pending')
 on conflict do nothing
$$;

create function attendance.inbox(op text,p jsonb) returns jsonb language plpgsql security definer set search_path=attendance,pg_temp as $$
declare u uuid:=auth.uid(); ep text:=p->>'endpoint'; days int[];
begin
 if u is null or not exists(select 1 from people where id=u) then raise exception '로그인이 필요합니다.'; end if;
 if op='read' then
 update alerts set seen=true where recipient=u and not seen and (p->>'id'='all' or id::text=p->>'id');
 elsif op='schedule' then
 if not exists(select 1 from people where id=u and role in ('admin','member')) then raise exception '가입 승인 후 이용하세요.'; end if;
 days:=array(select distinct x::int from jsonb_array_elements_text(p->'days') x where x::int between 1 and 7 order by 1);
 if cardinality(days)=0 and (p->>'start' is not null or p->>'end' is not null) then raise exception '근무 요일을 선택하세요.'; end if;
 insert into reminders values(u,(p->>'start')::time,(p->>'end')::time,days)
 on conflict(owner) do update set starts=excluded.starts,ends=excluded.ends,weekdays=excluded.weekdays;
 elsif op='subscribe' then
 if not coalesce(length(ep)<1500 and ep ~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])?push[.]apple[.]com|[a-z0-9-]+[.]notify[.]windows[.]com)/[a-zA-Z0-9_/.:-]+$'
 and length(p#>>'{keys,auth}') between 16 and 60 and length(p#>>'{keys,p256dh}') between 80 and 100,false)
 then raise exception '이 브라우저의 푸시 주소를 등록할 수 없습니다.'; end if;
 delete from devices where endpoint=ep and owner<>u;
 insert into devices(endpoint,owner,subscription) values(ep,u,jsonb_build_object('endpoint',ep,'keys',p->'keys'))
 on conflict(endpoint) do update set subscription=excluded.subscription,registered=now();
 elsif op='unsubscribe' then delete from devices where owner=u and endpoint=ep;
 elsif op='test' then
 if not exists(select 1 from devices where owner=u) then raise exception '기기 알림을 먼저 켜세요.'; end if;
 insert into alerts(recipient,event,body,destination) values(u,'test:'||date_trunc('minute',now()),'기기 알림 테스트입니다.','홈') on conflict do nothing;
 end if;
 return jsonb_build_object('items',coalesce((select jsonb_agg(a order by created desc) from (select id,body,created,seen,destination from alerts where recipient=u order by created desc limit 50)a),'[]'::jsonb),
 'count',(select count(*) from alerts where recipient=u and not seen),
 'settings',(select jsonb_build_object('start',to_char(starts,'HH24:MI'),'end',to_char(ends,'HH24:MI'),'days',weekdays) from reminders where owner=u),
 'subscribed',exists(select 1 from devices where owner=u and endpoint=ep),
 'key',(select keys->>'publicKey' from dispatch));
end $$;
create function public.inout_alerts(op text default 'list',p jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$ select attendance.inbox(op,p) $$;
revoke all on function attendance.inbox(text,jsonb),public.inout_alerts(text,jsonb),attendance.event_alert(),attendance.remind(timestamptz),attendance.queue_push() from public,anon,authenticated;
grant execute on function attendance.inbox(text,jsonb),public.inout_alerts(text,jsonb) to authenticated;

-- The worker authenticates the scheduler before accessing the queue.
create function attendance.deliver(token text,op text,p jsonb) returns jsonb language plpgsql security definer set search_path=attendance,pg_temp as $$
declare material jsonb; jobs jsonb;
begin
 select keys into material from dispatch where secret::text=token;
 if not found then raise exception 'unauthorized'; end if;
 if op='key' then
 update dispatch set keys=p where singleton and keys is null;
 return 'true';
 elsif op='complete' then
 delete from devices where endpoint in(select device from outbox where id::text in(select jsonb_array_elements_text(p->'expired')));
 delete from outbox where id::text in(select jsonb_array_elements_text(p->'done'));
 return 'true';
 end if;
 if material is null then return '{"initialize":true}'; end if;
 with batch as (
 select q.id from outbox q where available<=now() and attempts<4 order by available limit 40 for update skip locked
 ), leased as (
 update outbox q set attempts=attempts+1,available=now()+interval '90 seconds' from batch where batch.id=q.id returning q.*
 )
 select jsonb_agg(jsonb_build_object('id',l.id,'sub',d.subscription,'message',
 case when a.event like 'time:%' or a.event like 'test:%' then a.body
 when a.event like 'signup:%' then '새 회원가입 신청이 있습니다.'
 when a.event like 'apply:%' then '새 근태 신청이 있습니다.'
 else '신청 처리 결과를 확인해 주세요.' end))
 into jobs from leased l join alerts a on a.id=l.alert join devices d on d.endpoint=l.device and d.owner=a.recipient;
 return jsonb_build_object('keys',material,'jobs',coalesce(jobs,'[]'));
end $$;
create function public.inout_dispatch(token text,op text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select attendance.deliver(token,op,p)$$;
revoke all on function attendance.deliver(text,text,jsonb),public.inout_dispatch(text,text,jsonb) from public,anon,authenticated;
grant execute on function attendance.deliver(text,text,jsonb),public.inout_dispatch(text,text,jsonb) to service_role;

-- Hosted scheduler
create extension if not exists pg_cron;
create extension if not exists pg_net;
create function attendance.tick() returns void language plpgsql security definer set search_path=attendance,pg_temp as $$
begin
 perform remind(now());
 delete from alerts where created < now()-interval '30 days';
 delete from outbox where attempts>=4 or alert in(select id from alerts where created<now()-interval '10 minutes');
 if exists(select 1 from dispatch where keys is null) or exists(select 1 from outbox where available<=now()) then
 perform net.http_post(url:='https://lpygjbclcvqrtawdsrfo.supabase.co/functions/v1/attendance-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-scheduler',(select secret from dispatch)),body:='{}'::jsonb,timeout_milliseconds:=30000);
 end if;
end $$;
revoke all on function attendance.tick() from public,anon,authenticated;
select cron.schedule('inout-notifications','* * * * *','select attendance.tick()');
