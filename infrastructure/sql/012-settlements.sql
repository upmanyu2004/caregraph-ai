alter table payment add column kind text not null default 'Payment';
alter table payment drop constraint payment_amount_check;
alter table payment add constraint movement_sign check (amount>0 and kind in ('Payment','Discount','Insurance') or amount<0 and kind='Refund');
create table adjustment(site text,id int generated always as identity,invoice int,kind text not null check(kind in ('Discount','Refund')),amount bigint not null check(amount>0),reason text,actor text,state text default 'Pending',reviewer text,created timestamptz default now(),primary key(site,id),foreign key(site,invoice) references invoice);
alter table adjustment enable row level security;
create policy accounts on adjustment using(site in(select unnest(active_sites())) and my_role() in ('hospital','billing')) with check(site in(select unnest(active_sites())) and my_role()='billing' and actor=principal() and state='Pending');
grant select,insert on adjustment to caregraph_app;
create table price_list(site text,service text,amount bigint not null check(amount>0),primary key(site,service),foreign key(site) references hospital);
alter table price_list enable row level security;
create policy rates on price_list using(site in(select unnest(active_sites())) and my_role() in ('hospital','billing'));
grant select on price_list to caregraph_app;
create function change_price(h text,k text,v int) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not ops_context(h) or my_role()<>'hospital' or v<=0 then return false;end if;
 insert into price_list values(h,k,v) on conflict(site,service) do update set amount=excluded.amount;
 if k='Consultation' then update hospital set tariff=v where id=h;end if;
 return true;
end $$;
create function apply_price() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 new.amount:=coalesce((select amount from price_list where site=new.site and service=new.description),new.amount);
 return new;
end $$;
create trigger apply_price before insert on invoice for each row execute function apply_price();
create function invoice_ledger(h text,n int) returns table(id int,amount bigint,kind text,paid timestamptz,reference text) language sql stable security definer set search_path=pg_catalog,public as $$
 select p.id,p.amount,p.kind,p.paid,p.reference from payment p where p.site=h and p.invoice=n and ops_context(h) and my_role() in ('billing','hospital') order by p.id desc
$$;
create function review_adjustment(h text,n int,approve boolean) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare r adjustment%rowtype; total bigint; settled bigint; received bigint;
begin
 if not ops_context(h) or my_role()<>'hospital' then return false;end if;
 select * into r from adjustment where site=h and id=n and state='Pending' and actor<>principal() for update;
 if not found then return false;end if;
 if approve then
 select amount into total from invoice where site=h and id=r.invoice for update;
 select coalesce(sum(amount),0),coalesce(sum(amount) filter(where kind in ('Refund','Payment')),0) into settled,received from payment where site=h and invoice=r.invoice;
 if r.kind='Refund' and received<r.amount or r.kind='Discount' and total-settled<r.amount then return false;end if;
 insert into payment(site,invoice,amount,kind,reference) values(h,r.invoice,case r.kind when 'Refund' then -r.amount else r.amount end,r.kind,'adjustment-'||r.id);
 end if;
 update adjustment set reviewer=principal(),state=case when approve then 'Approved' else 'Rejected' end where site=h and id=n;
 return true;
end $$;
grant execute on function change_price(text,text,int),review_adjustment(text,int,boolean),invoice_ledger(text,int) to caregraph_app;
do $$declare def text;begin
 select pg_get_functiondef('network_report(date,date,text)'::regprocedure) into def;
 def:=replace(def,'from payment p join invoice i','from (select * from payment where kind<>''Discount'') p join invoice i');
 execute def;
end $$;
