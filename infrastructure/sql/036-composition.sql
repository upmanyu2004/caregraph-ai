create table mapped_composition(
 site text,resource text,revision int,body jsonb not null,author text not null,created timestamptz default now(),
 primary key(site,resource,revision),foreign key(site,resource,revision) references resource(site,id,revision)
);
alter table mapped_composition enable row level security;
create policy composition_scope on mapped_composition using (
 site=any(active_sites()) and my_role() in ('doctor','surgeon','specialist') and
 exists (select from resource r where r.site=mapped_composition.site and r.id=mapped_composition.resource and r.revision=mapped_composition.revision and r.kind='Observation' and (r.site,r.patient) in (select * from chart_scope()))
) with check (
 author=principal() and site=any(active_sites()) and my_role() in ('doctor','surgeon','specialist') and
 exists (select from resource r where r.site=mapped_composition.site and r.id=mapped_composition.resource and r.revision=mapped_composition.revision and r.kind='Observation' and (r.site,r.patient) in (select * from chart_scope()))
);
grant select,insert on mapped_composition to caregraph_app;
