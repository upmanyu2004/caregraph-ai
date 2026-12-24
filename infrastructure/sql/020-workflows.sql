create table rule_version(site text,rule text,version int,graph jsonb,author text,reviewer text,state text,created timestamptz default now(),primary key(site,rule,version),foreign key(site) references hospital);
create unique index active_rule on rule_version(site,rule) where state='Active';
create table rule_run(site text,id bigint generated always as identity,rule text,version int,actor text,mode text,executed timestamptz default clock_timestamp(),results jsonb,primary key(site,id),foreign key(site,rule,version) references rule_version);
create table review_item(site text,id bigint generated always as identity,run bigint,reviewer text,ref text,explanation text,decision text,at timestamptz,primary key(site,id),foreign key(site,run) references rule_run);
create unique index single_review on review_item(site,ref) where decision is null;
do $$declare t text;begin
 foreach t in array array['rule_version','rule_run','review_item'] loop
 execute format('alter table %I enable row level security',t);
 execute format('create policy intelligence on %I using(site in(select unnest(active_sites())) and my_role() in (''engineer'',''director''))',t);
 execute format('grant select,insert on %I to caregraph_app',t);
 end loop;
end $$;
grant update(state,reviewer) on rule_version to caregraph_app;
grant update(decision,at) on review_item to caregraph_app;
create function workflow_inputs(h text,k text) returns table(ref text,state text,stamp timestamptz,missing boolean) language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not ops_context(h) or my_role() not in ('engineer','director') then return;end if;
 if k='Missed follow-up' then return query select 'Appointment/'||a.id,a.state,a.starts,a.starts is null from appointment a where a.site=h and a.state='Booked' and a.starts<now() order by a.starts limit 100;
 elsif k='Lab verification' then return query select 'ServiceRequest/'||o.id,o.state,o.ordered,o.result is null from orders o where o.site=h and o.kind='Laboratory' and o.state='Pending Verification' limit 100;
 elsif k='Medication conflict' then return query select 'MedicationRequest/'||o.id,o.state,o.ordered,o.instructions is null from orders o where o.site=h and o.kind='Prescription' and (o.instructions is null or exists(select 1 from orders b where b.site=h and b.encounter=o.encounter and b.name=o.name and b.id<>o.id and b.instructions is distinct from o.instructions)) limit 100;
 elsif k='Referral follow-up' then return query select 'Referral/'||r.id,r.state,r.sent,r.sent is null from referral r where r.site=h and r.state in ('Scheduled','Offered','Accepted') limit 100;
 elsif k='Discharge documentation' then return query select 'Encounter/'||e.id,'Discharged'::text,e.ended,true from encounter e where e.site=h and e.kind='IPD' and e.ended is not null and not exists(select 1 from resource r where r.site=h and r.encounter=e.id and r.body->'type'->>'text'='Discharge summary') limit 100;
 elsif k='Administrative review' then return query select 'Adjustment/'||a.id,a.state,a.created,false from adjustment a where a.site=h and a.state='Pending' limit 100;
 elsif k='Imported observation' then return query select 'Observation/'||r.id,'Imported'::text,r.recorded,false from resource r where r.site=h and r.id like 'in-%' order by r.recorded desc limit 100;
 end if;
end $$;
create function task_notice(h text,n bigint) returns void language sql security definer set search_path=pg_catalog,public as $$
insert into inbox(site,actor,subject,category,reference,due) select h,m.actor,'Workflow review ready','Review',n::text,now()+interval '24 hours' from membership m join account a on a.id=m.actor where m.site=h and a.role='director' and ops_context(h) and my_role() in ('engineer','director')
$$;
grant execute on function workflow_inputs(text,text),task_notice(text,bigint) to caregraph_app;
