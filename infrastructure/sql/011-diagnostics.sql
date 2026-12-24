create table lab_revision(site text,order_id int,revision int,actor text,value numeric,reason text,at timestamptz default now(),primary key(site,order_id,revision),foreign key(site,order_id) references orders);
alter table lab_revision enable row level security;
create function corrected_result(h text,n int,v numeric,reason text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare o orders%rowtype; rev int;
begin
 if not ops_context(h) or my_role()<>'laboratory' or v<0 then return false;end if;
 select * into o from orders where site=h and id=n and kind='Laboratory' and state='Published' and result is not null for update;
 if not found then return false;end if;
 select coalesce(max(revision),0)+1 into rev from lab_revision where site=h and order_id=n;
 if rev=1 then
 insert into lab_revision values(h,n,1,o.technician,o.result,'Initial result',o.completed);
 rev:=2;
 end if;
 insert into lab_revision values(h,n,rev,principal(),v,reason,now());
 update orders set result=v,state='Pending Verification',technician=principal(),reviewer=null where site=h and id=n;
 return true;
end $$;
create function lab_history(h text,n int) returns table(revision int,actor text,value numeric,reason text,at timestamptz) language sql stable security definer set search_path=pg_catalog,public as $$
select r.revision,r.actor,r.value,r.reason,r.at from lab_revision r join orders o on o.site=r.site and o.id=r.order_id join encounter e on e.site=h and e.id=o.encounter where r.site=h and r.order_id=n and ops_context(h) and (my_role()='laboratory' or (h,e.patient) in (select * from chart_scope()) and my_role() in ('doctor','surgeon','specialist')) order by r.revision desc
$$;
create function choose_catalog(h text,n int,item text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not ops_context(h) or my_role() not in ('doctor','specialist','surgeon') then return false;end if;
 update orders o set name=item from encounter e where o.site=h and o.id=n and e.site=h and e.id=o.encounter and (h,e.patient) in(select * from chart_scope()) and o.state='Ordered' and o.ordered=now() and ((o.kind='Laboratory' and item in ('Blood glucose','HbA1c')) or (o.kind='Prescription' and item in ('Demo medication A','Demo medication B')));
 return found;
end $$;
grant execute on function choose_catalog(text,int,text),corrected_result(text,int,numeric,text),lab_history(text,int) to caregraph_app;
update stock set name='Demo medication B' where id=99 and name='Cannula';
do $$declare def text;begin
 select pg_get_functiondef('order_step(text,integer,text,numeric)'::regprocedure) into def;
 def:=replace(def,'if price is not null then insert','if price is not null and o.completed is null then insert');
 def:=replace(def,'''sample'',o.sample','''item'',o.name,''sample'',o.sample');
 execute def;
end $$;
