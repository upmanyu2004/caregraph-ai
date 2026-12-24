create table procurement(site text,id int generated always as identity,item int,dept int,qty int not null check(qty>0),cost bigint,supplier text,po text,state text not null,requester text,approver text,received timestamptz,primary key(site,id),foreign key(site,item) references stock,foreign key(site,dept) references department,unique(site,po));
create table movement(site text,id bigint generated always as identity,item int,delta int not null,reason text,actor text,source text,at timestamptz default clock_timestamp(),primary key(site,id),foreign key(site,item) references stock);
create table shipment(site text,id int generated always as identity,item int,destination text references hospital,qty int check(qty>0),state text,actor text,primary key(site,id),foreign key(site,item) references stock,check(destination<>site));
create table equipment_log(site text,id int generated always as identity,item int,service text,due date,actor text,primary key(site,id),foreign key(site,item) references stock);
create table hr_change(site text,id int generated always as identity,staff int,kind text,starts date,ends date,detail text,state text,requester text,approver text,primary key(site,id),foreign key(site,staff) references staff,check(ends>=starts));
create table contract(site text,staff int,credential text,expires date,salary bigint check(salary>=0),primary key(site,staff),foreign key(site,staff) references staff);
create table coverage(site text,id int generated always as identity,patient int,provider text,policy text,expires date,primary key(site,id),foreign key(site,patient) references patient,unique(site,provider,policy));
create sequence claim_seq start 201;
create table submission(site text,id int default nextval('claim_seq'),coverage int,invoice int,amount bigint check(amount>0),support text,reason text,state text,submitted timestamptz,settled timestamptz,primary key(site,id),foreign key(site,coverage) references coverage,foreign key(site,invoice) references invoice);
create unique index live_claim on submission(site,invoice) where state<>'Rejected';
create table booking(site text,id int generated always as identity,kind text not null,patient int,encounter int,doctor int,service text,room text,team int[],starts timestamptz,ends timestamptz,state text,docs jsonb default '{}',primary key(site,id),foreign key(site,encounter,patient) references encounter(site,id,patient),foreign key(site,patient) references patient,foreign key(site,doctor) references staff);
create table booking_lock(site text,resource text,slot timestamptz,booking int,primary key(site,resource,slot),foreign key(site,booking) references booking);
create table emergency_case(site text,id int generated always as identity,patient int,encounter int,arrival text,triage text,assessor text,bed int,state text,note text,primary key(site,id),foreign key(site,encounter,patient) references encounter(site,id,patient),foreign key(site,bed) references bed);
create unique index single_emergency on emergency_case(site,patient) where state='Waiting';
create sequence new_staff start 301;
create sequence new_lot start 101;
do $$declare t text;roles text;
begin
 foreach t in array array['procurement','movement','shipment','equipment_log','hr_change','contract','coverage','submission','booking','booking_lock','emergency_case'] loop
 execute format('alter table %I enable row level security',t);
 roles:=case when t in ('hr_change','contract') then '''hr'',''hospital''' when t in ('coverage','submission') then '''insurance''' when t in ('booking','booking_lock') then '''doctor'',''surgeon'',''specialist'',''radiology''' when t='emergency_case' then '''emergency''' else '''inventory'',''hospital'',''organization''' end;
 execute format('create policy work_scope on %I using(site in(select unnest(active_sites())) and (select my_role()) in (%s))',t,roles);
 execute format('grant select,insert,update on %I to caregraph_app',t);
 end loop;
end $$;
revoke update,insert on movement,shipment from caregraph_app;
grant usage on sequence new_staff, new_lot,claim_seq to caregraph_app;
grant delete on booking_lock to caregraph_app;
create policy assigned_booking on booking as restrictive using((my_role()='radiology' and kind='Imaging') or (site,patient) in(select * from chart_scope()));
create policy lock_scope on booking_lock as restrictive using(exists(select 1 from booking b where b.site=booking_lock.site and b.id=booking_lock.booking));
create function ledger_move() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare delta int;
begin
 delta:=new.quantity-coalesce(old.quantity,0);
 if delta<>0 and principal() is not null then insert into movement(site,item,delta,reason,actor,source) values(new.site,new.id,delta,coalesce(nullif(current_setting('cg.reason',true),''),case when delta<0 then 'Dispensed' else 'Returned' end),principal(),current_setting('cg.source',true));end if;return new;
