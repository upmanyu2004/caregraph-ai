import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Inbox,
  ChevronDown,
} from "lucide-react";
import type { User, Report } from "../../packages/contracts/index.ts";
export type View = {
  user: User;
  site: string;
  dept: string;
  from: string;
  to: string;
  go: (page: string, site?: string, dept?: string) => void;
  refresh: () => void;
  version: number;
};
export const query = (x: Record<string, string | number>) =>
  new URLSearchParams(
    Object.entries(x).map(([k, v]) => [k, String(v)]),
  ).toString();
export async function api<T = any>(
  path: string,
  site = "",
  body?: object,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "x-caregraph": "1",
      "x-hospital": site,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    if (response.status === 401 && !["me", "login"].includes(path))
      window.dispatchEvent(new Event("expired"));
    throw Error((await response.json()).message || "Unable to load data.");
  }
  return path.includes(".csv")
    ? ((await response.text()) as T)
    : response.json();
}
export function useData<T = any>(path: string, site = "", version = 0) {
  const [state, set] = useState<{ data?: T; error?: string; key: string }>({
    key: "",
  });
  const key = JSON.stringify([path, site, version]);
  useEffect(() => {
    let active = true;
    if (path)
      api<T>(path, site)
        .then((data) => {
          if (active) set({ key, data });
        })
        .catch((e) => {
          if (active) set({ key, error: e.message });
        });
    return () => {
      active = false;
    };
  }, [key]);
  return state.key === key ? state : { data: undefined, error: undefined };
}
export function reportURL(v: View, exportFile = false) {
  return (
    (exportFile ? "report.csv?" : "report?") +
    query({ from: v.from, to: v.to, department: v.dept })
  );
}
export function useReport(v: View) {
  return useData<Report>(reportURL(v), v.site, v.version);
}
export const num = (x: number) => x.toLocaleString("en-IN");
export const pct = (x: number, y: number) =>
  y ? Math.round((1000 * x) / y) / 10 : 0;
export const money = (x: number) => "₹" + num(x / 100);
export const compact = (x: number) =>
  x >= 1e9
    ? "₹" + (x / 1e9).toFixed(2) + " Cr"
    : x >= 1e7
      ? "₹" + (x / 1e7).toFixed(2) + " L"
      : money(x);
export const short = (s: string) => s.replace("CareGraph ", "");
export const day = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
export const fmt = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
export const time = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
export function save(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function State({ error, empty }: { error?: string; empty?: string }) {
  if (error || empty)
    return (
      <div className={"state " + (error ? "error" : "")} role="status">
        {error ? <AlertCircle /> : <Inbox />}
        {error || empty}
      </div>
    );
  return (
    <div className="skeleton" role="status" aria-label="Loading">
      <i />
      <i />
      <i />
    </div>
  );
}
export function SearchBox({
  q,
  set,
  placeholder,
}: {
  q: string;
  set: (q: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search">
      <Search />
      <input
        placeholder={placeholder}
        aria-label={placeholder}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Pager({
  page,
  set,
  total,
}: {
  page: number;
  set: (p: number) => void;
  total: number;
}) {
  return (
    <footer className="pager">
      <span>
        {total ? (page - 1) * 12 + 1 + "–" + Math.min(total, page * 12) : 0} of{" "}
        {total}
      </span>
      <button
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft />
      </button>
      <button
        aria-label="Next page"
        disabled={page * 12 >= total}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </footer>
  );
}
export function Select({
  value,
  set,
  options,
  label,
  icon,
}: {
  value: string;
  set: (x: string) => void;
  options: Record<string, string>;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <label className="select">
      {icon}
      <span>{options[value]}</span>
      <ChevronDown />
      <select
        value={value}
        aria-label={label}
        onChange={(e) => set(e.target.value)}
      >
        {Object.entries(options).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
