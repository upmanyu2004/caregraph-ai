insert into organization values('caregraph','CareGraph Health Network');
insert into hospital(id,org,name,city,specialty,tariff) values
 ('central','caregraph','CareGraph Central Hospital','Bengaluru','Multi-specialty',85000),
 ('heart','caregraph','CareGraph Heart Institute','Mumbai','Cardiology',125000),
 ('community','caregraph','CareGraph Community Hospital','Pune','Primary care',60000);
create temp table sites(site text,n int,offset_id int,beds int,occupied int) on commit drop;
insert into sites values ('central',20,0,120,92),('heart',15,400,90,74),('community',15,700,90,58);
insert into department select site,i,(case site when 'central' then array['General medicine','Cardiology','Surgery','Orthopedics','Pediatrics'] when 'heart' then array['Cardiology','Cardiac surgery','Electrophysiology','Rehabilitation','Vascular medicine'] else array['Family medicine','Pediatrics','General medicine','Women’s health','Geriatrics'] end)[i] from sites,generate_series(1,5) i;
insert into ward select site,i,(i-1)%5+1,case when i<=5 then 'Ward ' else 'ICU ' end||i,i>5 from sites,generate_series(1,6)i;
insert into room select site,i,1+(i-1)/(beds/30) from sites, lateral generate_series(1,beds/5)i;
create function pg_temp.person(i int) returns text language sql as $$
select (array['Anika','Ishaan','Dev','Meera','Saanvi','Priya','Aditya','Nisha','Arun','Aadhya','Siddharth','Rhea','Vihaan','Rohan','Shreya','Kunal','Kiara','Nikhil','Sara','Aman','Ravi','Sonia','Karan','Akash','Arjun','Kabir','Neha','Aarav','Navya','Mira','Ira','Mohit','Simran','Harini','Tanvi','Zara','Pooja','Abhay','Yash','Tanya'])[1+(i-1)%40]||' '||(array['Nair','Bose','Mehta','Patel','Kapoor','Malik','Iyer','Pillai','Sharma','Jain','Singh','Chopra','Khan','Das','Mishra','Rao','Reddy','Roy','Saxena','Shah','Joshi','Sinha','Menon','Gupta','Verma','Gill','Bhat','Kaur','Joseph','Sethi'])[1+((i-1)/40+(i-1)*7)%30]$$;
insert into staff select site,i,(i-1)%5+1,case when site='central' and i<=3 then (array['Dr. Aditi Rao','Dr. Rohan Mehta','Dr. Kavya Bose'])[i] when site='central' and i=21 then 'Mira Sen' else case when i<=n then 'Dr. ' else '' end||pg_temp.person(i+offset_id+107) end,case when i<=n then 'Doctor' else 'Nurse' end,(array['Morning','Evening','Night'])[1+i%3] from sites,lateral generate_series(1,n*3)i;
insert into patient select site,offset_id+i,(i-1)%5+1,(i-1)%n+1,pg_temp.person(offset_id+i),date '2007-01-01'-((i+offset_id)*177%20000),(array['female','male','other','unknown'])[1+case when i%49=0 then 3 when i%89=0 then 2 else (i-1)%2 end],'00000'||lpad((offset_id+i)::text,5,'0'),null,anchor-180-i%720 from sites,seed_info,lateral generate_series(1,n*20)i;
create temp table events on commit drop as
with e as (select p.site,p.id patient,dept,doctor,(p.id-1)*5+r id,r,p.id-offset_id loc,n,occupied,anchor,
 case when r=5 and p.id-offset_id<=occupied then 'IPD' when (p.id*11+r*3)%13=0 then 'ED' when (p.id*17+r*23)%7=0 then 'IPD' else 'OPD' end kind
 from patient p join sites using(site),seed_info,generate_series(1,5) r)
