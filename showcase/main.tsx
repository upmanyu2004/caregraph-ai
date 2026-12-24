import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Github,
  Network,
  MousePointerClick,
  Maximize2,
  Monitor,
  Smartphone,
  Stethoscope,
  X,
  ShieldCheck,
  Hospital,
  UsersRound,
  BedDouble,
  Sparkles,
  Check,
  Copy,
} from "lucide-react";
import mark from "../apps/web/public/mark.svg";
import dashboard from "../docs/network.png";
import consultation from "../docs/consultation.png";
import mobile from "../docs/mobile.png";
import { Campus } from "./Campus";
import { Visit, Copilot, steps } from "./Visit";
import { Hospitals } from "./Hospitals";
import "./tour.css";

const repo = "https://github.com/upmanyu2004/caregraph-ai";
const pages = {
  home: "Overview",
  visit: "Patient visit",
  network: "Hospitals",
  copilot: "Copilot",
};
function getPage() {
  const id = location.hash.slice(1);
  return Object.hasOwn(pages, id) ? (id as keyof typeof pages) : "home";
}
const shots = [
  {
    icon: Monitor,
    label: "Network dashboard",
    src: dashboard,
    caption:
      "Compare visits, occupancy and revenue across all three hospitals.",
  },
  {
    icon: Stethoscope,
    label: "Consultation",
    src: consultation,
    caption:
      "Review a patient timeline, record observations and prepare a note for signature.",
  },
  {
    icon: Smartphone,
    label: "Mobile view",
    src: mobile,
    caption: "Check hospital activity and bed availability on a narrow screen.",
  },
];
function Screens() {
  const [current, select] = useState(0);
  const item = shots[current];
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <section className="gallery wrap">
      <div className="galleryHead">
        <div>
          <span className="label">From the full application</span>
          <h2>Inside CareGraph</h2>
        </div>
        <div className="choices">
          {shots.map(({ icon: Icon, label }, i) => (
            <button
              key={label}
              aria-pressed={i === current}
              onClick={() => select(i)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </div>
      <p>{item.caption}</p>
      <button
        className={"shot " + (current === 2 ? "phone" : "")}
        aria-label="Enlarge screenshot"
        onClick={() => {
          dialog.current?.showModal();
          if (dialog.current) dialog.current.scrollTop = 0;
        }}
      >
        <img loading="lazy" alt={item.label} src={item.src} />
        <span className="btn white">
          <Maximize2 /> View full screen
        </span>
      </button>
      <dialog ref={dialog} aria-label={item.label}>
        <button
          aria-label="Close screenshot"
          className="btn"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <img src={item.src} alt={item.caption} />
      </dialog>
    </section>
  );
}
function Home({ started }: { started: boolean }) {
  return (
    <>
      <section className="hero">
        <div className="wrap split">
          <div className="pitch">
            <span className="label">
              <MousePointerClick />
              Interactive demo
            </span>
            <h1>
              One patient.
              <br />
              <em>Five teams.</em>
            </h1>
            <p>
              Follow a visit from check-in to billing. See how CareGraph AI
              connects the people, records and decisions behind each handoff.
            </p>
            <div className="buttons">
              <a className="btn" href="#visit">
                {started ? "Resume visit" : "Start patient visit"}
                <ArrowRight />
              </a>
              <a className="btn white" href="#network">
                <Network />
                Explore hospitals
              </a>
            </div>
            <small>
              <ShieldCheck /> Fictional data · No sign-in required
            </small>
          </div>
          <Campus />
        </div>
      </section>
      <div className="stats">
        <div className="wrap">
          {(
            [
              [Hospital, "3", "Hospitals"],
              [UsersRound, "1,000", "Sample patients"],
              [BedDouble, "300", "Hospital beds"],
              [Sparkles, "21", "Staff & portal roles"],
            ] as const
          ).map(([Icon, n, label]) => (
            <div key={label}>
              <Icon />
              <span>
                <strong>{n}</strong>
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>
      <Screens />
    </>
  );
}
function Share() {
  const [message, set] = useState("");
  const [manual, show] = useState(false);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => set(""), 2500);
    return () => clearTimeout(t);
  }, [message]);
  const link = location.origin + location.pathname + location.hash;
  return (
    <div className="copy">
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            set("Link copied");
          } catch {
            show(true);
          }
        }}
      >
        {message ? <Check /> : <Copy />}
        <span aria-live="polite">{message || "Copy link"}</span>
      </button>
      {manual && (
        <input
          aria-label="Share link"
          value={link}
          readOnly
          onClick={(e) => e.currentTarget.select()}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </div>
  );
}
function App() {
  const [page, open] = useState(getPage);
  const [step, advance] = useState(0);
  useEffect(() => {
    const change = () => {
      open(getPage());
      window.scrollTo(0, 0);
      document.querySelector("main")?.focus({ preventScroll: true });
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.title =
      "CareGraph AI | " +
      (page === "home" ? "Interactive hospital tour" : pages[page]);
  }, [page]);
  return (
    <>
      <header>
        <div className="wrap">
          <a className="brand" href="#home">
            <img alt="" src={mark} />
            <span>
              CareGraph <em>AI</em>
            </span>
          </a>
          <nav aria-label="Explore CareGraph">
            {Object.entries(pages).map(([id, label]) => (
              <a
                aria-current={page === id ? "page" : undefined}
                href={"#" + id}
                key={id}
              >
                {label}
              </a>
            ))}
          </nav>
          <a className="github" href={repo} target="_blank" rel="noreferrer">
            <Github />
            GitHub <ArrowUpRight />
          </a>
        </div>
      </header>
      <main tabIndex={-1}>
        {page === "home" ? (
          <Home started={step > 0 && step < steps.length - 1} />
        ) : page === "visit" ? (
          <Visit current={step} advance={advance} />
        ) : page === "network" ? (
          <Hospitals />
        ) : (
          <Copilot />
        )}
      </main>
      <footer>
        <div className="wrap">
          <span>CareGraph AI · Fictional data for demonstration only</span>
          <Share key={page} />
          <a href={repo + "/blob/main/docs/walkthrough.md"}>
            Full walkthrough <ArrowUpRight />
          </a>
          <a href={repo}>
            Source code <ArrowUpRight />
          </a>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
