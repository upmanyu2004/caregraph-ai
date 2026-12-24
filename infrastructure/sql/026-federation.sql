create table federation(issuer text,subject text,actor text references account,primary key(issuer,subject,actor),unique(issuer,actor));
create table oidc_flow(id text primary key,nonce text,verifier text,created timestamptz default now());
create table sso_binding(key text primary key references login_session on delete cascade,issuer text,subject text);
revoke all on federation,oidc_flow,sso_binding from public,caregraph_app;
create function begin_sso(k text,n text,v text) returns void language sql security definer set search_path=pg_catalog,public as $$
 delete from oidc_flow where created<now()-interval '5 minutes';
 insert into oidc_flow(id,nonce,verifier) values(k,n,v)
$$;
create function take_sso(k text) returns table(nonce text,verifier text) language sql security definer set search_path=pg_catalog,public as $$
 delete from oidc_flow f where id=k and created>now()-interval '5 minutes' returning f.nonce,f.verifier
$$;
create function sso_login(i text,s text,k text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare a text;
begin
 select f.actor into a from federation f join account u on u.id=f.actor where f.issuer=i and f.subject=s and u.enabled and exists(select 1 from membership m where m.actor=f.actor) order by u.org,u.id limit 1;
 if a is null then return false;end if;
 insert into login_session(key,actor,expires) values(k,a,now()+interval '1 hour');
 insert into sso_binding values(k,i,s);
 return true;
end $$;
create function sso_organizations() returns table(id text,organization text,role text) language sql stable security definer set search_path=pg_catalog,public as $$
 select a.id,o.name,a.role from sso_binding b join federation f using(issuer,subject)
 join account a on f.actor=a.id join organization o on o.id=a.org
 where b.key=current_setting('cg.key',true) and a.enabled and principal() is not null and exists(select 1 from membership where actor=a.id)
$$;
create function change_organization(target text,fresh text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare b sso_binding%rowtype;
begin
 select * into b from sso_binding where key=current_setting('cg.key',true) for update;
 if not found or target=principal() or not exists(select 1 from sso_organizations() where id=target) then return false;end if;
 insert into login_session(key,actor,expires) select fresh,target,expires from login_session where key=b.key;
 insert into sso_binding values(fresh,b.issuer,b.subject);
 delete from login_session where key=b.key;
 return true;
end $$;
grant execute on function begin_sso(text,text,text),take_sso(text),sso_login(text,text,text),sso_organizations(),change_organization(text,text) to caregraph_app;
