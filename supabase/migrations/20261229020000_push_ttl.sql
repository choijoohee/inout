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
 when a.event like 'apply:%' then '새 근태 신청이 있습니다.'
 else '신청 처리 결과를 확인해 주세요.' end))
 into jobs from leased l join alerts a on a.id=l.alert join devices d on d.endpoint=l.device and d.owner=a.recipient;
 return jsonb_build_object('keys',material,'jobs',coalesce(jobs,'[]'));
end $$;
