import { useState } from "react";
import ScholarshipPicker from "../registry/ScholarshipPicker";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Input, Modal, Badge } from "../../components/ui";
import { money, date } from "./menu";
import { balance, fields, reportCSV, dimensions } from "./finance";

export function DemoCheckout({ row, done }) {
  const { announce } = useAuth();
  const [attempt] = useState(() => crypto.randomUUID());
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function pay(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    wait(true);
    fail("");
    try {
      const { data } = await api.post("/fees/" + row._id + "/demo-checkout", {
        attempt,
        amount: Math.round(Number(fields.get("amount")) * 100),
        outcome: fields.get("outcome"),
      });
      announce("Test payment recorded · " + data.data.reference);
      done();
    } catch (err) {
      fail(message(err));
      wait(false);
    }
  }
  return (
    <form className="finance" onSubmit={pay}>
      <Badge>Local simulation · No real money</Badge>
      <strong>
        {row.title} · {money(balance(row))} outstanding
      </strong>
      <Input
        required
        label="Test payment (₹)"
        name="amount"
        type="number"
        step="0.01"
        min="0.01"
        max={balance(row) / 100}
        defaultValue={balance(row) / 100}
      />
      <label className="field">
        Simulated bank response
        <select name="outcome">
          <option>Success</option>
          <option>Declined</option>
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <Button busy={busy}>Simulate payment</Button>
    </form>
  );
}
export function Applications({ row, done }) {
  const { can, announce } = useAuth();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [kind, setKind] = useState("Transfer");
  const requests = row.requests || [];
  async function send(event, item) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const payload = item
      ? { request: item._id, approve: values.status === "Approved", decision: values.decision }
      : {
          kind,
          detail: values.detail,
          scheme: values.scheme,
          amount: Math.round(Number(values.amount) * 100),
        };
    wait(true);
    fail("");
    try {
      await api.post("/fees/" + row._id + (item ? "/review" : "/request"), payload);
      announce(item ? "Decision recorded" : "Submitted to the accounts office");
      done();
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <div className="finance">
      <strong>
        {row.title} · {row.student.email}
      </strong>
      <p>Outstanding {money(balance(row))}</p>
      {can("request", "fees") && balance(row) > 0 && (
        <form onSubmit={(event) => send(event)}>
          <label className="field">
            Request type
            <select value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="Transfer">Report online payment</option>
              <option value="Scholarship">Apply for scholarship</option>
            </select>
          </label>
          {requests.some((r) => r.kind === kind && r.status === "Pending") ? (
            <p>Waiting for office review.</p>
          ) : (
            <fieldset key={kind} disabled={busy}>
              <p>
                {kind === "Transfer"
                  ? "Enter a completed bank or UPI transfer. The office verifies the reference before crediting your invoice. Never enter a PIN or card number."
                  : "Enter your scholarship scheme and requested fee reduction. Leave out bank and identity details."}
              </p>
              <Input
                required
                label="Amount (₹)"
                type="number"
                min="0.01"
                step="0.01"
                max={balance(row) / 100}
                name="amount"
              />
              {kind === "Transfer" ? (
                <Input
                  required
                  name="detail"
                  label="Bank transaction reference"
                  minLength={3}
                  maxLength={64}
                />
              ) : (
                <ScholarshipPicker />
              )}
              <Button busy={busy}>Submit for review</Button>
            </fieldset>
          )}
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {[...requests].reverse().map((r) => (
        <article key={r._id}>
          <Badge>{r.status}</Badge>
          <h2>
            {r.kind} · {money(r.amount)}
          </h2>
          <p>
            {date(r.submitted)} · {r.detail}
          </p>
          {r.decision && (
            <p>
              {date(r.reviewed)} · {r.decision}
            </p>
          )}
          {can("review", "fees") && r.status === "Pending" && (
            <form onSubmit={(event) => send(event, r)}>
              <p>
                {r.kind === "Transfer"
                  ? "Confirm the amount, payer and reference in the bank statement before approval. Approval records a receipt."
                  : "Approval deducts this amount from the invoice as scholarship aid."}
              </p>
              <label className="field">
                Decision
                <select required name="status" defaultValue="">
                  <option value="">Choose a decision</option>
                  <option>Approved</option>
                  <option>Rejected</option>
                </select>
              </label>
              <Input
                label="Note for the student"
                name="decision"
                required
                minLength={2}
                maxLength={180}
              />
              <Button busy={busy}>Record decision</Button>
            </form>
          )}
        </article>
      ))}
      {!requests.length && !can("request", "fees") && <p>No applications yet.</p>}
    </div>
  );
}
function FinanceOverview({ totals }) {
  const labels = {
    billed: "Total billed",
    collected: "Net collected",
    outstanding: "Outstanding",
    overdue: "Overdue",
    scholarships: "Scholarship credits",
    refunds: "Recorded refunds",
    corrections: "Corrections",
    today: "Collected today",
    month: "This month",
  };
  return (
    <section aria-label="Finance dashboard">
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 my-4">
        {Object.entries(labels).map(([key, label]) => (
          <div className="rounded-xl p-3 bg-[var(--soft)] min-w-0" key={key}>
            <dt className="text-sm">{label}</dt>
            <dd className="font-semibold text-lg break-words">{money(totals[key])}</dd>
          </div>
        ))}
      </dl>
      <small>
        Net collections deduct approved corrections and refunds. Refunds record money paid
        externally. Demo receipts, if any, are included.
      </small>
    </section>
  );
}
export function Reports() {
  const [data, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [mode, choose] = useState("receipts");
  const { announce } = useAuth();
  async function load() {
    wait(true);
    fail("");
    try {
      set((await api.get("/fees/report")).data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const postings = !["invoices", "aging"].includes(mode);
  const rows = data?.[mode] || [];
  const [month, filter] = useState("");
  const shown = rows.filter((r) => !month || r._id === month);
  function save() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([reportCSV(shown, mode)], { type: "text/csv;charset=utf-8" }),
    );
    a.download = mode + "-" + (month || data.asOf) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    announce("Report download started");
  }
  return (
    <>
      <Button busy={busy} onClick={load}>
        Finance dashboard
      </Button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <Modal
          title="Finance dashboard"
          onClose={() => {
            filter("");
            set(null);
          }}
        >
          <div className="finance">
            <p>As of {data.asOf} IST</p>
            {data.totals && <FinanceOverview totals={data.totals} />}
            <label className="field">
              Report
              <select
                value={mode}
                onChange={(e) => {
                  choose(e.target.value);
                  filter("");
                }}
              >
                <option value="invoices">Invoices by due month</option>
                <option value="receipts">Net collections by posting month</option>
                <option value="daily">Daily collections</option>
                <option value="departments">Collections by department</option>
                <option value="methods">Collections by payment method</option>
                <option value="aging">Outstanding by age</option>
              </select>
            </label>
            <label className="field">
              {dimensions[mode]}
              <select value={month} onChange={(e) => filter(e.target.value)}>
                <option value="">All records</option>
                {rows.map((r) => (
                  <option key={r._id}>{r._id}</option>
                ))}
              </select>
            </label>
            {shown.length ? (
              <>
                <strong>
                  {shown.reduce((sum, r) => sum + r.count, 0)} {postings ? "postings" : "invoices"}
                </strong>
                {postings && (
                  <div className="max-h-60 overflow-auto">
                    <table className="w-full text-sm">
                      <caption>Net collections · {dimensions[mode]}</caption>
                      <tbody>
                        {shown.map((r) => (
                          <tr key={r._id}>
                            <th scope="row" className="text-left py-2">
                              {r._id}
                            </th>
                            <td className="text-right">{money(r.collected)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {mode === "aging" &&
                  !month &&
                  shown.map((r) => (
                    <div key={r._id} className="flex justify-between">
                      <span>
                        {r._id} ({r.count})
                      </span>
                      <strong>{money(r.outstanding)}</strong>
                    </div>
                  ))}
                {fields[mode].map((key) => (
                  <div className="flex justify-between" key={key}>
                    <span className="capitalize">
                      {key === "refunds"
                        ? "Of which refunds"
                        : key === "collected"
                          ? "Net collected"
                          : key}
                    </span>
                    <strong>{money(shown.reduce((sum, r) => sum + r[key], 0))}</strong>
                  </div>
                ))}
                <Button onClick={save}>Download CSV</Button>
              </>
            ) : (
              <p>No records found.</p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
