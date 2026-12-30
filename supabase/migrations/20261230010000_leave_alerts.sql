create function attendance.leave_alert() returns trigger
language plpgsql security definer set search_path=attendance,pg_temp as $$
declare
 label text := new.day || ' ' || case new.units when 4 then '연차' when 2 then '반차' else '반반차' end;
 event_key text := new.id::text;
 outcome text;
begin
 if tg_op='INSERT' then
   if new.state <> 'pending' then return new; end if;
 elsif old.state='approved' and new.state='cancel' then
   label := label || ' 취소';
   -- A rejected cancellation can be requested again on the same leave.
   event_key := event_key || ':' || gen_random_uuid();
 elsif old.state='pending' and new.state in ('approved','rejected') then
   outcome := case new.state when 'approved' then '승인' else '반려' end;
 elsif old.state='cancel' and new.state in ('cancelled','approved') then
   label := label || ' 취소';
   event_key := event_key || ':' || gen_random_uuid();
   outcome := case new.state when 'cancelled' then '승인' else '반려' end;
 else
   return new;
 end if;

 if outcome is null then
   insert into alerts(recipient,event,body,destination)
   select a.id,'leave-apply:'||event_key,p.name||'님이 '||label||' 신청을 했습니다.','관리자'
   from people a join people p on p.id=new.owner where a.role='admin';
 else
   insert into alerts(recipient,event,body,destination)
   values(new.owner,'leave-decision:'||event_key,label||' 신청이 '||outcome||'되었습니다.','휴가');
 end if;
 return new;
end $$;
revoke all on function attendance.leave_alert() from public,anon,authenticated;
create trigger leave_alert after insert or update of state on attendance.leave_requests
for each row execute function attendance.leave_alert();

create or replace function attendance.deliver(token text,op text,p jsonb) returns jsonb language plpgsql security definer set search_path=attendance,pg_temp as $$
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
 select jsonb_agg(jsonb_build_object('id',l.id,'sub',d.subscription,'ttl',case
   when a.event like 'time:%' then greatest(0, floor(extract(epoch from a.created + interval '10 minutes' - now()))::int)
   when a.event like 'test:%' then 300
   else 86400 end,
 'message',
 case when a.event like 'time:%' or a.event like 'test:%' then a.body
 when a.event like 'signup:%' then '새 회원가입 신청이 있습니다.'
 when a.event like 'leave-apply:%' then '새 휴가 관련 신청이 있습니다.'
 when a.event like 'leave-decision:%' then '휴가 신청 처리 결과를 확인해 주세요.'
 when a.event like 'apply:%' then '새 근태 신청이 있습니다.'
 else '신청 처리 결과를 확인해 주세요.' end))
 into jobs from leased l join alerts a on a.id=l.alert join devices d on d.endpoint=l.device and d.owner=a.recipient;
 return jsonb_build_object('keys',material,'jobs',coalesce(jobs,'[]'));
end $$;
