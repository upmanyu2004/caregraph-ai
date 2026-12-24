grant insert on patient,appointment,encounter,resource to caregraph_app;
grant update(state,starts,arrived) on appointment to caregraph_app;
grant update(ended) on encounter to caregraph_app;
create policy register on patient as restrictive for insert with check ((select my_role())='reception');
create policy book on appointment as restrictive for insert with check ((select my_role()) in ('reception','doctor','surgeon','specialist'));
create policy checkin on appointment as restrictive for update using ((select my_role()) in ('reception','doctor','surgeon','specialist'));
create policy document on resource as restrictive for insert with check ((select my_role()) in ('doctor','surgeon','specialist') and author=(select principal()));
create policy start_visit on encounter as restrictive for insert with check ((select my_role()) in ('doctor','surgeon','specialist'));
create policy sign_visit on encounter as restrictive for update using ((select my_role()) in ('doctor','surgeon','specialist'));
create policy charge on invoice as restrictive for insert with check (exists(select 1 from encounter e where (e.site,e.id)=(invoice.site,invoice.encounter) and e.ended is not null) and (select my_role()) in ('doctor','surgeon','specialist'));
grant insert on invoice to caregraph_app;
create unique index no_simultaneous_open_visit on encounter(site,patient) where kind='OPD' and ended is null;
create table publication(
 id bigint generated always as identity primary key,site text not null references hospital,patient int not null,resource text not null,revision int not null,
 created timestamptz default now(),sent timestamptz,attempts int default 0,available timestamptz default now(),status text default 'Queued',
 unique(site,resource,revision),foreign key(site,resource,revision) references resource,foreign key(site,patient) references patient);
alter table publication enable row level security;
create policy publish_scope on publication using (site in (select unnest(active_sites())) and (site,patient) in (select * from chart_scope()));
grant insert on publication to caregraph_app;
create function queue_record() returns trigger language plpgsql as $$
begin
 if new.kind='Observation' or new.body->>'docStatus' in ('final','amended') then
 insert into publication(site,patient,resource,revision) values(new.site,new.patient,new.id,new.revision);end if;
 return new;
end $$;
create trigger enqueue after insert on resource for each row execute function queue_record();
create function clinical_context() returns table(staff_id int,patient_id int,site text) language sql stable security definer set search_path=pg_catalog,public as $$
 select m.staff_id,m.patient_id,m.site from membership m where m.actor=principal() and site=any(active_sites())
$$;
grant execute on function clinical_context() to caregraph_app;
create function timeline_orders(h text,p int) returns table(id int,name text,kind text,state text,ordered timestamptz) language sql stable security definer set search_path=pg_catalog,public as $$
 select o.id,o.name,o.kind,o.state,o.ordered from orders o join encounter e on e.site=o.site and e.id=o.encounter where e.site=h and e.patient=p and h=any(active_sites()) and (h,p) in (select * from chart_scope())
$$;
grant execute on function timeline_orders(text,int) to caregraph_app;
create function publish_batch(h text) returns table(job bigint,person jsonb,visit jsonb,payload jsonb) language sql security definer set search_path=pg_catalog,public as $$
 select q.id,to_jsonb(p),to_jsonb(e),r.body from publication q join resource r on (q.site,q.patient,q.resource,q.revision)=(r.site,r.patient,r.id,r.revision)
 join patient p on (p.site,p.id)=(q.site,q.patient) join encounter e on (e.site,e.id,e.patient)=(q.site,r.encounter,q.patient)
 where q.site=h and q.sent is null and q.available<=now() and q.attempts<5
 and not exists(select 1 from publication old where old.site=q.site and old.resource=q.resource and old.revision<q.revision and old.sent is null)
 order by q.id limit 1 for update of q skip locked
$$;
create function publish_result(h text,j bigint,ok boolean) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 update publication set sent=case when ok then now() end,status=case when ok then 'Sent' when attempts>=4 then 'Dead letter' else 'Retry' end,attempts=attempts+1,available=now()+interval '1 minute'*(attempts+1) where site=h and id=j and sent is null;
 if found then insert into audit(site,actor,action,target,decision) values(h,'worker','FHIR delivery',j::text,case when ok then 'Delivered' else 'Failed' end); end if;
end $$;
create function delivery_health() returns table(site text,status text,n bigint,last_sent timestamptz) language sql stable security definer set search_path=pg_catalog,public as $$
 select site,status,count(*),max(sent) from publication where site=any(active_sites()) and my_role() in ('engineer','organization','platform') group by site,status
$$;
grant execute on function delivery_health() to caregraph_app;
revoke execute on function publish_batch(text),publish_result(text,bigint,boolean) from public,caregraph_app;
create role caregraph_worker nologin;
grant execute on function publish_batch(text),publish_result(text,bigint,boolean) to caregraph_worker;
