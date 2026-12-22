"use client";
import { useState, useEffect, useRef } from "react";
type Lead = {
  id: number;
  name: string;
  mobile: string;
  service: number;
  city: string;
  description: string;
  received: string;
  assigned: number[];
  reason: string | null;
  unsent: number;
};
type State = {
  providers: { id: number; used: number; active: boolean }[];
  leads: Lead[];
};
export default function Console({ tools }: { tools: boolean }) {
  const [state, set] = useState<State>(),
    [error, err] = useState(false),
    [q, search] = useState(""),
    [service, filter] = useState(0),
    [page, go] = useState(0),
    [provider, pick] = useState(1),
    [payment, pay] = useState(""),
    [fail, toggle] = useState(false),
    [message, say] = useState(""),
    [busy, lock] = useState(false);
  const seq = useRef(0);
  async function refresh() {
    const id = ++seq.current;
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (seq.current === id) {
        set(data);
        err(false);
      }
    } catch {
      err(true);
    }
  }
  useEffect(() => {
    const t = setTimeout(refresh, 0),
      i = setInterval(refresh, 5000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, []);
  async function run(action: string, count?: number) {
    lock(true);
    say("Working…");
    try {
      const r = await fetch(
        action === "subscribe" ? "/api/subscribe" : "/api/tools",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            count,
            provider,
            payment,
            service: service || 1,
            fail,
          }),
        },
      );
      const data = await r.json();
      if (data.id) pay(data.id);
      say(
        action +
          " · " +
          r.status +
          " · " +
          (data.result ||
            data.status ||
            Object.entries(data)
              .map(([k, v]) => k + " " + v)
              .join(" · ")),
      );
      await refresh();
    } catch {
      say("Connection failed. Check the dashboard.");
    } finally {
      lock(false);
    }
  }
  const leads =
    state?.leads.filter((l) =>
      tools
        ? l.reason || l.unsent
        : (!service || service === l.service) &&
          [
            l.name,
            l.mobile,
            l.city,
            l.description,
            ...l.assigned.map((i) => "Provider " + i),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase()),
    ) || [];
  const last = Math.max(0, Math.ceil(leads.length / 8) - 1),
    current = Math.min(page, last);
  const select = (
    <select
      aria-label="Service"
      value={service}
      onChange={(e) => {
        filter(+e.target.value);
        go(0);
      }}
    >
      {!tools && <option value={0}>All services</option>}
      {[1, 2, 3].map((i) => (
        <option key={i} value={i}>
          Service {i}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <small>PROWIDER / OPERATIONS</small>
      <h1>{tools ? "Test tools" : "Provider dashboard"}</h1>
      <p>
        {error
          ? "Update failed. Retrying…"
          : state
            ? "Updates every 5 seconds · Monthly quotas reset on the 1st (IST)."
            : "Loading…"}
      </p>
      {tools && (
        <section>
          <fieldset disabled={busy}>
            <h2>Generate enquiries</h2>
            <div className="row">
              {select}
              {[1, 10, 20].map((n) => (
                <button key={n} onClick={() => run("generate", n)}>
                  Generate {n}
                </button>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={fail}
                  onChange={(e) => toggle(e.target.checked)}
                />{" "}
                Fail notifications
              </label>
            </div>
            <h2>Simulate payment</h2>
            <div className="row">
              <select
                aria-label="Provider"
                value={provider}
                onChange={(e) => {
                  pick(+e.target.value);
                  pay("");
                }}
              >
                {state?.providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    Provider {p.id}
                  </option>
                ))}
              </select>
              <button onClick={() => run("subscribe")}>
                Create pending payment
              </button>
              {["success", "failed", "duplicate", "invalid"].map((a) => (
                <button key={a} disabled={!payment} onClick={() => run(a)}>
                  {a === "invalid" ? "Invalid signature" : a}
                </button>
              ))}
            </div>
            <p>
              {payment
                ? "Payment " + payment
                : "Create a payment first. Duplicate sends success twice."}
            </p>
            <div className="row">
              <button onClick={() => run("retry")}>Retry allocations</button>
              <button onClick={() => run("notify")}>Retry notifications</button>
            </div>
          </fieldset>
          <output>{message}</output>
        </section>
      )}
      <section>
        <h2>Provider quotas</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Provider",
                  "Services",
                  "Status",
                  "Monthly limit",
                  "Used",
                  "Remaining",
                  "Total received",
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state?.providers.map((p) => (
                <tr key={p.id}>
                  <td>Provider {p.id}</td>
                  <td>{p.id <= 4 ? "1, 3" : "2, 3"}</td>
                  <td>
                    {!p.active
                      ? "Inactive"
                      : p.used === 10
                        ? "Exhausted"
                        : "Active"}
                  </td>
                  <td>10</td>
                  <td>{p.used}</td>
                  <td>
                    <b>{10 - p.used}</b>
                  </td>
                  <td>
                    {
                      state.leads.filter((l) => l.assigned.includes(p.id))
                        .length
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>
          {tools
            ? "Pending allocations and notifications"
            : "Customer enquiries"}{" "}
          ({leads.length})
        </h2>
        {!tools && (
          <div className="row">
            <input
              type="search"
              placeholder="Search customer, city or provider"
              aria-label="Search"
              value={q}
              onChange={(e) => {
                search(e.target.value);
                go(0);
              }}
            />
            {select}
          </div>
        )}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Received (IST)",
                  "Customer",
                  "City",
                  "Service",
                  "Description",
                  "Providers / reason",
                  "Unsent",
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {leads.slice(current * 8, current * 8 + 8).map((l) => (
                <tr key={l.id}>
                  <td>
                    {new Date(l.received).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </td>
                  <td>
                    {l.name}
                    <br />
                    {l.mobile}
                  </td>
                  <td>{l.city}</td>
                  <td>{l.service}</td>
                  <td>{l.description}</td>
                  <td>{l.reason || l.assigned.join(", ")}</td>
                  <td>{l.unsent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!leads.length && <p>No matching enquiries</p>}
        <div className="row">
          <button disabled={!current} onClick={() => go(current - 1)}>
            Previous
          </button>
          Page {current + 1} of {last + 1}
          <button disabled={current >= last} onClick={() => go(current + 1)}>
            Next
          </button>
        </div>
      </section>
    </>
  );
}
