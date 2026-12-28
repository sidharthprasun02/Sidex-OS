import { useState } from "react";
import { Modal, Button } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { sheet } from "../student/exports";
import { pagesToPdf } from "../student/pdf";
import { download } from "../exams/files";
import { money } from "./menu";
async function printLetter(row) {
  const s = row.snapshot;
  const lines = [
    "For " + row.recipient,
    s.name + " · " + s.erp,
    s.program + " · Semester " + s.semester,
    s.title + " · Due " + s.due,
    ...s.lines.map((x) => x.label + " · " + money(x.amount)),
    "Concession · " + money(s.concession),
    "Billed · " + money(s.amount),
    "Scholarship · " + money(s.aid),
    "Paid · " + money(s.paid),
    "Amount outstanding · " + money(s.balance),
    "Approved by " +
      row.signatory +
      " · " +
      new Date(row.issuedAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }),
    "Confirm payment instructions directly with the finance office.",
  ];
  const pages = [];
  while (lines.length) {
    const { line, label, rule, blob } = sheet(1754);
    line(s.institution, 110, 42);
    line("Fee demand letter", 210, 58);
    label(row.reference + " · Edition " + row.edition + " · Page " + (pages.length + 1), 285);
    rule(320);
    lines.splice(0, 17).forEach((v, i) => line(v, 410 + i * 74, 32));
    pages.push(new Uint8Array(await (await blob("image/jpeg")).arrayBuffer()));
  }
  download(pagesToPdf(pages), row.reference + ".pdf");
}
export default function Demand({ invoice }) {
  const { can, announce } = useAuth();
  const [open, toggle] = useState(false),
    [data, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const path = "/fees/" + invoice + "/letter";
  const row = data?.row;
  async function run(action, fields) {
    wait(true);
    fail("");
    try {
      if (action && action !== "download")
        await api.post(path, {
          ...fields,
          action,
          ...(action === "request" ? {} : { version: row.__v, letter: row._id }),
        });
      const fresh = (await api.get(path)).data.data;
      set(fresh);
      if (action === "download" && fresh.row?.snapshot && fresh.row._id === row._id)
        await printLetter(fresh.row);
      else if (action && action !== "download") announce("Letter updated");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          toggle(true);
          set(null);
          run();
        }}
      >
        Demand letter
      </button>
      {open && (
        <Modal title="Fee demand letter" onClose={() => !busy && toggle(false)}>
          {busy && <p role="status">Checking invoice…</p>}
          {error && <p role="alert">{error}</p>}
          {data && (
            <>
              <p>Current balance · {money(data.balance)}</p>
              {row && (
                <p>
                  Edition {row.edition} · {row.recipient} · {row.status} · {row.reason}
                </p>
              )}
              {data.changed ? (
                <p>Details changed. Request a fresh letter.</p>
              ) : (
                row?.snapshot && (
                  <Button busy={busy} onClick={() => run("download")}>
                    Download approved PDF
                  </Button>
                )
              )}
              {can("request", "fees") &&
                data.balance > 0 &&
                (!row || data.changed || row.status === "Rejected") && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run("request", Object.fromEntries(new FormData(e.currentTarget)));
                    }}
                  >
                    <label>
                      Bank or sponsor
                      <input name="recipient" minLength={2} maxLength={120} required />
                    </label>
                    <Button busy={busy}>Request letter</Button>
                  </form>
                )}
              {!data.changed &&
                can("review", "fees") &&
                row &&
                (["Requested", "Returned"].includes(row.status) ||
                  (row.status === "Prepared" && can("approveLetter", "fees"))) && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(
                        e.nativeEvent.submitter.value,
                        Object.fromEntries(new FormData(e.currentTarget)),
                      );
                    }}
                  >
                    <label>
                      Note shared with student
                      <input name="reason" required minLength={5} maxLength={300} />
                    </label>
                    {(row.status === "Prepared"
                      ? ["return", "reject", "approve"]
                      : ["prepare"]
                    ).map((a) => (
                      <button key={a} value={a} className="student-link p-3" disabled={busy}>
                        {a}
                      </button>
                    ))}
                  </form>
                )}
            </>
          )}
        </Modal>
      )}
    </>
  );
}

export function Cheques({ row, reload }) {
  const { can, announce } = useAuth(),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  async function submit(e, cheque) {
    e.preventDefault();
    set(true);
    fail("");
    const note = new FormData(e.currentTarget).get("note"),
      state = e.nativeEvent.submitter.value;
    try {
      await api.post("/fees/" + row._id + "/cheques", { cheque, state, note });
      announce("Cheque " + state.toLowerCase());
      reload();
    } catch (err) {
      fail(message(err));
    } finally {
      set(false);
    }
  }
  if (!row.cheques?.length) return null;
  return (
    <details>
      <summary>Cheques · {row.cheques.length}</summary>
      {row.cheques.map((c) => (
        <div key={c._id}>
          {c.reference} · {money(c.amount)} · {c.state}
          {c.state === "Pending" && can("authorizeReversal", "fees") && (
            <form onSubmit={(e) => submit(e, c._id)}>
              <input
                name="note"
                aria-label="Bank reconciliation note"
                minLength={5}
                maxLength={240}
                required
              />
              <button value="Bounced" disabled={busy}>
                Bounced
              </button>
              <button value="Cleared" disabled={busy}>
                Cleared
              </button>
            </form>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
