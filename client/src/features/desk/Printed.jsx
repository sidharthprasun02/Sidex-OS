import { useState } from "react";
import { createPortal } from "react-dom";
import { api, message } from "../../api/http";
import { Button } from "../../components/ui";
export default function Printed({ verify = false }) {
  const [card, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load(e) {
    e.preventDefault();
    set(null);
    fail("");
    wait(true);
    try {
      const response = verify
        ? await api.post("/desk/printed", { serial: new FormData(e.currentTarget).get("serial") })
        : await api.get("/desk/print");
      set(response.data.data);
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  const face = card && (
    <article
      style={{
        padding: "5mm",
        maxWidth: "95mm",
        border: "1px solid",
        borderRadius: "4mm",
        overflowWrap: "anywhere",
        lineHeight: 1.45,
      }}
    >
      <strong>Sidex OS · Student identity</strong>
      {card.photo && (
        <img alt="Official portrait" style={{ width: "22mm", float: "right" }} src={card.photo} />
      )}
      <h3>{card.name}</h3>
      <p>{card.erpNumber}</p>
      <p>
        {card.program} · {card.roll}
      </p>
      <p>
        {card.start} — {card.end}
      </p>
      {verify ? (
        <strong>
          Valid at time of check · Compare the holder with the portrait and ERP number.
        </strong>
      ) : (
        <>
          <p>Serial · {card.serial}</p>
          <small>Check the serial at the academic desk before accepting this card.</small>
        </>
      )}
    </article>
  );
  return (
    <details className="my-4">
      <summary>{verify ? "Verify printed ID" : "Printable student ID"}</summary>
      <form className="campus-form" onSubmit={load}>
        {verify && (
          <label>
            Card serial
            <input name="serial" required pattern="[a-fA-F0-9]{24}" onChange={() => set(null)} />
          </label>
        )}
        <Button busy={busy}>{verify ? "Verify serial" : "Load current card"}</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {face}
      {card && (
        <button type="button" className="student-link" onClick={() => set(null)}>
          Hide card
        </button>
      )}
      {card && !verify && (
        <>
          <button className="student-link ml-4" type="button" onClick={() => window.print()}>
            Print card
          </button>
          {createPortal(
            <div id="sidex-id">
              <style>{`#sidex-id{display:none}@media print{body > :not(#sidex-id){display:none!important}body > #sidex-id{display:block!important;background:white;color:black}}`}</style>
              {face}
            </div>,
            document.body,
          )}
        </>
      )}
    </details>
  );
}
