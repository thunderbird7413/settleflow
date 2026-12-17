package main

import (
 "context"
 "encoding/json"
 "errors"
 "fmt"
 "net/http"
 "net/mail"
 "os"
 "strings"
 "sync"
 "time"

 "github.com/gin-gonic/gin"
 "github.com/golang-jwt/jwt/v5"
 "github.com/jackc/pgx/v5"
 "github.com/jackc/pgx/v5/pgconn"
 "golang.org/x/crypto/bcrypt"
)

func fail(c *gin.Context,status int,msg string){c.AbortWithStatusJSON(status,gin.H{"error":msg})}

func validEmail(s string)bool{v,e:=mail.ParseAddress(s);return e==nil && v.Address==s && len(s)<=180}

func (a *app) routes()http.Handler{
 gin.SetMode(gin.ReleaseMode)
 r:=gin.New()
 r.Use(gin.CustomRecoveryWithWriter(nil,func(c *gin.Context,_ any){fail(c,500,"Please retry")}))
 var mu sync.Mutex
 counts:=map[string]int{}
 minute:=time.Now().Unix()/60
 r.Use(func(c *gin.Context){
  h:=c.Request
  origin:=h.Header.Get("Origin")
  if origin!="" && origin!="https://"+h.Host && origin!=os.Getenv("ORIGIN") && !(a.local && origin=="http://localhost:5173"){fail(c,403,"Origin denied");return}
  c.Header("Access-Control-Allow-Origin",origin)
  c.Header("Vary","Origin")
  c.Header("Access-Control-Allow-Headers","Authorization,Content-Type,Idempotency-Key")
  c.Header("Access-Control-Allow-Methods","GET,POST,OPTIONS")
  c.Header("Cache-Control","no-store")
  c.Header("X-Content-Type-Options","nosniff")
  if h.Method=="OPTIONS"{c.AbortWithStatus(204);return}
  h.Body=http.MaxBytesReader(c.Writer,h.Body,65536)
  if h.URL.Path=="/health" || h.URL.Path=="/ready"{return}
  ip:=c.RemoteIP()
  if os.Getenv("RENDER")=="true"{
   chain:=strings.Split(h.Header.Get("X-Forwarded-For"),",")
   if s:=strings.TrimSpace(chain[len(chain)-1]);s!=""{ip=s}
  }
  mu.Lock()
  defer mu.Unlock()
  if now:=time.Now().Unix()/60;now!=minute{counts=map[string]int{};minute=now}
  counts[ip]++
  if counts[ip]>240 && !a.local{fail(c,429,"Please wait a minute");return}
  if h.URL.Path=="/demo" || h.URL.Path=="/register" || h.URL.Path=="/login"{
   counts["auth:"+ip]++
   counts[h.URL.Path]++
   if !a.local && (counts["auth:"+ip]>10 || counts[h.URL.Path]>40){fail(c,429,"Please wait a minute")}
  }
 })
 r.GET("/health",func(c *gin.Context){c.JSON(200,gin.H{"ok":true})})
 r.GET("/ready",func(c *gin.Context){
  ctx,end:=context.WithTimeout(c.Request.Context(),5*time.Second);defer end()
  if a.db.Ping(ctx)!=nil{fail(c,503,"Starting");return};c.JSON(200,gin.H{"ok":true})
 })
 r.GET("/docs",func(c *gin.Context){doc,_:=assets.ReadFile("openapi.json");c.Data(200,"application/json",doc)})
 for _,p:=range []string{"/register","/login","/demo"}{r.POST(p,a.auth)}
 api:=r.Group("/api",func(c *gin.Context){
  raw,ok:=strings.CutPrefix(c.GetHeader("Authorization"),"Bearer ")
  claims:=&jwt.RegisteredClaims{}
  tok,e:=jwt.ParseWithClaims(raw,claims,func(t *jwt.Token)(any,error){return a.secret,nil},jwt.WithExpirationRequired(),jwt.WithValidMethods([]string{"HS256"}))
  if !ok || e!=nil || !tok.Valid || claims.Subject==""{fail(c,401,"Please sign in again");return}
  c.Set("b",claims.Subject)
 })
 api.GET("/state",func(c *gin.Context){
  var data map[string]any
  err:=a.db.QueryRow(c.Request.Context(),"select snapshot($1::text::uuid)",c.GetString("b")).Scan(&data)
  if err!=nil{fail(c,503,"Database unavailable");return}
  if data==nil{fail(c,401,"Session expired");return}
  data["workers"]=a.workers;data["local"]=a.local
  c.JSON(200,data)
 })
 api.GET("/jobs/:id",func(c *gin.Context){
  var out []byte
  err:=a.db.QueryRow(c.Request.Context(),"select jsonb_build_object('id',payments.id,'status',status,'attempts',attempts,'reason',reason) from payments join payment_jobs using(id) join businesses b on b.id=payments.business where payments.business=$1::text::uuid and payments.id=$2::text::int and (expires is null or expires>now())",c.GetString("b"),c.Param("id")).Scan(&out)
  if err!=nil{fail(c,404,"Job unavailable");return}
  c.Data(200,"application/json",out)
 })
 api.POST("/:action",a.write)
 return r
}

