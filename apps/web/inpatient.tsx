import { useEffect, useRef, useState } from "react";
import { Label } from "./labels";
import JsBarcode from "jsbarcode";
import {
  Act,
  Grid,
  options,
  choices,
  confirm,
  reason,
  download,
  type Field,
} from "./actions";
import {
  type View,
  State,
  useData,
  Modal,
  money,
  time,
  day,
  save,
} from "./data";
import { csv } from "../../packages/contracts/index";
export function Ward({ v, p, a }: { v: View; p: any; a: any }) {
  const { data, error } = useData("bedside/" + p.id, v.site, v.version);
  const doctor = v.user.permissions.includes("document");
  const { data: allocation } = useData(
    doctor && a?.state === "Admitted" ? "allocation/" + p.id : "",
    v.site,
    v.version,
  );
  if (!data) return <State error={error} />;
  const path = "bedside/" + a?.id,
    detail: Field = ["detail", "Notes", "textarea"];
  const call = (kind: string, fields: Field[] = [], label = kind) => (
    <Act
      key={kind}
      v={v}
      label={label}
      path={path}
      body={{ kind }}
      fields={[...fields, detail, confirm]}
    />
  );
  const active = a?.state === "Admitted";
  if (!data.admissions.length && !data.medications.length) return null;
  return (
    <article className="card">
      <header>
        <h2>Inpatient record</h2>
        {active && (
          <Label
            title="Wristband"
            value={"P-" + v.site + "-" + p.id + "-" + a.id}
          />
        )}
      </header>
      {active && (
        <div className="pad">
          <div className="row wrap">
            {doctor &&
              allocation &&
              call("Transfer", [
                [
                  "bed",
                  "Destination",
                  options(
                    allocation.beds,
                    (x) => x.name + " · Room " + x.room + " · Bed " + x.id,
                  ),
                ],
              ])}
            {call("Handover", [
              [
                "nurse",
                "Receiving nurse",
                options(
                  data.nurses.filter((s: any) => s.id !== a.nurse),
                  (x) => x.name + " · " + x.shift,
                ),
              ],
            ])}
            {doctor ? call("Treatment note") : call("Shift note")}
            {call("Care activity")}
            {call("Discharge plan")}
            {call("Escalation")}
            {call("Fluid balance", [
              ["intake", "Intake (mL)", "decimal"],
              ["output", "Output (mL)", "decimal"],
            ])}
          </div>
        </div>
      )}
      <details open>
        <summary>Medication history · {data.medications.length}</summary>
        {data.medications.map((o: any) => (
          <div className="orderrow" key={o.id}>
            <b>
              {o.name} · #{o.id}
            </b>
            <p>{o.instructions || "Instructions unavailable"}</p>
            <small>
              {o.state} · {o.lot || "No dispensed lot"}
            </small>
            {active &&
              !doctor &&
              o.encounter === a.encounter &&
              o.state === "Dispensed" &&
              o.lot && (
                <Act
                  v={v}
                  label="Record administration"
                  path={path}
                  body={{ kind: "Administration", order: o.id }}
                  intro={
                    <p>
                      {p.name} · {o.name} · {o.instructions}
                    </p>
                  }
                  fields={[
                    ["band", "Scan patient wristband"],
                    ["pack", "Scan dispensed pack"],
                    ["lot", "Enter dispensed lot"],
                    detail,
                    [
                      "verified",
                      "I verified the patient, signed order, medication, lot, dose, route and time.",
                      "check",
                    ],
                  ]}
                />
              )}
          </div>
        ))}
      </details>
      <details>
        <summary>
          Admissions and handovers · {data.events.length} events
        </summary>
        {data.admissions.map((x: any) => (
          <p key={x.id}>
            #{x.id} · {x.state} · Bed {x.bed || "pending"} · {time(x.requested)}
          </p>
        ))}
        {data.events.map((x: any) => (
          <div className="orderrow" key={x.id}>
            <strong>
              {x.kind} · {x.actor}
            </strong>
            <small>
              {time(x.at)} · #{x.admission}
            </small>
            <p>
              {x.details.detail}{" "}
              {x.kind === "Fluid balance"
                ? " · Net " + (x.details.intake - x.details.output) + " mL"
                : x.kind === "Handover"
                  ? " · " + x.details.from + " → " + x.details.nurse
                  : x.kind === "Transfer"
                    ? " · " + x.details.from + " → " + x.details.bed
                    : ""}
            </p>
          </div>
        ))}
      </details>
    </article>
  );
}
export function Lots({ v }: { v: View }) {
  const { data, error } = useData("lots", v.site, v.version);
  if (!data) return <State error={error} />;
  return (
    <Grid
      title="Lot inventory"
      rows={data}
      columns={{
        Item: (x) => x.name,
        Lot: (x) => x.lot,
        Available: (x) => x.quantity,
        Threshold: (x) => x.threshold,
        Expiry: (x) => x.expires,
        Status: (x) =>
          x.expires <= day()
            ? "Expired"
            : x.quantity <= x.threshold
              ? "Low stock"
              : x.expires <= day(30)
                ? "Expiring soon"
                : "In stock",
      }}
    />
  );
}
export function Specimen({ v, x }: { v: View; x: any }) {
  const [open, set] = useState(false);
  const code = useRef<SVGSVGElement>(null);
  const { data } = useData(
    open ? "corrections/" + x.id : "",
    v.site,
    v.version,
  );
  useEffect(() => {
    if (open && code.current && x.sample)
      JsBarcode(code.current, x.sample, {
        format: "CODE128",
        height: 52,
        width: 1.5,
      });
  }, [open, x.sample]);
  if (!x.sample) return <>—</>;
  const unit = x.item === "HbA1c" ? "%" : "mg/dL";
  return (
    <>
      <button className="link" onClick={() => set(true)}>
        {x.sample}
      </button>
      {open && (
        <Modal title={x.item} close={() => set(false)}>
          <div className="printlabel">
            <b>
              MRN {x.patient} · Order {x.id}
            </b>
            <br />
            <svg ref={code} />
            <p>
              {x.state} ·{" "}
              {x.result != null ? x.result + " " + unit : "Result pending"}
            </p>
          </div>
          <div className="row wrap">
            <button onClick={() => window.print()}>Print barcode</button>
            {x.state === "Published" && x.result != null && (
              <>
                <button
                  onClick={() =>
                    download(
                      x.sample + ".txt",
                      "Synthetic laboratory report\n" +
                        x.sample +
                        " · MRN " +
                        x.patient +
                        "\n" +
                        x.item +
                        " · " +
                        x.result +
                        " " +
                        unit,
                    )
                  }
                >
                  Download report
                </button>
                <Act
                  v={v}
                  path={"corrections/" + x.id}
                  label="Correct result"
                  fields={[
                    ["value", "New value · " + unit, "decimal"],
                    reason,
                    confirm,
                  ]}
                />
              </>
            )}
          </div>
          {data?.map((r: any) => (
            <p key={r.revision}>
              v{r.revision} · {r.value} {unit} · {r.actor} · {r.reason}
            </p>
          ))}
        </Modal>
      )}
    </>
  );
}
export function Turnover({ v, rows }: { v: View; rows: any[] }) {
  return (
    <Act
      v={v}
      label="Update bed status"
      path="beds/:bed"
      fields={[
        [
          "bed",
          "Bed",
          options(
            rows.filter((x) => x.state !== "Occupied"),
            (x) => x.ward + " · " + x.id + " · " + x.state,
          ),
        ],
        [
          "state",
          "Next state",
          choices("Available", "Reserved", "Maintenance", "Cleaning"),
        ],
        confirm,
      ]}
      intro={
        <p>
          Release a cleaned, repaired or reserved bed to Available. Occupied
          beds are released by transfer or discharge.
        </p>
      }
    />
  );
}
export function Ledger({ v, x }: { v: View; x: any }) {
  const [open, set] = useState(false);
  const { data, error } = useData(
    open ? "ledger/" + x.id : "",
    v.site,
    v.version,
  );
  return (
    <>
      <button className="link" onClick={() => set(true)}>
        #{x.id}
      </button>
      {open && (
        <Modal title={"Invoice #" + x.id} close={() => set(false)}>
          <p>
            {x.person} · {money(x.amount)} · {money(x.amount - x.paid)}{" "}
            outstanding
          </p>
          {data ? (
            <>
              {data.map((r: any) => (
                <p key={r.id}>
                  {time(r.paid)} · {r.kind} · {money(r.amount)}
                </p>
              ))}
              <div className="row wrap">
                <Act
                  v={v}
                  label="Request adjustment"
                  path={"adjustments/" + x.id}
                  fields={[
                    ["kind", "Type", choices("Refund", "Discount")],
                    ["amount", "INR amount"],
                    reason,
                  ]}
                />
                <button
                  onClick={() =>
                    save(
                      "invoice-" + x.id + ".csv",
                      csv([
                        ["Date", "Kind", "Amount INR", "Reference"],
                        ...data.map((r: any) => [
                          r.paid,
                          r.kind,
                          (r.amount / 100).toFixed(2),
                          r.reference || r.id,
                        ]),
                      ]),
                    )
                  }
                >
                  Export ledger
                </button>
              </div>
            </>
          ) : (
            <State error={error} />
          )}
        </Modal>
      )}
    </>
  );
}
export function Settlements({ v }: { v: View }) {
  const { data, error } = useData("settlements", v.site, v.version);
  if (!data) return <State error={error} />;
  const admin = v.user.role === "hospital";
  return (
    <>
      <Grid
        title="Adjustment review"
        rows={data.requests}
        columns={{
          Invoice: (x) => "#" + x.invoice,
          Kind: (x) => x.kind,
          Amount: (x) => money(x.amount),
          Reason: (x) => <div className="inlinefact">{x.reason}</div>,
          Status: (x) => x.state,
          Reviewer: (x) => x.reviewer,
        }}
        actions={(x) =>
          admin && x.state === "Pending" ? (
            <Act
              v={v}
              path={"adjustments/" + x.id + "/review"}
              label="Decide"
              fields={[
                ["outcome", "Decision", choices("Approve", "Reject")],
                confirm,
              ]}
              transform={(y) => ({ approve: y.outcome === "Approve" })}
            />
          ) : (
            x.actor
          )
        }
      />
      <Grid
        title="Hospital tariffs"
        rows={data.rates}
        empty={
          "Consultation " +
          money(data.base) +
          " · other services use baseline rates."
        }
        columns={{ Service: (x) => x.service, Price: (x) => money(x.amount) }}
      >
        {admin && (
          <Act
            v={v}
            label="Set tariff"
            path="rates"
            fields={[
              [
                "service",
                "Service",
                choices(
                  "Consultation",
                  "Admission",
                  "Blood glucose",
                  "HbA1c",
                  "Demo medication A",
                  "Demo medication B",
                  "Procedure",
                  "Surgery",
                  "Imaging",
                ),
              ],
              ["amount", "INR price"],
              confirm,
            ]}
          />
        )}
      </Grid>
    </>
  );
}
