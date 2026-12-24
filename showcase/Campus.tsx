import React from "react";

// Orthographic campus illustration. Each building has two faces and a roof.
function Tower({
  x,
  y,
  w,
  d,
  h,
  glass = false,
  sign = false,
}: {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  glass?: boolean;
  sign?: boolean;
}) {
  const rows = Math.floor((h - (sign ? 50 : 18)) / 17);
  const face = (width: number, west: boolean) => {
    const cols = Math.max(2, Math.floor((width - 8) / 16));
    const dx = (width - 12) / cols;
    return (
      <g
        transform={
          west
            ? "matrix(1 .47 0 1 0 0)"
            : "matrix(1 -.47 0 1 " + w + " " + w * 0.47 + ")"
        }
      >
        <rect
          y={-h}
          width={width}
          height={h}
          fill={
            glass
              ? west
                ? "#4fb9ba"
                : "#21899d"
              : west
                ? "url(#west)"
                : "url(#east)"
          }
        />
        {Array.from({ length: Math.max(0, rows) }, (_, r) => (
          <g
            key={r}
            transform={
              "translate(6 " + (-h + 8 + r * 17 + (sign ? 34 : 0)) + ")"
            }
          >
            {Array.from({ length: cols }, (_, i) => (
              <rect
                key={i}
                x={i * dx}
                height="10"
                width={dx - 3}
                rx=".8"
                fill={
                  glass
                    ? west
                      ? "#c2f5ed"
                      : "#85ddd9"
                    : west
                      ? "#52a5b9"
                      : "#327898"
                }
                opacity={(i + r) % 3 === 1 ? 0.69 : 0.98}
              />
            ))}
          </g>
        ))}
        {sign && (
          <path
            transform={"translate(" + width / 2 + " " + (-h + 20) + ")"}
            d="M-4 -12H4V-4H12V4H4V12H-4V4H-12V-4H-4Z"
            fill={west ? "#00ab9b" : "#078888"}
          />
        )}
        <rect y={-5} width={width} height="5" fill="#1a567d" opacity=".2" />
      </g>
    );
  };
  const top =
    "0,0 " +
    d +
    "," +
    -d * 0.47 +
    " " +
    (w + d) +
    "," +
    (w - d) * 0.47 +
    " " +
    w +
    "," +
    w * 0.47;
  return (
    <g transform={"translate(" + x + " " + y + ")"}>
      {face(w, true)}
      {face(d, false)}
      <g transform={"translate(0 " + -h + ")"}>
        <polygon
          points={top}
          fill="#faffff"
          stroke="#fff"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          transform={
            "translate(" +
            (w + d) * 0.06 +
            " " +
            (w - d) * 0.028 +
            ") scale(.88)"
          }
          points={top}
          fill={glass ? "#a0e3df" : "#d4eaf1"}
          stroke="#d1e1ed"
        />
      </g>
    </g>
  );
}
function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={"translate(" + x + " " + y + ") scale(" + s + ")"}>
      <ellipse rx="12" ry="5" cx="4" fill="#94bec2" opacity=".5" />
      <path stroke="#277573" strokeWidth="3" d="M0 0v-14" />
      <ellipse rx="9" ry="16" cy="-21" fill="url(#leaves)" />
    </g>
  );
}
function Building({
  x,
  y,
  scale,
  primary = false,
}: {
  x: number;
  y: number;
  scale: number;
  primary?: boolean;
}) {
  return (
    <g transform={"translate(" + x + " " + y + ") scale(" + scale + ")"}>
      <path d="M-181 0l181 -85 181 85v11l-181 85 -181 -85Z" fill="#afd5dd" />
      <path
        d="M-181 0l181 -85 181 85 -181 85Z"
        fill="#eaf8f9"
        stroke="#fff"
        strokeWidth="4"
      />
      <path d="M-148 0l148 -69 148 69 -148 69Z" fill="#c2e9df" />
      <path d="M-45 26L20 58l56 -27 -64 -32Z" fill="#9ebeca" opacity=".56" />
      <Tower x={-48} y={-35} w={97} d={64} h={primary ? 145 : 106} sign />
      <Tower x={-15} y={primary ? -184 : -145} w={39} d={24} h={11} />
      <Tower x={-113} y={-9} w={68} d={57} h={primary ? 86 : 62} />
      <Tower x={-45} y={22} w={54} d={94} h={primary ? 96 : 68} glass />
      <Tower x={9} y={27} w={44} d={65} h={primary ? 62 : 49} />
      <path fill="#15678a" d="M-31 12l27 13v16l-27 -13Z" />
      <path fill="#ffffff" d="M-54 17l23 -11 35 17 -23 11Z" />
      <path fill="#09667f" d="M-54 17l35 17v5l-35 -17Z" />
      <path fill="#078b98" d="M-19 34L4 23v5l-23 11Z" />
      <path
        d="M-33 36l-23 11M-27 39l-23 11M-21 42l-23 11"
        stroke="white"
        strokeWidth="3"
      />
      <Tree x={-128} y={7} s={0.8} />
      <Tree x={-99} y={20} />
      <Tree x={-79} y={29} s={0.65} />
      <Tree x={95} y={21} s={0.87} />
      <Tree x={117} y={11} s={0.65} />
      <Tree x={-5} y={64} s={0.78} />
      <Tree x={17} y={60} s={0.56} />
    </g>
  );
}
export function Campus() {
  return (
    <svg className="campus" viewBox="0 0 620 430" aria-hidden="true">
      <defs>
        {(
          [
            ["west", "#fff", "#e7f5fd"],
            ["east", "#c2e1ef", "#90bed5"],
            ["leaves", "#5ad2b6", "#068d86"],
          ] as const
        ).map(([id, a, b]) => (
          <linearGradient key={id} id={id} x2="1" y2=".55">
            <stop stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        ))}
        <radialGradient id="cast">
          <stop stopColor="#3a7893" stopOpacity=".31" />
          <stop offset="1" stopColor="#488fa2" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="none" stroke="#5baeb6" strokeLinejoin="round" opacity=".24">
        {Array.from({ length: 6 }, (_, i) => (
          <path
            key={i}
            d={
              "M30 " +
              (275 + i * 21) +
              "l438 -206M588 " +
              (275 + i * 21) +
              "l-438 -206"
            }
            strokeDasharray="2 6"
          />
        ))}
      </g>
      <path
        d="M165 260L70 215l100 -47M458 166l95 46 -91 44M122 305l188 89 188 -89"
        fill="none"
        stroke="#17aca2"
        strokeDasharray="6 6"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <g fill="#0aa092" stroke="white" strokeWidth="3">
        {[
          [70, 215],
          [553, 212],
          [310, 394],
          [214, 349],
          [406, 349],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="6" />
        ))}
      </g>
      <ellipse cx="310" cy="220" rx="219" ry="104" fill="url(#cast)" />
      <Building x={310} y={199} scale={0.93} primary />
      <ellipse cx="120" cy="311" rx="129" ry="67" fill="url(#cast)" />
      <ellipse cx="500" cy="311" rx="129" ry="67" fill="url(#cast)" />
      <Building x={120} y={297} scale={0.57} />
      <Building x={500} y={297} scale={0.57} />
      <g transform="translate(310 310)">
        <circle r="34" fill="#fff" stroke="#bfe7e7" strokeWidth="1.5" />
        <circle r="26" fill="#007f7e" />
        <path
          fill="none"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M-16 0h8l5 -11 6 22 5 -11h8"
        />
      </g>
    </svg>
  );
}
