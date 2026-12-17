create table businesses(
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 80),
 expires timestamptz, created timestamptz default now(), last_batch timestamptz);
create table users(
 email text primary key, hash text not null, business uuid unique not null references businesses on delete cascade);
create table customers(
 id serial primary key, business uuid not null references businesses on delete cascade,
 name text not null check(length(trim(name)) between 1 and 80),email varchar(180) not null,
 archived boolean default false,created timestamptz default now(),unique(business,id));
create table invoices(
 id serial primary key,business uuid not null,customer int not null,issue date not null,due date not null check(due>=issue),
 total bigint not null check(total between 1 and 100000000000), paid bigint default 0 check(paid between 0 and total),
 state text not null default 'Issued' check(state in ('Issued','Draft','Cancelled')),settled timestamptz,
 foreign key(business,customer) references customers(business,id) on delete cascade, unique(business,id));
create table invoice_items(
 id serial primary key,invoice int not null references invoices on delete cascade,
 description varchar(120) not null check(trim(description)<>''), qty int not null check(qty between 1 and 10000),
 price bigint not null check(price between 1 and 10000000000), tax int not null check(tax between 0 and 10000));
create index on invoice_items(invoice);
create table payments(
 id serial primary key,business uuid not null, invoice int not null, amount bigint not null check(amount between 1 and 100000000000),
 method text not null check(method in ('UPI','Card','Bank Transfer','Cash','Cheque')),
 ref varchar(80) not null check(trim(ref)<>''), idem varchar(120) not null check(trim(idem)<>''),created timestamptz not null default now(),
 foreign key(business,invoice) references invoices(business,id) on delete cascade, unique(business,idem),unique(business,ref));
create index on payments(invoice);
create table payment_jobs(
 id int primary key references payments on delete cascade,status text not null default 'Queued' check(status in ('Queued','Processing','Completed','Failed','Retry Scheduled')),
 attempts int default 0, available timestamptz default now(),lease uuid,finished timestamptz,reason text,worker int,seed boolean default false);
create index on payment_jobs(available,id) where status in ('Queued','Processing','Retry Scheduled');
create table audit_logs(
 id bigserial primary key,business uuid not null references businesses on delete cascade,actor text not null,
 event text not null,entity int,detail text default '',created timestamptz default clock_timestamp());
create index on audit_logs(business,id desc);
create view bills as select i.*,case when state!='Issued' then state when total=paid then 'Paid'
 when due<current_date then 'Overdue' when paid>0 then 'Partially Paid' else 'Pending' end status from invoices i;

create function make_invoice(b uuid,d jsonb) returns int language plpgsql as $$
declare n int; c int=(d->>'customer')::int; t bigint;
begin
 perform 1 from customers where business=b and id=c and not archived for share;
 if not found then raise exception 'Choose an active customer'; end if;
 if jsonb_array_length(d->'items') not between 1 and 30 then raise exception 'Use 1–30 items'; end if;
 select sum(round(qty::numeric*price*(10000+tax)/10000)) into t from jsonb_to_recordset(d->'items') as x(qty int,price bigint,tax int);
 insert into invoices(business,customer,issue,due,total,state) values(b,c,(d->>'issue')::date,(d->>'due')::date,t,
 case when d->>'draft'='true' then 'Draft' else 'Issued' end) returning id into n;
 insert into invoice_items(invoice,description,qty,price,tax)
 select n,description,qty,price,tax from jsonb_to_recordset(d->'items') as x(description text,qty int,price bigint,tax int);
 insert into audit_logs(business,actor,event,entity) values(b,'Owner','Invoice created',n);
 return n;
end $$;

create function submit(b uuid,d jsonb) returns jsonb language plpgsql as $$
declare p payments; v invoices; n int; i int=(d->>'invoice')::int; a bigint=(d->>'amount')::bigint;
 r text=upper(trim(d->>'ref')); k text=trim(d->>'key'); m text=d->>'method'; conflict boolean;
begin
 -- Serialize replays of a key, including when the payload changes invoice.
 perform pg_advisory_xact_lock(hashtextextended(b::text||k,0));
 perform pg_advisory_xact_lock(hashtextextended(b::text||'ref:'||r,1));
 select * into p from payments where business=b and (idem=k or ref=r) order by (idem=k) desc limit 1;
 if found then
  conflict:=(p.invoice,p.amount,p.method,p.ref) is distinct from (i,a,m,r) or p.idem<>k;
  insert into audit_logs(business,actor,event,entity,detail) values(b,'Owner','Duplicate payment',p.id,case when conflict then 'Conflict' else 'Replay' end);
  return jsonb_build_object('id',p.id,'duplicate',true,'conflict',conflict);
 end if;
 select * into v from invoices where business=b and id=i and state='Issued' for share;
 if not found then raise exception 'Invoice unavailable'; end if;
 if a<=0 or a>v.total-v.paid then raise exception 'Amount exceeds balance or is invalid'; end if;
 insert into payments(business,invoice,amount,method,ref,idem) values(b,i,a,m,r,k) returning id into n;
 insert into payment_jobs(id) values(n);
 insert into audit_logs(business,actor,event,entity,detail) values(b,'Owner','Payment submitted',n,r);
 return jsonb_build_object('id',n);
end $$;

create function claim(w int) returns table(job int, token uuid) language sql as $$
 with candidate as (select id from payment_jobs where status in ('Queued','Retry Scheduled','Processing')
 and available<=now() order by available,id limit 1 for update skip locked)
 update payment_jobs j set status='Processing',worker=w,lease=gen_random_uuid(),attempts=attempts+1,
 available=now()+interval '30 seconds' from candidate c where c.id=j.id returning j.id,j.lease
$$;
create function reconcile(n int,token uuid) returns void language plpgsql as $$
declare p payments; v invoices; ok boolean;
begin
 perform 1 from payment_jobs where id=n and status='Processing' and lease=token for update;
 if not found then return;end if;
 select * into strict p from payments where id=n;
 select * into strict v from invoices where id=p.invoice and business=p.business for update;
 ok:=v.state='Issued' and p.amount<=v.total-v.paid;
 if ok then
 update invoices set paid=paid+p.amount,settled=case when paid+p.amount=total then clock_timestamp() end where id=v.id;
 insert into audit_logs(business,actor,event,entity,detail) values(p.business,'Worker','Invoice balance updated',v.id,(v.total-v.paid-p.amount)::text);
 end if;
 update payment_jobs set status=case when ok then 'Completed' else 'Failed' end,
 reason=case when not ok then 'Balance changed' end,finished=clock_timestamp(),lease=null where id=n;
 insert into audit_logs(business,actor,event,entity,detail) values(p.business,'Worker',case when ok then 'Payment completed' else 'Payment failed' end,n,p.ref);
end $$;
create function reschedule(n int,token uuid,maximum int) returns void language sql as $$
 with changed as (update payment_jobs set status=case when attempts>=maximum then 'Failed' else 'Retry Scheduled' end,
 reason='Transient error',lease=null,available=now()+make_interval(secs=>power(2,least(8,attempts)))
 where id=n and lease=token returning id,status)
 insert into audit_logs(business,actor,event,entity) select business,'Worker',status,n from changed join payments using(id)
$$;
