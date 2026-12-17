package main
import(
 "testing"
 "net/http/httptest"
 "context"
 "os"
 "github.com/jackc/pgx/v5/pgxpool"
)
func TestAuthentication(t *testing.T){
 r:=(&app{}).routes()
 for _,url:=range []string{"/api/state","/api/jobs/1"}{
  w:=httptest.NewRecorder()
  r.ServeHTTP(w,httptest.NewRequest("GET",url,nil))
  if w.Code!=401{t.Fatal(w.Code)}
 }
}
func TestBackpressure(t *testing.T){
 a:=app{wake:make(chan struct{},2)}
 a.notify(100)
 if len(a.wake)!=2{t.Fatal("queue")}
}
func TestLedger(t *testing.T){
 dsn:=os.Getenv("TEST_DATABASE_URL")
 if dsn==""{t.Skip("use a disposable database")}
 ctx:=context.Background()
 db,e:=pgxpool.New(ctx,dsn);if e!=nil{t.Fatal(e)}
 defer db.Close()
 if e=migrate(ctx,db);e!=nil{t.Fatal(e)}
 sql,e:=os.ReadFile("check.sql");if e!=nil{t.Fatal(e)}
 if _,e=db.Exec(ctx,string(sql));e!=nil{t.Fatal(e)}
}
