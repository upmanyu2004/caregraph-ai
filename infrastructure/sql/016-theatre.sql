alter table booking add column recovery int;
alter table booking add foreign key(site,recovery) references bed;
create unique index active_recovery on booking(site,recovery) where state in ('Ready','Documented');
create function surgical_bed() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.kind='Surgery' and new.state='Ready' and old.state='Scheduled' then
 update bed set state='Reserved' where site=new.site and id=new.recovery and state='Available';
 if not found then raise unique_violation using message='Recovery bed conflict';end if;
 elsif new.kind='Surgery' and new.recovery is not null and new.state in ('Cancelled','Final') then
 update bed set state=case when new.state='Final' then 'Cleaning' else 'Available' end where site=new.site and id=new.recovery and state='Reserved';
 if not found then raise unique_violation using message='Recovery bed conflict';end if;
 end if;return new;
end $$;
create trigger manage_recovery before update of state on booking for each row execute function surgical_bed();
create function lock_recovery() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if old.state='Reserved' and pg_trigger_depth()=1 and exists(select 1 from booking where site=old.site and recovery=old.id and state in ('Ready','Documented')) then raise unique_violation using message='Reserved for recovery';end if;return new;
end $$;
create trigger prevent_early_release before update on bed for each row execute function lock_recovery();
create function claim_resource(h text,n int) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
select jsonb_build_object('resourceType','Claim','id','claim-'||h||'-'||s.id,'status','active','type',jsonb_build_object('text','Institutional'),'use','claim','patient',jsonb_build_object('reference','Patient/'||h||'-'||c.patient),'created',s.submitted,'provider',jsonb_build_object('display',h),'priority',jsonb_build_object('text','Normal'),'insurance',jsonb_build_array(jsonb_build_object('sequence',1,'focal',true,'coverage',jsonb_build_object('reference','Coverage/coverage-'||h||'-'||c.id))),'total',jsonb_build_object('value',s.amount/100.0,'currency','INR'))
from submission s join coverage c on c.site=s.site and c.id=s.coverage where ops_context(h) and s.site=h and s.id=n and my_role()='insurance' and s.submitted is not null
$$;
grant execute on function claim_resource(text,int) to caregraph_app;
