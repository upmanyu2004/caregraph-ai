create table admission(
 site text, id integer generated always as identity, patient integer not null,doctor integer not null, nurse integer,
 encounter integer, bed integer, state text not null check(state in ('Requested','Admitted','Discharged')),
 requested timestamptz default now(), primary key(site,id),unique(site,encounter),
 foreign key(site,patient) references patient,foreign key(site,doctor) references staff,foreign key(site,nurse) references staff,
 foreign key(site,encounter,patient) references encounter(site,id,patient),foreign key(site,bed) references bed);
create unique index one_active_admission on admission(site,patient) where state<>'Discharged';
insert into admission(site,patient,doctor,nurse,encounter,bed,state,requested)
 select e.site,e.patient,e.doctor,(select min(s.id) from staff s where s.site=e.site and s.dept=e.dept and job='Nurse'),e.id,b.id,'Admitted',e.started
 from encounter e join bed b on b.site=e.site and b.encounter=e.id where e.kind='IPD' and e.ended is null;
create table stock_move(site text,id bigint generated always as identity,item integer not null,delta integer not null,actor text not null,order_id integer not null,at timestamptz default now(),primary key(site,id),unique(site,order_id),foreign key(site,item) references stock,foreign key(site,order_id) references orders);
alter table orders add column result numeric,add column sample text,add column technician text,add column reviewer text,add column instructions text;
alter table invoice add column description text not null default 'Consultation';
alter table payment add column reference text;
create unique index payment_idempotency on payment(site,reference) where reference is not null;
alter table admission enable row level security;
alter table stock_move enable row level security;
create policy admission_read on admission using(site in(select unnest(active_sites())) and (site,patient) in (select * from chart_scope()));
grant select on admission to caregraph_app;
create or replace function chart_scope() returns table(h text,p int) language sql stable security definer set search_path=pg_catalog,public as $$
 with actor as materialized (select principal() id,my_role() role)
 select x.site,x.id from actor a join membership m on m.actor=a.id join staff s on s.site=m.site and s.id=m.staff_id join patient x on x.site=m.site and s.dept=x.dept
 where a.role in ('doctor','specialist','surgeon') and x.doctor=s.id
 union all select l.site,l.patient from actor a join membership m on m.actor=a.id join admission l on l.site=m.site and l.nurse=m.staff_id where a.role='nurse' and l.state='Admitted'
 union all select site,patient_id from actor a join membership m on m.actor=a.id where a.role='patient'
$$;
alter policy document on resource with check (author=(select principal()) and ((select my_role()) in ('doctor','surgeon','specialist') or ((select my_role())='nurse' and kind='Observation' and exists(select 1 from admission a where (a.site,a.encounter,a.patient)=(resource.site,resource.encounter,resource.patient) and a.state='Admitted'))));
create function ops_context(h text) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select h=any(active_sites()) and h=current_setting('cg.site',true) and principal() is not null
$$;
create function ward_action(h text,op text,n int,b int,s int) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 doc int; x patient%rowtype; a admission%rowtype; eid int; num int;
begin
 if not ops_context(h) or my_role() not in ('doctor','surgeon','specialist') then return null;end if;
 select staff_id into doc from membership where actor=principal() and site=h;
 if op='request' then
  select * into x from patient where site=h and id=n and doctor=doc;
  if not found then return null;end if;
  insert into admission(site,patient,doctor,state) values(h,x.id,doc,'Requested') returning id into num;
  return num;
 end if;
 select * into a from admission where site=h and id=n and doctor=doc for update;
 if not found then return null;end if;
 select * into x from patient where site=h and id=a.patient and doctor=doc;
 if not found then return null;end if;
 if op='allocate' and a.state='Requested' then
  if not exists(select 1 from staff where site=h and id=s and dept=x.dept and job='Nurse') then return null;end if;
  perform 1 from bed t join room r on r.site=t.site and r.id=t.room join ward w on w.site=r.site and w.id=r.ward where t.site=h and t.id=b and t.state='Available' and (w.dept=x.dept or w.icu) for update of t;
  if not found then return null;end if;
  insert into encounter(site,patient,doctor,dept,kind,started) values(h,x.id,doc,x.dept,'IPD',now()) returning id into eid;
  update bed set state='Occupied',encounter=eid where site=h and id=b;
  update admission set state='Admitted',bed=b,nurse=s,encounter=eid where site=h and id=n;
  return eid;
 end if;
 if op='discharge' and a.state='Admitted' and exists(select 1 from resource where site=h and encounter=a.encounter and body->'type'->>'text'='Discharge summary' and author=principal()) then
  update encounter set ended=now() where site=h and id=a.encounter and ended is null;
  if not found then return null;end if;
  update admission set state='Discharged' where site=h and id=n;
  update bed set state='Cleaning',encounter=null where site=h and id=a.bed and encounter=a.encounter;
  if not exists(select 1 from invoice where site=h and encounter=a.encounter and description in ('Admission','Consultation')) then
   insert into invoice(site,encounter,amount,description) select h,a.encounter,tariff*12,'Admission' from hospital where id=h;
  end if;
  return a.encounter;
 end if;
 return null;
