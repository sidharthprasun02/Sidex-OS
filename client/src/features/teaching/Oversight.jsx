import { useState, useEffect } from "react";
import { api, message } from "../../api/http";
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
      {error && <p role="alert">{error}</p>}
      {grants.map((g) => (
        <p key={g.id}>
          <button disabled={busy} className="student-link" onClick={() => open(g)}>
            {g.name} · {g.scope}
          </button>{" "}
          · {g.mandate} · until {new Date(g.expiry).toLocaleString()}
        </p>
      ))}
      {report && (
        <>
          <h3>
            {report.grant.name} · {report.grant.scope} · {report.total} overrides
          </h3>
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
