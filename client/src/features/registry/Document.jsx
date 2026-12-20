import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Modal, Button } from "../../components/ui";
import { api, message } from "../../api/http";
import "./registry.css";
export function Document({ row, close }) {
  const url = location.origin + "/verify#" + row.code;
  return (
    <Modal title="Sidex OS" onClose={close}>
      <article className="office-document">
        <h2>{row.subject}</h2>
        <h3>{row.name}</h3>
        <p>{row.description}</p>
        <p>
          Issued {row.issued} {row.due && " · Through " + row.due}
        </p>
        <QRCodeSVG value={url} marginSize={4} size={185} title="Check current status" />
        <a href={url} target="_blank" rel="noreferrer">
          Verify current status
        </a>
        <p>
          Share only with intended recipients. The link reveals the displayed name or initials,
          document title and validity dates.
        </p>
        <Button onClick={() => window.print()}>Print or save PDF</Button>
      </article>
    </Modal>
  );
}
export function Pass({ row, unit }) {
  const [code, set] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function open() {
    wait(true);
    fail("");
    try {
      set((await api.post("/registry/pass", { allocation: row._id })).data.data.code);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button type="button" className="student-link" disabled={busy} onClick={open}>
        {busy ? "Preparing…" : "View pass"}
      </button>
      {error && <p role="alert">{error}</p>}
      {code && (
        <Document
          close={() => set("")}
          row={{
            code,
            subject: row.kind + " · " + row.facility.code,
            name: row.facility.name,
            description: unit + " " + row.unit + " · " + row.facility.details,
            issued: row.issued,
            due: row.due,
          }}
        />
      )}
    </>
  );
}
