import React, { useState } from "react";
import {
  Users,
  Activity,
  BedDouble,
  IndianRupee,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  ChevronRight,
  Hospital,
  HeartPulse,
  Cross,
  Building2,
  Stethoscope,
  Clock3,
  ClipboardPlus,
  ShieldCheck,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import type { Report, Unit, Day } from "../../packages/contracts/index.ts";
import {
  type View,
  State,
  useReport,
  fmt,
  pct,
  money,
  num,
  compact,
  Select,
  short,
} from "./data";
export const states: Record<string, string> = {
  Occupied: "#0caaa0",
  Available: "#5f7ce6",
  Reserved: "#f0ac4b",
  Cleaning: "#9a83db",
  Maintenance: "#b7c5d6",
};
const colors = ["#0dad9f", "#5779e5", "#9666dc", "#169a73"];
const sum = (units: Unit[], field: keyof Unit) =>
  units.reduce((a, x) => a + Number(x[field]), 0);
const total = (days: Day[], field: keyof Day) =>
  days.reduce((a, x) => a + Number(x[field]), 0);
export function Facility({ id }: { id: string }) {
  const Icon =
    id === "heart" ? HeartPulse : id === "community" ? Cross : Hospital;
  return (
    <span className={"facility " + id}>
      <Icon />
    </span>
  );
}
function Spark({ values, color }: { values: number[]; color: string }) {
  const min = Math.min(...values),
    max = Math.max(...values);
  const points = values.map((x, i) => [
    (i * 96) / Math.max(values.length - 1, 1),
    31 - (27 * (x - min)) / (max - min || 1),
  ]);
  const d = points.reduce((p, [x, y], i) => {
    if (!i) return "M" + x + "," + y;
    const [a, b] = points[i - 1],
      m = (a + x) / 2;
    return p + " C" + m + "," + b + " " + m + "," + y + " " + x + "," + y;
  }, "");
  const id = "fill" + color.slice(1);
  return (
    <svg className="spark" viewBox="0 0 98 40" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".24" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + " L96 40 L0 40Z"} fill={"url(#" + id + ")"} />
      <path
        d={d}
        stroke={color}
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function Metrics({ r, v }: { r: Report; v: View }) {
  const s = (k: keyof Unit) => sum(r.units, k),
    beds = s("beds"),
    used = s("occupied");
  return (
    <div className="metrics">
      {[
        {
          name: "Active patients",
          value: num(s("patients")),
          prev: s("previous_patients"),
          now: s("patients"),
          icon: Users,
          key: "patients",
          to: "activity",
        },
        {
          name: "Total encounters",
          value: num(s("visits")),
          prev: s("previous_visits"),
          now: s("visits"),
          icon: Activity,
          key: "visits",
          to: "activity",
        },
        {
          name: "Bed occupancy",
          value: pct(used, beds) + "%",
          icon: BedDouble,
          to: "beds",
        },
        {
          name: "Revenue collected",
          value: compact(s("revenue")),
          prev: s("previous_revenue"),
          now: s("revenue"),
          icon: IndianRupee,
          key: "revenue",
          to: "finance",
        },
      ].map(({ name, value, icon: Icon, key, prev, now, to }, i) => {
        const change = prev
          ? Math.round((1000 * (now! - prev)) / prev) / 10
          : null;
        return (
          <button
            className="card metric"
            key={name}
            onClick={() => v.go(to)}
            style={{ "--tone": colors[i] } as React.CSSProperties}
          >
            <div className="row">
              <span className="badge">
                <Icon />
              </span>
              <span>{name}</span>
            </div>
            <strong>{value}</strong>
            {key ? (
              <>
                <div className="change">
                  {change !== null ? (
                    <>
                      <b className={change < 0 ? "down" : "up"}>
                        {change < 0 ? <ArrowDownRight /> : <ArrowUpRight />}
                        {Math.abs(change)}%
                      </b>{" "}
                      vs prior period
                    </>
                  ) : (
                    "No prior activity"
                  )}
                </div>
                <Spark
                  values={r.trend
                    .slice(-14)
                    .map((d) => Number(d[key as keyof Day]))}
                  color={colors[i]}
                />
              </>
            ) : (
              <>
                <div className="change">
                  {used} of {beds} beds in use
                </div>
                <div
                  className="microbed"
                  aria-label="Current occupied proportion"
                >
                  {Array.from({ length: 16 }, (_, j) => (
                    <i
                      key={j}
                      style={{
                        background:
                          j < Math.round(pct(used, beds) * 0.16)
                            ? colors[i]
                            : "#e7eaf2",
                        height: 10 + j * 1.4,
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
function Trends({ r, finance = false }: { r: Report; finance?: boolean }) {
  const [mode, set] = useState("visits");
  const lines = finance
    ? [["revenue", "Collections", "#0aa79b"]]
    : mode === "visits"
      ? [
          ["opd", "Outpatient", "#0aa79b"],
          ["ipd", "Inpatient", "#637bea"],
          ["emergency", "Emergency", "#eea34a"],
        ]
      : [
          ["ipd", "Admissions", "#0aa79b"],
          ["discharges", "Discharges", "#637bea"],
        ];
  return (
    <article className="card trend">
      <header>
        <h2>{finance ? "Revenue trend" : "Patient activity"}</h2>
        {!finance && (
          <Select
            label="Activity metric"
            value={mode}
            set={set}
            options={{ visits: "Encounters", stay: "Patient flow" }}
          />
        )}
      </header>
      <div className="legend">
        {lines.map(([key, name, color]) => (
          <span key={key}>
            <i style={{ background: color }} />
            {name}{" "}
            <b>
              {finance
                ? compact(total(r.trend, "revenue"))
                : num(total(r.trend, key as keyof Day))}
            </b>
          </span>
        ))}
      </div>
      <div className="plot">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={r.trend}
            margin={{ left: 0, right: 16, top: 8, bottom: 0 }}
          >
            <defs>
              {lines.map(([key, , color]) => (
                <linearGradient
                  key={key}
                  id={"g" + key}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={color} stopOpacity={0.19} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.01} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="#e3eaf1"
              strokeDasharray="4 4"
            />
            <XAxis
              dataKey="day"
              tickFormatter={fmt}
              tickMargin={10}
              minTickGap={24}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: "#748299" }}
            />
            <YAxis
              width={finance ? 70 : 36}
              tickFormatter={finance ? compact : undefined}
              tick={{ fontSize: 11, fill: "#748299" }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              labelFormatter={(s) => fmt(String(s))}
              formatter={finance ? (x: any) => money(Number(x)) : undefined}
              contentStyle={{
                borderRadius: 10,
                borderColor: "#dce5ef",
                fontSize: 12,
              }}
            />
            {lines.map(([key, name, color]) => (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                name={name}
                stroke={color}
                strokeWidth={2.4}
                fill={"url(#g" + key + ")"}
                isAnimationActive={false}
                dot={r.trend.length === 1}
                activeDot={{ r: 4 }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}
function Capacity({ r, v }: { r: Report; v: View }) {
  const beds = sum(r.units, "beds"),
    used = sum(r.units, "occupied");
  const data = Object.keys(states).map((name) => ({
    name,
    value: r.capacity[name] || 0,
  }));
  return (
    <article className="card capacity">
      <header>
        <h2>Bed status</h2>
        <button className="link" onClick={() => v.go("beds")}>
          View beds <ArrowRight />
        </button>
      </header>
      <div className="ringbody">
        <div className="ring">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                innerRadius="78%"
                outerRadius="98%"
                paddingAngle={1.8}
                cornerRadius={2}
                dataKey="value"
                startAngle={90}
                endAngle={-270}
                isAnimationActive={false}
                stroke="none"
              >
                {data.map((x) => (
                  <Cell key={x.name} fill={states[x.name]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="ringtxt">
            <strong>{beds}</strong>Total beds
          </div>
        </div>
        <div className="key">
          {data.map((x) => (
            <div key={x.name}>
              <i style={{ background: states[x.name] }} />
              {x.name}
              <b>{x.value}</b>
            </div>
          ))}
        </div>
      </div>
      <footer>
        <span>
          <BedDouble /> ICU occupancy
        </span>
        <b>
          {r.icuUsed} / {r.icu} <em>{pct(r.icuUsed, r.icu)}%</em>
        </b>
      </footer>
    </article>
  );
}
function Comparison({
  r,
  v,
  units = false,
  home = false,
}: {
  r: Report;
  v: View;
  units?: boolean;
  home?: boolean;
}) {
  const rows = units
    ? r.units.map((x) => [x])
    : [...new Set(r.units.map((x) => x.id))]
        .map((id) => r.units.filter((x) => x.id === id))
        .sort((a, b) => sum(b, "beds") - sum(a, "beds"));
  return (
    <article className="card comparison">
      <header>
        <h2>{units ? "Department performance" : "Hospital comparison"}</h2>
        <button
          className="link"
          onClick={() =>
            v.go(home ? "hospitals" : units ? "staff" : "departments")
          }
        >
          {home
            ? "View hospitals"
            : units
              ? "View workforce"
              : "View departments"}{" "}
          <ArrowRight />
        </button>
      </header>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                units ? "Department" : "Hospital",
                "Active patients",
                "Encounters",
                "Staff",
                "Bed occupancy",
                "Revenue",
                "",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((group) => {
              const x = group[0],
                s = (key: keyof Unit) => sum(group, key),
                occ = pct(s("occupied"), s("beds"));
              const open = () =>
                v.go(
                  units ? "activity" : "overview",
                  x.id,
                  units ? x.department : v.dept,
                );
              return (
                <tr key={x.id + x.dept} className="clickable" onClick={open}>
                  <td>
                    <button className="identity">
                      <Facility id={x.id} />
                      <span>
                        {units ? x.department : short(x.name)}
                        <small>
                          {units ? short(x.name) : x.city + " · " + x.specialty}
                        </small>
                      </span>
                    </button>
                  </td>
                  <td>{num(s("patients"))}</td>
                  <td>{num(s("visits"))}</td>
                  <td>{s("staff")}</td>
                  <td>
                    <div className="barcell">
                      <div className="bar">
                        <i style={{ width: occ + "%" }} />
                      </div>
                      {occ}%
                    </div>
                  </td>
                  <td>{money(s("revenue"))}</td>
                  <td>
                    <ChevronRight />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
}
export function Overview({ v, page }: { v: View; page: string }) {
  const { data: r, error } = useReport(v);
  if (!r) return <State error={error} />;
  if (!r.units.length)
    return <State empty="No departments in this selection." />;
  const direct = page === "overview",
    finance = page === "finance";
  if (["hospitals", "departments"].includes(page))
    return <Comparison v={v} r={r} units={page === "departments"} />;
  return (
    <>
      {direct && <Metrics r={r} v={v} />}
      {!direct && (
        <div className="metrics">
          {(finance
            ? [
                ["Collected", money(sum(r.units, "revenue"))],
                ["Outstanding", money(r.outstanding)],
                ["Submitted claims", r.claims.Submitted || 0],
                ["Settled claims", r.claims.Settled || 0],
              ]
            : [
                ["Outpatient visits", total(r.trend, "opd")],
                ["Inpatient admissions", total(r.trend, "ipd")],
                ["Emergency visits", total(r.trend, "emergency")],
                ["Discharges", total(r.trend, "discharges")],
              ]
          ).map(([name, value]) => (
            <article className="card metric" key={name}>
              {name}
              <strong>{value}</strong>
            </article>
          ))}
        </div>
      )}
      <div className={finance ? "" : "charts"}>
        <Trends r={r} finance={finance} />
        {!finance && <Capacity v={v} r={r} />}
      </div>
      <Comparison r={r} v={v} home={direct} units={!!v.site} />
      <article className="card">
        <header>
          <h2>Operational indicators</h2>
        </header>
        <div className="indicators">
          {[
            [Building2, "Hospitals", new Set(r.units.map((x) => x.id)).size],
            [
              Stethoscope,
              "Doctors / staff",
              sum(r.units, "doctors") + " / " + sum(r.units, "staff"),
            ],
            [Clock3, "Mean wait", r.wait === null ? "—" : r.wait + " min"],
            [Activity, "Mean stay", r.stay === null ? "—" : r.stay + " days"],
            [
              ClipboardPlus,
              "Lab turnaround",
              r.turnaround === null ? "—" : r.turnaround + " min",
            ],
            [ShieldCheck, "Audit events", r.audit],
          ].map(([Icon, name, value]: any) => (
            <div key={name}>
              <Icon />
              {name}
              <b>{value}</b>
            </div>
          ))}
        </div>
      </article>
    </>
  );
}
