import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Building2,
  Layers3,
  UsersRound,
  ChartNoAxesCombined,
  BedDouble,
  IndianRupee,
  ShieldCheck,
  ScrollText,
  BookOpen,
  PanelLeft,
  ChevronDown,
  Search,
  Bell,
  ChevronRight,
  CalendarDays,
  Download,
  LogOut,
  ArrowRight,
  Activity,
  Menu,
  Command,
  FlaskConical,
  Hospital,
  UserRound,
  Check,
  RefreshCw,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { labels, type User } from "../../packages/contracts/index.ts";
import {
  api,
  Modal,
  State,
  useData,
  day,
  Select,
  reportURL,
  save,
  type View,
  short,
  fmt,
  SearchBox,
} from "./data";
import { Portal } from "./portal";
import { Worklist } from "./operations";
import "../../packages/ui/operations.css";
import { Clinical, Delivery } from "./clinical";
import "../../packages/ui/clinical.css";
import { Brief } from "./copilot";
import { Overview } from "./overview";
import { Access, Records, Beds, Guide, Workspace } from "./admin";
import "@fontsource-variable/inter/index.css";
import "../../packages/ui/system.css";

import { personas } from "../../packages/contracts/personas";
import { Matches, Inbox } from "./continuity";
import { Settlements } from "./inpatient";
import { Enterprise } from "./enterprise";
import {
  Referrals,
  Integrations,
  Intelligence,
  ExternalMatching,
} from "./exchange";
import { Coordination } from "./coordination";
import { Safety, Monitor } from "./safety";
const links: [string, string, string, LucideIcon, string][] = [
  ["Operations", "worklist", "Laboratory", FlaskConical, "lab"],
  ["Operations", "worklist", "Pharmacy", Activity, "pharmacy"],
  ["Operations", "worklist", "Billing", IndianRupee, "billing"],
  [
    "Operations",
    "settlements",
    "Settlement review",
    IndianRupee,
    "settlements",
  ],
  ["Care", "appointments", "Appointments", CalendarDays, "schedule"],
  ["Care", "patients", "Patients", UsersRound, "patients"],
  ["Care", "matches", "Identity review", UserRound, "register"],
  ["Care", "matches", "Identity review", UserRound, "document"],
  ["Operations", "delivery", "FHIR delivery", Activity, "integration"],
  ["Network", "overview", "Overview", LayoutDashboard, "metrics"],
  ["Network", "hospitals", "Hospitals", Building2, "metrics"],
  ["Network", "departments", "Departments", Layers3, "metrics"],
  ["Network", "staff", "Workforce", UsersRound, "directory"],
  [
    "Operations",
    "activity",
    "Patient activity",
    ChartNoAxesCombined,
    "metrics",
  ],
  ["Operations", "beds", "Bed capacity", BedDouble, "metrics"],
  ["Operations", "finance", "Revenue", IndianRupee, "metrics"],
  ["Operations", "supplies", "Supply chain", Layers3, "supplies"],
  ["Operations", "people", "Staffing", UsersRound, "people"],
  ["Operations", "insurance", "Insurance", ShieldCheck, "claims"],
  ["Operations", "procedures", "Scheduled care", CalendarDays, "procedures"],
  ["Operations", "emergency", "Emergency", Activity, "emergency"],
  ["Care", "referrals", "Referrals", ArrowRight, "document"],
  ["Care", "matching", "External matching", UserRound, "register"],
  ["Exchange", "imports", "Integration center", Layers3, "integration"],
  ["Exchange", "rules", "Review workflows", Activity, "rules"],
  ["Governance", "access", "Access & roles", ShieldCheck, "access"],
  ["Governance", "audit", "Audit trail", ScrollText, "audit"],
  ["Care", "coordination", "Care coordination", ArrowRight, "referral"],
  ["Governance", "safety", "Emergency access", ShieldCheck, "safety"],
  ["Governance", "monitor", "Service metrics", Activity, "integration"],
];
const guide: [string, string, string, LucideIcon, string] = [
  "Resources",
  "guide",
  "Network guide",
  BookOpen,
  "",
];
function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" alt="" />
      CareGraph <span>AI</span>
    </div>
  );
}
function Login({ reload }: { reload: () => void }) {
  const { data, error } = useData("demo");
  const [mode, change] = useState("demo"),
    [code, enter] = useState("");
  const fixture = mode === "demo" && data?.demo,
    enroll = mode === "enroll";
  function switchMode(next: string) {
    change(next);
    show("");
    pass("");
    enter("");
    set(next === "demo" ? "organization" : "");
  }
  const [id, set] = useState("organization"),
    [password, pass] = useState(""),
    [busy, start] = useState(false),
    [err, show] = useState("");
  return (
    <main className="login">
      <div>
        <Brand />
        <span className="tagline">
          Connected Hospitals. Intelligent Healthcare.
        </span>
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            start(true);
            try {
              if (enroll) {
                await api("enroll", "", { login: id, code, password });
                change("account");
                enter("");
              }
              await api("login", "", fixture ? { id } : { id, password });
              reload();
            } catch (e: any) {
              show(e.message);
            } finally {
              start(false);
            }
          }}
        >
          <h1>{enroll ? "Accept invitation" : "Welcome back"}</h1>
          <p>Sign in to your hospital network.</p>
          {data ? (
            <>
              {data.sso && (
                <button
                  type="button"
                  className={data.managed ? "primary" : ""}
                  onClick={() => location.assign("/api/sso/start")}
                >
                  Hospital single sign-on
                </button>
              )}
              {data.managed && (
                <div className="notice">
                  <ShieldCheck />
                  <span>
                    Use your assigned hospital identity. Keep this evaluation
                    limited to fictional records.
                  </span>
                </div>
              )}
              {!data.managed && (
                <>
                  {fixture ? (
                    <>
                      <label>
                        Demo workspace
                        <select
                          value={id}
                          onChange={(e) => set(e.target.value)}
                        >
                          {data.accounts.map((key: string) => (
                            <option key={key} value={key}>
                              {labels[key] || personas[key]?.[2]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="notice">
                        <FlaskConical />
                        <span>
                          <b>Synthetic environment</b>
                          <br />
                          For demonstrations only. Use fictional data.
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <label>
                        Account
                        <input
                          required
                          value={id}
                          onChange={(e) => set(e.target.value)}
                        />
                      </label>
                      {enroll && (
                        <label>
                          Invitation code
                          <input
                            type="password"
                            required
                            value={code}
                            onChange={(e) => enter(e.target.value.trim())}
                          />
                        </label>
                      )}
                      <label>
                        {enroll
                          ? "New password · 15–150 characters"
                          : "Password"}
                        <input
                          required
                          type="password"
                          value={password}
                          onChange={(e) => pass(e.target.value)}
                        />
                      </label>
                    </>
                  )}
                  {err && (
                    <p role="alert" className="error">
                      {err}
                    </p>
                  )}
                  <button disabled={busy} className="primary">
                    {busy
                      ? "Signing in…"
                      : enroll
                        ? "Activate and sign in"
                        : "Sign in"}
                    <ArrowRight />
                  </button>
                  <div className="row wrap">
                    {fixture || enroll ? (
                      <button
                        type="button"
                        className="link"
                        onClick={() => switchMode("account")}
                      >
                        Use password
                      </button>
                    ) : null}
                    {!enroll && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => switchMode("enroll")}
                      >
                        Use invitation
                      </button>
                    )}
                    {!fixture && data.demo && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => switchMode("demo")}
                      >
                        Demo accounts
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <State error={error} />
          )}
        </form>
      </div>
    </main>
  );
}
function Palette({
  v,
  nav,
  close,
}: {
  v: View;
  nav: typeof links;
  close: () => void;
}) {
  const [q, set] = useState("");
  const { data } = useData(
    q && v.user.permissions.includes("directory")
      ? "staff?q=" + encodeURIComponent(q)
      : "",
    v.site,
  );
  const choices = [
    ...nav.map(([, id, name, Icon]) => ({ name, Icon, fn: () => v.go(id) })),
    ...v.user.sites.map((x) => ({
      name: x.name,
      Icon: Hospital,
      fn: () => v.go(nav[0][1], x.id, ""),
    })),
  ].filter((x) => x.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Search network" close={close}>
      <SearchBox
        q={q}
        set={set}
        placeholder="Search workspaces, hospitals and staff"
      />
      <div className="commands">
        {choices.map(({ name, Icon, fn }) => (
          <button key={name} onClick={fn}>
            <Icon />
            {name}
            <ChevronRight />
          </button>
        ))}
        {data?.rows.slice(0, 5).map((x: any) => (
          <button
            key={x.site + x.id}
            onClick={() => v.go("staff", x.site, x.department)}
          >
            <UserRound />
            {x.name} · {x.department}
            <ChevronRight />
          </button>
        ))}
        {!choices.length && !data?.rows.length && (
          <State empty="No matching items." />
        )}
      </div>
    </Modal>
  );
}
function Notices({ v, close }: { v: View; close: () => void }) {
  const { data, error } = useData(
    v.user.permissions.includes("metrics") ? reportURL({ ...v, dept: "" }) : "",
    v.site,
  );
  return (
    <Modal title="Notification center" close={close}>
      {v.user.permissions.includes("metrics") ? (
        data ? (
          <>
            <h3>Network alerts</h3>
            <p>
              {data.alerts} inventory lots are at or below their reorder
              threshold.
            </p>
            <p>{data.capacity.Maintenance || 0} beds are under maintenance.</p>
            <button onClick={() => v.go("beds")}>
              View capacity <ArrowRight />
            </button>
          </>
        ) : (
          <State error={error} />
        )
      ) : (
        <Inbox v={v} />
      )}
    </Modal>
  );
}
function Shell({ user, exit }: { user: User; exit: () => void }) {
  const allowed = links.filter((x) => user.permissions.includes(x[4]));
  if (!allowed.length)
    allowed.push(["Workspace", "home", "My workspace", LayoutDashboard, ""]);
  const nav = [...allowed, guide];
  const [page, pageSet] = useState(nav[0][1]),
    [site, siteSet] = useState(user.sites.length === 1 ? user.sites[0].id : ""),
    [dept, deptSet] = useState("");
  const [from, begin] = useState(day(-29)),
    [to, end] = useState(day()),
    [dialog, open] = useState(""),
    [small, collapse] = useState(false),
    [mobile, toggle] = useState(false),
    [version, bump] = useState(0),
    [error, alert] = useState("");
  const close = () => open("");
  function go(id: string, s = site, d = dept) {
    if (!nav.some((x) => x[1] === id)) return;
    siteSet(s);
    deptSet(d);
    pageSet(id);
    toggle(false);
    alert("");
    close();
    window.scrollTo(0, 0);
  }
  const v = {
    user,
    site,
    dept,
    from,
    to,
    go,
    refresh: () => bump((n) => n + 1),
    version,
  };
  const [, , title, Icon] = nav.find((x) => x[1] === page)!;
  const active = user.sites.find((x) => x.id === site);
  const reports = [
    "overview",
    "hospitals",
    "departments",
    "finance",
    "activity",
  ].includes(page);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("search");
      }
      if (e.key === "Escape") toggle(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const departments = [
    ...new Set(
      user.departments
        .filter((x) => !site || site === x.site)
        .map((x) => x.name),
    ),
  ];
  const range =
    to === day() ? [7, 14, 30, 90].find((n) => day(1 - n) === from) : null;
  const name =
    page === "overview"
      ? active
        ? short(active.name)
        : "Network overview"
      : title;
  return (
    <div
      className={"shell " + (small ? "mini " : "") + (mobile ? "mobile" : "")}
    >
      {mobile && (
        <button
          className="scrim"
          aria-label="Close menu"
          onClick={() => toggle(false)}
        />
      )}
      <aside>
        <Brand />
        <nav>
          {[...new Set(allowed.map((x) => x[0]))].map((section) => (
            <div key={section}>
              <h4>{section}</h4>
              {allowed
                .filter((x) => x[0] === section)
                .map(([, id, item, I]) => (
                  <button
                    key={id}
                    title={item}
                    aria-current={page === id ? "page" : undefined}
                    onClick={() => go(id, site, "")}
                  >
                    <I />
                    <span>{item}</span>
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <div className="bottom">
          <button
            title="Network guide"
            onClick={() => go("guide")}
            aria-current={page === "guide" ? "page" : undefined}
          >
            <BookOpen />
            <span>Network guide</span>
          </button>
          <div className="sandbox">
            <FlaskConical />
            <span>
              Synthetic demo<small>For evaluation only</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="content">
        <div className="topbar">
          <button
            className="icon desktop"
            aria-label="Collapse sidebar"
            onClick={() => collapse(!small)}
          >
            <PanelLeft />
          </button>
          <button
            className="icon mobileonly"
            aria-label="Open menu"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <div className="sep" />
          <Select
            icon={<Building2 />}
            label="Hospital"
            value={site}
            set={(s) => go(page, s, "")}
            options={{
              ...(user.sites.length > 1 ? { "": "All hospitals" } : {}),
              ...Object.fromEntries(
                user.sites.map((x) => [x.id, short(x.name)]),
              ),
            }}
          />
          <div className="spacer" />
          <button
            className="global"
            aria-label="Search"
            onClick={() => open("search")}
          >
            <Search />
            <span>Search network...</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="icon bell"
            aria-label="Notifications"
            onClick={() => open("notifications")}
          >
            <Bell />
            {user.permissions.includes("metrics") && <i />}
          </button>
          <div className="sep" />
          <button
            className="profile"
            aria-label="User profile"
            onClick={() => open("profile")}
          >
            <b>
              {user.name
                .replace("Dr. ", "")
                .split(" ")
                .map((x) => x[0])
                .join("")}
            </b>
            <span>
              {user.name}
              <small>{labels[user.role]}</small>
            </span>
            <ChevronDown />
          </button>
        </div>
        <main>
          <div className="head">
            <div>
              <div className="crumb">
                <span>{user.organization}</span>
                <ChevronRight />
                {title}
              </div>
              <h1>{name}</h1>
            </div>
            <div className="filters">
              {(reports || ["beds", "staff"].includes(page)) && (
                <Select
                  value={dept}
                  set={deptSet}
                  label="Department"
                  options={{
                    "": "All departments",
                    ...Object.fromEntries(departments.map((x) => [x, x])),
                  }}
                />
              )}
              {reports && (
                <>
                  <button onClick={() => open("dates")}>
                    <CalendarDays />
                    {range
                      ? "Last " + range + " days"
                      : fmt(from) + " – " + fmt(to)}
                    <ChevronDown />
                  </button>
                  <button
                    className="primary"
                    onClick={async () => {
                      try {
                        save(
                          "CareGraph-" + from + "-" + to + ".csv",
                          await api(reportURL(v, true), site),
                        );
                      } catch (e: any) {
                        alert(e.message);
                      }
                    }}
                  >
                    <Download /> Export
                  </button>
                  <Brief v={v} />
                </>
              )}
            </div>
          </div>
          {error && <State error={error} />}
          {page === "coordination" ? (
            <Coordination v={v} />
          ) : page === "safety" ? (
            <Safety key={site} v={v} />
          ) : page === "monitor" ? (
            <Monitor v={v} />
          ) : page === "referrals" ? (
            <Referrals v={v} />
          ) : page === "matching" ? (
            <ExternalMatching v={v} />
          ) : page === "imports" ? (
            <Integrations key={site} v={v} />
          ) : page === "rules" ? (
            <Intelligence key={site} v={v} />
          ) : [
              "supplies",
              "people",
              "insurance",
              "procedures",
              "emergency",
            ].includes(page) ? (
            <Enterprise page={page} v={v} key={page + site} />
          ) : page === "settlements" ? (
            <Settlements v={v} />
          ) : page === "matches" ? (
            <Matches v={v} />
          ) : page === "worklist" ? (
            <Worklist v={v} />
          ) : ["appointments", "patients"].includes(page) ? (
            <Clinical key={page + site} v={v} page={page} />
          ) : page === "delivery" ? (
            <Delivery v={v} />
          ) : reports ? (
            <Overview page={page} v={v} />
          ) : page === "guide" ? (
            <Guide v={v} />
          ) : page === "access" ? (
            <Access v={v} />
          ) : page === "beds" ? (
            <Beds v={v} />
          ) : page === "home" ? (
            <Workspace v={v} />
          ) : (
            <Records page={page} v={v} key={page + dept + site} />
          )}
        </main>
      </div>
      {dialog === "profile" && (
        <Modal title={user.name} close={close}>
          <p>
            {labels[user.role]} · {user.organization}
          </p>
          <p>{user.sites.map((x) => x.name).join(" · ")}</p>
          {user.identities
            ?.filter((i) => i.id !== user.id)
            .map((i) => (
              <button
                key={i.id}
                onClick={async () => {
                  try {
                    await api("sso/switch", "", { id: i.id });
                    location.replace("/");
                  } catch {
                    location.reload();
                  }
                }}
              >
                Switch to {i.organization} · {labels[i.role]}
              </button>
            ))}
          <button
            className="primary"
            onClick={async () => {
              try {
                await api("logout", "", {});
                exit();
              } catch (e: any) {
                alert(e.message);
                close();
              }
            }}
          >
            <LogOut /> Sign out
          </button>
        </Modal>
      )}
      {dialog === "search" && <Palette v={v} nav={nav} close={close} />}
      {dialog === "notifications" && <Notices v={v} close={close} />}
      {dialog === "dates" && (
        <Modal title="Reporting period" close={close}>
          <div className="row wrap">
            {[7, 14, 30, 90].map((n) => (
              <button
                key={n}
                onClick={() => {
                  begin(day(1 - n));
                  end(day());
                  close();
                }}
              >
                {n} days
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget),
                a = String(form.get("from")),
                b = String(form.get("to"));
              if (a > b || Date.parse(b) - Date.parse(a) >= 366 * 86400000) {
                alert("Select an ordered date range of at most 366 days.");
                return;
              }
              begin(a);
              end(b);
              alert("");
              close();
            }}
          >
            <label>
              From
              <input type="date" required name="from" defaultValue={from} />
            </label>
            <label>
              To
              <input type="date" required name="to" defaultValue={to} />
            </label>
            {error && <span className="error">{error}</span>}
            <button className="primary">Apply dates</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function App() {
  const [user, set] = useState<User | null>(),
    [version, bump] = useState(0);
  useEffect(() => {
    api<User>("me")
      .then(set)
      .catch(() => set(null));
    const expired = () => set(null);
    window.addEventListener("expired", expired);
    return () => window.removeEventListener("expired", expired);
  }, [version]);
  return user?.role === "patient" ? (
    <Portal user={user} exit={() => set(null)} />
  ) : user ? (
    <Shell user={user} exit={() => set(null)} />
  ) : user === undefined ? (
    <State />
  ) : (
    <Login reload={() => bump((n) => n + 1)} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
