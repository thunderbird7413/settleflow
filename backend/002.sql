create function seed(b uuid) returns void language plpgsql as $$
declare ids int[]; c int; v int; n int; t int; a int; dt date; stamp timestamptz; done int;
begin
 perform 1 from businesses where id=b for update;
 if exists(select from customers where business=b) then return;end if;
 for i in 1..25 loop
 insert into customers(business,name,email) values(b,(array['Juniper','Mango','Lumen','Birch','Orbit'])[(i-1)%5+1]||' '||
 (array['Studio','Labs','Textiles','Works','Supply'])[(i-1)/5+1],'accounts'||i||'@example.test') returning id into c;
 ids:=array_append(ids,c);
 end loop;
 for i in 1..100 loop
 dt:=current_date-((100-i)*2);t:=200000+((i*739)%4400)*1000;
 done:=case when i%10=0 then 0 when i%5=0 or i%7=0 then 1 else 2 end;
 insert into invoices(business,customer,issue,due,total,paid,settled) values(b,ids[(i-1)%25+1],dt,dt+21,t,t/2*done,case when done=2 then dt+2 end) returning id into v;
 insert into invoice_items(invoice,description,qty,price,tax) values(v,'Monthly design services',1,t,0);
 for j in 1..greatest(1,done) loop
 stamp:=least(now()-interval '1 minute',dt+j+time '10:00');
 insert into payments(business,invoice,amount,method,ref,idem,created) values(b,v,t/2,(array['UPI','Card','Bank Transfer','Cash','Cheque'])[i%5+1],
 'SF-'||(9000+i)||'-'||j,gen_random_uuid()::text,stamp) returning id into n;
 insert into payment_jobs(id,status,attempts,finished,reason,seed) values(n,case when done=0 then 'Failed' else 'Completed' end,
 case when i%11=0 then 2 else 1 end,stamp,case when done=0 then 'Transient error' end,true);
 insert into audit_logs(business,actor,event,entity,created) values(b,'Sample',case when done=0 then 'Payment failed' else 'Payment completed' end,n,stamp);
 end loop;end loop;
end $$;
create function snapshot(b uuid) returns jsonb language sql stable as $$
 select jsonb_build_object('name',name,'expires',expires,'today',current_date,
 'customers',coalesce((select jsonb_agg(c order by id desc) from customers c where business=b),'[]'),
 'invoices',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('items',(select jsonb_agg(x order by id) from invoice_items x where invoice=i.id)) order by i.id desc) from bills i where business=b),'[]'),
 'payments',coalesce((select jsonb_agg(q order by id desc) from (select p.*,j.status,j.worker,j.attempts,j.finished,j.reason,j.seed,j.available from payments p join payment_jobs j using(id) where business=b) q),'[]'),
 'events',coalesce((select jsonb_agg(e order by id desc) from (select * from audit_logs where business=b order by id desc limit 500) e),'[]'),
 'metrics',(select jsonb_build_object('average',round(avg(ms)::numeric,1),'p95',round((percentile_cont(.95) within group(order by ms))::numeric,1),
 'minute',count(*) filter(where finished>now()-interval '1 minute')) from
 (select finished,extract(epoch from finished-created)*1000 ms from payments join payment_jobs using(id) where business=b and not seed and status='Completed') m),
 'totals',(select jsonb_build_object('invoiced',sum(total),'collected',sum(paid),'outstanding',sum(total-paid),'overdue',sum(total-paid) filter(where status='Overdue')) from bills where business=b and state='Issued'))
 from businesses where id=b and (expires is null or expires>now())
$$;
create function change_record(b uuid,action text,d jsonb) returns jsonb language plpgsql as $$
declare n int=(d->>'id')::int; demo boolean; count_requested int; output jsonb; x int; v int;
begin
 select expires is not null into demo from businesses where id=b and (expires is null or expires>now()) for update;
 if not found then raise exception 'Session expired';end if;
 if demo and (select count(*) from audit_logs where business=b)>450 then raise exception 'Demo limit reached';end if;
 if action='payments' then return submit(b,d);
 elsif action='invoices' then return jsonb_build_object('id',make_invoice(b,d));
 elsif action='customers' then
 insert into customers(business,name,email) values(b,d->>'name',d->>'email') returning id into n;
 elsif action='edit' then update customers set name=d->>'name',email=d->>'email' where business=b and id=n;
 elsif action='archive' then update customers set archived=not archived where business=b and id=n;
 elsif action='issue' then update invoices set state='Issued' where business=b and id=n and state='Draft';
 elsif action='cancel' then update invoices set state='Cancelled' where business=b and id=n and paid=0 and state!='Cancelled'
 and not exists(select from payments join payment_jobs using(id) where invoice=n and status!='Failed');
 elsif action='retry' then update payment_jobs set status='Retry Scheduled',attempts=0,available=now(),reason=null,finished=null,seed=false
 where id=n and status='Failed' and reason='Transient error' and exists(select from payments where business=b and id=n);
 elsif action='batch' then
 count_requested:=(d->>'count')::int;
 if count_requested not between 1 and 1000 then raise exception 'Invalid batch';end if;
 update businesses set last_batch=now() where id=b and (last_batch is null or last_batch<now()-interval '15 seconds');
 if not found then raise exception 'Wait 15 seconds before another run';end if;
 insert into customers(business,name,email) values(b,'Pipeline Lab','lab@example.test') returning id into x;
 output:='[]';
 for j in 1..count_requested loop
 v:=make_invoice(b,jsonb_build_object('customer',x,'issue',current_date,'due',current_date+7,'items','[{"description":"Pipeline test","qty":1,"price":12500,"tax":0}]'::jsonb));
 output:=output||submit(b,jsonb_build_object('invoice',v,'ref','LAB-'||v,'method','UPI','key',gen_random_uuid(),'amount',12500));
 end loop;
 return jsonb_build_object('jobs',output);
 else raise exception 'Unknown action';end if;
 if not found then raise exception 'Record unavailable or ineligible';end if;
 insert into audit_logs(business,actor,event,entity) values(b,'Owner',action,n);
 return jsonb_build_object('id',n);
end $$;
