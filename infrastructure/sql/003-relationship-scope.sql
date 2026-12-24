create function chart_scope() returns table(h text,p int) language sql stable security definer set search_path=pg_catalog,public as $$
 with actor as materialized (select principal() id,my_role() role)
 select x.site,x.id from actor a join membership m on m.actor=a.id join staff s on s.site=m.site and s.id=m.staff_id join patient x on x.site=m.site and s.dept=x.dept
 where (a.role in ('doctor','specialist','surgeon') and x.doctor=s.id) or (a.role='nurse' and s.job='Nurse')
 union all select site,patient_id from actor a join membership m on m.actor=a.id where a.role='patient'
$$;
grant execute on function chart_scope() to caregraph_app;
alter policy clinical on resource using((site,patient) in (select * from chart_scope()));
alter policy demographic on patient using((select my_role())='reception' or (site,id) in (select * from chart_scope()));
alter policy appointments on appointment using((select my_role())='reception' or (site,patient) in (select * from chart_scope()));
alter policy visits on encounter using((site,patient) in (select * from chart_scope()));
do $$declare t text;
begin
 foreach t in array array['department','ward','room','staff','audit','patient','appointment','encounter','bed','resource','orders','stock','invoice','payment','claim','referral'] loop
 execute format('alter policy allowed on %I using(site in (select unnest(active_sites())))',t);
 end loop;
end $$;
alter policy audit_read on audit using((select my_role()) in ('organization','platform','hospital','auditor'));
