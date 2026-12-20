import { useState } from "react";
import { Button, Modal } from "../../components/ui";
import { api, message } from "../../api/http";
import { Code } from "../desk/Code";
import { csvFile } from "../desk/report";
import { download } from "../exams/files";
import { useAuth } from "../../hooks/useAuth";

export default function Library({ staff }) {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const { announce } = useAuth();
  const title = staff ? "Circulation report" : "My library card";
  async function load() {
    wait(true);
    fail("");
    try {
      const response = await (staff
        ? api.get("/campus/library/report")
        : api.post("/desk/card", {}));
      set(response.data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const s = data?.summary;
  const rows = s
    ? [
        ["Titles", s.titles],
        ["Copies", s.copies],
        ["On loan", s.issued],
        ["On shelf", s.copies - s.issued],
        ["Reservations", s.waiting],
        ["Returns to date", s.returned],
        ["Overdue loans", s.overdue],
        ["Estimated overdue fines (INR)", s.estimated],
      ]
    : [];
  return (
    <>
      <Button busy={busy} onClick={load}>
        {title}
      </Button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <Modal title={title} onClose={() => set(null)}>
          {staff ? (
            <>
              <p>Campus library · {data.day} IST</p>
              <dl className="my-5">
                {rows.map(([k, v]) => (
                  <div className="flex justify-between gap-4 py-2" key={k}>
                    <dt>{k}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mb-4">
                Estimates cover active overdue loans. They do not create invoices.
              </p>
              <Button
                onClick={() => {
                  download(
                    csvFile([
                      ["Metric", "Value", "As of IST"],
                      ...rows.map((r) => [...r, data.day]),
                    ]),
                    "library-" + data.day + ".csv",
                  );
                  announce("Report downloaded");
                }}
              >
                Download CSV
              </Button>
            </>
          ) : (
            <>
              <p>
                Show this campus ID to library staff to verify your student identity. Reopen the
                card to generate a fresh code.
              </p>
              <Code ticket={data} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
