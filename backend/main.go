package main

import (
 "context"
 "embed"
 "errors"
 "log/slog"
 "net/http"
 "os"
 "os/signal"
 "strconv"
 "syscall"
 "time"

 "github.com/jackc/pgx/v5"
 "github.com/jackc/pgx/v5/pgxpool"
)

//go:embed 001.sql 002.sql 003.sql openapi.json
var assets embed.FS

type app struct {
 db *pgxpool.Pool
 secret []byte
 workers, retries int
 wake chan struct{}
 local bool
}

func number(key string, fallback, limit int) int {
 n,err:=strconv.Atoi(os.Getenv(key))
 if err!=nil || n<1 || n>limit { return fallback }
 return n
}

func migrate(ctx context.Context, db *pgxpool.Pool) error {
 return pgx.BeginFunc(ctx,db,func(tx pgx.Tx) error {
  if _,err:=tx.Exec(ctx,"select pg_advisory_xact_lock(991012);create table if not exists migrations(version text primary key)");err!=nil{return err}
  for _,v:=range []string{"001","002","003"} {
   tag,err:=tx.Exec(ctx,"insert into migrations values($1) on conflict do nothing",v)
   if err!=nil{return err}
   if tag.RowsAffected()==0{continue}
   sql,err:=assets.ReadFile(v+".sql")
   if err!=nil{return err}
   if _,err=tx.Exec(ctx,string(sql));err!=nil{return err}
  }
  return nil
 })
}

func main(){
 slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout,nil)))
 ctx,stop:=signal.NotifyContext(context.Background(),os.Interrupt,syscall.SIGTERM)
 defer stop()
 a:=&app{secret:[]byte(os.Getenv("JWT_SECRET")),workers:number("WORKERS",4,16),retries:number("ATTEMPTS",4,8),wake:make(chan struct{},number("CAPACITY",32,128)),local:os.Getenv("MODE")=="development"}
 cfg,err:=pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
 if err!=nil || len(a.secret)<32 || (!a.local && (cfg.ConnConfig.TLSConfig==nil || cfg.ConnConfig.TLSConfig.InsecureSkipVerify || len(cfg.ConnConfig.Fallbacks)>0)){panic("check DATABASE_URL (verify-full) and JWT_SECRET")}
 cfg.MaxConns=int32(a.workers+4)
 cfg.ConnConfig.ConnectTimeout=8*time.Second
 cfg.ConnConfig.RuntimeParams["timezone"]="Asia/Kolkata"
 cfg.ConnConfig.RuntimeParams["statement_timeout"]="12000"
 cfg.MaxConnIdleTime=60*time.Second
 a.db,err=pgxpool.NewWithConfig(ctx,cfg)
 if err!=nil{panic("pool initialization failed")}
 defer a.db.Close()
 if err=migrate(ctx,a.db);err!=nil{slog.Error("migration failed","type",safeCode(err));os.Exit(1)}
 if a.local && os.Getenv("DEMO_PASSWORD")!="" {a.seedLocal(ctx)}
 done:=make(chan struct{})
 go func(){a.run(ctx);close(done)}()
 srv:=&http.Server{Addr:":"+strconv.Itoa(number("PORT",8080,65535)),Handler:a.routes(),ReadHeaderTimeout:5*time.Second,ReadTimeout:15*time.Second,WriteTimeout:30*time.Second,IdleTimeout:60*time.Second}
 go func(){
  slog.Info("listening","workers",a.workers)
  if err:=srv.ListenAndServe();!errors.Is(err,http.ErrServerClosed){slog.Error("listen failed");stop()}
 }()
 <-ctx.Done()
 drain,cancel:=context.WithTimeout(context.Background(),15*time.Second)
 defer cancel()
 _=srv.Shutdown(drain)
 <-done
}
