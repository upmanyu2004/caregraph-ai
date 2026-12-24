-- Queue workers may route reminders but never see the clinical referral snapshot.
create table coordination_task(
 site text,ref int,actor text not null,at timestamptz not null default now(),
 primary key(site,ref),foreign key(site,ref) references referral(site,id),foreign key(actor,site) references membership(actor,site)
);
revoke all on coordination_task from public,caregraph_app;
create function coordination_feed(h text) returns table(id int,destination text,state text,sent timestamptz,reminded timestamptz)
 language sql stable security definer set search_path=pg_catalog,public as $$
 select r.id,r.destination,r.state,r.sent,t.at from referral r left join coordination_task t on t.site=r.site and t.ref=r.id
 where r.site=h and h=any(active_sites()) and my_role()='coordinator' and r.sent is not null and referral_valid(r)
 order by r.sent desc
$$;
create function coordinate_referral(h text,n int) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare r referral%rowtype;
begin
 if my_role()<>'coordinator' or not(h=any(active_sites())) then return null;end if;
 select * into r from referral where site=h and id=n and state in ('Offered','Accepted','Scheduled') for update;
 if not found or not referral_valid(r) then return null;end if;
 insert into coordination_task(site,ref,actor) values(h,n,principal());
 insert into inbox(site,actor,subject,category,reference,due)
 select h,m.actor,'Review outstanding specialist referral','Referral',n::text,now()
 from membership m join account a on a.id=m.actor where m.site=h and m.staff_id=r.clinician and a.enabled and a.role in ('doctor','specialist','surgeon');
 if not found then raise unique_violation using message='Original clinician unavailable';end if;
 return n;
end $$;
grant execute on function coordination_feed(text),coordinate_referral(text,int) to caregraph_app;
