-- Run in a disposable database after schema.sql. All changes roll back.
begin;
set search_path=prow,public;
do $$
declare k int; i int; actual int[]; expected int[]:=array[2,3,5,6,7,8];
begin
update providers set active=true,used=0;
update services set cursor_id=0;
for i in 1..6 loop
insert into leads(name,mobile,city,service,description) values('Fixture',(8999999900+i)::text,'Demo',3,'Rotation') returning id into k;
perform allocate(k);
select array_agg(provider order by slot) into actual from assignments where lead=k;
assert actual=array[1,4,expected[i]];
end loop;
update providers set active=false where id=1;
insert into leads(name,mobile,city,service,description) values('Fixture','8999999907','Demo',1,'Inactive') returning id into k;
assert allocate(k) like '%inactive';
assert not exists(select from assignments where lead=k);
update providers set active=id<>2;
assert allocate(k)='assigned';
assert not exists(select from assignments where lead=k and provider=2);
assert allocate(k)='already assigned';
update providers set period=date '2001-01-01',used=10;
insert into auth values(encode(sha256(convert_to('transaction-test','UTF8')),'hex'));
perform public.prowider('transaction-test','state','{}');
assert not exists(select from providers where used<>0);
end $$;
rollback;
