-- Protect the implemented synthetic catalog. This is not a medication interaction engine.
create function guard_catalog() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare p int;
begin
 if new.kind not in ('Laboratory','Prescription') then return new;end if;
 if not ((new.state='Ordered' and new.ordered=now()) or (new.kind='Prescription' and new.state in ('Verified','Dispensed'))) then return new;end if;
 select patient into p from encounter where site=new.site and id=new.encounter;
 perform pg_advisory_xact_lock(hashtext(new.site),p);
 if new.state='Ordered' and exists(select 1 from orders o join encounter e on e.site=o.site and e.id=o.encounter
 where o.site=new.site and e.patient=p and o.kind=new.kind and o.id<>new.id and o.name=new.name
 and e.ended is null and o.state in ('Ordered','Collected','Processing','Pending Verification','Verified')) then
 raise exception using errcode='CG001',message='Existing active order';end if;
 if new.kind='Prescription' and exists(
 select 1 from (select distinct on(id) body from resource where site=new.site and kind='AllergyIntolerance'
 and (patient=p or patient in(select candidate from identity_review where site=new.site and patient=p and state='Merged')) order by id,revision desc) r
 where lower(trim(r.body#>>'{code,text}'))=lower(trim(new.name)) and coalesce(r.body#>>'{clinicalStatus,coding,0,code}','active')='active'
 ) then raise exception using errcode='CG002',message='Catalog allergy match';end if;
 return new;
end $$;
create trigger guard_catalog before update of name,state on orders for each row execute function guard_catalog();
