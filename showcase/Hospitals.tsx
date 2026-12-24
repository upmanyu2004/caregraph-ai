import React, { useState } from "react";
import {
  UsersRound,
  Activity,
  BedDouble,
  IndianRupee,
  Hospital,
  HeartPulse,
  Cross,
  ArrowRight,
} from "lucide-react";

// Totals match the sample network dashboard. Bed counts use the order below.
const status = ["Occupied", "Available", "Reserved", "Cleaning", "Maintenance"];
const colors = ["#079d92", "#6079df", "#edaa41", "#9672ce", "#9cb2c5"];
const sites = [
  {
    name: "Central Hospital",
    icon: Hospital,
    city: "Bengaluru",
    patients: 400,
    visits: 695,
    beds: [92, 16, 5, 3, 4],
    revenue: 2176800,
  },
  {
    name: "Community Hospital",
    icon: Cross,
    city: "Pune",
    patients: 300,
    visits: 522,
    beds: [58, 20, 5, 3, 4],
    revenue: 1158675,
  },
  {
    name: "Heart Institute",
    icon: HeartPulse,
    city: "Mumbai",
    patients: 300,
    visits: 520,
    beds: [74, 9, 3, 2, 2],
    revenue: 2318500,
  },
];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const number = (v: number) => v.toLocaleString("en-IN");
const percent = (a: number, b: number) => ((a * 100) / b).toFixed(1) + "%";
export function Hospitals() {
  const [site, choose] = useState(-1);
  const active = site === -1 ? sites : [sites[site]];
  const beds = status.map((_, i) => sum(active.map((s) => s.beds[i])));
  const total = sum(beds);
  const metrics = [
    {
      icon: UsersRound,
      label: "Active patients",
      value: number(sum(active.map((s) => s.patients))),
    },
    {
      icon: Activity,
      label: "Encounters",
      value: number(sum(active.map((s) => s.visits))),
    },
    { icon: BedDouble, label: "Bed occupancy", value: percent(beds[0], total) },
    {
      icon: IndianRupee,
      label: "Revenue collected",
      value: "₹" + number(sum(active.map((s) => s.revenue))),
    },
  ];
  return (
    <section className="wrap workspace">
      <div className="pageTitle">
        <div>
          <span className="label">30-day sample</span>
          <h1>Hospital network</h1>
        </div>
        <select
          aria-label="Hospital filter"
          value={site}
          onChange={(e) => choose(Number(e.target.value))}
        >
          <option value={-1}>All hospitals</option>
          {sites.map((s, i) => (
            <option key={s.name} value={i}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="metrics" aria-live="polite">
        {metrics.map(({ icon: Icon, label, value }) => (
          <div key={label} className="panel">
            <small>
              <Icon />
              {label}
            </small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="flow">
        <article className="panel inner">
          <h3>Hospital comparison</h3>
          <p>Select a hospital to see its share of the network.</p>
          <div className="sites">
            {sites.map(({ name, icon: Icon, city, beds }, i) => (
              <button
                key={name}
                aria-pressed={i === site}
                onClick={() => choose(i === site ? -1 : i)}
              >
                <span className="avatar">
                  <Icon />
                </span>
                <span>
                  <b>{name}</b>
                  <small>
                    {city} · {beds[0]} of {sum(beds)} in use
                  </small>
                  <span className="track">
                    <span style={{ width: percent(beds[0], sum(beds)) }} />
                  </span>
                </span>
                <strong>{percent(beds[0], sum(beds))}</strong>
              </button>
            ))}
          </div>
          <button
            className="minor"
            disabled={site === -1}
            onClick={() => choose(-1)}
          >
            Show all hospitals
          </button>
        </article>
        <aside className="panel inner">
          <h3>Bed status</h3>
          <p>
            {site === -1 ? "All hospitals" : sites[site].name} · {total} beds
          </p>
          <svg
            className="bedbar"
            aria-hidden="true"
            viewBox={"0 0 " + total + " 10"}
            preserveAspectRatio="none"
          >
            {beds.map((n, i) => (
              <rect
                key={i}
                x={sum(beds.slice(0, i))}
                width={n}
                height="10"
                fill={colors[i]}
              />
            ))}
          </svg>
          <dl>
            {status.map((state, i) => (
              <div key={state}>
                <dt>
                  <span className="dot" style={{ background: colors[i] }} />
                  {state}
                </dt>
                <dd>{beds[i]}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
      <a className="minor next" href="#visit">
        Follow a patient visit <ArrowRight />
      </a>
    </section>
  );
}
