create table draft_review(site text,id uuid,patient int,encounter int,author text not null,mode text,refs jsonb,created timestamptz default clock_timestamp(),accepted timestamptz,document text,primary key(site,id),foreign key(site,patient) references patient,foreign key(site,encounter,patient) references encounter(site,id,patient));
alter table draft_review enable row level security;
create policy review_scope on draft_review using (site in(select unnest(active_sites())) and author=principal() and my_role() in ('doctor','specialist','surgeon') and (site,patient) in(select * from chart_scope()));
grant select,insert on draft_review to caregraph_app;
grant update(accepted,document) on draft_review to caregraph_app;
