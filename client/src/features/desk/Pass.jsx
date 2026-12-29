import { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api, message } from "../../api/http";
export default function Pass({ path }) {
  const [ticket, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!ticket) return;
    const timer = setTimeout(() => set(null), Math.max(0, Date.parse(ticket.expires) - Date.now()));
    return () => clearTimeout(timer);
  }, [ticket]);
  async function issue() {
    wait(true);
    fail("");
    set(null);
    try {
      set((await api.post(path + "/pass", {})).data.data);
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-2">
      <button className="student-link" type="button" disabled={busy} onClick={issue}>
        {busy ? "Generating…" : ticket ? "Replace code" : "Show one-time code"}
      </button>
      {ticket && (
        <>
          <QRCodeSVG
            size={165}
            marginSize={4}
            value={ticket.code}
            title="One-time verification code"
          />
          <p>
            Show only to authorised staff. Expires at{" "}
            {new Date(ticket.expires).toLocaleTimeString()}.
          </p>
          <input
            readOnly
            aria-label="One-time code"
            value={ticket.code}
            onFocus={(e) => e.target.select()}
          />
          <button type="button" onClick={() => set(null)}>
            Hide code
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
