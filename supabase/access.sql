create table attendance.invites(
 digest text primary key, issued_by uuid references attendance.people(id) on delete cascade,
 expires timestamptz not null default now()+interval '24 hours'
);
alter table attendance.invites enable row level security;

-- Only the enrollment function supplies app_metadata. Consume the code in
-- the same transaction as the new identity so failed signups leave it usable.
create function attendance.enroll() returns trigger language plpgsql security definer
set search_path=attendance,pg_temp as $$
declare
 meta jsonb;
 token text;
 access_role text:='pending';
begin
 select raw_app_meta_data into meta from auth.users where id=new.id;
 token:=meta->>'invite_digest';
 if token is null or new.email !~ '^[a-z0-9][a-z0-9._-]{3,31}@inout[.]invalid$'
 or meta->>'terms' is distinct from '2.0' or nullif(trim(meta->>'display_name'),'') is null then
 raise exception '초대 가입만 가능합니다.';
 end if;
 update options set code=null where id=1 and code=token;
 if found then access_role:='admin';
 else
 delete from invites where digest=token and expires>now();
 if not found then raise exception '유효한 초대 코드가 필요합니다.'; end if;
 end if;
 insert into people(id,name,email,role,terms,accepted,gps,gps_at)
 values(new.id,trim(meta->>'display_name'),split_part(new.email,'@',1),access_role,'2.0',now(),(meta->>'gps')::boolean,now());
 insert into consents values(new.id,'2.0',(meta->>'gps')::boolean,now());
 return new;
end $$;
revoke all on function attendance.enroll() from public,anon,authenticated;
create constraint trigger inout_enroll after insert on auth.users deferrable initially deferred for each row execute function attendance.enroll();

create function attendance.invite() returns text language plpgsql security definer
set search_path=attendance,pg_temp as $$
declare value text:=replace(gen_random_uuid()::text,'-','');
begin
 if not exists(select 1 from people where id=auth.uid() and role='admin') then raise exception '관리자만 초대할 수 있습니다.'; end if;
 if not exists(select 1 from options where length(config->>'office')>0) then raise exception '먼저 근무지와 회사 정보를 저장해 주세요.'; end if;
 delete from invites where expires<=now() or issued_by=auth.uid();
 insert into invites(digest,issued_by) values(encode(sha256(convert_to(value,'UTF8')),'hex'),auth.uid());
 return value;
end $$;
revoke all on function attendance.invite() from public,anon;
grant execute on function attendance.invite() to authenticated;
create function public.inout_invite() returns text language sql security invoker set search_path='' as $$select attendance.invite()$$;
revoke all on function public.inout_invite() from public,anon;
grant execute on function public.inout_invite() to authenticated;

create function attendance.check_invite(token text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from attendance.options where code=token) or
 exists(select 1 from attendance.invites where digest=token and expires>now())
$$;
grant usage on schema attendance to service_role;
revoke all on function attendance.check_invite(text) from public,anon,authenticated;
grant execute on function attendance.check_invite(text) to service_role;
create function public.inout_check(token text) returns boolean language sql security invoker set search_path='' as $$select attendance.check_invite(token)$$;
revoke all on function public.inout_check(text) from public,anon,authenticated;
grant execute on function public.inout_check(text) to service_role;
