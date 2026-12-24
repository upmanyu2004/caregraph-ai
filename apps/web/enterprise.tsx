import { useState } from "react";
import {
  Act,
  Grid,
  options,
  confirm,
  reason,
  choices,
  mrn,
  download,
  type Field,
  Tabs,
} from "./actions";
import { State, type View, useData, day, time, money, save, api } from "./data";
import { csv } from "../../packages/contracts/index";
type Props = { v: View; d: any };
const dept = (v: View): Field => [
  "dept",
  "Department",
  options(
    v.user.departments.filter((x) => x.site === v.site),
    (x) => x.name,
  ),
];
const order = (
  v: View,
  path: string,
  op: string,
  fields: Field[] = [],
  label = op,
) => (
  <Act key={op} v={v} path={path} label={label} body={{ op }} fields={fields} />
);
function KPIs({ items }: { items: Record<string, any> }) {
  return (
    <div className="metrics">
      {Object.entries(items).map(([k, x]) => (
        <article key={k} className="card metric">
          {k}
          <strong>{x}</strong>
        </article>
      ))}
    </div>
  );
}
const staffChoice = (d: any): Field => [
  "staff",
  "Employee",
  options(d.staff, (s) => s.name + " · #" + s.id),
];
function Supplies({ v, d }: Props) {
  const [tab, set] = useState("Purchasing"),
    mgr = v.user.role === "hospital",
    inv = v.user.role === "inventory";
  const lot = (id: number, site: string) => {
    const x = d.lots.find((l: any) => l.id === id && l.site === site);
    return x ? x.name + " · " + x.lot : id;
  };
  const item: Field = [
    "item",
    "Stock lot",
    options(
      d.lots,
      (x) => x.name + " · " + x.lot + " · " + x.quantity + " units",
    ),
  ];
  const qty: Field = ["qty", "Quantity", "number"];
  const cost = d.orders
    .filter((x: any) => x.received)
    .reduce((s: number, x: any) => s + x.cost, 0);
  return (
    <>
      <KPIs
        items={{
          "Distinct lots": d.lots.length,
          "Below threshold": d.lots.filter(
            (x: any) => x.quantity <= x.threshold,
          ).length,
          "Open requests": d.orders.filter((x: any) => x.state === "Requested")
            .length,
          "Received value": money(cost),
        }}
      />
      <Tabs
        value={tab}
        set={set}
        tabs={["Purchasing", "Lots", "Movements", "Transfers", "Maintenance"]}
      />
      {tab === "Purchasing" && (
        <Grid
          title="Procurement"
          rows={d.orders}
          columns={{
            Request: (x) => "#" + x.id + " · " + x.site,
            Lot: (x) => lot(x.item, x.site),
            Dept: (x) => x.dept,
            Qty: (x) => x.qty,
            Supplier: (x) => x.supplier,
            Cost: (x) => (x.cost ? money(x.cost) : "—"),
            PO: (x) => x.po,
            Status: (x) => x.state,
          }}
          actions={(x) => {
            const path = "supplies/" + x.id;
            if (mgr && x.state === "Requested")
              return (
                <>
                  {order(v, path, "Approve")}
                  {order(v, path, "Reject")}
                </>
              );
            if (!inv) return x.approver || "—";
            return x.state === "Approved"
              ? order(
                  v,
                  path,
                  "Purchase",
                  [
                    ["supplier", "Supplier"],
                    ["cost", "Total cost in INR"],
                  ],
                  "Purchase order",
                )
              : x.state === "Ordered"
                ? order(v, path, "Receive", [confirm])
                : x.state === "Received"
                  ? order(v, path, "Issue", [confirm])
                  : "—";
          }}
        >
          {inv && (
            <Act
              v={v}
              path="supplies"
              label="Request stock"
              style="primary"
              fields={[dept(v), item, qty]}
            />
          )}
          <button
            onClick={() =>
              save(
                "procurement.csv",
                csv([
                  ["Site", "PO", "Department", "State", "Paise"],
                  ...d.orders.map((x: any) => [
                    x.site,
                    x.po || "",
                    x.dept,
                    x.state,
                    x.cost || 0,
                  ]),
                ]),
              )
            }
          >
            Export
          </button>
        </Grid>
      )}
      {tab === "Lots" && (
        <Grid
          title="Stock balances"
          rows={d.lots}
          columns={{
            Site: (x) => x.site,
            Item: (x) => x.name,
            Lot: (x) => x.lot,
            Quantity: (x) => x.quantity,
            Reorder: (x) => x.threshold,
            Expiry: (x) => x.expires,
            Status: (x) =>
              x.expires <= day()
                ? "Expired"
                : x.quantity <= x.threshold
                  ? "Reorder"
                  : x.expires <= day(30)
                    ? "Expiring"
                    : "Available",
          }}
        >
          {inv && (
            <>
              {order(
                v,
                "warehouse",
                "Register",
                [
                  ["name", "Item or equipment"],
                  ["lot", "Lot or serial number"],
                  ["threshold", "Reorder level", "number"],
                  ["expires", "Expiry or service date", "date"],
                ],
                "Register lot",
              )}
              {order(v, "warehouse", "Adjust", [
                item,
                ["qty", "Signed change", "number"],
                reason,
              ])}
            </>
          )}
        </Grid>
      )}
      {tab === "Movements" && (
        <Grid
          title="Stock ledger"
          rows={d.moves}
          columns={{
            Date: (x) => time(x.at),
            Site: (x) => x.site,
            Lot: (x) => lot(x.item, x.site),
            Change: (x) => x.delta,
            Reason: (x) => x.reason,
            Reference: (x) => x.source,
            Actor: (x) => x.actor,
          }}
        />
      )}
      {tab === "Transfers" && (
        <>
          <Grid
            title="Sent"
            rows={d.sent}
            columns={{
              Origin: (x) => x.site,
              Destination: (x) => x.destination,
              Lot: (x) => lot(x.item, x.site),
              Quantity: (x) => x.qty,
              Status: (x) => x.state,
            }}
          >
            {inv &&
              order(
                v,
                "warehouse",
                "Send",
                [
                  item,
                  qty,
                  [
                    "destination",
                    "Destination",
                    choices(
                      ...["central", "heart"].filter((s) => s !== v.site),
                    ),
                  ],
                  confirm,
                ],
                "Send transfer",
              )}
          </Grid>
          <Grid
            title="Awaiting receipt"
            rows={d.incoming}
            columns={{
              Origin: (x) => x.origin,
              Item: (x) => x.name,
              Lot: (x) => x.lot,
              Quantity: (x) => x.qty,
            }}
            actions={(x) => (
              <Act
                label="Accept transfer"
                v={v}
                path="warehouse"
                body={{ shipment: x.id, op: "Accept" }}
                fields={[confirm]}
              />
            )}
          />
        </>
      )}
      {tab === "Maintenance" && (
        <Grid
          title="Equipment maintenance"
          rows={d.maintenance}
          columns={{
            Asset: (x) => lot(x.item, x.site),
            Service: (x) => x.service,
            Due: (x) => x.due,
            Owner: (x) => x.actor,
          }}
        >
          {inv &&
            order(
              v,
              "warehouse",
              "Maintenance",
              [
                item,
                ["service", "Service record", "textarea"],
                ["due", "Next due", "date"],
              ],
              "Record maintenance",
            )}
        </Grid>
      )}
    </>
  );
}
function People({ v, d }: Props) {
  const hr = v.user.role === "hr",
    job = choices("Doctor", "Nurse", "Technician", "Administrator"),
    shifts = choices("Morning", "Evening", "Night");
  return (
    <>
      <div className="notice">
        Demonstration payroll uses monthly contract totals before deductions.
      </div>
      <KPIs
        items={{
          Staff: d.staff.length,
          "Credentials due ≤30 days": d.staff.filter(
            (s: any) => s.expires && s.expires <= day(30),
          ).length,
          "Monthly payroll": money(
            d.staff.reduce((n: number, s: any) => n + (s.salary || 0), 0),
          ),
          "Pending decisions": d.requests.filter(
            (x: any) => x.state === "Pending",
          ).length,
        }}
      />
      {d.payroll && (
        <Grid
          title="Training payroll · INR"
          rows={d.payroll}
          columns={{
            Month: (x) => x.period.slice(0, 7),
            Gross: (x) => money(x.gross),
            Deduction: (x) => money(x.deduction),
            Net: (x) => money(x.gross - x.deduction),
            Status: (x) =>
              x.approver ? "Approved by " + x.approver : "Awaiting review",
          }}
          actions={(x) => (
            <>
              <button
                className="link"
                onClick={() =>
                  download(
                    "payroll-" + x.period + ".csv",
                    csv([
                      [
                        "Staff",
                        "Contract paise",
                        "Deduction paise",
                        "Net paise",
                      ],
                      ...x.lines.map((s: any) => [
                        s.id,
                        s.salary,
                        s.deduction,
                        s.salary - s.deduction,
                      ]),
                    ]),
                  )
                }
              >
                Export
              </button>
              {!hr && !x.approver && (
                <Act
                  label="Approve payroll"
                  v={v}
                  path="payroll"
                  body={{ period: x.period, op: "Approve" }}
                  fields={[confirm]}
                  intro={
                    <p>
                      {x.period.slice(0, 7)} · {x.lines.length} contracts · Net{" "}
                      {money(x.gross - x.deduction)}. No funds move.
                    </p>
                  }
                />
              )}
            </>
          )}
        >
          {hr && (
            <Act
              v={v}
              label="Prepare month"
              path="payroll"
              body={{ op: "Prepare" }}
              intro={
                <p>
                  Snapshot current contracts for one training month. A 100 basis
                  point deduction is 1%. No taxes or bank transfers.
                </p>
              }
              fields={[
                ["period", "Month", "month"],
                ["rate", "Deduction in basis points", "number", 0],
                confirm,
              ]}
              transform={(x) => ({ ...x, period: x.period + "-01" })}
            />
          )}
        </Grid>
      )}
      <Grid
        title="Staff and contracts"
        rows={d.staff}
        columns={{
          Staff: (x) => x.name,
          Department: (x) =>
            v.user.departments.find((y) => y.id === x.dept)?.name,
          Shift: (x) => x.shift,
          Job: (x) => x.job,
          Workload: (x) => x.workload,
          Credential: (x) => x.credential,
          Expiry: (x) => x.expires,
          Pay: (x) => (x.salary ? money(x.salary) : "—"),
        }}
        actions={
          hr
            ? (x) => (
                <Act
                  v={v}
                  label="Contract"
                  path="people"
                  body={{ kind: "Contract", staff: x.id }}
                  fields={[
                    ["credential", "Credential"],
                    ["expires", "Valid until", "date"],
                    ["salary", "Monthly salary in INR"],
                  ]}
                />
              )
            : undefined
        }
      >
        {hr && (
          <Act
            v={v}
            label="Onboard"
            path="people"
            body={{ kind: "Hire" }}
            fields={[
              ["name", "Name"],
              dept(v),
              ["job", "Job", job],
              ["shift", "Assignment", shifts],
            ]}
          />
        )}
      </Grid>
      <Grid
        title="Roster, attendance & leave"
        rows={d.requests}
        columns={{
          Staff: (x) => d.staff.find((s: any) => s.id === x.staff)?.name,
          Type: (x) => x.kind,
          From: (x) => x.starts,
          Until: (x) => x.ends,
          Detail: (x) => x.detail,
          State: (x) => x.state,
        }}
        actions={(x) =>
          !hr && x.state === "Pending" ? (
            <Act
              v={v}
              label="Decide"
              path={"people/" + x.id}
              fields={[
                ["outcome", "Decision", choices("Approve", "Reject")],
                confirm,
              ]}
              transform={(data) => ({ approve: data.outcome === "Approve" })}
            />
          ) : (
            x.approver || "—"
          )
        }
      >
        {hr &&
          ["Attendance", "Shift", "Leave"].map((kind) => (
            <Act
              key={kind}
              v={v}
              label={kind}
              body={{ kind }}
              path="people"
              fields={[
                staffChoice(d),
                ["starts", "From", "date"],
                ["ends", "Through", "date"],
                [
                  "detail",
                  kind === "Shift" ? "New shift" : "Detail",
                  kind === "Shift" ? shifts : "text",
                ],
              ]}
            />
          ))}
      </Grid>
    </>
  );
}
function Insurance({ v, d }: Props) {
  const [err, show] = useState(""),
    [receipt, setReceipt] = useState("");
  return (
    <>
      <div className="notice">
        {d.exchange
          ? (d.private
              ? "Private FHIR endpoint · no insurer or bank connected. "
              : "FHIR payer · ") +
            "A matched payment response is required before approval and settlement."
          : "Sandbox insurer · decisions stay within the synthetic network."}
      </div>
      <KPIs
        items={Object.fromEntries(
          ["Requested", "Submitted", "Approved", "Settled"].map((s) => [
            s,
            d.claims.filter((x: any) => x.state === s).length,
          ]),
        )}
      />
      <Grid
        title="Patient coverage"
        rows={d.coverage}
        columns={{
          MRN: (x) => x.patient,
          Provider: (x) => x.provider,
          Policy: (x) => x.policy,
          Validity: (x) => (x.current ? "In date" : "Expired"),
          Expiry: (x) => x.expires,
        }}
        actions={(x) => (
          <Act
            v={v}
            label="Preauthorization"
            path="insurance"
            fields={[
              [
                "invoice",
                "Open invoice",
                options(
                  d.bills.filter((y: any) => y.coverage === x.id),
                  (y) => "#" + y.id + " · " + money(y.due),
                ),
              ],
              ["amount", "Claim in INR"],
              ["support", "Supporting evidence", "textarea"],
            ]}
            body={{ op: "Request", coverage: x.id }}
          />
        )}
      >
        {order(
          v,
          "insurance",
          "Coverage",
          [
            mrn,
            ["provider", "Insurer"],
            ["policy", "Policy number"],
            ["expires", "Expiry", "date"],
          ],
          "Add coverage",
        )}
      </Grid>
      {err && <div className="error">{err}</div>}
      {receipt && (
        <div className="notice" role="status">
          {receipt}
        </div>
      )}
      <Grid
        title="Claims"
        rows={d.claims}
        columns={{
          Claim: (x) => "#" + x.id,
          Invoice: (x) => x.invoice,
          Amount: (x) => money(x.amount),
          Status: (x) => x.state,
          Exchange: (x) => x.delivery || "—",
          Evidence: (x) => <div className="inlinefact">{x.support}</div>,
          Reason: (x) => x.reason,
        }}
        actions={(x) => {
          const path = "insurance/" + x.id,
            next: any = {
              Requested: "Preauthorize",
              Preauthorized: "Submit",
              Submitted: "Approve",
              Approved: "Settle",
            };
          return (
            <>
              {d.private &&
                x.state === "Submitted" &&
                x.delivery === "Delivered" && (
                  <Act
                    v={v}
                    label="Run training payer"
                    path={"training-payer/" + x.id}
                    intro={
                      <p>
                        Check the submitted coverage and balance, then post a
                        synthetic full payment response to the private exchange.
                        No insurer or bank participates.
                      </p>
                    }
                    fields={[confirm]}
                    after={(r) =>
                      setReceipt(
                        "Training response " +
                          r.response +
                          " created. Refresh to verify.",
                      )
                    }
                  />
                )}
              {d.exchange && x.state === "Settled" && (
                <Act
                  v={v}
                  label="Reconcile"
                  path={"reconcile/" + x.id}
                  fields={[confirm]}
                  after={(r) =>
                    setReceipt(
                      "Ledger matched receipt " + r.receipt + " on " + r.date,
                    )
                  }
                />
              )}
              {next[x.state] && order(v, path, next[x.state], [confirm])}
              {["Requested", "Submitted"].includes(x.state) &&
                order(v, path, "Reject", [reason])}
              {x.submitted && (
                <button
                  onClick={async () => {
                    try {
                      download(
                        "claim-" + x.id + ".json",
                        JSON.stringify(
                          await api(path + "/fhir", v.site),
                          null,
                          2,
                        ),
                      );
                    } catch (e: any) {
                      show(e.message);
                    }
                  }}
                >
                  FHIR
                </button>
              )}
            </>
          );
        }}
      />
    </>
  );
}
import { Archive } from "./archive";
function Procedures({ v, d }: Props) {
  const surgeon = v.user.role === "surgeon",
    radiology = v.user.role === "radiology";
  const times: Field[] = [
    ["starts", "Start · IST (15-minute intervals)", "datetime-local"],
    ["minutes", "Duration in minutes", "number", 60],
  ];
  const theatre: Field[] = [
    ["room", "Room", choices("Theatre 1", "Theatre 2")],
    ["staff", "Team member", options(d.staff, (x) => x.name)],
    ...times,
  ];
  const encounter: Field = [
    "encounter",
    "Source encounter",
    options(d.visits, (x) => "#" + x.id + " · " + x.name + " · " + x.kind),
  ];
  const team = (x: any) => ({ ...x, team: [Number(x.staff)] });
  return (
    <>
      <div className="notice">
        Synthetic studies and operator-entered reports. No image analysis. All
        scheduled times use IST.
      </div>
      <Grid
        title="Cases and worklists"
        rows={d.cases}
        columns={{
          Case: (x) => "#" + x.id,
          MRN: (x) => x.patient,
          Service: (x) => x.service,
          Room: (x) => x.room,
          Start: (x) => (x.starts ? time(x.starts) : "—"),
          State: (x) => x.state,
          Detail: (x) => (
            <div className="inlinefact">
              {x.docs.indication}
              {x.kind === "Imaging" && d.archive && (
                <small>
                  {x.docs.archive
                    ? "Archive verified · " + x.docs.archive.series + " series"
                    : "PACS · Patient ID " +
                      v.site +
                      "-" +
                      x.patient +
                      " · Accession CG" +
                      x.id}
                </small>
              )}
              <small>{x.docs.report}</small>
            </div>
          ),
        }}
        actions={(x) => {
          const path = "procedures/" + x.id,
            s = x.kind === "Surgery";
          if ((s && !surgeon) || (!s && !radiology)) return "—";
          return (
            <>
              {radiology &&
                !s &&
                d.preview &&
                ["Scheduled", "Documented", "Final"].includes(x.state) && (
                  <Archive v={v} x={x} key={v.site + "-" + x.id} />
                )}
              {["Ordered", "Scheduled"].includes(x.state) && (
                <Act
                  v={v}
                  path={path}
                  label={x.starts ? "Move" : "Schedule"}
                  body={{ op: "Schedule", room: x.service }}
                  fields={[...(s ? theatre : times), confirm]}
                  transform={s ? team : undefined}
                />
              )}
              {s &&
                x.state === "Scheduled" &&
                order(v, path, "Prepare", [
                  [
                    "recovery",
                    "Recovery bed",
                    options(d.beds, (b) => "Room " + b.room + " · Bed " + b.id),
                  ],
                  ["equipment", "Equipment readiness verified", "check"],
                  ["preop", "Preoperative checklist complete", "check"],
                  confirm,
                ])}
              {(s ? x.state === "Ready" : x.state === "Scheduled") && (
                <Act
                  v={v}
                  label="Document"
                  path={path}
                  body={{ op: "Document" }}
                  fields={
                    s
                      ? [
                          ["anesthesia", "Anesthesia", "textarea"],
                          ["report", "Operative notes", "textarea"],
                          ["postop", "Recovery plan", "textarea"],
                          confirm,
                        ]
                      : [
                          ["uid", "Study UID · urn:oid:1.2.…"],
                          ["report", "Radiology report", "textarea"],
                          confirm,
                        ]
                  }
                />
              )}
              {x.state === "Documented" && (
                <Act
                  v={v}
                  path={path}
                  label="Verify & release"
                  intro={<pre>{JSON.stringify(x.docs, null, 2)}</pre>}
                  body={{ op: "Finalize" }}
                  fields={[confirm]}
                />
              )}
              {["Ordered", "Scheduled", "Ready"].includes(x.state) &&
                order(v, path, "Cancel", [confirm])}
            </>
          );
        }}
      >
        {!radiology && (
          <Act
            v={v}
            path="procedures"
            label="Order imaging"
            body={{ kind: "Imaging" }}
            fields={[
              encounter,
              [
                "service",
                "Modality",
                choices("CT", "MRI", "X-ray", "Ultrasound"),
              ],
              ["indication", "Indication", "textarea"],
              confirm,
            ]}
          />
        )}
        {surgeon && (
          <Act
            v={v}
            path="procedures"
            label="Book theatre"
            body={{ kind: "Surgery" }}
            fields={[
              encounter,
              ["service", "Procedure"],
              ["indication", "Indication", "textarea"],
              ...theatre,
              confirm,
            ]}
            transform={team}
          />
        )}
      </Grid>
      <article className="card pad">
        <h2>Room schedule</h2>
        {d.cases
          .filter((x: any) => x.starts && x.state !== "Cancelled")
          .sort((a: any, b: any) => a.starts.localeCompare(b.starts))
          .map((x: any) => (
            <div key={x.id} className="orderrow">
              <b>
                {time(x.starts)} – {time(x.ends)} · {x.room}
              </b>
              <div className="bar" style={{ width: "100%", marginTop: 10 }}>
                <i
                  style={{
                    marginLeft:
                      (((new Date(x.starts).getUTCHours() + 5.5) % 24) / 24) *
                        80 +
                      "%",
                    width:
                      Math.min(
                        19,
                        ((Date.parse(x.ends) - Date.parse(x.starts)) /
                          3600000 /
                          24) *
                          100,
                      ) + "%",
                  }}
                />
              </div>
              <small>
                {x.service} ·{" "}
                {x.team
                  ?.map(
                    (id: number) => d.staff.find((s: any) => s.id === id)?.name,
                  )
                  .join(", ")}
              </small>
            </div>
          ))}
        {!d.cases.length && <p>No scheduled cases.</p>}
      </article>
    </>
  );
}
function Emergency({ v, d }: Props) {
  const beds = d.beds.filter((b: any) => b.state === "Available"),
    cases = d.cases;
  return (
    <>
      <KPIs
        items={{
          "In queue": cases.filter((x: any) => x.state === "Waiting").length,
          "In care": cases.filter((x: any) => x.state === "In care").length,
          "Available beds": beds.length,
          "Admissions requested": cases.filter((x: any) => x.state === "Admit")
            .length,
        }}
      />
      <Grid
        title="Emergency department"
        rows={cases}
        columns={{
          MRN: (x) => x.patient,
          Arrival: (x) => x.arrival,
          Wait: (x) =>
            x.state === "Waiting"
              ? Math.max(
                  0,
                  Math.floor((Date.now() - Date.parse(x.arrived)) / 60000),
                ) + " min"
              : "—",
          Triage: (x) => x.triage,
          Bed: (x) => x.bed,
          State: (x) => x.state,
          Notes: (x) => <div className="inlinefact">{x.note}</div>,
        }}
        actions={(x) =>
          ["In care", "Waiting"].includes(x.state) && (
            <Act
              v={v}
              path={"emergency/" + x.id}
              label="Coordinate"
              fields={[
                [
                  "op",
                  "Action",
                  choices(
                    ...(!x.bed ? ["Bed"] : []),
                    "Note",
                    "Rapid lab",
                    "Admit",
                    "Transfer",
                    "Close",
                  ),
                ],
                [
                  "bed?",
                  "Bed for allocation",
                  options(beds, (b) => "Room " + b.room + " · Bed " + b.id),
                ],
                ["detail", "Clinical or transfer note", "textarea"],
                confirm,
              ]}
            />
          )
        }
      >
        <Act
          v={v}
          path="emergency"
          label="Emergency arrival"
          fields={[
            mrn,
            ["arrival", "Arrival and ambulance details"],
            ["triage", "Clinician-assigned category"],
            ["note", "Presentation", "textarea"],
            ["confirmed", "I assigned the triage category.", "check"],
          ]}
        />
      </Grid>
    </>
  );
}
export function Enterprise({ v, page }: { v: View; page: string }) {
  const { data, error } = useData(page, v.site, v.version);
  if (!data) return <State error={error} />;
  const Screen = (
    {
      supplies: Supplies,
      people: People,
      insurance: Insurance,
      procedures: Procedures,
      emergency: Emergency,
    } as any
  )[page];
  return <Screen v={v} d={data} />;
}
