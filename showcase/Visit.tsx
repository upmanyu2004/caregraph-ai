import React, { useState, useRef } from "react";
import {
  UserRoundCheck,
  Stethoscope,
  FlaskConical,
  ClipboardCheck,
  Pill,
  ReceiptIndianRupee,
  Check,
  ArrowRight,
  RotateCcw,
  Signature,
  FileText,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";

export const steps = [
  {
    icon: UserRoundCheck,
    role: "Reception",
    title: "Check in the patient",
    body: "Mira arrives for her appointment. Match her booking to the existing patient record so the doctor sees one chart.",
    rows: [
      ["Appointment", "09:00 · General medicine"],
      ["Assigned doctor", "Dr. Aditi Rao"],
    ],
    action: "Check in Mira",
    event: "Checked in for general medicine",
    time: "09:00",
  },
  {
    icon: Stethoscope,
    role: "Doctor",
    title: "Start the consultation",
    body: "The doctor records a pulse, saves a draft note and orders a sample test. The order goes to the lab worklist.",
    rows: [
      ["Heart rate", "74 bpm"],
      ["Lab request", "Blood glucose · Demo test"],
    ],
    action: "Save draft & order test",
    event: "Draft saved and test ordered",
    time: "09:08",
  },
  {
    icon: FlaskConical,
    role: "Laboratory",
    title: "Record the lab result",
    body: "The lab matches the specimen label to Mira’s order. Submit the fictional test value for review. It stays unpublished until a doctor verifies it.",
    rows: [
      ["Specimen", "LAB-014 · Matched"],
      ["Sample value", "96 mg/dL"],
    ],
    action: "Submit for verification",
    event: "Lab result pending verification",
    time: "09:22",
  },
  {
    icon: ClipboardCheck,
    role: "Doctor",
    title: "Review the result",
    body: "Check the chart against the lab record. Publish the verified result and send the separate training prescription to the pharmacy.",
    rows: [
      ["Blood glucose", "96 mg/dL · LAB-014"],
      ["Prescription", "Demo pack · 1 unit"],
    ],
    action: "Publish & send order",
    event: "Result published and prescription sent",
    time: "09:27",
  },
  {
    icon: Pill,
    role: "Pharmacy",
    title: "Match and dispense",
    body: "Compare the fictional order and pack label. Confirming this dispense closes the order and updates the stock count.",
    rows: [
      ["Pack label", "DEMO-08 · Match"],
      ["Stock after dispense", "11 of 12 units"],
    ],
    action: "Dispense demo pack",
    event: "One training pack dispensed",
    time: "09:34",
  },
  {
    icon: Signature,
    role: "Doctor",
    title: "Sign the encounter",
    body: "The doctor reviews the visit record and signs the note. This completes the appointment and creates a consultation charge.",
    rows: [
      ["Note", "Draft · Revision 1"],
      ["Completed orders", "2 of 2"],
    ],
    action: "Sign sample note",
    event: "Note signed and charge created",
    time: "09:38",
  },
  {
    icon: ReceiptIndianRupee,
    role: "Billing",
    title: "Settle the invoice",
    body: "Record a full sandbox payment against the consultation charge. No money moves and no financial information is required.",
    rows: [
      ["Invoice", "INV-014 · ₹500"],
      ["Payment", "Sandbox · ₹500"],
    ],
    action: "Record demo payment",
    event: "Payment recorded · ₹0 due",
    time: "09:45",
  },
  {
    icon: CheckCircle2,
    role: "Visit complete",
    title: "One visit, five teams",
    body: "Mira’s completed chart links the original booking, verified lab result, dispense record, signed note and settled invoice. Review the event history or try checking a copilot draft.",
    rows: [
      ["Teams involved", "5"],
      ["Balance", "₹0 · Paid"],
    ],
    action: "Explore copilot",
    event: "",
    time: "",
  },
];
const total = steps.length - 1;
export function Visit({
  current,
  advance,
}: {
  current: number;
  advance: (n: number) => void;
}) {
  const { icon: Icon, role, title, body, rows, action } = steps[current];
  const done = current === total;
  const go = (i: number) => {
    advance(i);
    window.scrollTo(0, 0);
  };
  return (
    <section className="wrap workspace">
      <div className="pageTitle">
        <div>
          <span className="label">Interactive demo</span>
          <h1>Patient visit</h1>
        </div>
        <button className="minor" disabled={!current} onClick={() => go(0)}>
          <RotateCcw />
          Restart
        </button>
      </div>
      <div className="flow">
        <article className="panel task">
          <div className="identity">
            <span className="avatar">MS</span>
            <div>
              <h3>Mira Sen</h3>
              <small>Fictional patient · CG-014 · Central Hospital</small>
            </div>
          </div>
          <div className="inner">
            <div className="progress">
              <b>
                {done ? "Complete" : "Step " + (current + 1) + " of " + total}
              </b>
              {steps.slice(0, total).map((s, i) => (
                <span key={s.time} className={i <= current ? "filled" : ""} />
              ))}
            </div>
            <div aria-live="polite">
              <span className="role">
                <Icon />
                {role}
              </span>
              <h2>{title}</h2>
              <p>{body}</p>
            </div>
            <dl>
              {rows.map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {done ? (
              <a className="btn" href="#copilot">
                {action}
                <ArrowRight />
              </a>
            ) : (
              <button className="btn" onClick={() => go(current + 1)}>
                {action}
                <ArrowRight />
              </button>
            )}
          </div>
        </article>
        <aside className="panel inner">
          <h3>Visit timeline</h3>
          <p>Each action adds an event to the chart.</p>
          <ol className="events">
            {steps.slice(0, total).map((s, i) => (
              <li
                key={s.time}
                className={
                  current > i ? "past" : current === i ? "now" : "upcoming"
                }
              >
                <span>{current > i ? <Check /> : i + 1}</span>
                <div>
                  <b>{s.role}</b>
                  <small>{current > i ? s.event : s.title}</small>
                </div>
                {current > i && <time>{s.time}</time>}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}

const sources = [
  {
    label: "Vital signs",
    time: "09:08",
    summary: "A pulse of 74 bpm was recorded at the visit.",
    record: "Heart rate · 74 bpm",
    author: "Dr. Aditi Rao",
    source: "Observation / OBS-014",
    status: "Recorded",
  },
  {
    label: "Lab result",
    time: "09:27",
    summary: "The verified blood glucose result was 96 mg/dL.",
    record: "Blood glucose · 96 mg/dL",
    author: "Central Hospital laboratory",
    source: "Diagnostic report / LAB-014",
    status: "Verified and published",
  },
  {
    label: "Pharmacy",
    time: "09:34",
    summary: "Pharmacy dispensed one training pack.",
    record: "Demo pack · 1 unit",
    author: "Central Hospital pharmacy",
    source: "Dispense / DEMO-08",
    status: "Dispensed",
  },
];
export function Copilot() {
  const [index, select] = useState(0);
  const [seen, set] = useState<number[]>([]);
  const [accepted, accept] = useState(false);
  const item = sources[index];
  const evidence = useRef<HTMLElement>(null);
  const summary = useRef<HTMLElement>(null);
  function focusOn(ref: React.RefObject<HTMLElement | null>) {
    if (matchMedia("(max-width: 790px)").matches) {
      requestAnimationFrame(() =>
        ref.current?.scrollIntoView({ block: "start" }),
      );
    }
  }
  return (
    <section className="wrap workspace">
      <div className="pageTitle">
        <div>
          <span className="label">
            <Sparkles /> Sample output
          </span>
          <h1>Copilot review</h1>
        </div>
      </div>
      <p className="lead">
        Check each sentence against Mira’s fictional chart before adding it to a
        draft. This example uses a prepared summary. The full app runs a model
        on a private server.
      </p>
      <div className="flow">
        <article className="panel inner" ref={summary}>
          <h3>{accepted ? "Draft note · Unsigned" : "Visit summary"}</h3>
          <p>Mira Sen · CG-014 · Central Hospital</p>
          <div className="facts">
            {sources.map((s, i) => (
              <button
                key={s.label}
                aria-pressed={i === index}
                onClick={() => {
                  select(i);
                  focusOn(evidence);
                }}
              >
                <span>
                  {s.summary}
                  <small>
                    {seen.includes(i) ? <Check /> : <FileText />}Source {i + 1}{" "}
                    · {s.label}
                  </small>
                </span>
                <ArrowUpRight />
              </button>
            ))}
          </div>
          {accepted ? (
            <>
              <p role="status" className="role">
                <CheckCircle2 />
                Added to the sample draft
              </p>
              <button
                className="minor"
                onClick={() => {
                  accept(false);
                  set([]);
                  select(0);
                }}
              >
                <RotateCcw />
                Start over
              </button>
            </>
          ) : (
            <>
              <button
                className="btn"
                disabled={seen.length !== sources.length}
                onClick={() => accept(true)}
              >
                Add to draft
                <ArrowRight />
              </button>
              <small className="hint" aria-live="polite">
                {seen.length} of {sources.length} sources checked
              </small>
            </>
          )}
        </article>
        <aside
          ref={evidence}
          className="panel inner evidence"
          aria-live="polite"
        >
          <span className="role">
            <ShieldCheck />
            Source {index + 1} of {sources.length}
          </span>
          <h3>{item.label}</h3>
          <p>{item.source}</p>
          <dl>
            {[
              ["Record", item.record],
              ["Time", item.time],
              ["Recorded by", item.author],
              ["Status", item.status],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <button
            className="btn white"
            disabled={seen.includes(index)}
            onClick={() => {
              const next = [...seen, index];
              set(next);
              const first = sources.findIndex((_, i) => !next.includes(i));
              if (first !== -1) select(first);
              else focusOn(summary);
            }}
          >
            <Check />
            {seen.includes(index) ? "Source checked" : "Confirm match"}
          </button>
        </aside>
      </div>
    </section>
  );
}
