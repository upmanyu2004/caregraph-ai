create function book_finish(h text,n int) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare x booking%rowtype;typ text;ref text;r jsonb;
begin
 if not ops_context(h) then return false;end if;
 select * into x from booking where site=h and id=n and state='Documented' for update;
 if not found then return false;end if;
 if x.kind='Surgery' then
 if my_role()<>'surgeon' or not exists(select 1 from membership where actor=principal() and site=h and staff_id=x.doctor) then return false;end if;
 typ:='Procedure';ref:='procedure-'||h||'-'||n;
 r:=jsonb_build_object('status','completed','performedPeriod',jsonb_build_object('start',x.starts,'end',x.ends),'note',jsonb_build_array(jsonb_build_object('text',x.docs->>'report')));
 elsif x.kind='Imaging' and my_role()='radiology' then
 typ:='DiagnosticReport';ref:='imaging-'||h||'-'||n;
 r:=jsonb_build_object('status','final','issued',now(),'conclusion',x.docs->>'report','identifier',jsonb_build_array(jsonb_build_object('system','urn:dicom:uid','value',x.docs->>'uid')));
 else return false;end if;
 r:=r||jsonb_build_object('resourceType',typ,'id',ref,'subject',jsonb_build_object('reference','Patient/'||h||'-'||x.patient),'encounter',jsonb_build_object('reference','Encounter/'||h||'-'||x.encounter),'code',jsonb_build_object('text',x.service));
 insert into resource(site,id,patient,encounter,kind,body,author,source) values(h,ref,x.patient,x.encounter,typ,r,principal(),x.kind);
 insert into invoice(site,encounter,description,amount) values(h,x.encounter,x.kind,case x.kind when 'Imaging' then 100000 else 900000 end);
 update booking set state='Final' where site=h and id=n;return true;
end $$;
create function emergency_intake(h text,p int,arrival text,category text,note text) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare e int;n int;x patient%rowtype;
begin
 if not ops_context(h) or my_role()<>'emergency' then return null;end if;
 select * into x from patient where site=h and id=p for update;
 if not found or exists(select 1 from identity_review where site=h and candidate=p and state='Merged') then return null;end if;
 insert into encounter(site,patient,dept,doctor,kind,started) values(h,p,x.dept,x.doctor,'ED',now()) returning id into e;
 insert into emergency_case(site,patient,encounter,arrival,triage,assessor,state,note) values(h,p,e,arrival,category,principal(),'Waiting',note) returning id into n;
 insert into inbox(site,actor,subject,priority,category,reference,due) select h,actor,'Emergency department coordination requested','High','ED',n::text,now() from membership where site=h and staff_id=x.doctor;
 return n;
end $$;
create function emergency_step(h text,n int,k text,b int,details text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare x emergency_case%rowtype;doc int;ref text;req int;
begin
 if not ops_context(h) or my_role()<>'emergency' then return false;end if;
 select * into x from emergency_case where site=h and id=n and state in ('Waiting','In care') for update;
 if not found then return false;end if;
 select doctor into doc from encounter where site=h and id=x.encounter;
 if k='Bed' and x.bed is null then
 update bed set state='Occupied',encounter=x.encounter where site=h and id=b and state='Available';
 if not found then return false;end if;
 update emergency_case set state='In care',bed=b where site=h and id=n;
 update encounter set wait_min=greatest(0,floor(extract(epoch from now()-started)/60))::int where site=h and id=x.encounter;
 elsif k='Rapid lab' then
 insert into orders(site,encounter,kind,name,state,ordered,instructions) values(h,x.encounter,'Laboratory','Blood glucose','Ordered',now(),details) returning id into req;
 insert into inbox(site,actor,subject,priority,category,reference,due) select h,m.actor,'ED specimen requested','High','Laboratory',req::text,now() from membership m join account a on a.id=m.actor where m.site=h and a.role='laboratory';
 elsif k in ('Admit','Transfer','Close') then
 if k='Admit' then insert into admission(site,patient,doctor,state) values(h,x.patient,doc,'Requested');end if;
 if x.bed is not null then update bed set state='Cleaning',encounter=null where site=h and id=x.bed and encounter=x.encounter;end if;
 update emergency_case set state=k where site=h and id=n;
 update encounter set ended=now() where site=h and id=x.encounter;
 ref:='ed-'||h||'-'||n;
 insert into resource(site,id,patient,encounter,kind,body,author,source) values(h,ref,x.patient,x.encounter,'CarePlan',jsonb_build_object('resourceType','CarePlan','id',ref,'status','completed','intent','plan','subject',jsonb_build_object('reference','Patient/'||h||'-'||x.patient),'description',x.note||' / '||details),principal(),'Emergency');
 insert into invoice(site,encounter,amount,description) select h,x.encounter,tariff*3,'Emergency' from hospital where id=h;
 elsif k<>'Note' then return false;end if;
 update emergency_case set note=note||' / '||k||' · '||details where site=h and id=n;
 return true;
end $$;
drop index single_emergency;
create unique index single_emergency on emergency_case(site,patient) where state in ('Waiting','In care');
grant execute on function book_finish(text,int),emergency_intake(text,int,text,text,text),emergency_step(text,int,text,int,text) to caregraph_app;
create function employee_panel(h text) returns table(id int,name text,dept int,job text,shift text,credential text,expires date,salary bigint,workload bigint) language sql stable security definer set search_path=pg_catalog,public as $$
select s.id,s.name,s.dept,s.job,s.shift,c.credential,c.expires,c.salary,(select count(*) from encounter e where e.site=h and e.doctor=s.id)+(select count(*) from admission a where a.site=h and a.nurse=s.id and a.state='Admitted')
from staff s left join contract c on c.site=s.site and c.staff=s.id where ops_context(h) and my_role() in ('hr','hospital') and s.site=h order by s.id desc
$$;
grant execute on function employee_panel(text) to caregraph_app;
