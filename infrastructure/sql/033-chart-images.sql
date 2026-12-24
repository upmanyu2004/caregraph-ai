-- Only a bounded RGB raster crosses the API. No uploaded container data is persisted.
create table chart_image(
 site text,patient int,id uuid,title text not null,author text not null,created timestamptz default clock_timestamp(),
 width int not null check(width between 1 and 400),height int not null check(height between 1 and 400),
 pixels bytea not null check(octet_length(pixels)=3*width*height and octet_length(pixels)<=90000),
 primary key(site,id),foreign key(site,patient) references patient
);
alter table chart_image enable row level security;
create policy image_read on chart_image for select using (site=any(active_sites()) and (site,patient) in (select * from chart_scope()));
create policy image_write on chart_image for insert with check (site=any(active_sites()) and (site,patient) in (select * from chart_scope()) and author=principal() and my_role() in ('doctor','specialist','surgeon'));
grant select,insert on chart_image to caregraph_app;
