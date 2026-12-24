-- Fictional catalogue conflicts for workflow evaluation only.
create table training_interaction(first_item text,second_item text,primary key(first_item,second_item),check(first_item<second_item));
insert into training_interaction values ('Demo medication A','Demo medication B');
create function training_conflict() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare p int;
begin
 if new.kind<>'Prescription' or new.state not in ('Ordered','Verified','Dispensed') then return new;end if;
 select patient into p from encounter where site=new.site and id=new.encounter;
 perform pg_advisory_xact_lock(hashtext(new.site),p);
 if exists(select from orders o join encounter e on e.site=o.site and o.encounter=e.id
 join training_interaction t on t.first_item=least(o.name,new.name) and t.second_item=greatest(o.name,new.name)
 where o.site=new.site and o.id<>new.id and e.patient=p and e.ended is null and o.kind='Prescription'
 and (o.state in ('Ordered','Verified') or (o.state='Dispensed' and not exists(select from pack_event pe where pe.site=o.site and pe.order_id=o.id and pe.kind='Returned'))))
 then raise exception using errcode='CG003',message='Training pair conflict';end if;
 return new;
end $$;
create trigger training_conflict before update of name,state on orders for each row execute function training_conflict();
create table instrument_event(site text,device text,message text,order_id int not null,sample text not null,actor text not null,recorded timestamptz default now(),primary key(site,device,message),unique(site,order_id),foreign key(site,order_id) references orders);
alter table instrument_event enable row level security;
create policy instrument_input on instrument_event for insert with check(site=any(active_sites()) and principal()=actor and my_role()='laboratory');
grant insert on instrument_event to caregraph_app;
