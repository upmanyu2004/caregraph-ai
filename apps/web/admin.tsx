import { useState } from "react";
import {
  UserRound,
  ChevronRight,
  ArrowRight,
  ShieldCheck,
  Building2,
  BookOpen,
} from "lucide-react";
import {
  type View,
  api,
  useData,
  State,
  Modal,
  Pager,
  time,
  short,
  SearchBox,
  Select,
} from "./data";
import { labels } from "../../packages/contracts/index.ts";
import { Maps } from "./maps";
import "../../packages/ui/maps.css";
import { states, Facility } from "./overview";
export function Records({ v, page }: { v: View; page: string }) {
  const [q, set] = useState(""),
    [n, setPage] = useState(1);
  const audit = page === "audit";
  const { data, error } = useData(
    page +
      "?page=" +
      n +
      "&q=" +
      encodeURIComponent(q) +
      "&department=" +
      encodeURIComponent(v.dept),
    v.site,
    v.version,
  );
  return (
    <article className="card">
      <header>
        <h2>{audit ? "Access events" : "Staff directory"}</h2>
        <SearchBox
          placeholder={audit ? "Search events" : "Find a staff member"}
          q={q}
          set={(x) => {
            set(x);
            setPage(1);
          }}
        />
      </header>
      {data?.rows.length ? (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {(audit
                    ? [
                        "Date · IST",
                        "Actor",
                        "Hospital",
                        "Action",
                        "Reference",
                        "Decision",
                      ]
                    : [
                        "Staff member",
                        "Role",
                        "Hospital",
                        "Department",
                        "Shift",
                      ]
                  ).map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((x: any) => (
                  <tr key={x.site + x.id}>
                    {(audit
                      ? [
                          time(x.at),
                          x.actor,
                          x.site,
                          x.action,
                          x.target || "—",
                          <span
                            className={
                              "pill " + (x.decision === "Denied" ? "red" : "")
                            }
                          >
                            {x.decision}
                          </span>,
                        ]
                      : [
                          <span className="row">
                            <UserRound />
                            {x.name}
                          </span>,
                          x.job,
                          x.site,
                          x.department,
                          x.shift,
                        ]
                    ).map((cell, i) => (
                      <td key={i}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={n} set={setPage} total={data.total} />
        </>
      ) : (
        <State
          error={error}
          empty={data ? "No matching records." : undefined}
        />
      )}
    </article>
  );
}
import { Act, Grid, confirm } from "./actions";
function Invitations({ v }: { v: View }) {
  const { data, error } = useData("invitations", v.site, v.version);
  const [issued, set] = useState<any>();
  if (!data) return <State error={error} />;
  const grants = Object.fromEntries(
    data.grants.map((k: string) => [k, labels[k]]),
  );
  return (
    <Grid
      title="Local invitations"
      rows={data.items}
      columns={{
        Account: (x) => x.login,
        Hospital: (x) => x.site,
        Role: (x) => labels[x.capability],
        Status: (x) => (x.used_at ? "Joined" : "Expires " + time(x.expires)),
      }}
      empty="No pending or accepted invitations."
      actions={(x) =>
        !v.site ? (
          "Select hospital"
        ) : (
          <Act
            v={v}
            label={x.used_at ? "Change role" : "Cancel invitation"}
            path={"invitations/" + x.id}
            intro={
              x.used_at ? (
                <p>
                  Changing the role immediately closes all sessions for{" "}
                  {x.login}.
                </p>
              ) : (
                <p>Cancel the pending invitation for {x.login}?</p>
              )
            }
            fields={
              x.used_at ? [["action", "New role", grants], confirm] : [confirm]
            }
            body={x.used_at ? {} : { action: "Cancel" }}
          />
        )
      }
    >
      {v.site ? (
        <Act
          label="Invite user"
          style="primary"
          path="invitations"
          v={v}
          fields={[
            ["name", "Display name"],
            [
              "login",
              "Account · local- and 3–30 lowercase letters, numbers or hyphens",
              "text",
              "local-",
            ],
            ["role", "Operational role", grants],
            confirm,
          ]}
          after={(r) => set(r)}
        />
      ) : (
        <small>Choose a hospital to issue or change access.</small>
      )}
      {issued && (
        <Modal
          title="One-time invitation"
          close={() => {
            set(undefined);
            v.refresh();
          }}
        >
          <p>
            Account <b>{issued.login}</b> · expires in 24 hours
          </p>
          <p>Copy the code now. Share it privately. No email is sent.</p>
          <label>
            Invitation code
            <input
              readOnly
              value={issued.code}
              onFocus={(e) => e.target.select()}
            />
          </label>
        </Modal>
      )}
    </Grid>
  );
}
export function Access({ v }: { v: View }) {
  const { data, error } = useData("access", v.site, v.version);
  const [selected, choose] = useState<any>(null),
    [message, set] = useState("");
  const [q, search] = useState("");
  const change = async (op: string) => {
    try {
      if (op === "review")
        await api("review-access/" + selected.id, v.site, {
          role: selected.role,
          sites: selected.sites,
          confirmed: true,
        });
      else await api("access/" + selected.id, v.site, { op });
      choose(null);
      v.refresh();
    } catch (e: any) {
      set(e.message);
    }
  };
  if (!data) return <State error={error} />;
  const rows = data.accounts.filter((x: any) =>
    (x.name + " " + labels[x.role]).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="stack">
      {!(v.user as any).managed && <Invitations key={v.site} v={v} />}
      <article className="card">
        <header>
          <h2>Accounts and sessions</h2>
          <SearchBox placeholder="Search accounts" q={q} set={search} />
        </header>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Name",
                  "Role",
                  "Sites",
                  "Sessions",
                  "Status",
                  "Access review",
                  "",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((x: any) => (
                <tr key={x.id}>
                  <td>{x.name}</td>
                  <td>{labels[x.role]}</td>
                  <td>{x.sites.join(", ")}</td>
                  <td>{x.sessions}</td>
                  <td>{x.enabled ? "Active" : "Disabled"}</td>
                  <td>
                    {!x.enabled
                      ? "Inactive"
                      : x.id === v.user.id
                        ? "Independent review"
                        : x.due
                          ? "Due"
                          : "Due " +
                            new Date(x.expires).toLocaleDateString("en-GB")}
                  </td>
                  <td>
                    <button
                      className="link"
                      onClick={() => {
                        set("");
                        choose(x);
                      }}
                    >
                      Review <ChevronRight />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <State empty="No matching accounts." />}
        {selected && (
          <Modal title={selected.name} close={() => choose(null)}>
            <p>
              {labels[selected.role]} · {selected.sites.join(", ")}
            </p>
            <h3>Granted capabilities</h3>
            <p>{data.roles[selected.role].join(" · ")}</p>
            {selected.reviewed && (
              <p>
                Last reviewed by {selected.reviewer} on{" "}
                {new Date(selected.reviewed).toLocaleDateString("en-GB")}.
              </p>
            )}
            {selected.enabled && selected.due && selected.id !== v.user.id && (
              <div>
                <p>
                  Confirm that the listed role and hospital access are still
                  required. The next review is due in 90 days or when an
                  assignment changes.
                </p>
                <button onClick={() => change("review")}>
                  Confirm current access
                </button>
              </div>
            )}
            <p>
              {selected.sessions} active sessions. Changing account status
              closes all sessions for this account.
            </p>
            {message && <p className="error">{message}</p>}
            {selected.id !== v.user.id && (
              <div className="row">
                <button
                  onClick={() => change("revoke")}
                  disabled={!selected.sessions}
                >
                  Revoke sessions
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    change(selected.enabled ? "disable" : "enable")
                  }
                >
                  {selected.enabled ? "Disable" : "Enable"} account
                </button>
              </div>
            )}
          </Modal>
        )}
      </article>
    </div>
  );
}
import { Turnover } from "./inpatient";
export function Beds({ v }: { v: View }) {
  const { data, error } = useData(
    "beds?department=" + encodeURIComponent(v.dept),
    v.site,
    v.version,
  );
  const [filter, set] = useState("");
  if (!data) return <State error={error} />;
  const wards = [...new Set<string>(data.map((x: any) => x.site + x.ward))];
  return (
    <>
      <div className="row wrap">
        {v.user.role === "hospital" && <Turnover v={v} rows={data} />}
        {Object.entries(states).map(([s, c]) => (
          <button
            className={filter === s ? "active" : ""}
            key={s}
            onClick={() => set(filter === s ? "" : s)}
          >
            <i className="dot" style={{ background: c }} />
            {s} · {data.filter((x: any) => x.state === s).length}
          </button>
        ))}
      </div>
      {wards.map((key) => {
        const list = data.filter((x: any) => x.site + x.ward === key),
          first = list[0];
        if (!list.some((x: any) => !filter || x.state === filter)) return null;
        return (
          <article key={key} className="card">
            <header>
              <h2>
                {short(v.user.sites.find((x) => x.id === first.site)!.name)} ·{" "}
                {first.ward}
              </h2>
              <span>
                {first.department} ·{" "}
                {list.filter((x: any) => x.state === "Occupied").length} /{" "}
                {list.length} occupied
              </span>
            </header>
            <div className="rooms">
              {[...new Set<number>(list.map((x: any) => x.room))].map((id) => (
                <div key={id}>
                  <b>Room {id}</b>
                  <div className="row">
                    {list
                      .filter((x: any) => x.room === id)
                      .map((x: any) => (
                        <span
                          key={x.id}
                          style={{
                            borderColor: states[x.state],
                            opacity: !filter || x.state === filter ? 1 : 0.22,
                          }}
                          title={x.state}
                          aria-label={"Bed " + x.id + " " + x.state}
                        >
                          {x.id}
                        </span>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </article>
        );
      })}
      {!data.some((x: any) => !filter || x.state === filter) && (
        <State empty="No beds in this state." />
      )}
    </>
  );
}
export function Guide({ v }: { v: View }) {
  const [id, set] = useState(v.site || v.user.sites[0].id);
  return (
    <>
      <article className="card">
        <header>
          <h2>Organization hierarchy</h2>
          <Building2 />
        </header>
        <div className="pad">
          <h3>{v.user.organization}</h3>
          <div className="row wrap">
            {v.user.sites.map((x) => (
              <button
                key={x.id}
                className={x.id === id ? "active" : ""}
                onClick={() => set(x.id)}
              >
                <Facility id={x.id} />
                {short(x.name)}
              </button>
            ))}
          </div>
          <h3>Departments</h3>
          <div className="row wrap">
            {v.user.departments
              .filter((x) => x.site === id)
              .map((x) => (
                <button
                  key={x.name}
                  disabled={!v.user.permissions.includes("metrics")}
                  onClick={() => v.go("departments", id, x.name)}
                >
                  {x.name}
                  <ArrowRight />
                </button>
              ))}
          </div>
        </div>
      </article>
      <Maps />
      <article className="card pad">
        <h2>Reading the dashboard</h2>
        <p>
          Dates use India Standard Time. Patient totals count distinct local
          records with a visit during the selected interval. Encounters count
          starts. Trends compare with the preceding interval of equal length.
          Sparklines cover up to 14 days.
        </p>
        <p>
          Collections are sandbox payments received, in INR. Outstanding amounts
          are unpaid balances on invoices issued in the selected interval. Beds,
          personnel and stock are live snapshots.
        </p>
        <p>
          Clinical information requires a care relationship. Access is logged.
          This environment contains synthetic data and is unsuitable for patient
          care.
        </p>
      </article>
    </>
  );
}
export function Workspace({ v }: { v: View }) {
  return (
    <article className="card pad">
      <h2>{labels[v.user.role]} workspace</h2>
      <p>
        {v.user.name} · {v.user.sites.map((s) => s.name).join(", ")}
      </p>
      <p>
        Account active. Assigned permissions include{" "}
        {v.user.permissions.join(", ")}. This role’s operational tools are
        pending implementation.
      </p>
      <button onClick={() => v.go("guide")}>
        <BookOpen /> Explore network
      </button>
    </article>
  );
}
