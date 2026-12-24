create table bedside_event(site text,id bigint generated always as identity,admission int,actor text,kind text,details jsonb,at timestamptz default clock_timestamp(),primary key(site,id),foreign key(site,admission) references admission);
create table pack_event(site text,order_id int,actor text,kind text check(kind in ('Administered','Returned')),detail text,at timestamptz default now(),primary key(site,order_id),foreign key(site,order_id) references orders);
alter table bedside_event enable row level security;
alter table pack_event enable row level security;
create policy case_events on bedside_event using (site in(select unnest(active_sites())) and exists(select 1 from admission a where a.site=bedside_event.site and a.id=bedside_event.admission));
grant select on bedside_event to caregraph_app;
create function change_bed(h text,b int,target text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not ops_context(h) or my_role()<>'hospital' then return false;end if;
 update bed set state=target where site=h and id=b and encounter is null and ((state='Available' and target in ('Reserved','Maintenance','Cleaning')) or (state in ('Reserved','Maintenance','Cleaning') and target='Available'));
 return found;
end $$;
create function bedside(h text,n int,k text,info jsonb) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare a admission%rowtype; x patient%rowtype; new_bed int; new_nurse int; m int; o orders%rowtype; rid text;
begin
 if not ops_context(h) or my_role() not in ('doctor','specialist','surgeon','nurse') then return false;end if;
 select staff_id into m from membership where actor=principal() and site=h;
 select * into a from admission where site=h and id=n and state='Admitted' and case when my_role()='nurse' then nurse=m else doctor=m end for update;
 if not found then return false;end if;
 select * into x from patient where site=h and id=a.patient;
 if k='Transfer' then
  if my_role()='nurse' then return false;end if;
  new_bed:=(info->>'bed')::int;
  perform 1 from bed t join room r on r.site=t.site and r.id=t.room join ward w on w.site=r.site and w.id=r.ward where t.site=h and t.id=new_bed and t.state='Available' and (w.dept=x.dept or w.icu) for update of t;
  if not found then return false;end if;
  update bed set state='Cleaning',encounter=null where site=h and id=a.bed and encounter=a.encounter;
  if not found then return false;end if;
  update bed set state='Occupied',encounter=a.encounter where site=h and id=new_bed;
  update admission set bed=new_bed where site=h and id=n;
  info:=info||jsonb_build_object('from',a.bed);
 elsif k='Handover' then
  new_nurse:=(info->>'nurse')::int;
  if a.nurse=new_nurse or not exists(select 1 from staff where site=h and id=new_nurse and dept=x.dept and job='Nurse') then return false;end if;
  update admission set nurse=new_nurse where site=h and id=n;
  info:=info||jsonb_build_object('from',a.nurse);
  insert into inbox(site,actor,subject,category,reference,due) select h,actor,'New nursing assignment','Handover',n::text,now() from membership where site=h and staff_id=new_nurse;
 elsif k='Administration' then
  if my_role()<>'nurse' or info->>'verified'<>'true' then return false;end if;
  select * into o from orders where site=h and encounter=a.encounter and id=(info->>'order')::int and kind='Prescription' and state='Dispensed' and reviewer is not null for update;
  if not found or not exists(select 1 from stock_move sm join stock s on s.site=sm.site and s.id=sm.item where sm.site=h and sm.order_id=o.id and s.expires>current_date and s.lot=info->>'lot') then return false;end if;
  insert into pack_event values(h,o.id,principal(),'Administered',info->>'detail',now());
  rid:='mar-'||h||'-'||o.id;
  insert into resource(site,id,patient,encounter,kind,body,author,source) values(h,rid,x.id,a.encounter,'MedicationAdministration',jsonb_build_object('resourceType','MedicationAdministration','id',rid,'status','completed','subject',jsonb_build_object('reference','Patient/'||h||'-'||x.id),'medicationCodeableConcept',jsonb_build_object('text',o.name),'request',jsonb_build_object('reference','MedicationRequest/rx-'||h||'-'||o.id),'effectiveDateTime',now(),'performer',jsonb_build_array(jsonb_build_object('actor',jsonb_build_object('display',principal()))),'note',jsonb_build_array(jsonb_build_object('text',info->>'detail'))),principal(),'Nursing');
 elsif k='Escalation' then
  insert into inbox(site,actor,subject,category,reference,due,priority) select h,actor,'Review inpatient escalation','Review',n::text,now(),'High' from membership where site=h and staff_id=a.doctor;
 elsif k not in ('Shift note','Fluid balance','Care activity','Discharge plan','Treatment note') then return false;end if;
 insert into bedside_event(site,admission,actor,kind,details) values(h,n,principal(),k,info);
 return true;
end $$;
create function pack_return(h text,n int,why text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare item_id int;
begin
 if not ops_context(h) or my_role()<>'pharmacy' then return false;end if;
 perform 1 from orders where site=h and id=n and state='Dispensed' for update;
 if not found then return false;end if;
 select item into item_id from stock_move where site=h and order_id=n;
 if not found then return false;end if;
 insert into pack_event values(h,n,principal(),'Returned',why,now());
 update stock set quantity=quantity+1 where site=h and id=item_id;
 update orders set state='Returned' where site=h and id=n;
 insert into inbox(site,actor,subject,category,reference,due) select h,actor,'Review returned order for credit','Billing',n::text,now() from membership m join account a on m.actor=a.id where m.site=h and a.role='billing';
 return true;
end $$;
create function patient_medications(h text,p int) returns table(id int,name text,instructions text,lot text,state text,encounter int,ordered timestamptz) language sql stable security definer set search_path=pg_catalog,public as $$
 select o.id,o.name,o.instructions,s.lot,coalesce(z.kind,o.state),e.id,o.ordered from orders o join encounter e on e.site=o.site and e.id=o.encounter left join stock_move m on m.site=h and m.order_id=o.id left join stock s on s.site=h and s.id=m.item left join pack_event z on z.site=h and z.order_id=o.id where ops_context(h) and e.site=h and e.patient=p and (h,p) in(select * from chart_scope()) and o.kind='Prescription' and (my_role()<>'patient' or o.instructions is not null) order by o.id desc
$$;
grant execute on function change_bed(text,int,text),bedside(text,int,text,jsonb),pack_return(text,int,text),patient_medications(text,int) to caregraph_app;
create function stock_lots(h text) returns table(id int,name text,lot text,quantity integer,threshold integer,expires date) language sql stable security definer set search_path=pg_catalog,public as $$
select s.id,s.name,s.lot,s.quantity,s.threshold,s.expires from stock s where s.site=h and ops_context(h) and my_role() in ('pharmacy','inventory','hospital','organization') and (my_role()<>'pharmacy' or s.name like 'Demo medication%') order by s.expires,s.id
$$;
grant execute on function stock_lots(text) to caregraph_app;
