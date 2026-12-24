import { useState } from "react";
import { api, type View, Modal } from "./data";
import { Act, confirm } from "./actions";
export function Archive({ v, x }: { v: View; x: any }) {
  const [uid, select] = useState(x.docs.uid || ""),
    [frame, set] = useState<any>(),
    [busy, wait] = useState(false),
    [err, show] = useState("");
  async function load(index: number) {
    wait(true);
    show("");
    try {
      set(await api("preview/" + x.id, v.site, { uid, index }));
    } catch (e: any) {
      show(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      {x.state === "Scheduled" && (
        <Act
          v={v}
          label="Import DICOM"
          path={"dicom/" + x.id}
          intro={
            <p>
              Training files only · 90 KB maximum · Single 16-bit monochrome
              frame. Patient {v.site}-{x.patient} · Accession CG{x.id}
            </p>
          }
          fields={[["file", "DICOM file", "dicom"], confirm]}
          after={(data) => {
            select(data.uid);
            show("");
          }}
        />
      )}
      <label>
        Study UID
        <input
          readOnly={!!x.docs.uid}
          value={uid}
          placeholder="urn:oid:…"
          onChange={(e) => select(e.target.value)}
        />
      </label>
      <button disabled={busy || !uid} onClick={() => load(0)}>
        View images
      </button>
      {err && !frame && <small role="alert">{err}</small>}
      {frame && (
        <Modal title={"Archive · " + frame.accession} close={() => set(null)}>
          <p>
            Non-diagnostic preview · {x.service} · MRN {x.patient}
          </p>
          <img
            alt="Archive preview"
            style={{
              width: "100%",
              maxHeight: 450,
              objectFit: "contain",
              background: "#101721",
            }}
            src={"data:image/png;base64," + frame.pixels}
          />
          <div className="row">
            <button
              disabled={busy || !frame.index}
              onClick={() => load(frame.index - 1)}
            >
              Previous
            </button>
            {frame.index + 1} of {frame.total}
            <button
              disabled={busy || frame.index + 1 >= frame.total}
              onClick={() => load(frame.index + 1)}
            >
              Next
            </button>
          </div>
          {err && <p role="alert">{err}</p>}
        </Modal>
      )}
    </div>
  );
}
