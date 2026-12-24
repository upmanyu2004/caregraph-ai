import { useState } from "react";
import { Sparkles, ArrowUpRight, CheckCircle2, FileText } from "lucide-react";
import { api, type View, time, Select, Modal, useData } from "./data";
import { download, choices } from "./actions";
import "../../packages/ui/copilot.css";
export function Copilot({
  v,
  data,
  visit,
  insert,
  inspect,
}: {
  v: View;
  data: any;
  visit?: any;
  insert: (x: any) => void;
  inspect: (r: any) => void;
}) {
  const [visible, open] = useState(false),
    [mode, change] = useState("Summary"),
    [result, set] = useState<any>(),
    [message, show] = useState(""),
    [busy, wait] = useState(false);
  const [file, select] = useState(""),
    [question, ask] = useState("");
  const files = useData(
    visible ? "documents/" + data.patient.id : "",
    v.site,
    v.version,
  );
  const id = data.patient.id,
    admission = data.admission;
  const modes = [
    "Summary",
    "Lab results",
    "Documentation gaps",
    "Follow-up task",
    "Ask about chart",
    "Extract document",
  ];
  if (visit) modes.push("SOAP draft");
  if (admission?.encounter) modes.push("Discharge draft");
  async function run() {
    wait(true);
    show("");
    set(null);
    try {
      const response = await api("assistant/" + id, v.site, {
        mode,
        encounter:
          mode === "SOAP draft"
            ? visit?.id
            : mode === "Discharge draft"
              ? admission?.encounter
              : undefined,
        question: mode === "Ask about chart" ? question : undefined,
        file: mode === "Extract document" ? file : undefined,
      });
      set(response);
    } catch (e: any) {
      show(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button className="assistant" onClick={() => open(true)}>
        <Sparkles />
        Copilot
      </button>
      {visible && (
        <Modal title="CareGraph Copilot" close={() => open(false)}>
          <div className="copilot">
            <div className="notice">
              <Sparkles />
              <span>
                <b>
                  {result?.provider ||
                    (busy
                      ? "Checking authorized evidence…"
                      : "Evidence review")}
                </b>
                <br />
                {data.patient.name} · MRN {id} · Human review required
              </span>
            </div>
            <Select
              label="Assistant task"
              value={mode}
              set={(m) => {
                if (busy) return;
                change(m);
                set(null);
                show("");
              }}
              options={choices(...modes)}
            />
            {mode === "Ask about chart" && (
              <input
                placeholder="Ask about weight, heart rate or another chart category"
                value={question}
                disabled={busy}
                onChange={(e) => {
                  set(null);
                  ask(e.target.value);
                }}
              />
            )}
            {mode === "Extract document" && (
              <>
                <select
                  aria-label="Text document"
                  value={file}
                  disabled={busy}
                  onChange={(e) => {
                    set(null);
                    select(e.target.value);
                  }}
                >
                  <option value="">Choose a text document</option>
                  {files.data?.files.map((f: any) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
                <small>
                  Reads explicit measurement lines such as “Weight: 72 kg”.
                  Other text is ignored.
                </small>
              </>
            )}
            <button className="primary" disabled={busy} onClick={run}>
              {busy ? "Reviewing…" : "Review evidence"}
            </button>
            {message && (
              <span role="alert" className="error">
                {message}
              </span>
            )}
            {result && (
              <>
                <h3>Generated draft · verify before use</h3>
                <div className="drafttext">{result.summary}</div>
                <h3>Missing from retrieved evidence</h3>
                <p>
                  {result.missing.join(", ") ||
                    "No gaps in the tracked categories."}
                </p>
                <h3>Documented facts and sources</h3>
                {result.facts.map((f: any, i: number) => (
                  <button
                    className="entry"
                    key={i}
                    onClick={() => {
                      const [kind, key, , rev] = f.ref.split("/");
                      if (kind === "Document") {
                        const selected = files.data?.files.find(
                          (x: any) => x.id === key,
                        );
                        if (selected)
                          download(selected.title + ".txt", selected.body);
                        return;
                      }
                      const record = data.records.find(
                        (x: any) =>
                          x.kind === kind &&
                          x.id === key &&
                          String(x.revision) === rev,
                      );
                      if (record) {
                        open(false);
                        inspect(record);
                      } else show("Record changed. Refresh the chart.");
                    }}
                  >
                    <span>
                      [{i + 1}] {f.label} · {f.value}
                      <small>
                        {time(f.at)} · {f.ref}
                      </small>
                    </span>
                    <ArrowUpRight />
                  </button>
                ))}
                {result.draft && result.draft.objective && (
                  <button
                    className="primary"
                    onClick={() => {
                      insert(result);
                      open(false);
                    }}
                  >
                    <FileText />
                    Use in{" "}
                    {result.mode === "SOAP draft"
                      ? "consultation"
                      : "discharge summary"}
                  </button>
                )}
                {result.mode === "Follow-up task" && (
                  <button
                    onClick={() => download("review-task.txt", result.summary)}
                  >
                    Download draft
                  </button>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
export function Brief({ v }: { v: View }) {
  const [data, set] = useState<any>(),
    [err, show] = useState("");
  return (
    <>
      <button
        onClick={async () => {
          try {
            set(
              await api("assistant-report", v.site, {
                from: v.from,
                to: v.to,
                department: v.dept,
              }),
            );
          } catch (e: any) {
            show(e.message);
          }
        }}
      >
        <Sparkles />
        Brief
      </button>
      {data && (
        <Modal title="Operational brief" close={() => set(null)}>
          <div className="notice">{data.mode}</div>
          <p>
            {data.summary} {data.gaps}
          </p>
          <details>
            <summary>Source groups</summary>
            <p>{data.sources.join(" · ")}</p>
          </details>
          <button
            onClick={() =>
              download(
                "network-brief.txt",
                [
                  data.period.from + " to " + data.period.to,
                  data.summary,
                  data.gaps,
                  data.sources.join("\n"),
                ].join("\n"),
              )
            }
          >
            Download report
          </button>
        </Modal>
      )}
      {err && <span role="alert">{err}</span>}
    </>
  );
}
