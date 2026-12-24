import { useEffect, useState, useRef, type FormEvent } from "react";
import {
  UserPlus,
  CalendarPlus,
  ClipboardList,
  Stethoscope,
  ChevronLeft,
  HeartPulse,
  FileCheck2,
  ArrowRight,
  Clock3,
  Activity,
  Check,
  PenLine,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Act, download, confirm } from "./actions";
import { CareActions } from "./operations";
import {
  api,
  useData,
  State,
  Modal,
  Pager,
  type View,
  time,
  day,
  short,
  SearchBox,
  Select,
  query,
  fmt,
} from "./data";
type Patient = {
  id: number;
  name: string;
  dob: string;
  doctor: number;
  clinician: string;
  department: string;
  gender: string;
};
const form = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
};
import { Template, Documents, Calendar } from "./continuity";
function Register({
  v,
  done,
  close,
}: {
  v: View;
  done: (id: number) => void;
  close: () => void;
}) {
  const { data, error } = useData("clinicians", v.site);
  const [msg, set] = useState(""),
    [busy, start] = useState(false);
  return (
    <Modal title="Register patient" close={close}>
      {data ? (
        <form
          onSubmit={async (e) => {
            const values = form(e);
            start(true);
            try {
              const result = await api("patients", v.site, values);
              done(result.id);
            } catch (e: any) {
              set(e.message);
            } finally {
              start(false);
            }
          }}
        >
          <div className="notice">
            Use synthetic details only. A name and date of birth match will
            pause registration for review.
          </div>
          <label>
            Full name
            <input required name="name" minLength={2} maxLength={100} />
          </label>
          <div className="twocol">
            <label>
              Date of birth
              <input
                name="dob"
                type="date"
                max={day()}
                min="1900-01-01"
                required
              />
            </label>
            <label>
              Gender
              <select name="gender">
                {["female", "male", "other", "unknown"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              pattern="[0-9]{8,15}"
              placeholder="8 to 15 digits"
              required
            />
          </label>
          <label>
            Emergency contact
            <input name="emergency" maxLength={120} />
          </label>
          <label>
            Assigned clinician
            <select name="doctor">
              {data.map((s: any) => (
                <option value={s.id} key={s.id}>
                  {s.name} · {s.department}
                </option>
              ))}
            </select>
          </label>
          {msg && (
            <span className="error" role="alert">
              {msg}
            </span>
          )}
          <button className="primary" disabled={busy}>
            Register patient
          </button>
        </form>
      ) : (
        <State error={error} />
      )}
    </Modal>
  );
}
export function Booking({
  v,
  p,
  appointment,
  close,
  done,
}: {
  v: View;
  p: Patient;
  appointment?: number;
  close: () => void;
  done: () => void;
}) {
  const [msg, set] = useState(""),
    [busy, start] = useState(false);
  const [date, chooseDate] = useState(day(1));
  const { data: slots, error } = useData(
    "availability?" + query({ patient: p.id, date }),
    v.site,
  );
  return (
    <Modal
      title={appointment ? "Reschedule appointment" : "Book appointment"}
      close={close}
    >
      <p>
        {p.name} · {p.clinician}
      </p>
      <form
        onSubmit={async (e) => {
          const x = form(e);
          const starts = x.date + "T" + x.slot + ":00+05:30";
          start(true);
          try {
            if (v.user.role === "patient")
              await api("portal/book", v.site, { starts });
            else
              await api(
                appointment ? "appointments/" + appointment : "appointments",
                v.site,
                appointment
                  ? { op: "reschedule", slot: starts }
                  : { patient: p.id, starts },
              );
            done();
          } catch (e: any) {
            set(e.message);
          } finally {
            start(false);
          }
        }}
      >
        <label>
          Date
          <input
            type="date"
            name="date"
            value={date}
            onChange={(e) => chooseDate(e.target.value)}
            min={day()}
            required
          />
        </label>
        <label>
          Start time · IST
          <select required key={date + String(slots)} name="slot">
            <option value="">Choose available time</option>
            {Array.from(
              { length: 20 },
              (_, i) =>
                String(8 + Math.floor(i / 2)).padStart(2, "0") +
                ":" +
                (i % 2 ? "30" : "00"),
            ).map((x) => {
              const held =
                !slots ||
                slots.includes(x) ||
                Date.parse(date + "T" + x + ":00+05:30") <= Date.now();
              return (
                <option key={x} value={x} disabled={held}>
                  {x}
                  {held ? " · unavailable" : ""}
                </option>
              );
            })}
          </select>
        </label>
        {error && <span className="error">{error}</span>}
        <small>30 minutes. Availability is checked on submission.</small>
        {msg && <span className="error">{msg}</span>}
        <button className="primary" disabled={busy}>
          Confirm booking
        </button>
      </form>
    </Modal>
  );
}
export function Clinical({ page, v }: { page: string; v: View }) {
  const queue = page === "appointments",
    reception = v.user.permissions.includes("register"),
    document = v.user.permissions.includes("document");
  const [q, set] = useState(""),
    [n, pageSet] = useState(1),
    [selected, choose] = useState(0),
    [date, when] = useState(""),
    [state, filter] = useState("");
  const [modal, open] = useState(""),
    [current, pick] = useState<any>(),
    [message, notify] = useState(""),
    [err, show] = useState("");
  const { data, error } = useData(
    page + "?" + query({ page: n, q, date, state }),
    v.site,
    v.version,
  );
  const close = () => open("");
  function done(msg: string) {
    close();
    v.refresh();
    notify(msg);
    show("");
  }
  async function change(x: any, op: string) {
    try {
      await api(
        op === "walkin" ? "walkins" : "appointments/" + x.id,
        v.site,
        op === "walkin" ? { patient: x.id } : { op },
      );
      done(
        op === "cancel"
          ? "Booking cancelled."
          : "Patient checked in. The assigned clinician can open the visit.",
      );
    } catch (e: any) {
      show(e.message);
      close();
    }
  }
  if (selected)
    return (
      <Chart
        v={v}
        id={selected}
        close={() => {
          choose(0);
          v.refresh();
        }}
      />
    );
  return (
    <>
      {queue && (
        <Calendar
          v={v}
          onDate={(d) => {
            when(d);
            filter("");
            set("");
            pageSet(1);
          }}
        />
      )}
      {message && (
        <div className="notice">
          <Check />
          {message}
        </div>
      )}
      {err && <div className="error">{err}</div>}
      <article className="card">
        <header className="wrap">
          <h2>
            {queue
              ? "Consultation queue"
              : reception
                ? "Patient registry"
                : "Assigned patients"}
          </h2>
          <div className="row wrap">
            <SearchBox
              placeholder="Search name or MRN"
              q={q}
              set={(x) => {
                set(x);
                pageSet(1);
              }}
            />
            {!queue && reception && (
              <button className="primary" onClick={() => open("register")}>
                <UserPlus />
                Register patient
              </button>
            )}
            {queue && (
              <>
                <Select
                  label="Status"
                  value={state}
                  set={(x) => {
                    filter(x);
                    pageSet(1);
                  }}
                  options={{
                    "": "All statuses",
                    "Checked in": "Checked in",
                    Booked: "Booked",
                    Completed: "Completed",
                    Cancelled: "Cancelled",
                  }}
                />
                <input
                  type="date"
                  aria-label="Appointment date"
                  value={date}
                  onChange={(e) => {
                    when(e.target.value);
                    pageSet(1);
                  }}
                />
                <button
                  onClick={() => {
                    when(day());
                    pageSet(1);
                  }}
                >
                  Today
                </button>
              </>
            )}
          </div>
        </header>
        {data?.rows.length ? (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {(queue
                      ? [
                          "Time · IST",
                          "Patient",
                          "Clinician",
                          "Status",
                          "Actions",
                        ]
                      : [
                          "Patient",
                          "Date of birth",
                          "Department",
                          "Assigned clinician",
                          "Actions",
                        ]
                    ).map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((x: any) => (
                    <tr key={x.id}>
                      {queue && <td>{time(x.starts)}</td>}
                      <td>
                        <b>{x.name}</b>
                        <small>MRN {queue ? x.patient : x.id}</small>
                      </td>
                      {!queue && (
                        <>
                          <td>{x.dob}</td>
                          <td>{x.department}</td>
                        </>
                      )}
                      <td>{x.clinician}</td>
                      {queue && (
                        <td>
                          <span
                            className={
                              "pill " + (x.state === "Cancelled" ? "red" : "")
                            }
                          >
                            {x.state}
                          </span>
                        </td>
                      )}
                      <td>
                        <div className="row">
                          {!queue && reception && (
                            <button
                              className="link"
                              onClick={() => change(x, "walkin")}
                            >
                              Walk in
                            </button>
                          )}
                          {!queue &&
                            v.user.permissions.includes("schedule") && (
                              <button
                                onClick={() => {
                                  pick(x);
                                  open("book");
                                }}
                              >
                                <CalendarPlus />
                                Book
                              </button>
                            )}
                          {queue && x.state === "Booked" && (
                            <>
                              <button onClick={() => change(x, "checkin")}>
                                Check in
                              </button>
                              <button
                                onClick={() => {
                                  pick(x);
                                  open("book");
                                }}
                              >
                                Move
                              </button>
                              <button
                                className="link"
                                onClick={() => {
                                  pick(x);
                                  open("cancel");
                                }}
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {v.user.permissions.includes("chart") ? (
                            <button
                              className="link"
                              onClick={() => choose(queue ? x.patient : x.id)}
                            >
                              {document && x.state === "Checked in"
                                ? "Consult"
                                : "Chart"}{" "}
                              <ArrowRight />
                            </button>
                          ) : queue && x.state !== "Booked" ? (
                            "—"
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={n} total={data.total} set={pageSet} />
          </>
        ) : (
          <State
            error={error}
            empty={data ? "No matching records." : undefined}
          />
        )}
      </article>
      {modal === "register" && (
        <Register
          v={v}
          close={close}
          done={(id) => {
            set(String(id));
            pageSet(1);
            done(
              "Registered MRN " + id + ". Choose Walk in or Book to continue.",
            );
          }}
        />
      )}
      {modal === "book" && (
        <Booking
          close={close}
          p={queue ? { ...current, id: current.patient } : current}
          appointment={queue ? current.id : undefined}
          v={v}
          done={() => done("Booking confirmed.")}
        />
      )}
      {modal === "cancel" && (
        <Modal title="Cancel booking?" close={close}>
          <p>
            {current.name} · {time(current.starts)} IST
          </p>
          <button onClick={() => change(current, "cancel")}>
            Confirm cancellation
          </button>
        </Modal>
      )}
    </>
  );
}
const metrics = [
  "Heart rate",
  "Weight",
  "Temperature",
  "Oxygen saturation",
  "Blood glucose",
  "HbA1c",
  "Systolic pressure",
  "Diastolic pressure",
];
const empty = { subjective: "", objective: "", assessment: "", plan: "" };
import { Copilot } from "./copilot";
function Editor({
  assisted,
  v,
  visit,
  note,
  done,
  edits,
}: {
  assisted?: any;
  edits: Record<string, Record<string, string>>;
  v: View;
  visit: any;
  note: any;
  done: (s: string) => void;
}) {
  const [hints, hint] = useState<Record<string, string>>({});
  const draftKey = visit.id + "-" + (note?.revision || 0);
  const [fields, set] = useState<Record<string, string>>(
      edits[draftKey] || note?.fields || empty,
    ),
    [review, open] = useState(false),
    [err, show] = useState(""),
    [busy, working] = useState(false);
  useEffect(() => {
    if (assisted?.id && edits[draftKey]) set(edits[draftKey]);
  }, [assisted?.id, draftKey]);
  async function submit(op: string) {
    working(true);
    try {
      const r = await api("visits/" + visit.id + "/notes", v.site, {
        fields,
        revision: note?.revision || 0,
        op,
        reviewed: review,
        review: assisted?.id,
      });
      delete edits[draftKey];
      open(false);
      done(
        "Saved " +
          r.status +
          " · revision " +
          r.revision +
          (op === "sign" ? ". Visit completed and invoice created." : ""),
      );
    } catch (e: any) {
      show(e.message);
      open(false);
    } finally {
      working(false);
    }
  }
  return (
    <div className="editor">
      <div className="row">
        <PenLine />
        <h2>{visit.ended ? "Amend signed note" : "SOAP consultation"}</h2>
      </div>
      <p>
        Encounter {visit.id} · {note ? "Revision " + note.revision : "New note"}
      </p>
      <Template v={v} onChange={hint} />
      {Object.keys(empty).map((k) => (
        <label key={k}>
          {k[0].toUpperCase() + k.slice(1)}
          <textarea
            maxLength={2500}
            aria-label={k[0].toUpperCase() + k.slice(1)}
            placeholder={hints[k]}
            value={fields[k]}
            onChange={(e) => {
              edits[draftKey] = { ...fields, [k]: e.target.value };
              set(edits[draftKey]);
            }}
          />
        </label>
      ))}
      {err && <p className="error">{err}</p>}
      <div className="row wrap">
        {assisted && (
          <p className="notice">
            Assisted section · check cited evidence before signing.
          </p>
        )}
        {!visit.ended && !assisted && (
          <button disabled={busy} onClick={() => submit("draft")}>
            Save draft
          </button>
        )}
        <button
          className="primary"
          disabled={busy || Object.values(fields).some((s) => !s.trim())}
          onClick={() => open(true)}
        >
          Review & sign
        </button>
      </div>
      {review && (
        <Modal title="Review clinical note" close={() => open(false)}>
          {Object.entries(fields).map(([key, value]) => (
            <div key={key}>
              <b>{key}</b>
              <p>{value}</p>
            </div>
          ))}
          <p>
            {visit.ended
              ? "Your amendment will preserve the earlier signed version."
              : "Signing completes the appointment and creates a consultation invoice."}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => submit(visit.ended ? "amend" : "sign")}
          >
            <FileCheck2 />
            Confirm signature
          </button>
        </Modal>
      )}
    </div>
  );
}
import { Refer } from "./exchange";
import { Ward } from "./inpatient";
function Chart({ v, id, close }: { v: View; id: number; close: () => void }) {
  const [draft, apply] = useState<any>();
  const edits = useRef<Record<string, Record<string, string>>>({});
  const { data, error } = useData("chart/" + id, v.site, v.version);
  const [metric, choose] = useState(metrics[0]),
    [editing, edit] = useState(0),
    [msg, notify] = useState(""),
    [err, show] = useState(""),
    [modal, open] = useState("");
  const [tab, set] = useState("timeline"),
    [selected, pick] = useState<any>();
  const done = (message: string) => {
    notify(message);
    show("");
    edit(0);
    open("");
    v.refresh();
  };
  if (!data)
    return (
      <>
        <button onClick={close}>Back to list</button>
        <State error={error} />
      </>
    );
  const p = data.patient,
    canWrite = v.user.permissions.includes("document"),
    visit = data.encounters.find((e: any) => !e.ended && e.kind === "OPD"),
    a = data.appointments.find((x: any) => x.state === "Checked in");
  const current = editing
    ? data.encounters.find((e: any) => e.id === editing)
    : visit;
  const note =
    current &&
    data.records.find((r: any) => r.encounter === current.id && r.fields);
  const obs = data.records
    .filter(
      (r: any, i: number, list: any[]) =>
        r.kind === "Observation" &&
        r.body.valueQuantity &&
        r.body.code?.text === metric &&
        list.findIndex((t) => t.id === r.id) === i,
    )
    .sort(
      (a: any, b: any) =>
        Date.parse(a.body.effectiveDateTime) -
        Date.parse(b.body.effectiveDateTime),
    )
    .map((r: any) => ({
      date: fmt(r.body.effectiveDateTime || r.recorded),
      value: r.body.valueQuantity.value,
      unit: r.body.valueQuantity.unit,
    }));
  const start = async () => {
    try {
      await api("appointments/" + a.id, v.site, { op: "start" });
      done("Consultation started.");
    } catch (e: any) {
      show(e.message);
    }
  };
  const history = data.records.filter(
    (r: any) => !["DocumentReference", "Observation"].includes(r.kind),
  );
  const item = (r: any) =>
    r.body.code?.text ||
    r.body.description ||
    r.body.vaccineCode?.text ||
    r.body.condition?.[0]?.code?.text ||
    r.body.medicationCodeableConcept?.text ||
    r.kind;
  const showRecord = (r: any) => {
    pick(r);
    open("detail");
  };
  return (
    <>
      <div>
        <button className="link" onClick={close}>
          <ChevronLeft />
          Back to list
        </button>
      </div>
      <article className="card charthead">
        <div>
          <h2>{p.name}</h2>
          <small>
            MRN {id} · {p.dob} · {p.gender} · {p.department} · {p.clinician}
          </small>
        </div>
        <div className="row wrap">
          {canWrite && (
            <Copilot
              data={data}
              v={v}
              visit={editing ? undefined : visit}
              inspect={showRecord}
              insert={(x) => {
                if (x.mode === "SOAP draft") {
                  const k = visit.id + "-" + (note?.revision || 0),
                    old = edits.current[k] || note?.fields || empty;
                  const objective = [old.objective, x.draft.objective]
                    .filter(Boolean)
                    .join("\n");
                  if (objective.length > 2500) {
                    show(
                      "Assisted text would exceed the objective limit. Existing edits preserved.",
                    );
                    return;
                  }
                  edits.current[k] = { ...old, objective };
                  notify(
                    "Cited evidence added to the consultation editor below.",
                  );
                } else
                  notify(
                    "Draft available in Discharge. Review and complete the remaining sections.",
                  );
                apply((prev: any) => ({
                  ...prev,
                  [x.mode]: {
                    ...x,
                    encounter:
                      x.mode === "SOAP draft"
                        ? visit.id
                        : data.admission.encounter,
                  },
                }));
              }}
            />
          )}
          {canWrite && a && !visit && (
            <button className="primary" onClick={start}>
              <Stethoscope />
              Start consultation
            </button>
          )}
          {canWrite && data.partner && (
            <button
              onClick={async () => {
                if (
                  !window.confirm(
                    "Check this chart’s MRN against the configured partner? This leaves the editor. Save any edits first.",
                  )
                )
                  return;
                try {
                  const r = await api("partner/" + id, v.site, {
                    op: "authorize",
                    confirmed: true,
                  });
                  sessionStorage.setItem(
                    "cg_partner",
                    JSON.stringify({
                      site: v.site,
                      patient: id,
                      state: r.state,
                    }),
                  );
                  window.location.assign(r.location);
                } catch (e: any) {
                  show(e.message);
                }
              }}
            >
              Verify partner MRN
            </button>
          )}
          {canWrite && visit && (
            <button onClick={() => open("history")}>Add history</button>
          )}
          {canWrite && visit && (
            <button onClick={() => open("observe")}>
              <HeartPulse />
              Record vital
            </button>
          )}
          {canWrite && <button onClick={() => open("book")}>Follow-up</button>}
        </div>
      </article>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="clinicalgrid">
        <div className="stack">
          <article className="card">
            <header>
              <h2>Observations</h2>
              <Select
                label="Observation"
                value={metric}
                set={choose}
                options={Object.fromEntries(metrics.map((x) => [x, x]))}
              />
            </header>
            {obs.length ? (
              <>
                <div className="current">
                  {obs.at(-1).value} {obs.at(-1).unit}{" "}
                  <small>Latest · {obs.at(-1).date}</small>
                </div>
                <div className="plot">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={obs} margin={{ right: 25, top: 14 }}>
                      <CartesianGrid strokeDasharray="4 4" vertical={false} />
                      <XAxis dataKey="date" fontSize={11} />
                      <YAxis
                        width={38}
                        fontSize={11}
                        domain={["auto", "auto"]}
                      />
                      <Tooltip />
                      <Line
                        type="linear"
                        name={metric}
                        dataKey="value"
                        stroke="#008781"
                        strokeWidth={2.5}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <State empty="No measurements documented." />
            )}
          </article>
          <article className="card">
            <header className="wrap">
              <h2>Clinical history</h2>
              <Select
                label="History view"
                value={tab}
                set={set}
                options={{
                  timeline: "Timeline",
                  visits: "Encounters",
                  orders: "Orders",
                  appointments: "Appointments",
                }}
              />
            </header>
            {tab === "timeline" ? (
              data.records.length ? (
                data.records.map((r: any) => (
                  <button
                    className="entry"
                    key={r.id + r.revision}
                    onClick={() => showRecord(r)}
                  >
                    {r.fields ? <ClipboardList /> : <Activity />}
                    <div>
                      {r.fields
                        ? r.body.type.text +
                          " · " +
                          r.body.docStatus +
                          " · v" +
                          r.revision
                        : r.kind === "Observation"
                          ? r.body.code?.text +
                            " · " +
                            r.body.valueQuantity?.value +
                            " " +
                            r.body.valueQuantity?.unit
                          : r.kind + " · " + item(r)}
                      <small>
                        {time(r.recorded)} · {short(v.user.sites[0].name)} ·{" "}
                        {r.source} · MRN {r.patient}
                      </small>
                    </div>
                    <ArrowRight />
                  </button>
                ))
              ) : (
                <State empty="No clinical records yet." />
              )
            ) : tab === "visits" ? (
              data.encounters.map((e: any) => (
                <div className="entry" key={e.id}>
                  <Clock3 /> {e.kind} · {time(e.started)} ·{" "}
                  {e.ended ? "Completed" : "Open"}
                  {canWrite &&
                    e.ended &&
                    data.records.some(
                      (x: any) =>
                        x.encounter === e.id && x.fields && e.kind === "OPD",
                    ) && (
                      <button className="link" onClick={() => edit(e.id)}>
                        Amend
                      </button>
                    )}
                </div>
              ))
            ) : tab === "orders" ? (
              data.orders.length ? (
                data.orders.map((o: any) => (
                  <div className="entry" key={o.id}>
                    {o.kind} · {o.name} · {o.state}
                  </div>
                ))
              ) : (
                <State empty="No orders." />
              )
            ) : data.appointments.length ? (
              data.appointments.map((x: any) => (
                <div className="entry" key={x.id}>
                  {time(x.starts)} · {x.state}
                </div>
              ))
            ) : (
              <State empty="No upcoming appointments." />
            )}
          </article>
        </div>
        <div className="stack">
          {canWrite && <Refer v={v} p={p} records={data.records} />}
          <CareActions
            assisted={
              draft?.["Discharge draft"]?.encounter ===
              data.admission?.encounter
                ? draft?.["Discharge draft"]
                : undefined
            }
            data={data}
            v={v}
            visit={visit}
            done={done}
          />
          <Ward v={v} p={p} a={data.admission} />
          <Documents v={v} id={p.id} />
          <article className="card pad">
            <h2>Patient summary</h2>
            <p>
              {p.phone || "Phone not recorded"}
              <br />
              Emergency contact · {p.emergency || "Not recorded"}
            </p>
            {[
              ["AllergyIntolerance", "Allergies"],
              ["Condition", "Problem list"],
              ["CarePlan", "Care plan"],
              ["FamilyMemberHistory", "Family history"],
              ["Immunization", "Immunizations"],
            ].map(([kind, label]) => (
              <div key={kind}>
                <h3>{label}</h3>
                {history.some((x: any) => x.kind === kind) ? (
                  history
                    .filter((x: any) => x.kind === kind)
                    .map((x: any) => (
                      <p key={x.id}>
                        {x.body.relationship?.text} {item(x)}
                      </p>
                    ))
                ) : (
                  <small>Not documented</small>
                )}
              </div>
            ))}
            <h3>Pending orders</h3>
            {data.orders
              .filter((o: any) => o.state === "Ordered")
              .map((o: any) => (
                <p key={o.id}>
                  {o.name} · {time(o.ordered)}
                </p>
              ))}
            {!data.orders.some((o: any) => o.state === "Ordered") && (
              <small>No pending orders recorded</small>
            )}
          </article>
          {canWrite && current && (
            <article className="card pad">
              <Editor
                edits={edits.current}
                assisted={
                  draft?.["SOAP draft"]?.encounter === current.id &&
                  !current.ended
                    ? draft["SOAP draft"]
                    : undefined
                }
                key={current.id + "-" + (note?.revision || 0)}
                v={v}
                visit={current}
                note={note}
                done={done}
              />
            </article>
          )}
        </div>
      </div>
      {modal === "book" && (
        <Booking
          p={p}
          v={v}
          close={() => open("")}
          done={() => done("Follow-up booked.")}
        />
      )}
      {modal === "history" && (
        <Modal title="Add chart item" close={() => open("")}>
          <form
            onSubmit={async (e) => {
              const x = form(e);
              try {
                await api("visits/" + visit.id + "/history", v.site, x);
                done("History updated.");
              } catch (e: any) {
                show(e.message);
                open("");
              }
            }}
          >
            <label>
              Record type
              <select name="kind">
                {Object.entries({
                  AllergyIntolerance: "Allergy",
                  Condition: "Active problem",
                  CarePlan: "Care plan",
                  FamilyMemberHistory: "Family history",
                  Immunization: "Immunization",
                }).map(([kind, label]) => (
                  <option key={kind} value={kind}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Onset or record date
              <input
                type="date"
                name="onset"
                defaultValue={day()}
                max={day()}
                required
              />
            </label>
            <label>
              Relative (required for family history)
              <input name="relative" maxLength={60} />
            </label>
            <label>
              Documented details
              <textarea name="detail" minLength={2} maxLength={500} required />
            </label>
            <button className="primary">Add to record</button>
          </form>
        </Modal>
      )}
      {modal === "observe" && (
        <Modal title="Record observation" close={() => open("")}>
          <form
            onSubmit={async (e) => {
              const x = form(e);
              try {
                await api("visits/" + visit.id + "/observations", v.site, {
                  metric: x.metric,
                  value: Number(x.value),
                });
                choose(x.metric);
                done("Measurement recorded.");
              } catch (e: any) {
                show(e.message);
                open("");
              }
            }}
          >
            <label>
              Measurement
              <select defaultValue={metric} name="metric">
                {metrics.map((x, i) => (
                  <option key={x} value={x}>
                    {x} ·{" "}
                    {["bpm", "kg", "°C", "%", "mg/dL", "%", "mmHg", "mmHg"][i]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Value
              <input name="value" type="number" step="any" required />
            </label>
            <button className="primary">Save measurement</button>
          </form>
        </Modal>
      )}
      {modal === "detail" && (
        <Modal
          title={selected.kind + " · v" + selected.revision}
          close={() => open("")}
        >
          <p>
            {time(selected.recorded)} · {selected.author} ·{" "}
            {v.user.sites[0].name}
          </p>
          {selected.fields &&
            Object.entries(selected.fields).map(([k, val]) => (
              <p key={k}>
                <b>{k}</b>
                <br />
                {String(val)}
              </p>
            ))}
          <details>
            <summary>FHIR R4 JSON</summary>
            <pre>{JSON.stringify(selected.body, null, 2)}</pre>
          </details>
          {canWrite &&
            selected.kind === "Observation" &&
            selected.body.valueQuantity && (
              <Act
                label="Map measurement"
                v={v}
                path={"composition/" + id}
                body={{ resource: selected.id, revision: selected.revision }}
                fields={[confirm]}
                intro={
                  <p>
                    Save this exact version to local openEHR template staging
                    and download its mapping. Training use only.
                  </p>
                }
                after={(r) =>
                  download(
                    "measurement-" +
                      selected.id +
                      "-v" +
                      selected.revision +
                      ".json",
                    JSON.stringify(r, null, 2),
                  )
                }
              />
            )}
        </Modal>
      )}
    </>
  );
}
export function Delivery({ v }: { v: View }) {
  const { data, error } = useData("delivery", v.site, v.version);
  return (
    <article className="card">
      <header>
        <h2>R4 publication queue</h2>
        <button onClick={v.refresh}>Refresh</button>
      </header>
      {data?.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Site</th>
                <th>Status</th>
                <th>Resources</th>
                <th>Last delivery</th>
              </tr>
            </thead>
            <tbody>
              {data.map((x: any) => (
                <tr key={x.site + x.status}>
                  <td>{x.site}</td>
                  <td>{x.status}</td>
                  <td>{x.n}</td>
                  <td>{x.last_sent ? time(x.last_sent) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <State
          error={error}
          empty={
            data
              ? "No publications queued. Signed notes and new observations enter this queue."
              : undefined
          }
        />
      )}
    </article>
  );
}
