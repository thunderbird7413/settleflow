-- Unassigned cash is an intake record only. Matching creates the durable payment.
create table unmatched(
 id serial primary key, business uuid not null references businesses on delete cascade,
 ref varchar(80) not null check(length(trim(ref))>0),
 amount bigint not null check(amount between 1 and 100000000000),
 method text not null check(method in ('UPI','Card','Bank Transfer','Cash','Cheque')),
 created timestamptz default now(), unique(business,ref)
);
alter function snapshot(uuid) rename to ledger_snapshot;
create function snapshot(b uuid) returns jsonb language sql stable as $$
 select ledger_snapshot(b)||jsonb_build_object('unmatched',coalesce(
 (select jsonb_agg(u order by id desc) from unmatched u where business=b),'[]'::jsonb))
$$;

alter function change_record(uuid,text,jsonb) rename to ledger_change;
create function change_record(b uuid,action text,d jsonb) returns jsonb language plpgsql as $$
declare receipt unmatched; result jsonb; demo boolean; r text=upper(trim(d->>'ref'));
begin
 if action not in ('unmatched','match','payments') then return ledger_change(b,action,d); end if;
 select expires is not null into demo from businesses where id=b and (expires is null or expires>now()) for update;
 if not found then raise exception 'Session expired'; end if;
 if action='payments' then
  if exists(select from unmatched where business=b and ref=r) then raise exception 'Match this reference in Reconciliation';end if;
  return ledger_change(b,action,d);
 end if;
 if action='unmatched' then
  if demo and (select count(*) from unmatched where business=b)>=20 then raise exception 'Demo intake limit reached';end if;
  if exists(select from payments where business=b and ref=r) then raise exception 'Payment reference already recorded'; end if;
  insert into unmatched(business,ref,amount,method) values(b,r,(d->>'amount')::bigint,d->>'method') returning * into receipt;
  insert into audit_logs(business,actor,event,entity,detail) values(b,'Owner','Unmatched receipt',receipt.id,r);
  return jsonb_build_object('id',receipt.id);
 end if;
 select * into receipt from unmatched where business=b and id=(d->>'id')::int for update;
 if not found then raise exception 'Receipt unavailable';end if;
 result:=ledger_change(b,'payments',jsonb_build_object('invoice',d->>'invoice','amount',receipt.amount,
 'method',receipt.method,'ref',receipt.ref,'key','receipt:'||receipt.id));
 if coalesce((result->>'conflict')::boolean,false) then raise exception 'Duplicate reference';end if;
 delete from unmatched where business=b and id=receipt.id;
 insert into audit_logs(business,actor,event,entity,detail) values(b,'Owner','Receipt matched',(result->>'id')::int,receipt.ref);
 return result;
end $$;