type account struct{Email,Password,Name string}

func (a *app) create(ctx context.Context,u account,demo bool)(string,error){
 var b string
 var hash []byte
 var err error
 if !demo{
  hash,err=bcrypt.GenerateFromPassword([]byte(u.Password),11)
  if err!=nil{return "",err}
 }else{u.Name="Northstar Studio"}
 err=pgx.BeginFunc(ctx,a.db,func(tx pgx.Tx)error{
  if demo{
   if _,e:=tx.Exec(ctx,"select pg_advisory_xact_lock(47291)");e!=nil{return e}
   var full bool
   if e:=tx.QueryRow(ctx,"select count(*)>=50 from businesses where expires is not null and expires>now()").Scan(&full);e!=nil || full{return errors.New("demo capacity")}
  }
  e:=tx.QueryRow(ctx,"insert into businesses(name,expires) values($1,case when $2 then now()+interval '2 hours' end) returning id::text",u.Name,demo).Scan(&b)
  if e!=nil{return e}
  if !demo{
   _,e=tx.Exec(ctx,"insert into users(email,hash,business) values($1,$2,$3::text::uuid)",u.Email,string(hash),b)
   if e!=nil{return e}
  }
  if demo || (a.local && u.Email=="demo@settleflow.local"){_,e=tx.Exec(ctx,"select seed($1::text::uuid)",b)}
  return e
 })
 return b,err
}

func (a *app) seedLocal(ctx context.Context){
 _,_=a.create(ctx,account{"demo@settleflow.local",os.Getenv("DEMO_PASSWORD"),"Northstar Studio"},false)
}

func (a *app) auth(c *gin.Context){
 var u account
 var b,hash string
 var err error
 ctx:=c.Request.Context()
 demo:=c.FullPath()=="/demo"
 if !demo{
  if c.ShouldBindJSON(&u)!=nil{fail(c,400,"Invalid account");return}
  u.Email=strings.ToLower(strings.TrimSpace(u.Email));u.Name=strings.TrimSpace(u.Name)
  if !validEmail(u.Email)||len(u.Password)<10||len(u.Password)>72{fail(c,400,"Enter a valid email and 10–72 password bytes");return}
 }
 if c.FullPath()=="/login"{
  err=a.db.QueryRow(ctx,"select business::text,hash from users where email=$1",u.Email).Scan(&b,&hash)
  if err!=nil || bcrypt.CompareHashAndPassword([]byte(hash),[]byte(u.Password))!=nil{fail(c,401,"Incorrect email or password");return}
 }else{
  b,err=a.create(ctx,u,demo)
  if err!=nil{fail(c,409,"Workspace unavailable. Try signing in or retry later.");return}
 }
 ttl:=8*time.Hour
 if demo{ttl=2*time.Hour}
 token,e:=jwt.NewWithClaims(jwt.SigningMethodHS256,jwt.RegisteredClaims{Subject:b,ExpiresAt:jwt.NewNumericDate(time.Now().Add(ttl))}).SignedString(a.secret)
 if e!=nil{fail(c,500,"Session unavailable");return}
 c.JSON(200,gin.H{"token":token})
}

func (a *app) write(c *gin.Context){
 var d map[string]any
 if c.ShouldBindJSON(&d)!=nil || d==nil{fail(c,400,"Invalid JSON");return}
 action:=c.Param("action")
 if (action=="customers"||action=="edit") && !validEmail(fmt.Sprint(d["email"])){fail(c,400,"Invalid email");return}
 if action=="payments"{
  if key:=c.GetHeader("Idempotency-Key");key!=""{d["key"]=key}
  if k,ok:=d["key"].(string);!ok||strings.TrimSpace(k)==""{fail(c,400,"Provide an idempotency key");return}
 }
 if action=="batch" && !a.local{
  d["count"]=5
  var demo bool
  if a.db.QueryRow(c.Request.Context(),"select expires is not null from businesses where id=$1::text::uuid",c.GetString("b")).Scan(&demo)!=nil||!demo{fail(c,403,"Open a demo workspace to run this batch");return}
 }
 body,_:=json.Marshal(d)
 var out map[string]any
 err:=a.db.QueryRow(c.Request.Context(),"select change_record($1::text::uuid,$2,$3::jsonb)",c.GetString("b"),string(action),body).Scan(&out)
 if err!=nil{
  var pg *pgconn.PgError
  if errors.As(err,&pg)&&pg.Code=="P0001"{fail(c,422,pg.Message);return}
  fail(c,422,"Check dates, amounts and required fields");return
 }
 if out["conflict"]==true{fail(c,409,"Reference or key already used with another payment");return}
 if action=="payments"{
  out["url"]=fmt.Sprintf("/api/jobs/%.0f",out["id"])
  a.notify(1);c.JSON(202,out);return
 }
 if action=="batch"||action=="retry"||action=="match"{a.notify(a.workers);c.JSON(202,out);return}
 c.JSON(201,out)
}