end $$;
create trigger balance_history after insert or update of quantity on stock for each row execute function ledger_move();
create function supply_step(h text,n int,op text,v text,price bigint) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare r procurement%rowtype; k text;
begin
 if not ops_context(h) then return false;end if;
 select * into r from procurement where site=h and id=n for update;
 if not found then return false;end if;
 if op in ('Approve','Reject') and my_role()='hospital' and r.requester<>principal() and r.state='Requested' then
 update procurement set state=case op when 'Approve' then 'Approved' else 'Rejected' end,approver=principal() where site=h and id=n;return true;
 end if;
 if my_role()<>'inventory' then return false;end if;
 if op='Purchase' and r.state='Approved' and price>0 and length(v)>=2 then update procurement set state='Ordered',supplier=v,cost=price,po='PO-'||h||'-'||n where site=h and id=n;return true;end if;
 if (op='Receive' and r.state='Ordered') or (op='Issue' and r.state='Received') then
 perform set_config('cg.reason',op,true),set_config('cg.source',r.po,true);
 update stock set quantity=quantity+case when op='Receive' then r.qty else -r.qty end where site=h and id=r.item and expires>current_date and (op='Receive' or quantity>=r.qty);
 if not found then return false;end if;
 update procurement set state=case when op='Receive' then 'Received' else 'Issued' end,received=coalesce(received,now()) where site=h and id=n;
 return true;
 end if;return false;
end $$;
create function warehouse(h text,x jsonb) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare k int; s stock%rowtype; a shipment%rowtype; target text; op text; q int;
begin
 if not ops_context(h) or my_role()<>'inventory' then return null;end if;
 op:=x->>'op';k:=(x->>'item')::int;q:=(x->>'qty')::int;
 perform set_config('cg.reason',op,true);
 if op='Register' then
 k:=nextval('new_lot');insert into stock values(h,k,x->>'name',x->>'lot',0,(x->>'threshold')::int,(x->>'expires')::date);return k;
 elsif op='Adjust' and q<>0 then
 perform set_config('cg.reason',x->>'reason',true);
 update stock set quantity=quantity+q where site=h and id=k and quantity+q>=0;
 if found then return k;end if;
 elsif op='Send' and q>0 then
 target:=x->>'destination';
 if target=h or not exists(select 1 from hospital u join hospital d on u.org=d.org where u.id=h and d.id=target) then return null;end if;
 perform set_config('cg.source',target,true);
 update stock set quantity=quantity-q where site=h and id=k and quantity>=q and expires>current_date;
 if not found then return null;end if;
 insert into shipment(site,item,destination,qty,state,actor) values(h,k,target,q,'In transit',principal()) returning id into k;
 insert into audit(site,actor,action,target,decision) values(target,principal(),'Incoming shipment',k::text,'Allowed');return k;
 elsif op='Accept' then
 select * into a from shipment where destination=h and id=(x->>'shipment')::int and state='In transit' for update;
 if not found then return null;end if;
 select * into s from stock where site=a.site and id=a.item and expires>current_date;
 if not found then return null;end if;
 perform pg_advisory_xact_lock(hashtext(h||s.name||s.lot));
 select id into k from stock where site=h and name=s.name and lot=s.lot and expires=s.expires limit 1;
 perform set_config('cg.source',a.site,true);
 if k is null then k:=nextval('new_lot');insert into stock values(h,k,s.name,s.lot,a.qty,s.threshold,s.expires);
 else update stock set quantity=quantity+a.qty where site=h and id=k;end if;
 update shipment set state='Accepted' where site=a.site and id=a.id;
 insert into audit(site,actor,action,target,decision) values(a.site,principal(),'Shipment accepted',a.id::text,'Allowed');
 return k;
 end if;return null;
