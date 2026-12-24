import { useState } from "react";
import { api, Modal, type View } from "./data";
import { Act, confirm } from "./actions";
export function AddImage({ v, id }: { v: View; id: number }) {
  return (
    <Act
      v={v}
      label="Add reference image"
      path={"images/" + id}
      intro={
        <p>
          PNG or JPEG up to 4 MB. Stores a reduced preview without file
          metadata. Use fictional, non-diagnostic images only.
        </p>
      }
      fields={[
        ["title", "Image title"],
        ["image", "Reference image", "raster"],
        confirm,
      ]}
    />
  );
}
export function ChartImage({ v, x }: { v: View; x: any }) {
  const [src, set] = useState(""),
    [error, show] = useState("");
  return (
    <>
      <button
        className="entry"
        onClick={async () => {
          try {
            const data = await api("images/" + x.id, v.site);
            const c = document.createElement("canvas");
            c.width = data.width;
            c.height = data.height;
            const ctx = c.getContext("2d")!,
              img = ctx.createImageData(c.width, c.height),
              s = atob(data.pixels);
            for (let i = 0, j = 0; i < s.length; i += 3, j += 4) {
              img.data[j] = s.charCodeAt(i);
              img.data[j + 1] = s.charCodeAt(i + 1);
              img.data[j + 2] = s.charCodeAt(i + 2);
              img.data[j + 3] = 255;
            }
            ctx.putImageData(img, 0, 0);
            set(c.toDataURL());
            show("");
          } catch (e: any) {
            show(e.message);
          }
        }}
      >
        {x.title} · Image · {x.author}
      </button>
      {error && <p role="alert">{error}</p>}
      {src && (
        <Modal title={x.title} close={() => set("")}>
          <p>
            Reference only · {x.width} × {x.height} pixels
          </p>
          <img style={{ maxWidth: "100%" }} src={src} alt={x.title} />
        </Modal>
      )}
    </>
  );
}
