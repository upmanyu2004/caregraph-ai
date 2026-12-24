import { useState } from "react";
import { maps, branched } from "../../packages/contracts/maps";
import { Select } from "./data";
import { ArrowDown, Network } from "lucide-react";
export function Maps() {
  const [index, pick] = useState(0),
    [node, select] = useState(0);
  const [, root, items] = maps[index];
  return (
    <article className="card">
      <header className="wrap">
        <h2>Architecture explorer</h2>
        <Select
          value={String(index)}
          set={(x) => {
            pick(Number(x));
            select(0);
          }}
          label="Diagram"
          options={Object.fromEntries(maps.map(([name], i) => [i, name]))}
        />
      </header>
      <div className="maplayout">
        <div className={"diagram " + (branched.includes(index) ? "hub" : "")}>
          <b className="row">
            <Network />
            {root}
          </b>
          {items.map(([name], i) => (
            <div key={name}>
              <ArrowDown />
              <button
                className={node === i ? "active" : ""}
                onClick={() => select(i)}
              >
                {name}
              </button>
            </div>
          ))}
        </div>
        <section className="pad">
          <small>{maps[index][0]}</small>
          <h3>{items[node][0]}</h3>
          <p>{items[node][1]}</p>
          <div className="row wrap">
            {maps.map(([name], i) => (
              <button
                key={name}
                className={index === i ? "active" : ""}
                onClick={() => {
                  pick(i);
                  select(0);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </section>
      </div>
    </article>
  );
}
