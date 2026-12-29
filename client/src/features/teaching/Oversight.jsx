import Withdrawals from "./Withdrawals";
import { useState, useEffect } from "react";
import { api, message } from "../../api/http";
import { download } from "../exams/files";
import { Card } from "../../components/ui";
export default function Oversight() {
  const [grants, set] = useState([]),
    [report, show] = useState(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/university/mandates", { signal: controller.signal })
      .then((r) => {
        if (Array.isArray(r.data.data)) set(r.data.data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(message(e));
      });
    return () => controller.abort();
  }, []);
  async function open(grant) {
    wait(true);
    fail("");
    show(null);
    try {
      show({ ...(await api.post("/university/oversight", { grant: grant.id })).data.data, grant });
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  if (!grants.length && !error) return null;
  return (
    <Card>
      <h2>Academic oversight</h2>
      <p>Select an active mandate to view academic indicators within its jurisdiction.</p>
      {error && <p role="alert">{error}</p>}
      {grants.map((g) => (
        <p key={g.id}>
          <button disabled={busy} className="student-link" onClick={() => open(g)}>
            {g.name} · {g.scope}
            {g.apex ? " · Final academic authority" : ""}
          </button>{" "}
          · {g.mandate} · until {new Date(g.expiry).toLocaleString()}
        </p>
      ))}
      {report && (
        <>
          {(report.grant.apex || report.grant.name === "registrar") && (
            <Withdrawals key={report.grant.id} grant={report.grant} />
          )}
          <h3>
            {report.grant.name} · {report.grant.scope} · {report.total} overrides
          </h3>
          <p>All sessions · {new Date(report.asOf).toLocaleString()}</p>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 my-4">
            {report.metrics.map(([key, n]) => (
              <div key={key} className="border rounded-2xl p-4">
                <dt>{key}</dt>
                <dd className="text-2xl font-semibold">{n}</dd>
              </div>
            ))}
          </dl>
          <button
            className="student-link"
            onClick={() =>
              download(
                new Blob(
                  [
                    [
                      "Indicator,Count,Snapshot",
                      ...report.metrics.map(([key, n]) => [key, n, report.asOf].join(",")),
                    ].join("\r\n"),
                  ],
                  { type: "text/csv;charset=utf-8" },
                ),
                "academic-indicators.csv",
              )
            }
          >
            Download aggregate indicators
          </button>
          {report.entries.map((e) => (
            <p key={e._id}>
              {e.register?.course?.code} · {e.register?.course?.section} · {e.register?.date} ·
              Period {e.register?.period} · Revision {e.revision} · {e.editor?.name} ·{" "}
              {new Date(e.createdAt).toLocaleString()}
            </p>
          ))}
        </>
      )}
    </Card>
  );
}
