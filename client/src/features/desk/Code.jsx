import { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import "./desk.css";
export function Identity({ record }) {
  return (
    <div>
      <h3>{record.name}</h3>
      <strong>
        {record.roll} · {record.program}
      </strong>
      <p>
        Batch {record.batch} · Semester {record.semester} · Section {record.section}
      </p>
    </div>
  );
}
export function Code({ ticket }) {
  const [left, set] = useState(120);
  useEffect(() => {
    const tick = () => set(Math.ceil((Date.parse(ticket.expires) - Date.now()) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [ticket]);
  const url = location.origin + "/desk#" + ticket.token;
  return (
    <section className="desk-code">
      {ticket.roll ? <Identity record={ticket} /> : <h3>{ticket.label}</h3>}
      {left > 0 ? (
        <>
          <QRCodeSVG size={216} value={url} marginSize={4} title="Time-limited campus code" />
          <p>Scan with your phone camera · {left}s remaining</p>
          <input
            aria-label="Shareable scan link"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
        </>
      ) : (
        <p role="status">Code expired. Generate a new one.</p>
      )}
    </section>
  );
}
