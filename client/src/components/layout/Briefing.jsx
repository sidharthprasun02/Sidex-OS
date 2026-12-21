import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/http";
import { priorities } from "./priorities";
import { Card } from "../ui";

export function useMessages(q) {
  const [response, set] = useState(null);
  useEffect(() => {
    if (q === null) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        api
          .get("/inbox", {
            params: { q, size: q ? 6 : 50, sort: "date", order: "desc" },
            signal: controller.signal,
          })
          .then(({ data }) => {
            if (!controller.signal.aborted) set({ q, ...data.data });
          })
          .catch(() => {
            if (!controller.signal.aborted) set({ q, error: true });
          });
      },
      q ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);
  return q !== null && response?.q === q ? response : null;
}

export default function Briefing() {
  const data = useMessages("");
  const day = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const rows = priorities(data?.items || [], day);
  const exam = data?.items
    .filter((r) => r.kind === "Exam" && r.date >= day)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    <section aria-label="Daily briefing" className="mb-5">
      <Card>
        <div className="flex flex-wrap justify-between gap-2 items-center">
          <h2>Daily briefing</h2>
          <Link className="underline" to="/inbox">
            {data?.unread != null ? data.unread + " unread · " : ""}Open inbox
          </Link>
        </div>
        <p>
          {new Date(day + "T00:00Z").toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: "UTC",
          })}{" "}
          · India time
        </p>
        {exam && (
          <Link className="block py-3 font-semibold" to={exam.path}>
            {exam.date === day
              ? "Today"
              : Math.round((Date.parse(exam.date) - Date.parse(day)) / 86400000) + "d to go"}{" "}
            · {exam.title} ↗
          </Link>
        )}{" "}
        {!data ? (
          <p role="status">Checking reminders…</p>
        ) : data.error ? (
          <p role="alert">Briefing unavailable. Open your inbox to retry.</p>
        ) : !rows.length ? (
          <p>No recent reminders to show.</p>
        ) : (
          rows
            .filter((r) => r !== exam)
            .map((r) => (
              <Link
                key={r._id}
                to={r.path}
                className="flex items-center justify-between gap-3 py-3 border-t border-current/10 hover:underline"
              >
                <span className="min-w-0 truncate">
                  <small className="block">
                    {r.important ? "Important · " : ""}
                    {r.kind}
                  </small>
                  {r.title}
                </span>
                <span className="text-sm shrink-0">{r.date === day ? "Today" : r.date} ↗</span>
              </Link>
            ))
        )}
      </Card>
    </section>
  );
}
