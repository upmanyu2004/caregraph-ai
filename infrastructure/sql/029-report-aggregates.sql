-- Aggregate scoped records once per department. Preserve empty units and both reporting periods.
create or replace function network_report(d1 date,d2 date,unit text) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with centers as materialized (select h.* from hospital h where h.id=any(active_sites()) and my_role() in ('platform','organization','hospital','director')),
units as materialized (select d.* from department d join centers h on h.id=d.site where unit='' or d.name=unit),
visits as materialized (
 select e.*,e.started::date as day, e.started::date>=d1 cur from encounter e join units u on (u.site,u.id)=(e.site,e.dept) where e.started::date between d1-(d2-d1+1) and d2),
cash as materialized (
 select p.*,e.dept,p.paid::date as day,p.paid::date>=d1 cur from payment p join invoice i on (i.site,i.id)=(p.site,p.invoice) join encounter e on (e.site,e.id)=(i.site,i.encounter) join units u on (u.site,u.id)=(e.site,e.dept) where p.paid::date between d1-(d2-d1+1) and d2),
capacity as materialized (
 select b.site,b.state,w.icu,w.dept from bed b join room r on (r.site,r.id)=(b.site,b.room) join ward w on (w.site,w.id)=(r.site,r.ward) join units u on (u.site,u.id)=(w.site,w.dept)),
people as materialized (select s.* from staff s join units u on (u.site,u.id)=(s.site,s.dept)),
bills as materialized (select i.* from invoice i join encounter e on (e.site,e.id)=(i.site,i.encounter) join units u on (u.site,u.id)=(e.site,e.dept) where i.issued::date between d1 and d2),
activity as (select day,count(*) visits,count(*) filter(where kind='OPD') opd,count(*) filter(where kind='ED') emergency,count(*) filter(where kind='IPD') ipd,count(distinct (site,patient)) patients from visits where cur group by day),
trend as (select d1+n as day,coalesce(v.visits,0) visits,coalesce(opd,0) opd,coalesce(emergency,0) emergency,coalesce(ipd,0) ipd,coalesce(v.patients,0) patients,coalesce(c.revenue,0) revenue,coalesce(f.discharges,0) discharges from generate_series(0,d2-d1)n left join activity v on v.day=d1+n left join (select day,sum(amount) revenue from cash where cur group by day)c on c.day=d1+n left join (select ended::date as day,count(*) discharges from encounter e join units u on (u.site,u.id)=(e.site,e.dept) where ended::date between d1 and d2 and kind='IPD' group by ended::date) f on f.day=d1+n order by 1),
sales_by_unit as (
 select site,dept,sum(amount) filter (where cur) revenue,sum(amount) filter (where not cur) previous_revenue
 from cash group by site,dept
),
visits_by_unit as (
 select site,dept,count(*) filter (where cur) visits,count(*) filter (where not cur) previous_visits,
 count(distinct patient) filter (where cur) patients,count(distinct patient) filter (where not cur) previous_patients
 from visits group by site,dept
),
staff_by_unit as (
 select site,dept,count(*) staff,count(*) filter (where job='Doctor') doctors
 from people group by site,dept
),
capacity_by_unit as (
 select site,dept,count(*) beds,count(*) filter (where state='Occupied') occupied
 from capacity group by site,dept
),
summary as (
 select h.id,h.name,h.city,h.specialty,u.name department,u.id dept,
 coalesce(v.visits,0) visits,coalesce(v.previous_visits,0) previous_visits,
 coalesce(v.patients,0) patients,coalesce(v.previous_patients,0) previous_patients,
 coalesce(s.staff,0) staff,coalesce(s.doctors,0) doctors,
 coalesce(b.beds,0) beds,coalesce(b.occupied,0) occupied,
 coalesce(c.revenue,0) revenue,coalesce(c.previous_revenue,0) previous_revenue
 from centers h join units u on u.site=h.id
 left join visits_by_unit v on (v.site,v.dept)=(u.site,u.id)
 left join staff_by_unit s on (s.site,s.dept)=(u.site,u.id)
 left join capacity_by_unit b on (b.site,b.dept)=(u.site,u.id)
 left join sales_by_unit c on (c.site,c.dept)=(u.site,u.id)
 order by h.id,u.id
)
select jsonb_build_object(
 'units',coalesce((select jsonb_agg(summary order by id,dept) from summary),'[]'),
 'trend',(select jsonb_agg(trend order by day) from trend),
 'capacity',coalesce((select jsonb_object_agg(state,n) from (select state,count(*) n from capacity group by state)x),'{}'),
 'icu',(select count(*) from capacity where icu),'icuUsed',(select count(*) from capacity where icu and state='Occupied'),
 'wait',(select round(avg(wait_min),1) from visits where cur),
 'stay',(select round(avg(extract(epoch from ended-started)/86400),2) from visits where cur and kind='IPD' and ended is not null),
 'turnaround',(select round(avg(extract(epoch from completed-ordered)/60),1) from orders o join visits v on (v.site,v.id)=(o.site,o.encounter) where cur and o.kind='Laboratory' and completed is not null),
 'alerts',case when unit='' then (select count(*) from stock s join centers h on s.site=h.id where quantity<=threshold) end,
 'outstanding',(select coalesce(sum(amount),0) from bills)-(select coalesce(sum(p.amount),0) from payment p join bills b on (p.site,p.invoice)=(b.site,b.id)),
 'claims',coalesce((select jsonb_object_agg(state,n) from (select state,count(*) n from claim c join bills b on (c.site,c.invoice)=(b.site,b.id) group by state)x),'{}'),
 'audit',(select count(*) from audit a join centers h on a.site=h.id where a.at::date between d1 and d2)
)
$$;
grant execute on function network_report(date,date,text) to caregraph_app;
