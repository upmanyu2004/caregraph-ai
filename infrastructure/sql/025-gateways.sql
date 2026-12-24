alter table draft_review add column provider text not null default 'Deterministic demo · offline';
create table delivery_job(
 site text references hospital,id bigint generated always as identity,channel text check(channel in('Email','SMS','Claim')),
 source_id bigint,recipient text,payload jsonb,created timestamptz default now(),attempts int default 0,
 status text default 'Queued',available timestamptz default now(),lease uuid,receipt text,
 primary key(site,id),unique(site,channel,source_id));
alter table delivery_job enable row level security;
create policy job_view on delivery_job for select using(site=any(active_sites()) and
 (my_role()='engineer' or (channel='Claim' and my_role()='insurance') or recipient=principal()));
grant select(site,id,channel,source_id,created,attempts,status,available,receipt) on delivery_job to caregraph_app;
create function queue_notice() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 insert into delivery_job(site,channel,source_id,recipient)
 select new.site,p.channel,new.id,new.actor from preferences p where p.actor=new.actor and p.site=new.site and p.reminders and p.channel in ('Email','SMS');
 return new;
end $$;
create trigger dispatch_notice after insert on inbox for each row execute function queue_notice();
create function queue_claim(h text,n int) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare item jsonb;
begin
 select claim_resource(h,n) into item;
 if item is null or not exists(select 1 from submission s where s.site=h and s.id=n and s.state='Submitted') then return false;end if;
 insert into delivery_job(site,channel,source_id,payload)
 select h,'Claim',n,jsonb_build_object('claim',item,'subscriber',c.policy,'insurer',c.provider,'expires',c.expires)
 from coverage c join submission s on s.site=c.site and s.coverage=c.id where s.site=h and s.id=n;
 return found;
end $$;
grant execute on function queue_claim(text,int) to caregraph_app;
create function lease_delivery(h text) returns setof delivery_job language plpgsql security definer set search_path=pg_catalog,public as $$
declare j delivery_job;
begin
 select * into j from delivery_job where site=h and status in ('Queued','Sending') and available<=now() order by id limit 1 for update skip locked;
 if not found then return;end if;
 if j.channel<>'Claim' and not exists(select 1 from preferences p join account a on a.id=p.actor join inbox i on i.site=p.site and i.actor=p.actor
 where i.id=j.source_id and p.site=h and p.actor=j.recipient and p.reminders and p.channel=j.channel and a.enabled and i.state<>'Done') then
 update delivery_job set status='Cancelled' where site=h and id=j.id;return;
 end if;
 if j.channel='Claim' and not exists(select 1 from submission where site=h and id=j.source_id and state='Submitted') then
 update delivery_job set status='Cancelled' where site=h and id=j.id;return;
 end if;
 if j.attempts>=5 then update delivery_job set status='Review' where site=h and id=j.id;return;end if;
 return query update delivery_job set status='Sending',lease=gen_random_uuid(),attempts=attempts+1,available=clock_timestamp()+interval '2 minutes' where site=h and id=j.id returning *;
end $$;
create function end_delivery(h text,n bigint,k uuid,ack text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare result text;
begin
 update delivery_job set status=case when ack is not null then 'Delivered' when attempts>=5 then 'Review' else 'Queued' end,
 receipt=ack,available=now()+interval '10 seconds'*power(2,attempts),lease=null where site=h and id=n and lease=k and status='Sending' returning status into result;
 if not found then return false;end if;
 insert into audit(site,actor,action,target,decision) values(h,'publisher','Outbound '||result,n::text,case when ack is not null then 'Allowed' else 'Denied' end);
 return true;
end $$;
grant execute on function lease_delivery(text),end_delivery(text,bigint,uuid,text) to caregraph_worker;
create table remittance(site text,submission int,response_id text not null,receipt text not null,reviewer text not null,at timestamptz default now(),
 primary key(site,submission),unique(site,response_id),unique(site,receipt),foreign key(site,submission) references submission(site,id));
alter table remittance enable row level security;
create policy remittance_access on remittance using(site=any(active_sites()) and my_role()='insurance') with check(site=any(active_sites()) and my_role()='insurance' and reviewer=principal());
grant insert,select on remittance to caregraph_app;
create unique index single_study on booking(site,(docs->>'uid')) where kind='Imaging' and docs->>'uid' is not null;
