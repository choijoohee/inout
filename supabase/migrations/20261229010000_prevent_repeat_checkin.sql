-- attendance.run serializes submissions and decisions with the options row lock.
-- Check new shifts only. An update to an existing start time is a correction.
create or replace function attendance.guard_checkin() returns trigger
language plpgsql set search_path=attendance,pg_temp as $$
declare missing date;
begin
 select i.day into missing from logs i
 where i.owner=new.owner and i.mock=new.mock and i.kind='in' and i.day<>new.day
 and not exists (select 1 from logs o where o.owner=i.owner and o.mock=i.mock
                 and o.day=i.day and o.kind='out')
 order by i.day desc limit 1;
 if missing is not null then
   raise exception '% 퇴근 기록이 없습니다. 먼저 퇴근 시각을 정정해 주세요.',missing;
 end if;
 if exists (select 1 from requests r where r.owner=new.owner and r.mock=new.mock
            and r.kind='in' and r.state='pending' and r.old is null and r.day<>new.day)
 then raise exception '다른 날짜의 출근 신청이 승인 대기 중입니다.'; end if;
 return new;
end $$;
revoke all on function attendance.guard_checkin() from public,anon,authenticated;

create or replace trigger guard_checkin_request before insert on attendance.requests
for each row when (new.kind='in' and new.old is null and new.state='pending')
execute function attendance.guard_checkin();
create or replace trigger guard_checkin_log after insert on attendance.logs
for each row when (new.kind='in') execute function attendance.guard_checkin();
