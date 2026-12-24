-- Emergency access does not alter normal chart, copilot, export or signing permissions.
create table access_ticket(
 site text, id int generated always as identity, patient int not null,
 actor text not null, session_hash text not null, reason text not null check(length(trim(reason)) between 16 and 300),
 opened timestamptz not null default now(), expires timestamptz not null default now()+interval '10 minutes',
 reviewer text, resolution text check(resolution in ('Reviewed','Escalated')), reviewed timestamptz, detail text,
 primary key(site,id), foreign key(site,patient) references patient, foreign key(actor,site) references membership(actor,site),
 check(actor<>reviewer),check(expires<=opened+interval '10 minutes')
);
alter table access_ticket enable row level security;
create policy ticket_list on access_ticket for select using (site=any(active_sites()) and
 (my_role()='auditor' or (actor=principal() and session_hash=current_setting('cg.key',true))));
grant select(site,id,patient,actor,reason,opened,expires,reviewer,resolution,reviewed,detail) on access_ticket to caregraph_app;
grant update(reviewer,resolution,reviewed,detail) on access_ticket to caregraph_app;
create policy review_ticket on access_ticket for update using(site=any(active_sites()) and my_role()='auditor' and reviewer is null)
 with check(reviewer=principal() and resolution is not null and reviewed is not null and length(trim(detail)) between 8 and 300);
create function emergency_open(h text,p int,why text) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare n int;
begin
 if not(h=any(active_sites())) or my_role() not in ('doctor','surgeon','specialist')
 or not exists(select 1 from membership where actor=principal() and site=h and staff_id is not null)
 or not exists(select 1 from patient where site=h and id=p)
 or exists(select 1 from identity_review where site=h and candidate=p and state='Merged')
 or (h,p) in (select * from chart_scope()) then return null;end if;
 perform pg_advisory_xact_lock(hashtext(h||principal()),p);
 if exists(select 1 from access_ticket where site=h and actor=principal() and patient=p and expires>now() and reviewer is null) then return null;end if;
 insert into access_ticket(site,patient,actor,session_hash,reason) values(h,p,principal(),current_setting('cg.key'),why) returning id into n;
 insert into inbox(site,actor,subject,category,reference,priority,due)
 select h,m.actor,'Emergency access awaiting review','Review',n::text,'High',now() from membership m join account a on a.id=m.actor where m.site=h and a.role='auditor' and a.enabled;
 return n;
end $$;
create function emergency_summary(h text,t int) returns jsonb language sql security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('patient',p.id,'name',p.name,'expires',a.expires,'remaining',extract(epoch from a.expires-clock_timestamp()),'records',
 (select coalesce(jsonb_agg(v),'[]'::jsonb) from (
 select kind,id,revision,recorded,body->'code'->>'text' as label,body->'valueQuantity' as measurement
 from (select distinct on(id) * from resource where site=h and patient=p.id and kind in ('Observation','AllergyIntolerance','Condition') order by id,revision desc) r
 where kind!='Observation' or body->>'status' in ('final','amended','corrected')
 order by recorded desc limit 30) v))
 from access_ticket a join patient p on p.site=a.site and p.id=a.patient
 where a.site=h and a.id=t and h=any(active_sites()) and a.actor=principal() and a.session_hash=current_setting('cg.key',true)
 and my_role() in ('doctor','surgeon','specialist') and a.expires>clock_timestamp() and reviewer is null
$$;
grant execute on function emergency_open(text,int,text),emergency_summary(text,int) to caregraph_app;
create index on access_ticket(site,actor,patient);
create index on audit(site,at desc);
