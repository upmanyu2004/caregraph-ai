import { useState } from "react";
import {
  CalendarPlus,
  HeartPulse,
  FileText,
  Receipt,
  LogOut,
} from "lucide-react";
import type { User } from "../../packages/contracts/index.ts";
import { api, money, useData, State, short, time, Modal } from "./data";
import { Booking } from "./clinical";
import { Referrals } from "./exchange";
import { Sharing } from "./continuity";
import { download } from "./actions";
export function Portal({ user, exit }: { user: User; exit: () => void }) {
  const site = user.sites[0].id;
  const [n, bump] = useState(0),
    [book, start] = useState(false),
    [selected, show] = useState<any>();
  const { data, error } = useData("portal", site, n);
  const v = {
    user,
    site,
    dept: "",
    from: "",
    to: "",
    go: () => {},
    refresh: () => bump(n + 1),
    version: n,
  };
  return (
    <>
      <div className="topbar">
        <img src="/mark.svg" width={30} alt="" />
        <b>CareGraph AI</b>
        <div className="spacer" />
        <button
          onClick={async () => {
            await api("logout", "", {});
            exit();
          }}
        >
          <LogOut /> Sign out
        </button>
      </div>
      {data ? (
        <main style={{ maxWidth: 980 }}>
          <div className="head">
            <div>
              <small>Patient portal · Synthetic demo</small>
              <h1>{data.person.name}</h1>
              <p>
                {short(user.sites[0].name)} · MRN {data.person.id}
              </p>
            </div>
            <button className="primary" onClick={() => start(true)}>
              <CalendarPlus /> Book appointment
            </button>
          </div>
          <article className="card">
            <header>
              <h2>My appointments</h2>
              <span>{data.person.doctor}</span>
            </header>
            {data.visits.length ? (
              data.visits.map((a: any, i: number) => (
                <div className="entry" key={i}>
                  {time(a.starts)} IST <span className="pill">{a.state}</span>
                </div>
              ))
            ) : (
              <State empty="No appointments yet." />
            )}
          </article>
          <article className="card">
            <header>
              <h2>My health records</h2>
            </header>
            {data.records.length ? (
              data.records.map((r: any) => (
                <button key={r.id} className="entry" onClick={() => show(r)}>
                  {r.fields ? (
                    <>
                      <FileText />
                      {r.type?.text || "Consultation note"} · {time(r.date)}
                    </>
                  ) : (
                    <>
                      <HeartPulse />
                      {r.code.text} · {r.valueQuantity.value}{" "}
                      {r.valueQuantity.unit} · {time(r.effectiveDateTime)}
                    </>
                  )}
                </button>
              ))
            ) : (
              <State empty="No released records." />
            )}
          </article>
          <article className="card">
            <header>
              <h2>My invoices</h2>
              <Receipt />
            </header>
            {data.invoices.length ? (
              data.invoices.map((i: any) => (
                <div className="entry" key={i.id}>
                  #{i.id} · {time(i.date)} · {money(i.amount)}{" "}
                  <span className="pill">
                    {i.amount === i.paid
                      ? "Paid"
                      : money(i.amount - i.paid) + " outstanding"}
                  </span>
                </div>
              ))
            ) : (
              <State empty="No invoices." />
            )}
          </article>
          <article className="card">
            <header>
              <h2>My prescriptions</h2>
            </header>
            {data.medications.length ? (
              data.medications.map((o: any) => (
                <div key={o.id} className="entry">
                  {o.name} · {o.instructions} · {o.state}
                </div>
              ))
            ) : (
              <State empty="No authorized prescriptions." />
            )}
          </article>
          <Referrals v={v} />
          <Sharing v={v} id={data.person.id} />
          {book && (
            <Booking
              p={{ ...data.person, clinician: data.person.doctor }}
              v={v}
              close={() => start(false)}
              done={() => {
                start(false);
                v.refresh();
              }}
            />
          )}
          {selected && (
            <Modal
              title={selected.fields ? "Consultation note" : selected.code.text}
              close={() => show(null)}
            >
              {selected.fields ? (
                Object.entries(selected.fields).map(([k, value]) => (
                  <p key={k}>
                    <b>{k}</b>
                    <br />
                    {String(value)}
                  </p>
                ))
              ) : (
                <p>
                  {selected.valueQuantity.value} {selected.valueQuantity.unit} ·{" "}
                  {time(selected.effectiveDateTime)} IST
                </p>
              )}
              {selected.fields && (
                <button
                  onClick={() =>
                    download(
                      selected.id + ".txt",
                      user.sites[0].name +
                        "\n" +
                        Object.entries(selected.fields)
                          .map(([k, x]) => k + " — " + x)
                          .join("\n"),
                    )
                  }
                >
                  Download summary
                </button>
              )}
              <small>{user.sites[0].name}</small>
            </Modal>
          )}
        </main>
      ) : (
        <State error={error} />
      )}
    </>
  );
}
