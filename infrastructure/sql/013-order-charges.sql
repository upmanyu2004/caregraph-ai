alter table invoice add column order_id int;
alter table invoice add foreign key(site,order_id) references orders;
create unique index one_charge_per_order on invoice(site,order_id) where order_id is not null;
do $$declare def text;begin
 select pg_get_functiondef('order_step(text,integer,text,numeric)'::regprocedure) into def;
 def:=replace(def,'completed=case when price is not null then now() end','completed=case when price is not null then now() else o.completed end');
 def:=replace(def,'insert into invoice(site,encounter,amount,description) values(h,e.id,price,o.name)','insert into invoice(site,encounter,amount,description,order_id) values(h,e.id,price,o.name,n) on conflict do nothing');
 execute def;
end $$;
