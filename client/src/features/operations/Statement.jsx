import { useState } from "react";
import { Button } from "../../components/ui";
import { api, message } from "../../api/http";
import { money } from "./menu";
export default function Statement() {
  const [report, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function compare(e) {
    e.preventDefault();
    set(null);
    fail("");
    wait(true);
    try {
      const lines = new FormData(e.currentTarget)
        .get("entries")
        .trim()
        .split(/\r?\n/)
        .map((row, i) => {
          const match = row.match(/^([^,]+),\s*(\d{1,8})(?:\.(\d{1,2}))?\s*$/);
          if (!match)
            throw new Error("Check line " + (i + 1) + ". Use reference,amount in rupees.");
          return {
            reference: match[1].trim(),
            amount: Number(match[2]) * 100 + Number((match[3] || "").padEnd(2, "0")),
          };
        });
      set((await api.post("/fees/statement/compare", { lines })).data.data);
    } catch (err) {
      fail(err.response ? message(err) : err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <details className="my-4">
      <summary>Compare payment statement</summary>
      <p>
        Compare up to 100 exact references with ledger amounts after approved reversals. This
        read-only check excludes provider fees and does not post payments.
      </p>
      <form className="campus-form" onSubmit={compare}>
        <label>
          One reference and rupee amount per line, no header
          <textarea
            name="entries"
            placeholder="TXN-123,1200.50"
            required
            disabled={busy}
            maxLength={8000}
            onChange={() => set(null)}
          />
        </label>
        <Button busy={busy}>Compare entries</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="overflow-auto">
          <p role="status">
            {report.matched} of {report.items.length} entries matched
          </p>
          <table className="w-full text-left">
            <thead>
              <tr>
                {["Reference", "Statement", "Ledger net", "Reversed", "Result"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.items.map((i) => (
                <tr key={i.reference}>
                  <td>{i.reference}</td>
                  <td>{money(i.amount)}</td>
                  <td>{i.net == null ? "—" : money(i.net)}</td>
                  <td>{i.reversed == null ? "—" : money(i.reversed)}</td>
                  <td>{i.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
