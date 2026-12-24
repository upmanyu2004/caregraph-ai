-- Each committed change leaves a transaction marker. Concurrent transactions can
-- leave multiple markers. A later writer prunes visible, unlocked predecessors.
-- Comparing the entire visible set handles writers that commit out of order.
create table report_revision (id text primary key);
revoke all on report_revision from public,caregraph_app,caregraph_worker;
create function change_report_revision() returns trigger language plpgsql security definer
set search_path=pg_catalog,public as $$
declare own text := pg_current_xact_id()::text;
begin
 insert into report_revision(id) values (own) on conflict do nothing;
 if found then
  delete from report_revision where id in (
    select id from report_revision where id<>own for update skip locked
  );
 end if;
 return null;
end $$;
do $$
declare item text;
begin
 foreach item in array array['hospital','department','encounter','payment','invoice','bed','room','ward',
   'staff','orders','stock','claim','account','membership'] loop
   execute format('create trigger report_changed after insert or update or delete or truncate on %I for each statement execute function change_report_revision()',item);
 end loop;
end $$;
-- The authorization scope, revision and report share one database snapshot.
-- Audit events change on every read and are always counted live.
create function read_network_report(d1 date,d2 date,unit text,prior text)
returns table(revision text,payload jsonb,events bigint)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 viewer text := principal();
 capability text := my_role();
 selected text[] := array(select unnest(active_sites()) order by 1);
begin
 if viewer is null or capability is null or capability not in ('platform','organization','hospital','director')
    or cardinality(selected)=0 then
  raise exception 'No reporting grant' using errcode='42501';
 end if;
 revision := jsonb_build_array(viewer,capability,selected,d1,d2,unit,current_setting('TimeZone'),
   (select jsonb_agg(id order by id) from report_revision))::text;
 if prior is distinct from revision then
  payload := network_report(d1,d2,unit);
  events := (payload->>'audit')::bigint;
 else
  select count(*) into events from audit a where a.site=any(selected) and a.at>=d1 and a.at<d2+1;
 end if;
 return next;
end $$;
revoke all on function read_network_report(date,date,text,text) from public;
grant execute on function read_network_report(date,date,text,text) to caregraph_app;
