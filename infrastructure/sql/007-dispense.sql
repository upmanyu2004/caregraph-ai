create function capture_dispense() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare e encounter%rowtype; res text; p jsonb;
begin
 if new.state='Dispensed' and old.state='Verified' then
  select * into e from encounter where site=new.site and id=new.encounter;
  res:='dispense-'||new.site||'-'||new.id;
  p:=jsonb_build_object('resourceType','MedicationDispense','id',res,'status','completed','subject',jsonb_build_object('reference','Patient/'||e.site||'-'||e.patient),'medicationCodeableConcept',jsonb_build_object('text',new.name),'authorizingPrescription',jsonb_build_array(jsonb_build_object('reference','MedicationRequest/rx-'||new.site||'-'||new.id)),'whenHandedOver',now(),'quantity',jsonb_build_object('value',1,'unit','pack'));
  insert into resource(site,id,patient,encounter,kind,body,author,source) values(e.site,res,e.patient,e.id,'MedicationDispense',p,principal(),'CareGraph pharmacy');
 end if;
 return new;
end $$;
create trigger record_dispensing after update on orders for each row execute function capture_dispense();
