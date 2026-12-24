import { useState } from "react";
import {
  Act,
  confirm,
  choices,
  Grid,
  type Field,
  Tabs,
  reason,
} from "./actions";
import { type View, useData, State, Modal, time, api, Select } from "./data";
import { rules } from "../../packages/workflows";
import { ArrowRight, CheckCircle2, CornerDownRight } from "lucide-react";
import "../../packages/ui/exchange.css";
export function Refer({ v, p, records }: { v: View; p: any; records: any[] }) {
  const { data } = useData("documents/" + p.id, v.site, v.version);
  const [open, set] = useState(false),
    [error, show] = useState("");
  const released = records.filter(
    (x, i) =>
      x.patient === p.id &&
      x.body.docStatus !== "preliminary" &&
      records.findIndex(
        (y) => y.id === x.id && y.body.docStatus !== "preliminary",
      ) === i,
  );
  return (
    <>
      <button onClick={() => set(true)}>Refer patient</button>
      {open && (
        <Modal title={"Refer " + p.name} close={() => set(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await api("referrals", v.site, {
                  patient: p.id,
                  destination: f.get("destination"),
                  summary: f.get("summary"),
                  reason: f.get("reason"),
                  selected: f.getAll("selected"),
                  files: f.getAll("files"),
                  confirmed: true,
                });
                set(false);
                v.go("referrals");
              } catch (e: any) {
                show(e.message);
              }
            }}
          >
            <label>
              Destination
              <select name="destination" required>
                {["central", "community", "heart"]
                  .filter((h) => h !== v.site)
                  .map((h) => (
                    <option key={h}>{h}</option>
                  ))}
              </select>
            </label>
            <label>
              Reason
              <textarea name="reason" required />
            </label>
            <label>
              Relevant history
              <textarea name="summary" required />
            </label>
            <b>Share selected records only</b>
            {released.map((x) => (
              <label className="check" key={x.id}>
                <input type="checkbox" name="selected" value={x.id} />
                {x.kind} · {x.body.code?.text || x.id} · {time(x.recorded)}
              </label>
            ))}
            {data?.files.map((x: any) => (
              <label className="check" key={x.id}>
                <input type="checkbox" name="files" value={x.id} />
                {x.title}
              </label>
            ))}
            <label className="check">
              <input required type="checkbox" />I reviewed the disclosure and
              recipient.
            </label>
            {error && <div className="error">{error}</div>}
            <button className="primary">Send referral</button>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Referrals({ v }: { v: View }) {
  const { data, error } = useData("referrals", v.site, v.version);
  if (!data) return <State error={error} />;
  return (
    <article className="card">
      <header>
        <h2>Referral journeys</h2>
        <button onClick={v.refresh}>Refresh</button>
      </header>
      {!data.length && (
        <p className="pad">
          No referrals. The patient grants a destination in Privacy & sharing
          before the clinician sends a referral from the chart.
        </p>
      )}
      {data.map((r: any) => {
        const path = "referrals/" + r.id;
        const op = (op: string, fields: Field[] = []) => (
          <Act
            key={op}
            v={v}
            body={{ op }}
            path={path}
            label={op}
            fields={[...fields, confirm]}
          />
        );
        return (
          <section className="journey" key={r.id}>
            <div className="row wrap">
              <b>
                #{r.id} · {r.name}
              </b>
              <span className="pill">{r.state}</span>
              <small>{time(r.sent)}</small>
            </div>
            <div className="steps">
              {[
                r.site,
                "Consent " + r.consent_id,
                r.destination,
                r.specialistName || "Unassigned",
                r.visit
                  ? time(r.visit.starts) + " · " + r.visit.status
                  : "Visit pending",
                r.completed ? "Closed" : "Follow-up",
              ].map((s, i) => (
                <span key={i}>
                  {i > 0 && <ArrowRight />}
                  {s}
                </span>
              ))}
            </div>
            <p>
              {r.reason} · {r.summary}
            </p>
            {r.feedback && <p>Feedback · {r.feedback}</p>}
            {r.shared.length > 0 && (
              <details>
                <summary>{r.shared.length} authorized source records</summary>
                <pre>{JSON.stringify(r.shared, null, 2)}</pre>
              </details>
            )}
            {r.destination === v.site && v.user.role === "specialist" && (
              <div className="row wrap">
                {r.state === "Offered" && (
                  <>
                    {op("Accept")}
                    {op("Reject", [["feedback", "Reason", "textarea"]])}
                  </>
                )}
                {r.state === "Accepted" &&
                  op("Schedule", [
                    [
                      "starts",
                      "Appointment IST · future half hour 08:00–17:30",
                      "datetime-local",
                    ],
                  ])}
                {r.state === "Scheduled" && (
                  <>
                    <button onClick={() => v.go("appointments")}>
                      Consultation queue
                    </button>
                    {op("Complete", [["feedback", "Feedback", "textarea"]])}
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
    </article>
  );
}
export function ExternalMatching({ v }: { v: View }) {
  const { data, error } = useData("matching", v.site, v.version);
  return data ? (
    <Grid
      title="External identity review"
      rows={data}
      columns={{
        Message: (x) => x.id,
        Name: (x) => x.hint.name,
        DOB: (x) => x.hint.dob,
      }}
      actions={(x) => (
        <Act
          v={v}
          path={"matching/" + x.id}
          label="Review"
          fields={[
            ["decision", "Action", choices("Match", "Reject")],
            ["patient?", "Local MRN to match", "number"],
            confirm,
          ]}
        />
      )}
    />
  ) : (
    <State error={error} />
  );
}
function Pipeline({
  nodes,
  select,
  active,
}: {
  nodes: string[];
  select: (s: string) => void;
  active: string;
}) {
  return (
    <div className="flowgraph">
      {nodes.map((s, i) => (
        <div key={s}>
          {i > 0 && <ArrowRight />}
          <button
            className={active === s ? "active" : ""}
            onClick={() => select(s)}
          >
            {s}
          </button>
        </div>
      ))}
    </div>
  );
}
export function Integrations({ v }: { v: View }) {
  const { data, error } = useData(v.site ? "imports" : "", v.site, v.version);
  const [node, set] = useState("Connector"),
    [view, inspect] = useState<any>();
  if (!v.site)
    return <State empty="Select one hospital to configure its integrations." />;
  if (!data) return <State error={error} />;
  const types = ["FHIR", "HL7", "CSV", "JSON", "External"];
  const example =
    "mrn,code,value,unit,at\n1,8867-4,76,/min,2026-03-08T09:00:00Z";
  return (
    <>
      <article className="card pad">
        <h2>Integration control center</h2>
        <Pipeline
          nodes={[
            "Source",
            "Connector",
            "Validation",
            "Transform",
            "Matching",
            "FHIR",
            "Timeline",
          ]}
          active={node}
          select={set}
        />
        {node === "Source" && (
          <p>
            Paste synthetic FHIR collection Bundles, final numeric ORU messages,
            five-column CSV or a single JSON measurement. External accepts an
            exported R4 observation. Each message must describe one local MRN or
            a JSON identity for reception review.
          </p>
        )}
        {node === "Connector" && (
          <div className="row wrap">
            {types.map((s) => {
              const enabled =
                data.connectors.find((x: any) => x.source === s)?.enabled !==
                false;
              return (
                <Act
                  key={s}
                  label={(enabled ? "Disable " : "Enable ") + s}
                  path="connectors"
                  v={v}
                  body={{ source: s, enabled: !enabled }}
                />
              );
            })}
          </div>
        )}
        {node === "Transform" && (
          <>
            <Act
              label="Add code mapping"
              path="connectors"
              v={v}
              fields={[
                ["alias", "Local code"],
                [
                  "metric",
                  "Target measurement",
                  choices(
                    "Heart rate",
                    "Temperature",
                    "Weight",
                    "Blood glucose",
                    "HbA1c",
                    "Oxygen saturation",
                    "Systolic pressure",
                    "Diastolic pressure",
                  ),
                ],
              ]}
            />
            {data.mappings.map((x: any) => (
              <p key={x.alias}>
                {x.alias} → {x.metric}
              </p>
            ))}
          </>
        )}
        {node === "Matching" && (
          <p>
            {data.messages.filter((x: any) => x.status === "Review").length}{" "}
            awaiting reception review. Retry a matched message to complete
            publication.
          </p>
        )}
        {node === "FHIR" && (
          <button onClick={() => v.go("delivery")}>
            Open R4 publication queue
          </button>
        )}
        {node === "Timeline" && (
          <p>
            {data.messages.filter((x: any) => x.status === "Imported").length}{" "}
            imported messages in the last 100. The assigned care team sees
            observations and provenance on the patient timeline.
          </p>
        )}
        {node === "Validation" && (
          <p>
            {data.messages.filter((x: any) => x.error).length} validation
            failures. Select a message below for details.
          </p>
        )}
      </article>
      <Grid
        title="Message inspection"
        rows={data.messages}
        columns={{
          Message: (x) => x.envelope,
          Source: (x) => x.source,
          Updated: (x) => time(x.updated),
          Status: (x) => x.status,
          Attempts: (x) => x.attempts,
          Issue: (x) => x.error,
        }}
        actions={(x) => (
          <>
            <button onClick={() => inspect(x)}>Inspect</button>
            {["Retry", "Matched"].includes(x.status) && (
              <Act v={v} label="Retry" path={"imports/" + x.id} />
            )}
          </>
        )}
      >
        <Act
          style="primary"
          v={v}
          label="Import message"
          path="imports"
          fields={[
            ["source", "Connector", choices(...types), "CSV"],
            [
              "envelope",
              "Unique source message ID",
              "text",
              crypto.randomUUID(),
            ],
            ["raw", "Synthetic payload", "textarea", example],
          ]}
        />
      </Grid>
      {view && (
        <Modal title={view.envelope} close={() => inspect(null)}>
          <p>{view.error || view.status}</p>
          <pre>{view.raw}</pre>
          <p>Resources · {view.resource_ids?.join(", ") || "None"}</p>
        </Modal>
      )}
    </>
  );
}
export function Intelligence({ v }: { v: View }) {
  const { data, error } = useData(v.site ? "rules" : "", v.site, v.version);
  const [rule, pick] = useState<string>(rules[0]),
    [node, set] = useState("Condition"),
    [hours, wait] = useState(0),
    [criteria, chooseCriteria] = useState("All"),
    [stage, chooseStage] = useState("Any"),
    [missing, gap] = useState("Review"),
    [notify, tell] = useState(true);
  const [result, inspect] = useState<any>();
  if (!v.site)
    return <State empty="Choose a hospital to review its local rules." />;
  if (!data) return <State error={error} />;
  const eng = v.user.role === "engineer";
  const nodes = [
    "Trigger",
    "Query",
    "Availability",
    "Condition",
    "Review",
    "Task",
    "Notify",
    "Complete",
  ];
  return (
    <>
      {eng && (
        <article className="card pad">
          <h2>Review workflow builder</h2>
          <Pipeline nodes={nodes} active={node} select={set} />
          <div className="row wrap">
            <Select
              value={rule}
              set={pick}
              options={choices(...rules)}
              label="Workflow trigger"
            />
            <Select
              value={criteria}
              set={chooseCriteria}
              label="Data included"
              options={choices("All", "Missing only", "Complete only")}
            />
            {rule === "Referral follow-up" && (
              <Select
                value={stage}
                set={chooseStage}
                label="Referral stage"
                options={choices("Any", "Offered", "Accepted", "Scheduled")}
              />
            )}
            <label>
              Review delay (hours){" "}
              <input
                value={hours}
                min="0"
                max="8760"
                type="number"
                onChange={(e) => wait(+e.target.value)}
              />
            </label>
            <Select
              value={missing}
              set={gap}
              options={{
                Review: "Missing → review",
                "Record gap": "Missing → record gap",
              }}
              label="Missing data"
            />
            <label>
              <input
                type="checkbox"
                checked={notify}
                onChange={(e) => tell(e.target.checked)}
              />{" "}
              Notify reviewer
            </label>
            <Act
              v={v}
              path="rules"
              label="Save version"
              style="primary"
              body={{
                rule,
                hours,
                missing,
                notify,
                criteria,
                stage: rule === "Referral follow-up" ? stage : "Any",
              }}
            />
          </div>
          <p>
            <b>{node}</b> ·{" "}
            {
              (
                {
                  Trigger:
                    rule === "Imported observation"
                      ? "Run after successful import or by request."
                      : "Run on request.",
                  Query: "Read up to 100 matching local record references.",
                  Availability: "Missing input → " + missing,
                  Condition:
                    "Elapsed ≥ " +
                    hours +
                    " hours → review. Otherwise record not due.",
                  Review: "Medical Director must decide.",
                  Task: "One open task per source.",
                  Notify: notify
                    ? "Create an in-app notice."
                    : "No notification.",
                  Complete: "Record signed-in reviewer and resolution.",
                } as any
              )[node]
            }
          </p>
        </article>
      )}
      <Grid
        title="Workflow versions"
        rows={data.rules}
        columns={{
          Rule: (x) => x.rule,
          Version: (x) => x.version,
          State: (x) => x.state,
          Delay: (x) => x.graph.hours + " h",
          Filter: (x) =>
            [
              x.graph.criteria || "All",
              x.graph.stage === "Any" ? null : x.graph.stage,
            ]
              .filter(Boolean)
              .join(" · "),
          Missing: (x) => x.graph.missing,
          Owner: (x) => x.author,
        }}
        actions={(x) => {
          const op =
            x.state === "Draft"
              ? "Simulate"
              : x.state === "Simulated" && !eng
                ? "Activate"
                : x.state === "Active"
                  ? "Execute"
                  : "";
          return op ? (
            <Act
              v={v}
              label={op}
              body={{ op, rule: x.rule }}
              path={"rules/" + x.version}
              fields={[confirm]}
            />
          ) : (
            "—"
          );
        }}
      />
      <Grid
        title="Execution log"
        rows={data.runs}
        columns={{
          Workflow: (x) => x.rule + " v" + x.version,
          Mode: (x) => x.mode,
          Time: (x) => time(x.executed),
          Results: (x) => x.results.length,
        }}
        actions={(x) => <button onClick={() => inspect(x)}>Inspect</button>}
      />
      <Grid
        title="Review queue"
        rows={data.tasks}
        columns={{
          Source: (x) => x.ref,
          Rule: (x) => x.rule + " v" + x.version,
          Time: (x) => time(x.executed),
          Explanation: (x) => <div className="inlinefact">{x.explanation}</div>,
          Reviewer: (x) => x.reviewer,
          Resolution: (x) => x.decision || "Open",
        }}
        actions={(x) =>
          !eng && !x.decision ? (
            <Act
              v={v}
              label="Resolve"
              path={"reviews/" + x.id}
              fields={[["decision", "Review decision", "textarea"]]}
            />
          ) : null
        }
      />
      {result && (
        <Modal
          title={result.rule + " v" + result.version}
          close={() => inspect(null)}
        >
          <pre>{JSON.stringify(result.results, null, 2)}</pre>
        </Modal>
      )}
    </>
  );
}
