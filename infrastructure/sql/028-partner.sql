create table partner_launch(site text,actor text,patient int,state text primary key,session_key text not null,verifier text not null,created timestamptz default now(),foreign key(actor,site) references membership(actor,site),foreign key(site,patient) references patient);
alter table partner_launch enable row level security;
create policy partner_session on partner_launch using(site=any(active_sites()) and actor=principal() and session_key=current_setting('cg.key',true) and (site,patient) in (select * from chart_scope()) and my_role() in ('doctor','specialist','surgeon'));
grant select,insert,delete on partner_launch to caregraph_app;
create function expire_launch() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 delete from partner_launch where created<now()-interval '5 minutes';
 return new;
end $$;
create trigger clean_launch before insert on partner_launch for each statement execute function expire_launch();
