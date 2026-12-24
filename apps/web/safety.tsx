import { useEffect, useState } from "react";
import { useData, State, type View, time, Modal, api } from "./data";
import { Act, Grid, choices, mrn, confirm } from "./actions";
export function Safety({ v }: { v: View }) {
  const review = v.user.permissions.includes("oversight");
  const { data, error } = useData("safety", v.site, v.version);
  const [state, set] = useState<any>(),
    [msg, show] = useState("");
  useEffect(() => {
    if (!state) return;
    const close = () => {
      set(undefined);
      show(
        "Emergency summary closed. Reopen only if access is still authorized.",
      );
    };
    const timer = setTimeout(close, Math.min(60000, state.remaining * 1000));
    const hidden = () => {
      if (document.hidden) close();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [state]);
  return (
    <div className="stack">
      <article className="card pad">
        <h2>
          {review ? "Independent access review" : "Emergency summary access"}
        </h2>
        <p>
          {review
            ? "Select a hospital to review a request. A review immediately closes further reads. Escalations need manual follow-up."
            : "For urgent, unassigned patients at this hospital only. Every request is sent for audit. Review up to 30 recorded observations, allergies and conditions. The window lasts 10 minutes at most. No chart edits are permitted."}
        </p>
        {!review && (
          <Act
            v={v}
            label="Request urgent access"
            path="safety"
            fields={[
              mrn,
              [
                "reason",
                "Reason for emergency access · 16–300 characters",
                "textarea",
              ],
              confirm,
            ]}
          />
        )}
      </article>
      {msg && (
        <div role="alert" className="notice">
          {msg}
        </div>
      )}
      {data ? (
        <Grid
          title="Access windows"
          rows={data.tickets}
          columns={{
            Site: (x) => x.site,
            MRN: (x) => x.patient,
            Clinician: (x) => x.actor,
            Reason: (x) => x.reason,
            Opened: (x) => time(x.opened),
            Until: (x) => time(x.expires),
            Status: (x) =>
              x.resolution ||
              (x.active ? "Active" : "Expired") + " · review due",
            Review: (x) => x.detail,
          }}
          actions={(x) =>
            review ? (
              !x.resolution && v.site ? (
                <Act
                  label="Review window"
                  v={v}
                  path={"safety/" + x.id}
                  fields={[
                    [
                      "resolution",
                      "Decision",
                      choices("Reviewed", "Escalated"),
                    ],
                    ["detail", "Review notes · 8–300 characters", "textarea"],
                    confirm,
                  ]}
                />
              ) : (
                x.reviewer
              )
            ) : (
              x.active && (
                <button
                  onClick={async () => {
                    try {
                      show("");
                      set(await api("safety/" + x.id, v.site));
                    } catch (e: any) {
                      show(e.message);
                      v.refresh();
                    }
                  }}
                >
                  View summary
                </button>
              )
            )
          }
        />
      ) : (
        <State error={error} />
      )}
      {state && (
        <Modal title="Read-only emergency summary" close={() => set(undefined)}>
          <h3>
            {state.name} · MRN {state.patient}
          </h3>
          <div className="notice">
            Limited record · verify independently. This display closes after one
            minute or on leaving this tab.
          </div>
          {!state.records.length && <p>No eligible records.</p>}
          {state.records.map((r: any) => (
            <p key={r.id}>
              <b>{r.label || r.kind}</b> {r.measurement?.value}{" "}
              {r.measurement?.unit}
              <small>
                {time(r.recorded)} · {r.kind}/{r.id} · v{r.revision}
              </small>
            </p>
          ))}
        </Modal>
      )}
    </div>
  );
}
export function Monitor({ v }: { v: View }) {
  const { data, error } = useData("monitor", v.site, v.version);
  if (!data) return <State error={error} />;
  return (
    <div className="stack">
      <article className="card pad">
        <h2>API performance</h2>
        <p>
          Authenticated, hospital-scoped requests on this instance since{" "}
          {time(data.started)}. Select a hospital to narrow the results.
        </p>
        <div className="row wrap">
          <span>
            Database pool · {data.pool.size} connections · {data.pool.idle} idle
            · {data.pool.waiting} waiting
          </span>
          <button onClick={v.refresh}>Refresh counters</button>
        </div>
      </article>
      <Grid
        title="Private services"
        rows={Object.entries(data.services ?? {}).map(([name, s]) => ({
          name,
          ...(s as any),
        }))}
        columns={{
          Service: (x) => x.name,
          State: (x) => (x.ready ? "Ready" : "Waiting"),
          "First ready": (x) =>
            x.firstMs == null
              ? "Pending"
              : (x.firstMs / 1000).toFixed(1) + " s",
          "Check duration": (x) =>
            x.checked ? x.latencyMs + " ms" : "Pending",
          "Last check": (x) =>
            x.checked ? time(new Date(x.checked).toISOString()) : "Pending",
        }}
      />
      <Grid
        title="Outbound deliveries"
        rows={data.deliveries}
        columns={{
          Hospital: (x) => x.site,
          Channel: (x) => x.channel,
          Created: (x) => time(x.created),
          Attempts: (x) => x.attempts,
          Status: (x) => x.status,
        }}
      />
      <Grid
        title="Endpoint activity"
        rows={data.data}
        columns={{
          Hospital: (x) => x.site,
          Route: (x) => x.name,
          Calls: (x) => x.requests,
          "Mean ms": (x) => x.average,
          "≥ 500 ms": (x) => x.slow,
          "403": (x) => x.denied,
          "5xx": (x) => x.errors,
        }}
      />
    </div>
  );
}
