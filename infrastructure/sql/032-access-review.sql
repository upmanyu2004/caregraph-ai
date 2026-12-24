-- An attestation never grants or extends a permission. Account / relationship
-- changes invalidate an earlier decision even when a role is later restored.
create table access_review (
 seq bigint generated always as identity primary key,
 actor text not null, reviewer text not null, org text not null, role text not null,
 sites text[] not null, reviewed timestamptz not null default now(),
 expires timestamptz not null default now()+interval '90 days', superseded timestamptz,
 check(actor<>reviewer)
);
create index review_by_actor on access_review(org,actor,reviewed desc);
revoke all on access_review from public,caregraph_app,caregraph_worker;
create function expire_access_review() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_table_name='account' then
  update access_review set superseded=now() where actor=old.id and superseded is null;
 else
  if tg_op<>'INSERT' then update access_review set superseded=now() where actor=old.actor and superseded is null;end if;
  if tg_op<>'DELETE' then update access_review set superseded=now() where actor=new.actor and superseded is null;end if;
 end if;
 return null;
end $$;
create trigger account_recognition after update of enabled,role,org or delete on account for each row execute function expire_access_review();
create trigger membership_recognition after insert or update or delete on membership for each row execute function expire_access_review();
create function review_access(target text,expected text,locations text[]) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
declare item record;
begin
 if target=principal() or my_role() is distinct from 'organization' then return false;end if;
 perform 1 from account where id=target for update;
 perform 1 from membership where actor=target for share;
 select * into item from roster() where id=target and enabled;
 if not found or item.role is distinct from expected or item.sites is distinct from locations then return false;end if;
 if exists(select 1 from access_review where actor=target and superseded is null and expires>now()) then return false;end if;
 insert into access_review(actor,reviewer,org,role,sites)
 select target,principal(),me.org,item.role,item.sites from me();
 return found;
end $$;
create function review_dates() returns table(target text,reviewer text,reviewed timestamptz,expires timestamptz)
language sql stable security definer set search_path=pg_catalog,public as $$
 select distinct on (r.actor) r.actor,r.reviewer,r.reviewed,r.expires
 from access_review r join roster() a on a.id=r.actor and a.role=r.role and a.sites=r.sites
 where r.org=(select me.org from me()) and r.superseded is null order by r.actor,r.reviewed desc
$$;
grant execute on function review_dates(),review_access(text,text,text[]) to caregraph_app;
