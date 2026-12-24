create unique index single_checkin on appointment(site,patient) where state='Checked in';
create function appointment_integrity() returns trigger language plpgsql as $$
begin
 if not exists(select 1 from patient p where (p.site,p.id,p.doctor,p.dept)=(new.site,new.patient,new.doctor,new.dept)) then
 raise exception 'Care relationship mismatch' using errcode='23503';
 end if;
 if new.state='Booked' and (extract(epoch from new.starts)::numeric%1800<>0 or extract(hour from new.starts at time zone 'Asia/Kolkata') not between 8 and 17) then raise exception 'Invalid slot' using errcode='23514';end if;
 return new;
end $$;
create trigger validate_booking before insert or update on appointment for each row execute function appointment_integrity();
create function busy_slots(p int,d date) returns table(slot text) language sql stable security definer set search_path=pg_catalog,public as $$
select to_char(a.starts at time zone 'Asia/Kolkata','HH24:MI') from appointment a join patient x on (a.site,a.doctor)=(x.site,x.doctor)
where x.id=p and a.site=any(active_sites()) and (my_role()='reception' or (x.site,x.id) in (select * from chart_scope()))
and (a.starts at time zone 'Asia/Kolkata')::date=d and a.state<>'Cancelled'
$$;
grant execute on function busy_slots(int,date) to caregraph_app;
create function personal_timeline(p int) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with me as (select m.site,m.patient_id from membership m where m.actor=principal() and m.site=any(active_sites()) and m.patient_id=p and my_role()='patient')
select jsonb_build_object(
 'person',(select jsonb_build_object('name',x.name,'id',x.id,'dob',x.dob,'doctor',s.name) from patient x join staff s on (s.site,s.id)=(x.site,x.doctor) where x.id=p and x.site=m.site),
 'visits',coalesce((select jsonb_agg(jsonb_build_object('starts',a.starts,'state',a.state) order by a.starts desc) from appointment a where a.site=m.site and a.patient=p),'[]'),
 'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'date',i.issued,'amount',i.amount,'paid',coalesce((select sum(amount) from payment where site=i.site and invoice=i.id),0)) order by i.issued desc) from invoice i join encounter e on (e.site,e.id)=(i.site,i.encounter) where e.site=m.site and e.patient=p),'[]'),
 'records',coalesce((select jsonb_agg(src.body order by src.recorded desc) from (select distinct on (id) body,recorded from resource r where r.site=m.site and r.patient=p and (r.kind='Observation' or r.kind='DocumentReference' and r.body->>'docStatus' in ('final','amended')) order by id,revision desc) src),'[]')
) from me m $$;
grant execute on function personal_timeline(int) to caregraph_app;
alter policy book on appointment with check ((select my_role()) in ('reception','doctor','surgeon','specialist','patient'));