select *,anchor-(case r when 1 then 100+patient*19%35 when 2 then 66+patient*11%27 when 3 then 36+patient*17%24 when 4 then 15+patient*13%19 when 5 then case when loc<=occupied then 1+patient*37%6 else 1+((patient*73+patient*patient*13+patient/7)%137)%14 end end)+time '08:00'+((loc-1)/n)*interval '30 min' slot from e;
insert into appointment select site,patient,patient,dept,doctor,slot,'Completed',slot from events where r=2;
insert into appointment select site,1000+patient,patient,dept,doctor,anchor+(loc-1)/n/8 + time '09:00'+(((loc-1)/n)%8)*interval '30 min',case when loc<=n then 'Checked in' when patient%23=0 then 'Cancelled' else 'Booked' end,case when loc<=n then anchor+time '09:00' end from events where r=5;
insert into encounter select site,id,patient,dept,doctor,kind,slot+(id*13%28)*interval '1 minute',case when r=5 and loc<=occupied then null when kind='IPD' then slot+interval '20 hours' else slot+interval '40 minutes' end,case when r=2 then patient end,id*13%28 from events;
insert into bed select site,i,1+(i-1)/5,case when pos<=occupied then 'Occupied' when i%11=0 then 'Maintenance' when i%7=0 then 'Cleaning' when i%5=0 then 'Reserved' else 'Available' end,case when pos<=occupied then 5*(offset_id+pos) end from sites,lateral generate_series(1,beds)i,lateral (select (i*7)%beds+1 pos) q;
insert into resource select e.site,'obs-'||e.id||'-'||k,1,e.patient,e.id,'Observation',
jsonb_build_object('resourceType','Observation','id','obs-'||e.id||'-'||k,'status','final','subject',jsonb_build_object('reference','Patient/'||site||'-'||patient),'encounter',jsonb_build_object('reference','Encounter/'||site||'-'||id),'effectiveDateTime',started,'code',jsonb_build_object('coding',jsonb_build_array(jsonb_build_object('system','http://loinc.org','code',case k when 1 then '8867-4' else '29463-7' end)),'text',case k when 1 then 'Heart rate' else 'Weight' end),'valueQuantity',jsonb_build_object('value',case k when 1 then 63+id*7%31 else 52+patient%35+id%4 end,'system','http://unitsofmeasure.org','code',case k when 1 then '/min' else 'kg' end,'unit',case k when 1 then 'bpm' else 'kg' end)),
'seed','CareGraph',started from encounter e,generate_series(1,2) k;
insert into admission(site,patient,doctor,nurse,encounter,bed,state,requested)
 select e.site,e.patient,e.doctor,(select min(s.id) from staff s where s.site=e.site and s.dept=e.dept and job='Nurse'),e.id,b.id,'Admitted',e.started
 from encounter e join bed b on b.site=e.site and b.encounter=e.id where e.kind='IPD' and e.ended is null;
insert into orders select site,patient,id,case when patient%2=0 then 'Laboratory' else 'Prescription' end,case when patient%2=0 then 'Blood glucose' else 'Demo medication A' end,case when patient%3=0 then 'Ordered' when patient%2=0 then 'Published' else 'Dispensed' end,started,case when patient%3<>0 then started+(30+patient%130)*interval '1 minute' end from encounter where id%5=0;
insert into invoice select site,e.id,e.id,tariff*(case kind when 'IPD' then 12 when 'ED' then 3 else 1 end)+id%19*5000,e.started from encounter e join (select id site,tariff from hospital)h using(site);
insert into payment(site,invoice,amount,paid) select site,id,case when id%6=0 then amount/2 else amount end,issued+interval '25 minutes' from invoice where id%11<>0;
insert into claim select site,id/25,id,(array['Submitted','Approved','Settled','Rejected'])[1+(id/25)%4] from invoice where id%25=0;
insert into stock select site,i,(array['Gauze','Gloves','Syringe','Cannula','Demo medication A'])[1+(i-1)%5],'LOT-'||i,(i*37+offset_id)%180,18,anchor+(i*17%365) from sites,seed_info,generate_series(1,100)i;
update stock set name='Demo medication B' where id=99;
insert into referral select site,id/10,id,case site when 'heart' then 'central' else 'heart' end,'Requested',false from patient where id%10=0;

insert into training_interaction values('Demo medication A','Demo medication B') on conflict do nothing;
