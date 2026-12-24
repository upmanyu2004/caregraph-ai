create sequence referral_id start 101;
alter table referral alter column id set default nextval('referral_id');
alter table referral add column consent_id bigint,add column clinician int,add column specialist int,add column local_patient int,add column reason text,add column summary text,add column shared jsonb default '[]',add column appointment int,add column feedback text,add column sent timestamptz,add column completed timestamptz;
alter table referral add foreign key(site,consent_id) references consent_event, add foreign key(site,clinician) references staff,add foreign key(destination,specialist) references staff,add foreign key(destination,local_patient) references patient,add foreign key(destination,appointment) references appointment;
create unique index only_one_outbound on referral(site,patient,destination) where state in ('Offered','Accepted','Scheduled');
create function referral_valid(r referral) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select r.consent and r.consent_id is not null and r.consent_id=(select id from consent_event where site=r.site and patient=r.patient and purpose='Referral' and recipient=r.destination and granted order by id desc limit 1) and consented(r.site,r.patient,'Referral',r.destination)
$$;
create function revoke_exchange() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.purpose='Referral' and not new.granted then
 update referral set consent=false,state=case when state='Completed' then state else 'Withdrawn' end where site=new.site and patient=new.patient and destination=new.recipient and consent;
 insert into audit(site,actor,action,target,decision) values(new.recipient,principal(),'Referral access withdrawn',new.id::text,'Allowed');
 end if;return new;
end $$;
create trigger revoke_on_decision after insert on consent_event for each row execute function revoke_exchange();
create function refer(h text,p int,d text,why text,history text,selected text[],files uuid[]) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare cid bigint;m int;n int;snapshot jsonb;
begin
 if not ops_context(h) or my_role() not in ('doctor','specialist','surgeon') or d=h then return null;end if;
 perform pg_advisory_xact_lock(p);
 select staff_id into m from membership where actor=principal() and site=h;
 if not exists(select 1 from patient where site=h and id=p and doctor=m) or not exists(select 1 from hospital a join hospital b on a.org=b.org where a.id=h and b.id=d) then return null;end if;
 select id into cid from consent_event where site=h and patient=p and purpose='Referral' and recipient=d and granted order by id desc limit 1;
 if cid is null or not consented(h,p,'Referral',d) then return null;end if;
 select coalesce(jsonb_agg(z.item),'[]') into snapshot from (
 select distinct on(id) jsonb_build_object('source',site,'revision',revision,'id',id,'record',body) item from resource where site=h and patient=p and id=any(selected) and coalesce(body->>'docStatus','')<>'preliminary' order by id,revision desc) z;
 snapshot:=snapshot||coalesce((select jsonb_agg(jsonb_build_object('source',site,'id',id,'title',title,'body',body)) from attachment where site=h and patient=p and id=any(files)),'[]');
 if jsonb_array_length(snapshot)<>cardinality(selected)+cardinality(files) then return null;end if;
 insert into referral(site,patient,destination,state,consent,consent_id,clinician,reason,summary,shared,sent) values(h,p,d,'Offered',true,cid,m,why,history,snapshot,now()) returning id into n;
 insert into audit(site,actor,action,target,decision) values(d,principal(),'Authorized referral offered',n::text,'Allowed');
 insert into inbox(site,actor,subject,category,reference,due) select d,mbr.actor,'Specialist referral awaiting acceptance','Referral',n::text,now()+interval '1 day' from membership mbr join account a on a.id=mbr.actor where mbr.site=d and a.role='specialist';
 return n;
end $$;
create function referral_feed(h text) returns setof jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare m membership%rowtype;r referral%rowtype;p patient%rowtype;
begin
 if not ops_context(h) then return;end if;
 select * into m from membership where actor=principal() and site=h;
 for r in select * from referral x where x.sent is not null and ((x.site=h and (x.clinician=m.staff_id or x.patient=m.patient_id)) or (x.destination=h and my_role()='specialist' and (x.specialist is null or x.specialist=m.staff_id) and referral_valid(x))) order by x.id desc loop
 select * into p from patient where site=r.site and id=r.patient;
 if h=r.destination then insert into audit(site,actor,action,target,decision) values(r.site,principal(),'Cross-site referral read',r.id::text,'Allowed');end if;
 return next (to_jsonb(r)-'shared')||jsonb_build_object('name',p.name,'birthDate',p.dob,'gender',p.gender,'specialistName',(select name from staff where site=r.destination and id=r.specialist),'shared',case when r.consent then r.shared else '[]'::jsonb end,'visit',(select jsonb_build_object('starts',a.starts,'status',a.state) from appointment a where a.site=r.destination and a.id=r.appointment));
 end loop;
end $$;
create function referral_step(h text,n int,op text,when_at timestamptz,reply text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare m staff%rowtype;r referral%rowtype;p patient%rowtype;pid int;aid int;num int;
begin
 if not ops_context(h) or my_role()<>'specialist' then return false;end if;
 select s.* into m from staff s join membership g on g.staff_id=s.id and g.site=s.site where g.actor=principal() and s.site=h;
 select * into r from referral where destination=h and id=n and sent is not null;
 if not found then return false;end if;
 perform pg_advisory_xact_lock(r.patient);
 select * into r from referral where destination=h and id=n and sent is not null for update;
 if not referral_valid(r) or (r.specialist is not null and r.specialist<>m.id) then return false;end if;
 if op='Accept' and r.state='Offered' then
 select * into p from patient where site=r.site and id=r.patient;
 perform pg_advisory_xact_lock(hashtext(h||lower(p.name)||p.dob::text));
 select count(*),min(id) into num,pid from patient where site=h and lower(name)=lower(p.name) and dob=p.dob;
 if num>1 or num=1 and not exists(select 1 from patient where site=h and id=pid and doctor=m.id and phone=p.phone and gender=p.gender) then return false;end if;
 if num=0 then insert into patient(site,dept,doctor,name,dob,gender,phone) values(h,m.dept,m.id,p.name,p.dob,p.gender,p.phone) returning id into pid;end if;
 update referral set specialist=m.id,local_patient=pid,state='Accepted' where site=r.site and id=n;
 elsif op='Reject' and r.state='Offered' and length(reply)>2 then update referral set state='Rejected',feedback=reply,specialist=m.id,consent=false where site=r.site and id=n;
 elsif op='Schedule' and r.state='Accepted' and when_at>now() then
 insert into appointment(site,patient,dept,doctor,starts,state) values(h,r.local_patient,m.dept,m.id,when_at,'Booked') returning id into aid;
 update referral set state='Scheduled',appointment=aid where site=r.site and id=n;
 elsif op='Complete' and r.state='Scheduled' and length(reply)>2 and exists(select 1 from encounter e where e.site=h and e.appointment=r.appointment and e.patient=r.local_patient and e.ended is not null) then
 update referral set state='Completed',feedback=reply,completed=now() where site=r.site and id=n;
 insert into inbox(site,actor,subject,category,reference,due) select r.site,actor,'Specialist feedback ready','Follow-up',n::text,now()+interval '2 days' from membership where site=r.site and staff_id=r.clinician;
 else return false;end if;
 insert into audit(site,actor,action,target,decision) values(r.site,principal(),'Referral '||op,n::text,'Allowed');
 return true;
end $$;
grant execute on function refer(text,int,text,text,text,text[],uuid[]),referral_feed(text),referral_step(text,int,text,timestamptz,text) to caregraph_app;
