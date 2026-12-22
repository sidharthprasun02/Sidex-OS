import { useState } from "react";
import { Card } from "../../components/ui";
import { monthsFor } from "./calendar";

export default function AttendanceCalendar({ calendar, minimum, account }) {
  const { overall, days } = calendar;
  const months = monthsFor(days);
  const [selected, select] = useState("");
  const [date, inspect] = useState("");
  const pref = "sidex.attendance.warning." + account;
  const [target, setTarget] = useState(() => {
    try {
      return Number(localStorage.getItem(pref));
    } catch {
      return 0;
    }
  });
  const warning = Number.isInteger(target) && target > minimum && target <= 100 ? target : minimum;
  const month = months.find((m) => m.key === selected) ?? months.at(-1);
  if (!month) return <p>No attendance recorded for these courses.</p>;
  const active = month.records.find((d) => d.date === date) ?? month.records.at(-1);
  const describe = (d) =>
    d.date + " · " + d.present + " present · " + d.absent + " absent · " + d.excused + " excused";
  return (
    <Card>
      <div className="grid gap-5 p-4 lg:grid-cols-2">
        <div className="space-y-3 min-w-0">
          <h2 className="text-lg font-semibold">
            Overall attendance · {overall.percent === null ? "—" : overall.percent + "%"}
          </h2>
          <p>
            All matching courses · {overall.present} of {overall.held} eligible classes attended ·{" "}
            {overall.excused} excused
          </p>
          <label className="flex flex-wrap gap-2 items-center">
            Warn me below
            <select
              value={warning}
              onChange={(e) => {
                setTarget(Number(e.target.value));
                try {
                  localStorage.setItem(pref, e.target.value);
                } catch {
                  /* Session-only when storage is blocked. */
                }
              }}
            >
              {Array.from({ length: 101 - minimum }, (_, i) => (
                <option key={i} value={minimum + i}>
                  {minimum + i}%{i === 0 ? " (policy)" : ""}
                </option>
              ))}
            </select>
          </label>
          <p role="status">
            {overall.low
              ? "Below the official minimum of " + minimum + "%."
              : overall.held && overall.present * 100 < warning * overall.held
                ? "Below your personal warning level. You still meet the official minimum."
                : "Official minimum · " + minimum + "%"}
          </p>
          <h3 className="font-medium">Monthly trend</h3>
          <small>Up to 12 months ending with the latest record. Select a month to explore.</small>
          <div className="max-h-64 overflow-auto">
            {months.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={month === m}
                className="flex w-full items-center gap-3 rounded-lg p-2 text-sm aria-pressed:bg-blue-500/10"
                onClick={() => {
                  select(m.key);
                  inspect("");
                }}
              >
                <span className="w-20 text-left">{m.label}</span>
                <span className="flex-1 h-2 rounded-full bg-gray-400/20">
                  <span
                    className="block rounded-full h-full bg-blue-500"
                    style={{ width: (m.rate ?? 0) + "%" }}
                  />
                </span>
                <span>{m.held ? m.present + "/" + m.held : "—"}</span>
                <span className="w-16 text-right">
                  {m.rate === null ? "—" : m.rate.toFixed(1) + "%"}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-3 min-w-0">
          <h3 className="font-semibold">{month.label} · Daily attendance</h3>
          <div className="grid grid-cols-7 gap-1 text-center text-sm">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
              <span key={d}>{d}</span>
            ))}
            {Array.from({ length: month.offset }, (_, i) => (
              <span key={"blank" + i} />
            ))}
            {Array.from({ length: month.length }, (_, i) => {
              const day = i + 1;
              const d = month.records.find((r) => Number(r.date.slice(-2)) === day);
              if (!d)
                return (
                  <span className="py-2 opacity-60" key={day}>
                    {day}
                  </span>
                );
              const style =
                !d.absent && !d.present
                  ? "border border-dashed"
                  : !d.absent
                    ? "bg-blue-700 text-white"
                    : d.present
                      ? "bg-blue-500/25"
                      : "bg-gray-400/20 underline";
              return (
                <button
                  key={day}
                  type="button"
                  aria-label={describe(d)}
                  title={describe(d)}
                  onClick={() => inspect(d.date)}
                  aria-pressed={active === d}
                  className={"rounded-lg py-2 aria-pressed:ring-2 ring-blue-500 " + style}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <small>
            Blue · present all day. Light blue · partial. Underlined · absent. Dashed · excused
            only. Plain · no record.
          </small>
          <p aria-live="polite">{active ? describe(active) : "No sessions recorded this month."}</p>
        </div>
      </div>
    </Card>
  );
}
