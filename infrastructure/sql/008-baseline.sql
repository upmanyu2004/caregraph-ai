drop trigger enqueue on resource;
create trigger enqueue after insert on resource for each row when(new.author<>'seed') execute function queue_record();