end $$;
create function incoming(h text) returns table(id int,origin text,name text,lot text,qty int) language sql stable security definer set search_path=pg_catalog,public as $$
select t.id,t.site,s.name,s.lot,t.qty from shipment t join stock s on s.site=t.site and s.id=t.item where ops_context(h) and my_role()='inventory' and t.destination=h and t.state='In transit'
$$;
create function staff_add(h text,d int,n text,j text,s text) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare k int;
begin
 if not ops_context(h) or my_role()<>'hr' or not exists(select 1 from department where site=h and id=d) then return null;end if;
 k:=nextval('new_staff');insert into staff values(h,k,d,n,j,s);return k;
end $$;
create function staff_decide(h text,n int,ok boolean) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare x hr_change%rowtype;
begin
 if not ops_context(h) or my_role()<>'hospital' then return false;end if;
 select * into x from hr_change where site=h and id=n and state='Pending' and requester<>principal() for update;
 if not found then return false;end if;
 if ok then
 perform 1 from staff where site=h and id=x.staff for update;
 if exists(select 1 from hr_change where site=h and staff=x.staff and state='Approved' and starts<=x.ends and ends>=x.starts) then return false;end if;
 if x.kind='Shift' and current_date between x.starts and x.ends then update staff set shift=x.detail where site=h and id=x.staff;end if;
 insert into inbox(site,actor,subject,category,reference,due) select h,actor,'Staff schedule updated','Roster',n::text,x.starts from membership where site=h and staff_id=x.staff;
 end if;
 update hr_change set state=case when ok then 'Approved' else 'Rejected' end,approver=principal() where site=h and id=n;
 return true;
end $$;
create function claim_action(h text,n int,op text,why text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare s submission%rowtype;due bigint;k text;
begin
 if not ops_context(h) or my_role()<>'insurance' then return false;end if;
 select * into s from submission where site=h and id=n for update;
 if not found then return false;end if;
 select i.amount into due from coverage c join encounter e on e.site=c.site and e.patient=c.patient join invoice i on i.site=e.site and i.encounter=e.id where c.site=h and c.id=s.coverage and c.expires>=current_date and i.id=s.invoice for update of i;
 if not found then return false;end if;
 due:=due-(select coalesce(sum(amount),0) from payment where site=h and invoice=s.invoice);
 if op='Preauthorize' and s.state='Requested' and due>=s.amount then k:='Preauthorized';
 elsif op='Submit' and s.state='Preauthorized' then k:='Submitted';insert into claim values(h,n,s.invoice,k);
 elsif op='Reject' and s.state in ('Requested','Submitted') and length(why)>2 then k:='Rejected';
 elsif op='Approve' and s.state='Submitted' and due>=s.amount then k:='Approved';
 elsif op='Settle' and s.state='Approved' and due>=s.amount then
 k:='Settled';insert into payment(site,invoice,amount,kind,reference) values(h,s.invoice,s.amount,'Insurance','claim-'||n);
 else return false;end if;
 update submission set state=k,reason=why,submitted=case when op='Submit' then now() else submitted end,settled=case when op='Settle' then now() end where site=h and id=n;
 update claim set state=k where site=h and id=n;return true;
end $$;
create function claim_valid(h text,c int,i int,v bigint) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select ops_context(h) and my_role()='insurance' and exists(select 1 from coverage g join encounter e on e.site=g.site and e.patient=g.patient join invoice b on b.site=h and b.encounter=e.id where g.id=c and g.site=h and g.expires>=current_date and b.id=i and b.amount-(select coalesce(sum(amount),0) from payment where site=h and invoice=i)>=v)
$$;
create function benefit_bills(h text,p int) returns table(id int,due bigint) language sql stable security definer set search_path=pg_catalog,public as $$
select i.id,i.amount-coalesce((select sum(amount)::bigint from payment where site=h and invoice=i.id),0) from invoice i join encounter e on i.site=e.site and i.encounter=e.id where ops_context(h) and my_role()='insurance' and i.site=h and e.patient=p and exists(select 1 from coverage where site=h and patient=p)
$$;
grant execute on function supply_step(text,int,text,text,bigint),warehouse(text,jsonb),incoming(text),staff_add(text,int,text,text,text),staff_decide(text,int,boolean),claim_action(text,int,text,text),claim_valid(text,int,int,bigint),benefit_bills(text,int) to caregraph_app;
