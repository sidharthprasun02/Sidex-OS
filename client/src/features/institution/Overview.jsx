import { useEffect, useState } from "react";
import { api, message } from "../../api/http";
import { Button, Card } from "../../components/ui";
import { download } from "../exams/files";
import { csvFile } from "../desk/report";
import { rows, financial, metrics } from "./data";
import { money } from "../operations/menu";
import { useAuth } from "../../hooks/useAuth";
export default function Overview() {
  const [data, load] = useState(null),
    [error, fail] = useState(""),
    [attempt, retry] = useState(0);
  const { announce } = useAuth();
  useEffect(() => {
    const c = new AbortController();
    api
      .get("/institution/report", { signal: c.signal })
      .then((r) => {
        if (!c.signal.aborted) load(r.data.data);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(message(e));
      });
    return () => c.abort();
  }, [attempt]);
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button
          onClick={() => {
            fail("");
            retry(attempt + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!data) return <p role="status">Preparing executive overview…</p>;
  const { stats: s, asOf } = data;
  function save() {
    download(
      csvFile([["As of IST", "Metric", "Value", "Unit"], ...rows(s).map((row) => [asOf, ...row])]),
      "institution-" + asOf + ".csv",
    );
    announce("Report downloaded");
  }
  return (
    <>
      <Card>
        <h2>Institution summary</h2>
        <p>As of {asOf} IST · Fee totals cover all invoices.</p>
        <Button onClick={save}>Download report CSV</Button>
        {[
          [s.collected, s.billed - s.aid, "Fee collection after aid"],
          [s.assigned, s.assets, "Asset allocation"],
        ].map(([n, d, label]) => (
          <label key={label}>
            {label} · {d ? Math.round((100 * n) / d) + "%" : "No records"}
            <progress value={n} max={d || 1} />
          </label>
        ))}
      </Card>
      <div className="office-stats">
        {Object.entries(metrics)
          .filter(([key]) => Object.hasOwn(s, key))
          .map(([key, label]) => (
            <Card key={key}>
              {label}
              <strong>{financial.includes(key) ? money(s[key]) : s[key]}</strong>
            </Card>
          ))}
      </div>
    </>
  );
}
