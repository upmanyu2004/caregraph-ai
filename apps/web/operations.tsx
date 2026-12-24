import { useState, type FormEvent } from "react";
import {
  FlaskConical,
  BedDouble,
  ClipboardCheck,
  HeartPulse,
  Check,
} from "lucide-react";
import {
  api,
  type View,
  Modal,
  State,
  SearchBox,
  useData,
  Pager,
  query,
  money,
  time,
} from "./data";
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
};
import { Label } from "./labels";
import { Lots, Specimen, Ledger } from "./inpatient";
import { Act, reason, confirm } from "./actions";
export function Worklist({ v }: { v: View }) {
  const role = v.user.role,
    billing = role === "billing",
    lab = role === "laboratory";
  const [q, set] = useState(""),
    [n, page] = useState(1),
    [action, choose] = useState<any>(),
    [error, show] = useState(""),
    [msg, notify] = useState(""),
    [busy, lock] = useState(false);
  const state = useData("worklist?" + query({ page: n, q }), v.site, v.version);
  const open = (x: any, op: string) => {
    show("");
    choose({ ...x, op, ref: crypto.randomUUID() });
  };
  const close = () => choose(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const x = fields(e);
    lock(true);
    try {
      const r = billing
        ? await api("invoices/" + action.id + "/payment", v.site, {
            amount: x.amount,
            reference: action.ref,
          })
        : await api("orders/" + action.id + "/step", v.site, {
            op: action.op,
            confirmed: true,
            ...(x.value ? { value: Number(x.value) } : {}),
          });
      notify(
        billing
          ? "Sandbox payment recorded. No funds moved."
          : "Order #" +
              action.id +
              " · " +
              r.state +
              (r.lot ? " · " + r.lot : ""),
      );
      close();
      v.refresh();
    } catch (e: any) {
      show(e.message);
    } finally {
      lock(false);
    }
  };
  return (
    <>
      {billing && (
        <div className="notice">
          <FlaskConical /> Sandbox payments only. No real funds are transferred.
        </div>
      )}
      {msg && (
        <div className="notice" role="status">
          <Check />
          {msg}
        </div>
      )}
      <article className="card">
        <header className="wrap">
          <h2>
            {lab
              ? "Specimen worklist"
              : billing
                ? "Invoice ledger"
                : "Prescription queue"}
          </h2>
          <div className="row wrap">
            <SearchBox
              q={q}
              placeholder="Search name, MRN or ID"
              set={(x) => {
                set(x);
                page(1);
              }}
            />
            <button onClick={v.refresh}>Refresh</button>
          </div>
        </header>
        {state.data?.rows.length ? (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {(billing
                      ? [
                          "Invoice",
                          "Patient",
                          "Service",
                          "Amount",
                          "Paid",
                          "Due",
                          "Action",
                        ]
                      : [
                          "Order",
                          "Patient",
                          "Item",
                          lab ? "Sample" : "Lot",
                          "Status",
                          "Action",
                        ]
                    ).map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.data.rows.map((x: any) => {
                    const op = billing
                      ? "payment"
                      : lab
                        ? (
                            {
                              Ordered: "collect",
                              Collected: "process",
                              Processing: "result",
                            } as any
                          )[x.state]
                        : x.state === "Ordered" && x.instructions
                          ? "verify"
                          : x.state === "Verified"
                            ? "dispense"
                            : null;
                    return (
                      <tr key={x.id}>
                        <td>
                          {billing ? <Ledger v={v} x={x} /> : "#" + x.id}
                          <small>{time(x.issued || x.ordered)}</small>
                        </td>
                        <td>
                          {x.person}
                          <small>MRN {x.patient}</small>
                        </td>
                        {billing ? (
                          <>
                            <td>{x.description}</td>
                            <td>{money(x.amount)}</td>
                            <td>{money(x.paid)}</td>
                            <td>{money(x.amount - x.paid)}</td>
                            <td>
                              {x.amount > x.paid ? (
                                <button onClick={() => open(x, op)}>
                                  Record payment
                                </button>
                              ) : (
                                <span className="pill">Paid</span>
                              )}
                            </td>
                          </>
                        ) : (
                          <>
                            <td>
                              {x.item}
                              <small>
                                {x.result != null
                                  ? x.result +
                                    (x.item === "HbA1c" ? " %" : " mg/dL")
                                  : ""}
                              </small>
                            </td>
                            <td>
                              {lab ? <Specimen v={v} x={x} /> : x.lot || "—"}
                              {!lab && x.state === "Dispensed" && x.lot && (
                                <Label
                                  title="Pack label"
                                  value={"RX-" + v.site + "-" + x.id}
                                />
                              )}
                              {lab && x.state === "Processing" && (
                                <Act
                                  v={v}
                                  label="Import reading"
                                  path={"instrument/" + x.id}
                                  intro={
                                    <p>
                                      Device JSON for {x.sample} · MRN{" "}
                                      {x.patient}. The value goes to clinician
                                      verification.
                                    </p>
                                  }
                                  fields={[
                                    ["reading", "Device export", "device"],
                                    confirm,
                                  ]}
                                />
                              )}
                              {!lab && x.state === "Dispensed" && x.lot && (
                                <Act
                                  v={v}
                                  label="Return"
                                  path={"returns/" + x.id}
                                  fields={[
                                    reason,
                                    [
                                      "confirmed",
                                      "I verified this sealed pack is eligible to return to stock.",
                                      "check",
                                    ],
                                  ]}
                                />
                              )}
                            </td>
                            <td>
                              <span className="pill">{x.state}</span>
                            </td>
                            <td>
                              {op ? (
                                <button onClick={() => open(x, op)}>
                                  {
                                    (
                                      {
                                        collect: "Collect sample",
                                        process: "Process",
                                        result: "Enter result",
                                        verify: "Review prescription",
                                        dispense: "Dispense",
                                      } as any
                                    )[op]
                                  }
                                </button>
                              ) : !lab && x.state === "Ordered" ? (
                                "Missing instructions"
                              ) : x.state === "Pending Verification" ||
                                x.state === "Verified" ? (
                                "Clinician review"
                              ) : (
                                "—"
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager page={n} total={state.data.total} set={page} />
          </>
        ) : (
          <State
            error={state.error}
            empty={state.data ? "No matching items." : undefined}
          />
        )}
      </article>
      {!lab && !billing && <Lots v={v} />}
      {action && (
        <Modal
          title={billing ? "Sandbox payment" : "Review order #" + action.id}
          close={close}
        >
          <p>
            {action.person} · MRN {action.patient}
          </p>
          <form onSubmit={submit}>
            {billing ? (
              <label>
                Amount in INR · due {money(action.amount - action.paid)}
                <input
                  required
                  name="amount"
                  step=".01"
                  min=".01"
                  type="number"
                  max={(action.amount - action.paid) / 100}
                  defaultValue={((action.amount - action.paid) / 100).toFixed(
                    2,
                  )}
                />
              </label>
            ) : (
              <>
                <b>{action.item}</b>
                {action.instructions && <p>{action.instructions}</p>}
                {action.sample && <p>Sample {action.sample}</p>}
                {action.op === "result" && (
                  <label>
                    {action.item} · {action.item === "HbA1c" ? "%" : "mg/dL"}
                    <input
                      required
                      name="value"
                      type="number"
                      min="0"
                      step="any"
                    />
                  </label>
                )}
                {action.op === "dispense" && (
                  <p>
                    One pack will be issued from the earliest unexpired lot with
                    available stock. The hospital tariff applies.
                  </p>
                )}
                <label className="check">
                  <input type="checkbox" required />I checked the patient, order
                  and {lab ? "sample details" : "dispensing details"}.
                </label>
              </>
            )}
            {error && <div className="error">{error}</div>}
            <button className="primary" disabled={busy}>
              {billing ? "Record sandbox payment" : "Confirm " + action.op}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
function Allocation({ v, id }: { v: View; id: number }) {
  const { data, error } = useData("allocation/" + id, v.site);
  if (!data) return <State error={error} />;
  return (
    <>
      <label>
        Ward, room and bed
        <select name="bed" required>
          <option value="">Select available bed</option>
          {data.beds.map((b: any) => (
            <option key={b.id} value={b.id}>
              {b.name} · Room {b.room} · Bed {b.id}
            </option>
          ))}
        </select>
      </label>
      <label>
        Assigned nurse
        <select required name="nurse">
          {data.nurses.map((s: any) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.shift}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
export function CareActions({
  assisted,
  data,
  v,
  visit,
  done,
}: {
  assisted?: any;
  data: any;
  v: View;
  visit: any;
  done: (msg: string) => void;
}) {
  const [op, set] = useState(""),
    [selected, pick] = useState<any>(),
    [error, show] = useState(""),
    [busy, lock] = useState(false);
  const nurse = v.user.role === "nurse",
    a = data.admission,
    p = data.patient;
  const open = (key: string, o?: any) => {
    show("");
    set(key);
    pick(o);
  };
  const encounter = visit?.id || a?.encounter;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const x = fields(e);
    let path = "",
      body: any;
    if (op === "nursing") {
      path = "nursing/" + a.id;
      body = { value: Number(x.value) };
    } else if (op === "order") {
      path = "orders/" + x.encounter;
      body = {
        kind: x.kind.startsWith("Demo") ? "Prescription" : "Laboratory",
        item: x.kind,
        instructions: x.instructions,
        authorized: true,
      };
    } else if (["verify", "publish"].includes(op)) {
      path = "orders/" + selected.id + "/step";
      body = { op, confirmed: true };
    } else {
      path = "admissions/" + (op === "request" ? p.id : a.id);
      body =
        op === "request"
          ? { op }
          : op === "allocate"
            ? { op, bed: x.bed, nurse: x.nurse }
            : {
                op,
                reviewed: true,
                review: assisted?.id,
                fields: {
                  subjective: x.subjective,
                  objective: x.objective,
                  assessment: x.assessment,
                  plan: x.plan,
                },
              };
    }
    lock(true);
    try {
      await api(path, v.site, body);
      set("");
      done(
        (
          {
            nursing: "Observation recorded.",
            order: "Order placed.",
            request: "Admission requested.",
            allocate: "Bed and nurse assigned.",
            discharge:
              "Signed discharge summary saved. Bed released for cleaning.",
            verify: "Lab result verified.",
            publish: "Lab result published to the chart.",
          } as any
        )[op],
      );
    } catch (e: any) {
      show(e.message);
    } finally {
      lock(false);
    }
  };
  return (
    <article className="card pad careactions">
      <div className="row">
        <BedDouble />
        <h2>Care coordination</h2>
      </div>
      <p>
        {a
          ? a.state + (a.bed ? " · Bed " + a.bed + " · " + a.nurse_name : "")
          : "No active admission"}
      </p>
      <div className="row wrap">
        {nurse ? (
          a && (
            <button className="primary" onClick={() => open("nursing")}>
              <HeartPulse />
              Record pulse
            </button>
          )
        ) : (
          <>
            {!a ? (
              <button onClick={() => open("request")}>Request admission</button>
            ) : a.state === "Requested" ? (
              <button onClick={() => open("allocate")}>Allocate bed</button>
            ) : (
              <button onClick={() => open("discharge")}>Discharge</button>
            )}
            {encounter && (
              <button className="primary" onClick={() => open("order")}>
                Place order
              </button>
            )}
          </>
        )}
      </div>
      {data.orders.map((o: any) => (
        <div className="orderrow" key={o.id}>
          <b>
            {o.name} · #{o.id}
          </b>
          <small>
            {o.state}
            {o.result != null
              ? " · " + o.result + (o.name === "HbA1c" ? " %" : " mg/dL")
              : ""}
            {o.sample ? " · " + o.sample : ""}
          </small>
          {o.instructions && <p>{o.instructions}</p>}
          {!nurse &&
            o.kind === "Laboratory" &&
            ["Pending Verification", "Verified"].includes(o.state) && (
              <button
                onClick={() =>
                  open(o.state === "Verified" ? "publish" : "verify", o)
                }
              >
                {o.state === "Verified" ? "Publish result" : "Verify result"}
              </button>
            )}
        </div>
      ))}
      {op && (
        <Modal
          title={
            (
              {
                request: "Request admission",
                allocate: "Allocate bed and nurse",
                discharge: "Discharge summary",
                order: "Authorize order",
                verify: "Verify lab result",
                publish: "Publish lab result",
                nursing: "Record nursing observation",
              } as any
            )[op]
          }
          close={() => set("")}
        >
          <p>
            {p.name} · MRN {p.id} · {p.department}
          </p>
          <form onSubmit={submit}>
            {op === "nursing" && (
              <label>
                Heart rate · bpm
                <input required type="number" name="value" min="0" step="any" />
              </label>
            )}
            {op === "allocate" && <Allocation v={v} id={p.id} />}
            {op === "order" && (
              <>
                <label>
                  Encounter
                  <select name="encounter">
                    {visit && <option value={visit.id}>OPD #{visit.id}</option>}
                    {a?.encounter && (
                      <option value={a.encounter}>IPD #{a.encounter}</option>
                    )}
                  </select>
                </label>
                <label>
                  Catalog item
                  <select name="kind">
                    <option value="Blood glucose">
                      Blood glucose · laboratory
                    </option>
                    <option value="HbA1c">HbA1c · laboratory</option>
                    <option value="Demo medication B">
                      Demo medication B · one pack
                    </option>
                    <option value="Demo medication A">
                      Demo medication A · one pack
                    </option>
                  </select>
                </label>
                <label>
                  Clinician instructions
                  <textarea
                    name="instructions"
                    required
                    minLength={3}
                    maxLength={400}
                  />
                </label>
              </>
            )}
            {op === "discharge" &&
              ["subjective", "objective", "assessment", "plan"].map((s, i) => (
                <label key={s}>
                  {
                    [
                      "Reason for admission",
                      "Hospital course",
                      "Assessment at discharge",
                      "Follow-up plan",
                    ][i]
                  }
                  <textarea
                    defaultValue={assisted?.draft[s] || ""}
                    required
                    name={s}
                    maxLength={2500}
                  />
                </label>
              ))}
            {selected && (
              <div className="notice">
                {selected.sample} · {selected.name} · {selected.result}{" "}
                {selected.name === "HbA1c" ? "%" : "mg/dL"}
              </div>
            )}
            <label className="check">
              <input type="checkbox" required />I reviewed this patient and
              authorize this action.
            </label>
            {error && <div className="error">{error}</div>}
            <button className="primary" disabled={busy}>
              <ClipboardCheck />
              Confirm {op}
            </button>
          </form>
        </Modal>
      )}
    </article>
  );
}
