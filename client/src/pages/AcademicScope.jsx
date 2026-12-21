import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../hooks/useAuth";
import { api, message } from "../api/http";
import { Card } from "../components/ui";
import { read, save } from "../components/layout/Preferences";
import { enrollmentCount } from "./home";

function Comparison({ filters }) {
  const [result, set] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    set(null);
    const timer = setTimeout(async () => {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      try {
        const { data } = await api.get("/dashboard/comparison", {
          params,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) set(data.data);
      } catch (e) {
        if (!controller.signal.aborted) set({ error: message(e) });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filters]);
  if (!result) return <p role="status">Loading department attendance…</p>;
  if (result.error) return <p role="alert">{result.error}</p>;
  const rows = result.items.filter((r) => r.held || r.priorHeld);
  return (
    <section aria-live="polite">
      <h3>Department attendance</h3>
      <p>
        {result.from} to {result.to} compared with the preceding period from {result.previous}.
        Excused records excluded.
      </p>
      {!rows.length && <p>No attendance recorded for these filters.</p>}
      {rows.map((r) => {
        const current = r.held ? (100 * r.present) / r.held : null,
          prior = r.priorHeld ? (100 * r.priorPresent) / r.priorHeld : null;
        return (
          <div key={r.code} className="activity35 flex-wrap">
            <strong>{r.code}</strong>
            <span>
              {current === null ? "No records" : current.toFixed(1) + "%"} · Previous{" "}
              {prior === null ? "—" : prior.toFixed(1) + "%"}
            </span>
            {current !== null && prior !== null && (
              <small>
                {current >= prior ? "+" : ""}
                {(current - prior).toFixed(1)} percentage points
              </small>
            )}
          </div>
        );
      })}
    </section>
  );
}
export default function AcademicScope({ rows, sessions = [] }) {
  const { user } = useAuth(),
    key = "sidex.session." + user.id + "." + user.role;
  const [filters, set] = useState(() => ({
    session: sessions.find((t) => t.name === read(key, ""))?.name || "",
  }));
  const { from, to, ...academic } = filters;
  const term = sessions.find((t) => t.name === filters.session);
  const slot = document.getElementById("session-slot");
  function update(next) {
    set(next);
    save(key, next.session || "");
  }
  const selector = (
    <select
      className="max-w-40 bg-transparent text-sm"
      aria-label="Academic session"
      value={filters.session || ""}
      onChange={(e) => update({ ...academic, session: e.target.value })}
    >
      <option value="">All sessions</option>
      {sessions.map((t) => (
        <option key={t._id}>{t.name}</option>
      ))}
    </select>
  );
  return (
    <Card>
      <div className="flex flex-wrap gap-2 justify-between">
        <h2>Academic overview</h2>
        {slot && createPortal(selector, slot)}
        <div className={slot ? "xl:hidden" : ""}>{selector}</div>
      </div>
      {rows && (
        <strong aria-live="polite">{enrollmentCount(rows, academic)} currently enrolled</strong>
      )}
      <p>
        Session and cohort filters apply here only. Dates narrow attendance within the session.
        Without a session, attendance defaults to the last 30 days.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 my-3">
        {rows &&
          Object.entries({
            batch: "Batch",
            department: "Department",
            program: "Program",
            semester: "Semester",
          }).map(([k, label]) => (
            <label className="field min-w-0" key={k}>
              {label}
              <select
                value={filters[k] || ""}
                onChange={(e) => update({ ...filters, [k]: e.target.value })}
              >
                <option value="">All</option>
                {[...new Set(rows.map((r) => r[k]).filter(Boolean))]
                  .sort((a, b) => String(a).localeCompare(String(b), "en", { numeric: true }))
                  .map((v) => (
                    <option key={v}>{v}</option>
                  ))}
              </select>
            </label>
          ))}
        {["from", "to"].map((k) => (
          <label key={k} className="field min-w-0">
            Attendance {k}
            <input
              type="date"
              min={(k === "to" && from) || term?.start}
              max={(k === "from" && to) || term?.end}
              value={filters[k] || ""}
              onChange={(e) => update({ ...filters, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <button className="underline mb-3" onClick={() => update({})}>
        Reset filters
      </button>
      <Comparison filters={filters} />
    </Card>
  );
}
