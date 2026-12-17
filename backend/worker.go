package main

import (
 "context"
 "errors"
 "log/slog"
 "sync"
 "time"
 "github.com/jackc/pgx/v5"
 "github.com/jackc/pgx/v5/pgconn"
)

func safeCode(err error)string{
 var e *pgconn.PgError
 if errors.As(err,&e){return e.Code}
 return "connection"
}

// Wakeups can coalesce. The queue in Postgres owns every accepted payment.
func (a *app) notify(n int){
 for i:=0;i<n;i++{select{case a.wake<-struct{}{}:default:return}}
}

func (a *app) run(ctx context.Context){
 var pool sync.WaitGroup
 for id:=1;id<=a.workers;id++{
  pool.Add(1)
  go func(w int){defer pool.Done()
   for{
    select{case <-ctx.Done():return
    case <-a.wake:
     for ctx.Err()==nil && a.process(ctx,w){}
    }
   }
  }(id)
 }
 tick:=time.NewTicker(5*time.Second)
 clean:=time.NewTicker(5*time.Minute)
 defer tick.Stop()
 defer clean.Stop()
 a.notify(a.workers)
 for{
  select{
  case <-ctx.Done():pool.Wait();return
  case <-tick.C:a.notify(1)
  case <-clean.C:
   _,err:=a.db.Exec(ctx,"delete from businesses where expires<now()")
   if err!=nil{slog.Warn("cleanup deferred","code",safeCode(err))}
  }
 }
}

func (a *app) process(ctx context.Context,w int)bool{
 var id int
 var token string
 err:=a.db.QueryRow(ctx,"select job,token::text from claim($1)",w).Scan(&id,&token)
 if err!=nil{
  if !errors.Is(err,pgx.ErrNoRows) && ctx.Err()==nil{slog.Warn("claim unavailable","code",safeCode(err))}
  return false
 }
 // A single SQL function runs inside one implicit transaction. Give an in-flight
 // operation time to finish even if SIGTERM cancels the polling context.
 work,cancel:=context.WithTimeout(context.Background(),7*time.Second)
 defer cancel()
 if _,err=a.db.Exec(work,"select reconcile($1,$2::text::uuid)",id,token);err!=nil{
  slog.Warn("transaction interrupted","job",id,"code",safeCode(err))
  retry,end:=context.WithTimeout(context.Background(),3*time.Second)
  defer end()
  // If the previous commit actually succeeded the lease no longer matches.
  if _,err=a.db.Exec(retry,"select reschedule($1,$2::text::uuid,$3)",id,token,a.retries);err!=nil{slog.Warn("lease recovery pending","job",id)}
 }
 return true
}
