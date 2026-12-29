-- Keep the activation date fixed across retries. Late approvals and rejected
-- checkout requests become eligible on the next run.
create or replace function attendance.auto_checkout(first_day date)
returns void language sql set search_path=attendance,pg_temp as $$
 insert into logs(owner,day,kind,at,office,mode,mock)
 select i.owner,i.day,'out',
        ((i.day+1)::timestamp at time zone 'Asia/Seoul') - interval '1 microsecond',
        i.office,'auto_checkout',i.mock
 from logs i
 where i.kind='in' and i.day>=first_day
   and i.day<(now() at time zone 'Asia/Seoul')::date
   and not exists(select from logs o where o.owner=i.owner and o.day=i.day
                  and o.mock=i.mock and o.kind='out')
   and not exists(select from requests r where r.owner=i.owner and r.day=i.day
                  and r.mock=i.mock and r.kind='out' and r.state='pending')
 on conflict(owner,day,kind,mock) do nothing;
$$;
revoke all on function attendance.auto_checkout(date) from public,anon,authenticated;

-- Hosted scheduler
select cron.schedule('inout-auto-checkout','* * * * *',
 format('select attendance.auto_checkout(%L::date)',to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD')));
