import { useState, type ReactNode } from "react";
import { api, Modal, State, SearchBox, Pager, type View } from "./data";
import "../../packages/ui/workflows.css";
export type Field = [
  string,
  string,
  (string | Record<string, string>)?,
  (string | number)?,
];
import { raster } from "./raster";
export const reason: Field = ["reason", "Reason", "textarea"];
export const confirm: Field = [
  "confirmed",
  "I reviewed the details and authorize this action.",
  "check",
];
export const mrn: Field = ["patient", "Local MRN", "number"];
export function Act({
  v,
  label,
  path,
  fields = [],
  body = {},
  intro,
  style = "",
  transform,
  after,
  disabled = false,
}: {
  v: View;
  label: string;
  path: string;
  fields?: Field[];
  body?: any;
  intro?: ReactNode;
  style?: string;
  transform?: (x: any) => any;
  after?: (x: any) => void;
  disabled?: boolean;
}) {
  const [visible, open] = useState(false),
    [busy, set] = useState(false),
    [err, show] = useState("");
  return (
    <>
      <button
        className={style}
        disabled={disabled}
        onClick={() => {
          show("");
          open(true);
        }}
      >
        {label}
      </button>
      {visible && (
        <Modal title={label} close={() => open(false)}>
          {intro ||
            (!fields.length ? (
              <p>Confirm this change for the selected record.</p>
            ) : null)}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              set(true);
              show("");
              try {
                const form = new FormData(e.currentTarget),
                  x: any = { ...body };
                for (const [key, , type] of fields) {
                  const k = key.replace("?", ""),
                    raw = form.get(k);
                  if (key.endsWith("?") && !raw) continue;
                  if (type === "dicom") {
                    const f = raw as File;
                    if (!f?.size || f.size > 90000)
                      throw Error("Choose a DICOM file up to 90 KB.");
                    let s = "";
                    for (const value of new Uint8Array(await f.arrayBuffer()))
                      s += String.fromCharCode(value);
                    x[k] = btoa(s);
                    continue;
                  }
                  if (type === "device") {
                    const f = raw as File;
                    if (!f?.name?.endsWith(".json") || f.size > 4096)
                      throw Error("Choose a device JSON file up to 4 KB.");
                    x[k] = await f.text();
                    continue;
                  }
                  if (type === "raster") {
                    x[k] = await raster(raw as File);
                    continue;
                  }
                  if (type === "file") {
                    const file = raw as File;
                    if (!file?.name) continue;
                    if (!/\.(txt|json)$/i.test(file.name) || file.size > 48000)
                      throw Error(
                        "Choose a UTF-8 .txt or .json file up to 48 KB.",
                      );
                    x[k] = await file.text();
                    continue;
                  }
                  x[k] =
                    type === "number" || type === "decimal"
                      ? Number(raw)
                      : type === "check"
                        ? !!raw
                        : type === "datetime-local"
                          ? String(raw) + ":00+05:30"
                          : raw;
                }
                const r = await api(
                  path.replace(":bed", String(x.bed)),
                  v.site,
                  transform ? transform(x) : x,
                );
                open(false);
                if (after) after(r);
                else v.refresh();
              } catch (e: any) {
                show(e.message);
              } finally {
                set(false);
              }
            }}
          >
            {fields.map(([name, label, type = "text", initial]) => {
              const props = {
                name: name.replace("?", ""),
                required: !name.endsWith("?"),
                defaultValue: initial,
              };
              return (
                <label key={name} className={type === "check" ? "check" : ""}>
                  {type === "check" ? (
                    <>
                      <input
                        name={props.name}
                        type="checkbox"
                        required={props.required}
                      />
                      {label}
                    </>
                  ) : (
                    <>
                      {label}
                      {typeof type === "object" ? (
                        <select {...props}>
                          <option value="">Choose…</option>
                          {Object.entries(type).map(([value, desc]) => (
                            <option value={value} key={value}>
                              {desc}
                            </option>
                          ))}
                        </select>
                      ) : type === "textarea" ? (
                        <textarea {...props} />
                      ) : type === "dicom" ? (
                        <input
                          {...props}
                          type="file"
                          accept=".dcm,application/dicom"
                        />
                      ) : type === "device" ? (
                        <input {...props} type="file" accept=".json" />
                      ) : type === "raster" ? (
                        <input
                          {...props}
                          type="file"
                          accept="image/png,image/jpeg"
                        />
                      ) : type === "file" ? (
                        <input
                          {...props}
                          type="file"
                          accept=".txt,.json,text/plain,application/json"
                        />
                      ) : (
                        <input
                          {...props}
                          type={type === "decimal" ? "number" : type}
                          step={type === "decimal" ? "any" : undefined}
                        />
                      )}
                    </>
                  )}
                </label>
              );
            })}
            {err && (
              <div className="error" role="alert">
                {err}
              </div>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : "Confirm"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Grid({
  title,
  rows,
  columns,
  actions,
  empty,
  children,
}: {
  title: string;
  rows: any[];
  columns: Record<string, (x: any) => ReactNode>;
  actions?: (x: any) => ReactNode;
  empty?: string;
  children?: ReactNode;
}) {
  const [q, set] = useState(""),
    [page, go] = useState(1);
  const visible = rows.filter((x) =>
      JSON.stringify(x).toLowerCase().includes(q.toLowerCase()),
    ),
    n = Math.max(1, Math.min(page, Math.ceil(visible.length / 12)));
  return (
    <article className="card">
      <header className="wrap">
        <h2>{title}</h2>
        <div className="row wrap">
          {rows.length > 5 && (
            <SearchBox
              q={q}
              set={(x) => {
                go(1);
                set(x);
              }}
              placeholder="Filter records"
            />
          )}
          {children}
        </div>
      </header>
      {visible.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {Object.keys(columns).map((h) => (
                  <th key={h}>{h}</th>
                ))}
                {actions && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visible.slice((n - 1) * 12, n * 12).map((x, i) => (
                <tr key={x.id ?? i}>
                  {Object.entries(columns).map(([h, render]) => (
                    <td key={h}>{render(x) ?? "—"}</td>
                  ))}
                  {actions && (
                    <td>
                      <div className="row">{actions(x)}</div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <State empty={empty || "No matching records."} />
      )}
      {visible.length > 12 && (
        <Pager page={n} set={go} total={visible.length} />
      )}
    </article>
  );
}
export function download(name: string, value: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([value], { type: "text/plain;charset=UTF-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
export const options = (rows: any[], describe: (x: any) => string) =>
  Object.fromEntries(rows.map((x) => [x.id, describe(x)]));
export const choices = (...names: string[]) =>
  Object.fromEntries(names.map((x) => [x, x]));
export function Tabs({
  tabs,
  value,
  set,
}: {
  tabs: string[];
  value: string;
  set: (s: string) => void;
}) {
  return (
    <div className="row wrap tabs">
      {tabs.map((t) => (
        <button
          key={t}
          aria-pressed={value === t}
          className={value === t ? "active" : ""}
          onClick={() => set(t)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
