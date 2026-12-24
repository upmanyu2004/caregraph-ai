create table invitation(id uuid primary key default gen_random_uuid(),site text not null references hospital,
 inviter text not null,login text not null check(login~'^local-[a-z0-9-]{3,30}$'),display_name text not null,
 capability text not null check(capability in ('coordinator','inventory','insurance','billing','hr')),
 fingerprint text unique,expires timestamptz not null default now()+interval '24 hours',used_at timestamptz,cancelled_at timestamptz,
 foreign key(inviter,site) references membership(actor,site));
create unique index active_invitation on invitation(login) where fingerprint is not null;
alter table invitation enable row level security;
create policy organization_invitations on invitation for select using (site=any(active_sites()) and my_role()='organization');
grant select(id,site,inviter,login,display_name,capability,expires,used_at,cancelled_at) on invitation to caregraph_app;
create function issue_invitation(h text,l text,n text,r text,t text) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare k uuid;
begin
 if my_role() is distinct from 'organization' or not(h=any(active_sites())) or exists(select 1 from account where id=l) then return null;end if;
 update invitation set fingerprint=null where login=l and expires<=now() and fingerprint is not null;
 insert into invitation(site,inviter,login,display_name,capability,fingerprint) values(h,principal(),l,n,r,t) returning id into k;
 return k;
end $$;
create function redeem_invitation(t text,l text,p text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare i invitation%rowtype;o text;
begin
 select * into i from invitation where fingerprint=t and login=l and expires>clock_timestamp() and used_at is null and cancelled_at is null for update;
 if not found then return false;end if;
 select a.org into o from account a join membership m on m.actor=a.id where m.site=i.site and a.id=i.inviter and a.enabled and a.role='organization';
 if not found then return false;end if;
 insert into account(id,name,role,org,pass) values(i.login,i.display_name,i.capability,o,p);
 insert into membership(org,actor,site) values(o,i.login,i.site);
 update invitation set fingerprint=null,used_at=now() where id=i.id;
 insert into audit(site,actor,action,target,decision) values(i.site,l,'Invitation accepted',i.id::text,'Allowed');
 return true;
end $$;
create function change_invitation(h text,k uuid,r text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare i invitation%rowtype;
begin
 if my_role() is distinct from 'organization' or not(h=any(active_sites())) then return false;end if;
 select * into i from invitation where site=h and id=k and cancelled_at is null for update;
 if not found then return false;end if;
 if i.used_at is null and r='Cancel' then update invitation set cancelled_at=now(),fingerprint=null where id=k;return true;end if;
 if i.used_at is null or r not in ('coordinator','inventory','insurance','billing','hr') or not exists(select 1 from roster() where id=i.login) then return false;end if;
 update account set role=r where id=i.login;
 update invitation set capability=r where id=k;
 delete from login_session where actor=i.login;
 return true;
end $$;
grant execute on function issue_invitation(text,text,text,text,text),redeem_invitation(text,text,text),change_invitation(text,uuid,text) to caregraph_app;
