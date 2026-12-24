-- Exclude unavailable services before taking a lease or consuming an attempt.
create function lease_delivery(h text,online text[]) returns setof delivery_job language plpgsql security definer set search_path=pg_catalog,public as $$
declare j delivery_job;
begin
 select * into j from delivery_job where site=h and channel=any(online) and status in ('Queued','Sending') and available<=now() order by id limit 1 for update skip locked;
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
revoke all on function lease_delivery(text,text[]) from public,caregraph_app;
grant execute on function lease_delivery(text,text[]) to caregraph_worker;
