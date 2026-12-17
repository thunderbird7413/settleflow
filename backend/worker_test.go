package main

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Never point TEST_DATABASE_URL at a shared instance. The workers drain all ready jobs.
func TestWorkerPoolAgainstOneInvoice(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to a disposable database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	var workspace string
	if err := db.QueryRow(ctx, "insert into businesses(name) values('Race test') returning id::text").Scan(&workspace); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(context.Background(), "delete from businesses where id=$1::text::uuid", workspace)
	var invoice int
	err = db.QueryRow(ctx, `
		with c as (insert into customers(business,name,email) values($1::text::uuid,'Test','test@example.test') returning id,business)
		insert into invoices(business,customer,issue,due,total)
		select business,id,current_date,current_date,1000 from c returning id`, workspace).Scan(&invoice)
	if err != nil {
		t.Fatal(err)
	}
	// Both submissions are admissible before either one commits its credit.
	for _, ref := range []string{"first", "second"} {
		_, err = db.Exec(ctx, `select submit($1::text::uuid,jsonb_build_object(
			'invoice',$2::int,'amount',800,'key',$3::text,'ref',$3::text,'method','UPI'))`, workspace, invoice, ref)
		if err != nil {
			t.Fatal(err)
		}
	}
	a := app{db: db, workers: 4, retries: 3, wake: make(chan struct{}, 4)}
	run, stop := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		a.run(run)
	}()
	defer func() { stop(); <-done }()
	for {
		var paid, completed, failed int
		err = db.QueryRow(ctx, `
			select i.paid,count(*) filter(where j.status='Completed'),count(*) filter(where j.status='Failed')
			from invoices i join payments p on p.invoice=i.id join payment_jobs j on j.id=p.id
			where i.id=$1 group by i.id`, invoice).Scan(&paid, &completed, &failed)
		if err != nil {
			t.Fatal(err)
		}
		if completed+failed == 2 {
			if paid != 800 || completed != 1 || failed != 1 {
				t.Fatalf("paid=%d completed=%d failed=%d", paid, completed, failed)
			}
			return
		}
		select {
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		case <-time.After(25*time.Millisecond):
		}
	}
}

