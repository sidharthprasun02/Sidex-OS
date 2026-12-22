import { useState } from "react";
import { Button, Card } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { percentage, change, performanceCSV, performancePDF } from "./reports";
import { download } from "../exams/files";

export function Exports({ list, personal }) {
  const { announce } = useAuth();
  const [busy, wait] = useState(""),
    [error, fail] = useState("");
  async function save(type) {
    wait(type);
    fail("");
    try {
      const data = personal
        ? (await api.get("/insights", { params: { course: list.params.course } })).data.data
        : (await api.get("/performance", { params: { ...list.params, report: "all" } })).data.data;
      if (!data.items.length) {
        fail("No matching records. Refresh and try again.");
        return;
      }
      const file =
        type === "pdf"
          ? await performancePDF(data, personal)
          : new Blob([performanceCSV(data)], { type: "text/csv;charset=utf-8" });
      download(file, data.course.code + "-performance-" + data.asOf + "." + type);
      announce("Report download started");
    } catch (err) {
      fail(message(err));
    } finally {
      wait("");
    }
  }
  return (
    <div className="academic-actions">
      {["csv", "pdf"].map((type) => (
        <Button
          key={type}
          disabled={!!busy || !list.data?.total}
          busy={busy === type}
          onClick={() => save(type)}
        >
          Download {type.toUpperCase()}
        </Button>
      ))}
      {!personal && <small>All matching students across pages · {list.data?.total ?? "—"}</small>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Estimate({ row }) {
  return (
    <>
      <strong>{percentage(row.prediction)}</strong>
      <small>
        {row.prediction == null
          ? 3 - row.reviewed + " more reviews needed"
          : "Based on " + row.recent.map(percentage).join(", ")}
      </small>
      {row.delta !== null && <small>Change {change(row.delta)}</small>}
      {row.model && (
        <details>
          <summary>Trend estimate · {row.model.estimate}%</summary>
          <p>
            Linear regression on the last {row.model.n} reviewed submissions. Scores changed by{" "}
            {row.model.slope} percentage points per submission. Average distance from the fitted
            line was {row.model.error} points.
          </p>
          <p>
            {row.overdue
              ? "Start with overdue work."
              : row.model.error > 12
                ? "Scores vary. Review the lowest scoring tasks with your instructor."
                : row.model.slope < -2
                  ? "Revisit recent feedback before the next submission."
                  : "Practise with a new problem before the next submission."}{" "}
            Use this estimate for study planning only.
          </p>
        </details>
      )}
    </>
  );
}
export function Analytics({ data, personal }) {
  const { stats, items } = data;
  const row = items[0];
  const metrics =
    personal && row
      ? [
          ["Attendance", percentage(row.percent)],
          ["Released exam", row.total ?? "—"],
          ["Submitted", row.submitted],
          ["Open", row.open],
          ["Upcoming", row.upcoming],
          ["Exempt", row.exempt],
          ["Past deadlines", row.progress == null ? "None" : row.progress + "% complete"],
          ["Overdue", row.overdue],
          ["Coursework", percentage(row.coursework)],
        ]
      : [
          ["Attendance", percentage(stats.attendance)],
          ["Exam pass rate", percentage(stats.passRate)],
          ["Median exam", stats.median ?? "—"],
          ["Overdue submissions", stats.overdue],
          ["Declining scores", stats.declining],
        ];
  return (
    <Card>
      <h2>{personal ? "My course summary" : "Class trends"}</h2>
      <div className="class-summary">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <p>{label}</p>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <h2>Attendance · latest class dates</h2>
      {stats.trend.length ? (
        <div className="attendance-plot">
          {stats.trend.map((day) => (
            <div
              key={day.date}
              title={day.date + " · " + day.present + " of " + day.held + " attended"}
            >
              <strong>{day.value}%</strong>
              <div className="attendance-track">
                <div style={{ height: day.value + "%" }} />
              </div>
              <small>{day.date.slice(5)}</small>
            </div>
          ))}
        </div>
      ) : (
        <p>No counted attendance yet.</p>
      )}
      <p>Dates use month-day format. Excused sessions are excluded.</p>
      <h2>Next assignment estimate</h2>
      {personal && row && (
        <div className="estimate">
          <Estimate row={row} />
        </div>
      )}
      <p>
        The estimate averages the last three reviewed assignment percentages in submission order.
        After six reviews, change compares the latest three with the prior three in percentage
        points (pp). Use this estimate for planning only. It does not affect grades.
      </p>
    </Card>
  );
}
