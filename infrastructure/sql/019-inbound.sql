create table feed_message(site text,id bigint generated always as identity,source text,envelope text,fingerprint text,raw text,attempts int default 0,status text default 'Queued',error text,patient int,resource_ids text[],identity_hint jsonb,created timestamptz default now(),updated timestamptz default now(),primary key(site,id),unique(site,source,envelope),foreign key(site,patient) references patient);
create table code_map(site text,alias text,metric text,actor text,primary key(site,alias),foreign key(site) references hospital);
create table connector(site text,source text,enabled boolean,primary key(site,source),foreign key(site) references hospital);
create table smart_session(site text,code text primary key,user_id text,patient int,challenge text,exchange text,expires timestamptz,foreign key(site,patient) references patient);
alter table feed_message enable row level security;
alter table code_map enable row level security;
alter table connector enable row level security;
alter table smart_session enable row level security;
create policy feeds on feed_message using(site in(select unnest(active_sites())) and my_role()='engineer');
create policy mapping on code_map using(site in(select unnest(active_sites())) and my_role()='engineer');
create policy switches on connector using(site in(select unnest(active_sites())) and my_role()='engineer');
create policy launch on smart_session using(site in(select unnest(active_sites())) and user_id=principal() and (site,patient) in(select * from chart_scope()));
grant select,insert,update on feed_message,code_map,connector,smart_session to caregraph_app;
create function import_targets(h text,n int) returns table(patient int,encounter int) language sql stable security definer set search_path=pg_catalog,public as $$
select p.id,e.id from patient p join encounter e on e.site=p.site and e.patient=p.id where p.site=h and p.id=n and ops_context(h) and my_role()='engineer' and not exists(select 1 from identity_review where site=h and candidate=n and state='Merged') order by e.started desc limit 1
$$;
create function import_resource(h text,n bigint,data jsonb) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare m feed_message%rowtype;k text;eid int;ref text;
begin
 if not ops_context(h) or my_role()<>'engineer' then return false;end if;
 select * into m from feed_message where site=h and id=n and status='Queued' for update;
 if not found then return false;end if;
 select encounter into eid from import_targets(h,m.patient);
 k:=data->>'id';
 if eid is null or data->>'resourceType'<>'Observation' or data->'subject'->>'reference'<>'Patient/'||h||'-'||m.patient or data->'encounter'->>'reference'<>'Encounter/'||h||'-'||eid then return false;end if;
 insert into resource(site,id,patient,encounter,kind,body,author,source) values(h,k,m.patient,eid,'Observation',data,principal(),m.source);
 ref:='prov-'||k;
 insert into resource(site,id,patient,encounter,kind,body,author,source) values(h,ref,m.patient,eid,'Provenance',jsonb_build_object('resourceType','Provenance','id',ref,'recorded',now(),'target',jsonb_build_array(jsonb_build_object('reference','Observation/'||k)),'agent',jsonb_build_array(jsonb_build_object('who',jsonb_build_object('display',principal()))),'entity',jsonb_build_array(jsonb_build_object('role','source','what',jsonb_build_object('identifier',jsonb_build_object('system','urn:caregraph:'||lower(m.source),'value',m.envelope))))),principal(),m.source);
 return true;
end $$;
create function pending_identity(h text) returns table(id bigint,hint jsonb) language sql stable security definer set search_path=pg_catalog,public as $$
select id,identity_hint from feed_message where site=h and status='Review' and my_role()='reception' and ops_context(h)
$$;
create function match_message(h text,n bigint,p int,decision text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare m feed_message%rowtype;
begin
 if not ops_context(h) or my_role()<>'reception' then return false;end if;
 select * into m from feed_message where id=n and site=h and status='Review' for update;
 if not found then return false;end if;
 if decision='Match' and exists(select 1 from patient where site=h and id=p and dob=(m.identity_hint->>'dob')::date and lower(name)=lower(m.identity_hint->>'name')) then
 update feed_message set patient=p,status='Matched',updated=now() where site=h and id=n;
 elsif decision='Reject' then update feed_message set status='Rejected',updated=now() where site=h and id=n;
 else return false;end if;
 return true;
end $$;
grant execute on function import_targets(text,int),import_resource(text,bigint,jsonb),pending_identity(text),match_message(text,bigint,int,text) to caregraph_app;
