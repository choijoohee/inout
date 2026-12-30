create table attendance.push_preferences (
  owner uuid not null references attendance.people on delete cascade,
  installation uuid not null,
  enabled boolean not null,
  primary key (owner, installation)
);
revoke all on attendance.push_preferences from public, anon, authenticated;
alter table attendance.push_preferences enable row level security;

create function attendance.device_inbox(op text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  device_id uuid := (p->>'installation')::uuid;
  result jsonb;
  preference boolean;
begin
  result := attendance.inbox(op, p);
  if device_id is null then return result; end if;
  if op in ('subscribe','unsubscribe') then
    insert into attendance.push_preferences values (u,device_id,op='subscribe')
    on conflict (owner,installation) do update set enabled=excluded.enabled;
  elsif op='list' and (result->>'subscribed')::boolean then
    -- 기존 기기 구독을 처음 조회할 때 설정을 이전한다.
    insert into attendance.push_preferences values (u,device_id,true)
    on conflict do nothing;
  end if;
  select enabled into preference from attendance.push_preferences
    where owner=u and installation=device_id;
  return result || jsonb_build_object('pushEnabled',coalesce(preference,false));
end $$;
revoke all on function attendance.device_inbox(text,jsonb) from public,anon;
grant execute on function attendance.device_inbox(text,jsonb) to authenticated;
create or replace function public.inout_alerts(op text default 'list',p jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
  select attendance.device_inbox(op,p)
$$;
