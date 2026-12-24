import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  State,
  type View,
  useData,
  day,
  fmt,
  time,
  Modal,
  Select,
  api,
} from "./data";
import { Act, Grid, confirm, mrn, download, type Field } from "./actions";
const local = (s: string) =>
  new Date(Date.parse(s) + 19800000).toISOString().slice(0, 10);
export function Calendar({
  v,
  onDate,
}: {
  v: View;
  onDate: (d: string) => void;
}) {
  const [mode, set] = useState("list"),
    [date, choose] = useState(day()),
    [item, open] = useState<any>();
  const month = mode === "month";
  const anchor = new Date(
    (month ? date.slice(0, 7) + "-01" : date) + "T00:00:00Z",
  );
  const offset = (anchor.getUTCDay() + 6) % 7;
  const at = (n: number) =>
    new Date(+anchor + (n - offset) * 86400000).toISOString().slice(0, 10);
  const { data, error } = useData(
    mode === "list"
      ? ""
      : "calendar?start=" + at(0) + "&mode=" + (month ? "month" : "week"),
    v.site,
    v.version,
  );
  const move = (k: number) => {
    if (month) anchor.setUTCMonth(anchor.getUTCMonth() + k);
    else anchor.setUTCDate(anchor.getUTCDate() + 7 * k);
    choose(anchor.toISOString().slice(0, 10));
  };
  return (
    <article className="card">
      <header className="wrap">
        <div className="row">
          <CalendarDays />
          <b>Schedule · IST</b>
          <Select
            label="Schedule view"
            value={mode}
            set={set}
            options={{
              list: "List",
              week: "Week",
              month: "Month",
              timeline: "Timeline",
            }}
          />
        </div>
        {mode !== "list" && (
          <div className="row">
            <button aria-label="Previous period" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <b>
              {anchor.toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
            </b>
            <button aria-label="Next period" onClick={() => move(1)}>
              <ChevronRight />
            </button>
            <button onClick={() => choose(day())}>This week</button>
          </div>
        )}
      </header>
      {mode !== "list" &&
        (!data ? (
          <State error={error} />
        ) : mode === "timeline" ? (
          data.length ? (
            data.map((x: any) => (
              <button className="entry" key={x.id} onClick={() => open(x)}>
                {time(x.starts)} · {x.name} · {x.clinician} · {x.state}
              </button>
            ))
          ) : (
            <State empty="No appointments this week." />
          )
        ) : (
          <div className="scroll">
            <div className="calendar">
              {Array.from({ length: month ? 42 : 7 }, (_, i) => {
                const slots = data.filter(
                  (x: any) => local(x.starts) === at(i),
                );
                return (
                  <section key={i} className={at(i) === day() ? "today" : ""}>
                    <b>
                      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i % 7]}{" "}
                      {fmt(at(i))}
                    </b>
                    {slots.slice(0, month ? 2 : 8).map((x: any) => (
                      <button
                        className={x.state === "Checked in" ? "checked" : ""}
                        onClick={() => open(x)}
                        key={x.id}
                      >
                        {time(x.starts).slice(-5)} {x.name}
                      </button>
                    ))}
                    {slots.length > 0 && (
                      <button
                        className="link"
                        onClick={() => {
                          onDate(at(i));
                          set("list");
                        }}
                      >
                        View all {slots.length}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        ))}
      {item && (
        <Modal title={item.name} close={() => open(null)}>
          <p>
            {time(item.starts)} IST · {item.clinician} · {item.state}
          </p>
          {item.state === "Checked in" && (
            <p>
              Waiting{" "}
              {Math.max(
                0,
                Math.floor((Date.now() - Date.parse(item.arrived)) / 60000),
              )}{" "}
              minutes
            </p>
          )}
          <button
            onClick={() => {
              onDate(local(item.starts));
              open(null);
              set("list");
            }}
          >
            Open day queue
          </button>
        </Modal>
      )}
    </article>
  );
}
export function Matches({ v }: { v: View }) {
  const { data, error } = useData("matches", v.site, v.version);
  if (!data) return <State error={error} />;
  return (
    <Grid
      title="Identity review"
      rows={data}
      columns={{
        Preferred: (x) => x.preferred + " · " + x.patient,
        Duplicate: (x) => x.other + " · " + x.candidate,
        Born: (x) => x.dob,
        Reason: (x) => <div className="inlinefact">{x.reason}</div>,
        Status: (x) => x.state,
      }}
      actions={(x) =>
        v.user.permissions.includes("document") &&
        ["Pending", "Merged"].includes(x.state) ? (
          <Act
            v={v}
            label="Review"
            path={"matches/" + x.id}
            intro={
              <p>
                The preferred chart shows both histories. Original MRNs remain
                intact. Reversal restores separate charts.
              </p>
            }
            fields={[
              [
                "state",
                "Decision",
                x.state === "Pending"
                  ? { Merged: "Merge histories", Rejected: "Keep separate" }
                  : { Reversed: "Reverse merge" },
              ],
              ["decision", "Review evidence", "textarea"],
              ["reviewed", "I checked both identities", "check"],
            ]}
          />
        ) : (
          x.reviewer || "Awaiting clinician"
        )
      }
    >
      {v.user.role === "reception" && (
        <Act
          v={v}
          label="Propose duplicate"
          path="matches"
          fields={[
            ["patient", "Preferred MRN", "number"],
            ["candidate", "Duplicate MRN", "number"],
            ["reason", "Evidence", "textarea"],
          ]}
        />
      )}
    </Grid>
  );
}
const prompts: Record<string, string[]> = {
  "General medicine": [
    "Chief complaint and history",
    "Clinical examination",
    "Documented problems",
    "Care and follow-up",
  ],
  Cardiology: [
    "Cardiac symptom history",
    "Cardiovascular exam and studies",
    "Reviewed findings",
    "Monitoring and follow-up",
  ],
  Endocrinology: [
    "Endocrine history",
    "Measurements and laboratory history",
    "Assessment by clinician",
    "Review schedule",
  ],
  Pediatrics: [
    "Caregiver history",
    "Growth and examination",
    "Developmental assessment",
    "Caregiver instructions",
  ],
  Orthopedics: [
    "Mobility history",
    "Functional examination",
    "Anatomical findings",
    "Recovery plan",
  ],
};
const sections = ["subjective", "objective", "assessment", "plan"];
export function Template({
  v,
  onChange,
}: {
  v: View;
  onChange: (x: any) => void;
}) {
  const [selected, pick] = useState("General medicine"),
    [n, bump] = useState(0);
  const { data } = useData("templates", v.site, n);
  const get = (s: string) =>
    data?.find((x: any) => x.specialty === s)?.prompts ||
    Object.fromEntries(sections.map((k, i) => [k, prompts[s][i]]));
  useEffect(() => {
    onChange(get(selected));
  }, [data, selected, onChange]);
  return (
    <div className="row wrap">
      <Select
        label="Specialty"
        value={selected}
        options={Object.fromEntries(Object.keys(prompts).map((s) => [s, s]))}
        set={(s) => {
          pick(s);
          onChange(get(s));
        }}
      />
      <Act
        label="Customize"
        v={v}
        path="templates"
        fields={sections.map((k) => [
          k,
          k + " prompt",
          "text",
          get(selected)[k],
        ])}
        transform={(x) => ({ specialty: selected, prompts: x })}
        after={() => {
          bump(n + 1);
          onChange({});
        }}
      />
      <small>{sections.map((k) => get(selected)[k]).join(" · ")}</small>
    </div>
  );
}
import { AddImage, ChartImage } from "./images";
export function Documents({ v, id }: { v: View; id: number }) {
  const { data, error } = useData("documents/" + id, v.site, v.version);
  return (
    <article className="card">
      <header className="wrap">
        <h2>Documents & consent</h2>
        {v.user.permissions.includes("document") && (
          <AddImage key={v.site + "-" + id} v={v} id={id} />
        )}
        {v.user.permissions.includes("document") && (
          <Act
            v={v}
            label="Add text file"
            path={"documents/" + id}
            fields={[
              ["title", "Document title"],
              [
                "body",
                "UTF-8 text or measurement JSON · 48 KB maximum",
                "file",
              ],
            ]}
          />
        )}
      </header>
      {data ? (
        <div className="pad">
          {!data.files.length && !data.images?.length && (
            <small>No attached files</small>
          )}
          {data.images?.map((x: any) => (
            <ChartImage key={x.id} v={v} x={x} />
          ))}
          {data.files.map((x: any) => (
            <button
              className="entry"
              key={x.id}
              onClick={() => download(x.title + ".txt", x.body)}
            >
              {x.title} · {time(x.created)} · {x.author}
            </button>
          ))}
          {data.consents.map((x: any) => (
            <p key={x.id}>
              {x.purpose} · {x.recipient} ·{" "}
              {x.granted ? "Granted" : "Withdrawn"} · {time(x.at)}
            </p>
          ))}
        </div>
      ) : (
        <State error={error} />
      )}
    </article>
  );
}
export function Inbox({ v }: { v: View }) {
  const { data, error } = useData("inbox", v.site, v.version);
  if (!data) return <State error={error} />;
  return (
    <div>
      {data.items.length ? (
        data.items.map((x: any) => (
          <div className="orderrow" key={x.id}>
            <b>{x.subject}</b>
            <small>
              {x.priority} · {x.due ? time(x.due) : time(x.created)} · {x.state}
            </small>
            {x.state !== "Done" && (
              <Act
                v={{ ...v, site: x.site }}
                path={"inbox/" + x.id}
                label={x.state === "Unread" ? "Acknowledge" : "Complete"}
                body={{ state: x.state === "Unread" ? "Acknowledged" : "Done" }}
              />
            )}
          </div>
        ))
      ) : (
        <small>No new notifications.</small>
      )}
      {v.user.role === "patient" && (
        <>
          <p>
            {data.preferences.channel} · Reminders{" "}
            {data.preferences.reminders ? "on" : "off"}.{" "}
            {data.channels?.private
              ? " Email goes to the private capture inbox."
              : " Only enabled channels are shown."}
          </p>
          {data.deliveries?.map((j: any) => (
            <small key={j.id}>
              {j.channel} · Notice {j.source_id} · {j.status}
            </small>
          ))}
          <Act
            v={v}
            label="Preferences"
            path="preferences"
            fields={[
              [
                "channel",
                "Delivery",
                {
                  "In app": "In app",
                  ...(data.channels?.mail
                    ? {
                        Email: data.channels.private
                          ? "Email · private capture"
                          : "Email",
                      }
                    : {}),
                  ...(data.channels?.sms ? { SMS: "SMS" } : {}),
                },
                data.preferences.channel,
              ],
              [
                "reminders",
                "Appointment and result notices",
                { yes: "On", no: "Off" },
                data.preferences.reminders ? "yes" : "no",
              ],
            ]}
            transform={(x) => ({ ...x, reminders: x.reminders === "yes" })}
          />
        </>
      )}
    </div>
  );
}
export function Sharing({ v, id }: { v: View; id: number }) {
  const { data } = useData("shared", v.site, v.version);
  const decision: Field = [
    "granted",
    "Decision",
    { yes: "Grant", no: "Withdraw" },
  ];
  return (
    <>
      <article className="card pad">
        <h2>Privacy & sharing</h2>
        <p>
          Caregivers can read released observations only. Referral consent
          applies to one destination. You may withdraw access here.
        </p>
        <div className="row wrap">
          {["Referral", "Caregiver"].map((purpose) => (
            <Act
              v={v}
              key={purpose}
              path="consent"
              label={purpose + " access"}
              fields={[
                purpose === "Referral"
                  ? [
                      "recipient",
                      "Destination",
                      Object.fromEntries(
                        ["central", "community", "heart"]
                          .filter((x) => x !== v.site)
                          .map((x) => [x, x]),
                      ),
                    ]
                  : ["recipient", "Caregiver account ID", "text", "family"],
                decision,
                confirm,
              ]}
              transform={(x) => ({
                purpose,
                recipient: x.recipient,
                granted: x.granted === "yes",
              })}
            />
          ))}
        </div>
        {data?.map((x: any) => (
          <details key={x.patient}>
            <summary>Shared measurements · {x.person}</summary>
            {x.records.map((r: any) => (
              <p key={r.id}>
                {time(r.effectiveDateTime)} · {r.code.text} ·{" "}
                {r.valueQuantity.value} {r.valueQuantity.unit}
              </p>
            ))}
          </details>
        ))}
      </article>
      <Documents v={v} id={id} />
      <article className="card pad">
        <h2>Reminders</h2>
        <Inbox v={v} />
      </article>
    </>
  );
}
