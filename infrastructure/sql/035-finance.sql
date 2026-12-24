create table pay_run(
 site text references hospital,period date not null,rate integer not null check(rate between 0 and 10000),gross bigint not null check(gross>0),
 deduction bigint not null check(deduction>=0 and deduction<=gross),lines jsonb not null,
 creator text not null,approver text,created timestamptz default now(),approved timestamptz,
 primary key(site,period),check(creator<>approver),check(extract(day from period)=1)
);
alter table pay_run enable row level security;
create policy pay_read on pay_run for select using(site=any(active_sites()) and my_role() in ('hr','hospital'));
create policy pay_draft on pay_run for insert with check(site=any(active_sites()) and my_role()='hr' and creator=principal() and approved is null and approver is null);
create policy pay_confirm on pay_run for update using(site=any(active_sites()) and my_role()='hospital' and approver is null and creator<>principal()) with check(approver=principal() and approved is not null);
grant select,insert,update(approver,approved) on pay_run to caregraph_app;
create function match_ledger(h text,n int) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select ops_context(h) and my_role()='insurance' and exists(
select 1 from submission s join remittance r on s.site=r.site and s.id=r.submission
join payment p on p.site=s.site and p.invoice=s.invoice and p.kind='Insurance' and p.reference='claim-'||s.id and p.amount=s.amount
where s.site=h and s.id=n and s.state='Settled')
$$;
revoke all on function match_ledger(text,int) from public;
grant execute on function match_ledger(text,int) to caregraph_app;
