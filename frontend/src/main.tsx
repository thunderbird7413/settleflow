import React, { useState as use, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Sun,
  Moon,
  Plus,
  Search,
  Bell,
  PanelLeft,
  LayoutDashboard,
  Users,
  Receipt,
  Wallet,
  GitPullRequest,
  Activity,
  ChartColumn,
  History,
  Settings,
  Layers,
  LogOut,
  X,
  ChevronDown,
  Check,
  LoaderCircle,
} from "lucide-react";
import { request, State, inv, api } from "./data";
import { Dashboard, Monitor, Records } from "./views";
import { Editor, Modal } from "./forms";
import "./style.css";
const client = new QueryClient();
const pages = [
  "Overview",
  "Customers",
  "Invoices",
  "Payments",
  "Reconciliation",
  "Worker Monitor",
  "Analytics",
  "Audit Logs",
  "Engineering Showcase",
  "Settings",
];
const icons = [
  LayoutDashboard,
  Users,
  Receipt,
  Wallet,
  GitPullRequest,
  Activity,
  ChartColumn,
  History,
  Layers,
  Settings,
];
const repo = "https://github.com/thunderbird7413/settleflow";
function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" width="32" alt="" />
      SettleFlow
    </div>
  );
}
class Boundary extends React.Component<
  React.PropsWithChildren,
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <main>
        <Brand />
        <h2>This view could not load</h2>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function Startup({ stop }: { stop?: () => void }) {
  return (
    <div className="center">
      <Brand />
      <LoaderCircle className="spin" />
      <h2>Connecting to your workspace</h2>
      <p>Waiting for the service to respond. We’ll retry automatically.</p>
      {stop && <button onClick={stop}>Back to home</button>}
    </div>
  );
}
function Landing() {
  const [mode, set] = use(""),
    [error, err] = use(""),
    [waiting, wait] = use(false);
  const { register, handleSubmit, formState } = useForm();
  const controller = React.useRef<AbortController | null>(null);
  async function auth(path: string, body: unknown) {
    const ctrl = new AbortController();
    controller.current = ctrl;
    err("");
    wait(true);
    try {
      while (!ctrl.signal.aborted) {
        try {
          await request("/ready");
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
      if (ctrl.signal.aborted) return;
      const data = await request("/" + path, body);
      if (ctrl.signal.aborted) return;
      sessionStorage.setItem("sf", data.token);
      location.hash = "Overview";
      location.reload();
    } catch (e) {
      err((e as Error).message);
    } finally {
      if (!ctrl.signal.aborted) wait(false);
    }
  }
  const demo = () => auth("demo", {});
  const select = (v: string) => {
    set(v);
    err("");
  };
  if (waiting)
    return (
      <Startup
        stop={() => {
          controller.current?.abort();
          wait(false);
          set("");
        }}
      />
    );
  return (
    <div className="landing">
      <header>
        <Brand />
        <div className="row">
          <a href={repo}>
            GitHub <ArrowUpRight />
          </a>
          <button onClick={() => select("login")}>Log in</button>
          <button className="primary" onClick={() => select("register")}>
            Register
          </button>
        </div>
      </header>
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="hero"
      >
        <div>
          <small className="eyebrow">
            <i /> INVOICE RECONCILIATION
          </small>
          <h1>
            Every payment.
            <br />
            <em>Accounted for.</em>
          </h1>
          <p>
            Manage invoices, match partial payments and follow each transaction
            from submission to settlement.
          </p>
          <div className="row">
            <button className="primary large" onClick={demo}>
              Try Interactive Demo <ArrowRight />
            </button>
            <a href="#inside">How it works ↓</a>
          </div>
          <p className="hint">
            No signup · Private two-hour workspace · Synthetic data
          </p>
          {error && <b className="red">{error}</b>}
        </div>
        <article className="preview">
          <div className="row between">
            <strong>Reconciliation</strong>
            <small>Product preview</small>
          </div>
          <div className="flowart">
            <div>
              <Receipt />
              Invoice
            </div>
            <span />
            <div>
              <Layers />
              Workers
            </div>
            <span />
            <div>
              <Check />
              Matched
            </div>
          </div>
          {[
            "Payment submitted",
            "Invoice balance locked",
            "Ledger updated",
          ].map((s, i) => (
            <div className="previewline" key={s}>
              <b>0{i + 1}</b>
              {s}
              <Check />
            </div>
          ))}
        </article>
      </motion.section>
      <section className="features" id="inside">
        {[
          [
            Receipt,
            "Invoice in INR",
            "Add line items and taxes, then print or save a PDF.",
          ],
          [
            GitPullRequest,
            "Reconcile safely",
            "PostgreSQL locks and unique keys guard against duplicate credits.",
          ],
          [
            Activity,
            "See workers in action",
            "Follow a five-payment batch through the queue and audit trail.",
          ],
        ].map(([Icon, title, copy]: any) => (
          <div key={title}>
            <Icon />
            <h3>{title}</h3>
            <p>{copy}</p>
          </div>
        ))}
      </section>
      <footer className="row between">
        <span>React · Go · PostgreSQL</span>
        <button onClick={demo}>
          View Live Demo <ArrowRight />
        </button>
      </footer>
      {mode && (
        <Modal
          close={() => select("")}
          title={mode === "register" ? "Create workspace" : "Welcome back"}
        >
          <form onSubmit={handleSubmit((data) => auth(mode, data))}>
            {mode === "register" && (
              <label>
                Business name
                <input required maxLength={80} {...register("name")} />
              </label>
            )}
            <label>
              Email
              <input type="email" required {...register("email")} />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={10}
                maxLength={72}
                {...register("password")}
              />
            </label>
            {error && <span className="red">{error}</span>}
            <button className="primary" disabled={formState.isSubmitting}>
              {mode === "register" ? "Register" : "Log in"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Workspace() {
  const pageName = () =>
    decodeURIComponent(location.hash.slice(1)) || "Overview";
  const [page, setPage] = use(pageName),
    [fold, toggle] = use(false),
    [open, menu] = use(""),
    [q, query] = use(""),
    [dialog, show] = use<{ kind: string; id?: number } | null>(null),
    [msg, say] = use(""),
    [light, theme] = use(localStorage.theme === "light");
  const {
    data: s,
    refetch,
    isError,
  } = useQuery<State>({
    queryKey: ["state"],
    queryFn: () => request("/api/state"),
    refetchInterval: ({ state }) =>
      state.data?.payments.some(
        (p) => !["Completed", "Failed"].includes(p.status),
      )
        ? 900
        : 8000,
    retry: 2,
  });
  useEffect(() => {
    const update = () => setPage(pageName());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => say(""), 4500);
    return () => clearTimeout(t);
  }, [msg]);
  const logout = () => {
    sessionStorage.removeItem("sf");
    location.hash = "";
    location.reload();
  };
  if (!s) return <Startup stop={logout} />;
  const go = (v: string) => {
    location.hash = v;
    menu("");
    query("");
    if (innerWidth < 850) toggle(false);
    window.scrollTo(0, 0);
  };
  const edit = (kind: string, id?: number) => {
    menu("");
    query("");
    show({ kind, id });
  };
  const write = async (action: string, data: unknown) => {
    const result = await request("/api/" + action, data);
    await refetch();
    say(
      result.duplicate
        ? "Duplicate detected · No second credit"
        : result.jobs
          ? result.jobs.length + " jobs accepted"
          : action === "payments"
            ? "Payment accepted · Job #" + result.id
            : "Saved successfully",
    );
    return result;
  };
  const controls = { s, go, edit, write };
  const nav = pages.includes(page) ? page : "Overview";
  const search = [
    ...s.customers.map(
      (c) => ["Customer", c.name + " " + c.email, c.id] as const,
    ),
    ...s.invoices.map((i) => ["Invoice", inv(i.id), i.id] as const),
    ...s.payments.map((p) => ["Payment", p.ref, p.id] as const),
  ]
    .filter((r) => r[1].toLowerCase().includes(q.toLowerCase()))
    .slice(0, 7);
  const themeButton = (
    <button
      title="Switch theme"
      onClick={() => {
        localStorage.theme = light ? "dark" : "light";
        theme(!light);
      }}
    >
      {light ? <Moon /> : <Sun />}
      {light ? "Dark" : "Light"} theme
    </button>
  );
  return (
    <div className={"app " + (fold ? "fold " : "") + (light ? "light" : "")}>
      {fold && <div className="mobileCover" onClick={() => toggle(false)} />}
      <aside>
        <Brand />
        <button className="workspace" onClick={() => go("Settings")}>
          <span className="avatar">{s.name[0]}</span>
          <div>
            {s.name}
            <small>{s.expires ? "Demo workspace" : "Business workspace"}</small>
          </div>
          <ChevronDown />
        </button>
        {pages.map((p, i) => {
          const Icon = icons[i];
          return (
            <React.Fragment key={p}>
              {[0, 4, 8].includes(i) && (
                <small className="group">
                  {i === 0 ? "FINANCE" : i === 4 ? "OPERATIONS" : "WORKSPACE"}
                </small>
              )}
              <button
                title={p}
                className={nav === p ? "active" : ""}
                onClick={() => go(p)}
              >
                <Icon />
                <span>{p}</span>
              </button>
            </React.Fragment>
          );
        })}
        <div className="bottom">
          {themeButton}
          <button onClick={logout}>
            <LogOut /> Sign out
          </button>
        </div>
      </aside>
      <div className="body">
        <header>
          <button title="Toggle sidebar" onClick={() => toggle(!fold)}>
            <PanelLeft />
          </button>
          <span className="crumb">
            Workspace　/　<strong>{nav}</strong>
          </span>
          <div className="search">
            <Search />
            <input
              aria-label="Search workspace"
              placeholder="Search records"
              value={q}
              onChange={(e) => {
                menu("");
                query(e.target.value);
              }}
            />
            {q && (
              <button onClick={() => query("")}>
                <X />
              </button>
            )}
          </div>
          <button
            title="Notifications"
            onClick={() => menu(open === "alerts" ? "" : "alerts")}
          >
            <Bell />
          </button>
          <button
            className="primary"
            title="Quick create"
            onClick={() => menu(open === "new" ? "" : "new")}
          >
            <Plus />
            <span>New</span>
          </button>
          <button
            className="avatar"
            title="Profile"
            onClick={() => menu(open === "me" ? "" : "me")}
          >
            {s.name[0]}
          </button>
          {(q || open) && (
            <>
              <div
                className="cover"
                onClick={() => {
                  menu("");
                  query("");
                }}
              />
              <article className="popover">
                {q ? (
                  search.length ? (
                    search.map(([kind, name, id]) => (
                      <button key={kind + id} onClick={() => edit(kind, id)}>
                        {kind} · {name}
                      </button>
                    ))
                  ) : (
                    "No records found"
                  )
                ) : open === "me" ? (
                  <>
                    <strong>{s.name}</strong>
                    <button onClick={() => go("Settings")}>Settings</button>
                    <button onClick={logout}>Sign out</button>
                  </>
                ) : open === "new" ? (
                  ["Customer", "Invoice", "Payment"].map((v) => (
                    <button key={v} onClick={() => edit(v)}>
                      New {v.toLowerCase()}
                    </button>
                  ))
                ) : (
                  <>
                    <h3>Latest activity</h3>
                    {s.events.slice(0, 5).map((e) => (
                      <p key={e.id}>
                        {e.event} · #{e.entity}
                      </p>
                    ))}
                    <button onClick={() => go("Audit Logs")}>
                      Open audit logs
                    </button>
                  </>
                )}
              </article>
            </>
          )}
        </header>
        <main>
          {isError && (
            <button onClick={() => refetch()}>
              Connection interrupted · Showing last update · Retry
            </button>
          )}
          <div className="title">
            <div>
              <h1>{nav}</h1>
              <p>
                {
                  [
                    "Your financial position and latest collections.",
                    "Manage customer accounts and balances.",
                    "Issue, track and print invoices.",
                    "Record receipts and import transactions.",
                    "Inspect payment matches and exceptions.",
                    "Track worker claims and completed jobs.",
                    "Review collections, aging and customer revenue.",
                    "Workspace activity in Indian Standard Time.",
                    "Follow a payment through the reconciliation engine.",
                    "Manage your workspace session.",
                  ][pages.indexOf(nav)]
                }
              </p>
            </div>
            {["Customers", "Invoices", "Payments", "Overview"].includes(
              nav,
            ) && (
              <button
                className="primary"
                onClick={() =>
                  edit(nav === "Overview" ? "Invoice" : nav.slice(0, -1))
                }
              >
                <Plus />
                {nav === "Payments"
                  ? "Record payment"
                  : nav === "Customers"
                    ? "New customer"
                    : "New invoice"}
              </button>
            )}
          </div>
          {nav === "Overview" || nav === "Analytics" ? (
            <Dashboard {...controls} detailed={nav === "Analytics"} />
          ) : nav === "Worker Monitor" || nav === "Engineering Showcase" ? (
            <Monitor {...controls} showcase={nav === "Engineering Showcase"} />
          ) : nav === "Settings" ? (
            <article>
              <h2>{s.name}</h2>
              <p>
                {s.expires
                  ? "Demo expires " + new Date(s.expires).toLocaleString()
                  : "Owner · Personal business workspace"}
              </p>
              <p>INR · Asia/Kolkata · {s.runner || "Go service"}</p>
              <div className="row">
                {themeButton}
                <a href={api + "/docs"}>API documentation</a>
                <a href={repo}>Source</a>
                <button onClick={logout}>Sign out</button>
              </div>
            </article>
          ) : (
            <Records key={nav} {...controls} page={nav} />
          )}
        </main>
      </div>
      {dialog && (
        <Editor
          key={dialog.kind + dialog.id}
          {...controls}
          {...dialog}
          close={() => show(null)}
        />
      )}
      {msg && (
        <div className="toast" role="status">
          <Check />
          {msg}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <QueryClientProvider client={client}>
      {sessionStorage.getItem("sf") ? <Workspace /> : <Landing />}
    </QueryClientProvider>
  </Boundary>,
);
