create schema prow;
set search_path=prow,public;
create table services(id int primary key, mandatory int[], pool int[], cursor_id int default 0);
insert into services(id,mandatory,pool) values(1,'{1}','{2,3,4}'),(2,'{5}','{6,7,8}'),(3,'{1,4}','{2,3,5,6,7,8}');
create table providers(id int primary key,active boolean default true, used int not null default 0 check(used between 0 and 10), period date);
insert into providers(id) select generate_series(1,8);
create table leads(id serial primary key,name text not null,mobile text not null check(mobile ~ '^[6-9][0-9]{9}$'),city text not null,service int not null references services,description text not null,received timestamptz default now(),reason text,unique(mobile,service));
create table assignments(lead int references leads,provider int references providers,slot int check(slot between 1 and 3) not null,notice text default 'queued',failures int default 0,primary key(lead,provider),unique(lead,slot));
create table payments(id uuid primary key default gen_random_uuid(),provider int not null references providers,status text default 'pending',created timestamptz default now());
create table events(id uuid primary key,payment uuid not null references payments,status text,received timestamptz default now());
create table auth(hash text);
create function allocate(k int) returns text language plpgsql set search_path=prow,pg_catalog as $$
declare s services; picks int[]; p int; last_pick int; problem text;
begin
if exists(select from assignments where lead=k) then return 'already assigned'; end if;
select * into strict s from services where id=(select service from leads where id=k);
picks:=s.mandatory;
select 'Required provider '||id||case when active then ' exhausted' else ' inactive' end into problem from providers where id=any(picks) and (not active or used=10) order by id limit 1;
if problem is null then
 for p in select id from providers where id=any(s.pool) and active and used<10 order by id<=s.cursor_id,id loop
 picks:=array_append(picks,p); last_pick:=p;
 exit when cardinality(picks)=3;
 end loop;
 if cardinality(picks)<3 then problem:='Too few active providers with quota'; end if;
end if;
update leads set reason=problem where id=k;
if problem is not null then return problem; end if;
insert into assignments(lead,provider,slot) select k,x,i from unnest(picks) with ordinality as a(x,i);
update providers set used=used+1 where id=any(picks);
update services set cursor_id=last_pick where id=s.id;
return 'assigned';
end $$;

create function public.prowider(token text,op text,b jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,prow as $$
declare k int; outcome text; pay payments; n int:=0; m date:=date_trunc('month',now() at time zone 'Asia/Kolkata')::date;
begin
if not exists(select from auth where hash=encode(sha256(convert_to(token,'UTF8')),'hex')) then raise exception 'unauthorized'; end if;
perform pg_advisory_xact_lock(17384920);
update providers set period=m,used=0 where period is null or period<m;
case op
when 'lead' then
insert into leads(name,mobile,city,service,description) values(b->>'name',b->>'mobile',b->>'city',(b->>'service')::int,b->>'description') on conflict do nothing returning id into k;
if k is null then return '{"result":"duplicate"}'; end if;
outcome:=allocate(k);
return jsonb_build_object('id',k,'result',case when outcome='assigned' then outcome else 'pending' end);
when 'retry' then
for k in select id from leads where reason is not null order by id loop
if allocate(k)='assigned' then n:=n+1; end if;
end loop;
return jsonb_build_object('allocated',n);
when 'notify' then
update assignments set notice=case when b->>'fail'='true' then 'failed' else 'sent' end,failures=failures+case when b->>'fail'='true' then 1 else 0 end
where notice!='sent' and (lead=(b->>'id')::int or b->>'all'='true' or (b->>'queued'='true' and notice='queued'));
get diagnostics n=row_count;
return jsonb_build_object('processed',n);
when 'subscribe' then
insert into payments(provider) values((b->>'provider')::int) returning * into pay;
return to_jsonb(pay);
when 'callback' then
select * into strict pay from payments where id=(b->>'payment')::uuid;
insert into events values((b->>'event')::uuid,pay.id,b->>'status',now()) on conflict do nothing;
if not found or pay.status!='pending' then return '{"result":"ignored"}'; end if;
update payments set status=b->>'status' where id=pay.id;
if b->>'status'='success' then update providers set active=true,used=0 where id=pay.provider; end if;
return jsonb_build_object('result',b->>'status');
when 'state' then
return jsonb_build_object('providers',(select jsonb_agg(p order by id) from providers p),'leads',coalesce((select jsonb_agg(t order by id desc) from (select l.*,array(select provider from assignments where lead=l.id order by slot) as assigned,(select count(*) from assignments where lead=l.id and notice!='sent') as unsent from leads l)t),'[]'));
else raise exception 'unknown operation';
end case;
end $$;
revoke all on function public.prowider(text,text,jsonb) from public;
grant execute on function public.prowider(text,text,jsonb) to anon;
reset search_path;
