create table identity_review(site text,id integer generated always as identity,patient int not null,candidate int not null,reason text not null,proposed text not null,reviewer text,state text default 'Pending' not null,decision text,created timestamptz default now(),primary key(site,id),foreign key(site,patient) references patient,foreign key(site,candidate) references patient,check(patient<>candidate));
create unique index review_in_progress on identity_review(site,least(patient,candidate),greatest(patient,candidate)) where state in ('Pending','Merged');
create table preferences(site text,actor text,reminders boolean default true,channel text default 'In app',primary key(site,actor),foreign key(actor,site) references membership(actor,site));
create table consent_event(site text,id bigint generated always as identity,patient int,purpose text not null,recipient text not null,granted boolean not null,actor text not null,at timestamptz default clock_timestamp(),primary key(site,id),foreign key(site,patient) references patient);
create index on consent_event(site,patient,purpose,recipient,id desc);
create table inbox(site text,id bigint generated always as identity,actor text not null,subject text not null,category text not null,reference text,priority text default 'Normal',due timestamptz,state text default 'Unread',created timestamptz default now(),primary key(site,id),foreign key(actor,site) references membership(actor,site));
create table note_template(site text,actor text,specialty text,prompts jsonb,primary key(site,actor,specialty),foreign key(actor,site) references membership(actor,site));
create table attachment(site text,id uuid,patient int not null,title text not null,body text not null,author text not null,created timestamptz default clock_timestamp(),primary key(site,id),foreign key(site,patient) references patient,check(octet_length(body)<=48000));
do $$declare t text;begin
 foreach t in array array['identity_review','preferences','consent_event','inbox','note_template','attachment'] loop
 execute format('alter table %I enable row level security',t);
 execute format('create policy scoped on %I using(site in(select unnest(active_sites())))',t);
 execute format('grant select,insert on %I to caregraph_app',t);
 end loop;
 foreach t in array array['preferences','note_template','inbox'] loop
 execute format('create policy personal on %I as restrictive using(actor=(select principal()))',t);
 end loop;
end $$;
grant update(state) on inbox to caregraph_app;
grant update(reminders,channel) on preferences to caregraph_app;
grant update(prompts) on note_template to caregraph_app;
grant update(state,reviewer,decision) on identity_review to caregraph_app;
create policy reviewers on identity_review as restrictive using ((select my_role())='reception' or ((site,patient) in (select * from chart_scope()) and (site,candidate) in (select * from chart_scope()) and (select my_role()) in ('doctor','specialist','surgeon')));
create policy consent_owner on consent_event as restrictive using ((site,patient) in (select * from chart_scope())) with check((site,patient) in (select * from chart_scope()) and actor=principal() and my_role()='patient');
create policy document_scope on attachment as restrictive using ((site,patient) in (select * from chart_scope())) with check ((site,patient) in (select * from chart_scope()) and author=principal() and my_role() in ('doctor','specialist','surgeon'));
create function notify_patient(h text,p int,sub text,cat text,ref text,d timestamptz) returns void language sql security definer set search_path=pg_catalog,public as $$
insert into inbox(site,actor,subject,category,reference,due) select h,m.actor,sub,cat,ref,d from membership m left join preferences x on x.site=h and x.actor=m.actor where m.site=h and m.patient_id=p and coalesce(x.reminders,true)
$$;
create function appointment_message() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.id>2000 then
 update inbox set state='Done' where site=new.site and category='Appointment' and reference=new.id::text;
 perform notify_patient(new.site,new.patient,'Visit '||lower(new.state),'Appointment',new.id::text,new.starts);
 end if;return new;
end $$;
create trigger booking_alert after insert or update of starts,state on appointment for each row execute function appointment_message();
create function record_message() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.author<>'seed' and (new.kind in ('DiagnosticReport','MedicationDispense') or new.body->>'docStatus' in ('final','amended')) then
 perform notify_patient(new.site,new.patient,'New record available','Record',new.id,now());end if;return new;
end $$;
create trigger record_alert after insert on resource for each row execute function record_message();
create function identity_valid(h text,p int,q int) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select ops_context(h) and exists(select 1 from patient a join patient b on a.site=b.site and a.dob=b.dob and a.doctor=b.doctor where a.id=p and b.id=q and a.site=h and p<>q and (a.phone=b.phone or lower(a.name)=lower(b.name)))
and not exists(select 1 from identity_review where site=h and state='Merged' and (patient in (p,q) or candidate in(p,q)))
and not exists(select 1 from membership where site=h and patient_id=q)
and not exists(select 1 from appointment where site=h and patient=q and state in ('Booked','Checked in'))
and not exists(select 1 from admission where site=h and patient=q and state<>'Discharged')
and not exists(select 1 from encounter where site=h and patient=q and ended is null)
$$;
grant execute on function identity_valid(text,int,int) to caregraph_app;
create function inactive_identity() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform pg_advisory_xact_lock(new.patient);
 if exists(select 1 from identity_review where site=new.site and candidate=new.patient and state='Merged') then raise unique_violation using message='Inactive identity';end if;
 return new;
end $$;
create trigger active_booking before insert on appointment for each row execute function inactive_identity();
create trigger active_admission before insert on admission for each row execute function inactive_identity();
create function consented(h text,p int,k text,dest text) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select coalesce((select granted from consent_event where site=h and patient=p and purpose=k and recipient=dest order by id desc limit 1),false)
$$;
create function caregiver_data(h text) returns table(patient int,person text,records jsonb) language sql stable security definer set search_path=pg_catalog,public as $$
select p.id,p.name,coalesce((select jsonb_agg(r.body order by r.recorded desc) from (select distinct on (id) body,recorded from resource where site=h and resource.patient=p.id and kind='Observation' and body->>'status'='final' order by id,revision desc) r),'[]')
from patient p where p.site=h and ops_context(h) and my_role()='patient' and consented(h,p.id,'Caregiver',principal())
$$;
create function caregiver_allowed(h text,dest text) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select ops_context(h) and exists(select 1 from membership m join account a on m.actor=a.id where m.site=h and m.actor=dest and a.enabled and a.role='patient' and m.actor<>principal())
$$;
grant execute on function caregiver_data(text),caregiver_allowed(text,text) to caregraph_app;