end $$;
create function order_create(h text,eid int,k text,instruction text) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare n int;
begin
 if not ops_context(h) or my_role() not in ('doctor','surgeon','specialist') or k not in ('Laboratory','Prescription') then return null;end if;
 if k='Prescription' and length(trim(coalesce(instruction,'')))<3 then return null;end if;
 perform 1 from encounter e join membership m on m.site=e.site and m.staff_id=e.doctor where m.actor=principal() and e.site=h and e.id=eid and e.ended is null for update of e;
 if not found then return null;end if;
 insert into orders(site,encounter,kind,name,state,ordered,instructions) values(h,eid,k,case k when 'Laboratory' then 'Blood glucose' else 'Demo medication A' end,'Ordered',now(),instruction) returning id into n;
 return n;
end $$;
create function service_queue(h text) returns table(id int,patient int,person text,item text,state text,ordered timestamptz,sample text,instructions text,result numeric,lot text) language sql stable security definer set search_path=pg_catalog,public as $$
 select o.id,e.patient,p.name,o.name,o.state,o.ordered,o.sample,o.instructions,o.result,s.lot
 from orders o join encounter e on e.site=o.site and e.id=o.encounter join patient p on p.site=e.site and p.id=e.patient
 left join stock_move m on m.site=o.site and m.order_id=o.id left join stock s on s.site=m.site and s.id=m.item
 where ops_context(h) and o.site=h and ((o.kind='Laboratory' and my_role()='laboratory') or (o.kind='Prescription' and my_role()='pharmacy'))
 order by o.ordered desc,o.id desc
$$;
create function order_step(h text,n int,op text,val numeric) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare o orders%rowtype; e encounter%rowtype; next_state text; x stock%rowtype; price int; actor_role text;
begin
 if not ops_context(h) then return null;end if;
 actor_role:=my_role();
 select * into o from orders where site=h and id=n for update;
 if not found then return null;end if;
 select * into e from encounter where site=h and id=o.encounter;
 if o.kind='Laboratory' then
  if actor_role='laboratory' then
   if op='collect' and o.state='Ordered' then next_state:='Collected';o.sample:='CG-'||upper(h)||'-'||n;
   elsif op='process' and o.state='Collected' then next_state:='Processing';
   elsif op='result' and o.state='Processing' and val is not null then next_state:='Pending Verification';o.result:=val;o.technician:=principal();
   end if;
  elsif actor_role in ('doctor','specialist','surgeon') and exists(select 1 from membership where actor=principal() and site=h and staff_id=e.doctor) then
   if op='verify' and o.state='Pending Verification' and o.technician<>principal() then next_state:='Verified';o.reviewer:=principal();
   elsif op='publish' and o.state='Verified' and o.reviewer=principal() then next_state:='Published';price:=45000;
   end if;
  end if;
 elsif o.kind='Prescription' and actor_role='pharmacy' then
  if op='verify' and o.state='Ordered' and length(trim(o.instructions))>=3 then next_state:='Verified';o.reviewer:=principal();
  elsif op='dispense' and o.state='Verified' and o.reviewer=principal() then
   select * into x from stock where site=h and name=o.name and quantity>0 and expires>current_date order by expires,id limit 1 for update;
   if not found then return null;end if;
   update stock set quantity=quantity-1 where site=h and id=x.id;
   insert into stock_move(site,item,delta,actor,order_id) values(h,x.id,-1,principal(),n);
   next_state:='Dispensed';price:=12000;
  end if;
 end if;
 if next_state is null then return null;end if;
 update orders set state=next_state,result=o.result,sample=o.sample,technician=o.technician,reviewer=o.reviewer,completed=case when price is not null then now() end where site=h and id=n;
 if price is not null then insert into invoice(site,encounter,amount,description) values(h,e.id,price,o.name);end if;
 return jsonb_build_object('state',next_state,'encounter',e.id,'patient',e.patient,'value',o.result,'sample',o.sample,'lot',x.lot);
end $$;
create function orders_for_chart(h text,p int) returns table(id int,encounter int,name text,kind text,state text,ordered timestamptz,result numeric,sample text,instructions text) language sql stable security definer set search_path=pg_catalog,public as $$
 select o.id,o.encounter,o.name,o.kind,o.state,o.ordered,case when my_role()<>'nurse' or o.state='Published' then o.result end,o.sample,o.instructions from orders o join encounter e on e.site=o.site and e.id=o.encounter where e.site=h and e.patient=p and ops_context(h) and (h,p) in (select * from chart_scope()) order by o.ordered desc
$$;
create function invoice_queue(h text) returns table(id int,patient int,person text,description text,amount bigint,paid bigint,issued timestamptz) language sql stable security definer set search_path=pg_catalog,public as $$
 select i.id,p.id,p.name,i.description,i.amount,coalesce((select sum(t.amount)::bigint from payment t where t.site=i.site and t.invoice=i.id),0),i.issued from invoice i join encounter e on e.site=i.site and e.id=i.encounter join patient p on p.site=e.site and p.id=e.patient where i.site=h and ops_context(h) and my_role()='billing'
$$;
create function sandbox_payment(h text,n int,v bigint,ref text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare due bigint;
begin
 if not ops_context(h) or my_role()<>'billing' or v<=0 then return false;end if;
 select amount into due from invoice where site=h and id=n for update;
 if not found then return false;end if;
 if v>due-(select coalesce(sum(amount),0) from payment where site=h and invoice=n) then return false;end if;
 insert into payment(site,invoice,amount,reference) values(h,n,v,ref);
 return true;
end $$;
grant execute on function ward_action(text,text,int,int,int),order_create(text,int,text,text),service_queue(text),order_step(text,int,text,numeric),orders_for_chart(text,int),invoice_queue(text),sandbox_payment(text,int,bigint,text) to caregraph_app;
