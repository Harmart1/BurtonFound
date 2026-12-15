-- Apply only after price-audit-foundation.sql. No price changes on installation.
begin;
create or replace function public.bf_apply_price_proposal(p_actor uuid,p_batch uuid,p_changes jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare n integer; matched integer;
begin
 if p_actor is null or p_batch is null or not exists(select 1 from public.bf_admin_users where user_id=p_actor) then raise exception 'Administrator required'; end if;
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Invalid proposal'; end if;
 n:=jsonb_array_length(p_changes);
 if n<1 or n>1000 then raise exception 'Invalid batch size'; end if;
 if exists(select 1 from jsonb_to_recordset(p_changes) as c(sku text,expected_price_cents integer,proposed_price_cents integer) where c.sku is null or c.expected_price_cents is null or c.proposed_price_cents is null or c.expected_price_cents<=0 or c.proposed_price_cents<=0 or c.expected_price_cents=c.proposed_price_cents) then raise exception 'Invalid price entry'; end if;
 if (select count(distinct c.sku) from jsonb_to_recordset(p_changes) as c(sku text))<>n then raise exception 'Duplicate SKU'; end if;
 perform pg_advisory_xact_lock(73192, 1);
 if exists(select 1 from public.bf_price_change_history where batch_id=p_batch) then raise exception 'Batch already applied'; end if;
 perform p.sku from public.bf_products p join jsonb_to_recordset(p_changes) as c(sku text) on p.sku=c.sku order by p.sku for update of p;
 select count(*) into matched from public.bf_products p join jsonb_to_recordset(p_changes) as c(sku text,expected_price_cents integer) on p.sku=c.sku where p.active and p.currency='cad' and p.price_cents=c.expected_price_cents;
 if matched<>n then raise exception 'Catalogue changed; reload proposal'; end if;
 insert into public.bf_price_change_history(batch_id,actor_id,sku,old_price_cents,new_price_cents)
 select p_batch,p_actor,c.sku,c.expected_price_cents,c.proposed_price_cents from jsonb_to_recordset(p_changes) as c(sku text,expected_price_cents integer,proposed_price_cents integer);
 update public.bf_products p set price_cents=c.proposed_price_cents,updated_at=now() from jsonb_to_recordset(p_changes) as c(sku text,expected_price_cents integer,proposed_price_cents integer) where p.sku=c.sku and p.price_cents=c.expected_price_cents and p.active and p.currency='cad';
 get diagnostics matched=row_count;
 if matched<>n then raise exception 'Incomplete update'; end if;
 return matched;
end;
$$;
revoke all on function public.bf_apply_price_proposal(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.bf_apply_price_proposal(uuid,uuid,jsonb) to service_role;
commit;
