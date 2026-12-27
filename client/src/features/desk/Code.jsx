import { useState, useEffect } from "react";
import { useBrand } from "../../hooks/branding";
import { QRCodeSVG } from "qrcode.react";
import "./desk.css";
export function Identity({ record }) {
  const brand = useBrand();
  return (
    <div>
      <div className="flex items-center justify-center gap-2 font-semibold mb-4">
        {brand.logo && <img alt="" className="h-9 w-9 object-contain" src={brand.logo} />}
        {brand.name || "Sidex OS"}
      </div>
      {record.photo ? (
        <img
          src={record.photo}
          alt="Official student portrait"
          className="mx-auto rounded-xl w-24 h-24"
        />
      ) : (
        <small>No photograph on file</small>
      )}
      <h3>{record.name}</h3>
      <p>{record.department}</p>
      {record.erpNumber && <p>ERP number · {record.erpNumber}</p>}
      <strong>
        Enrollment {record.roll} · {record.program}
      </strong>
      <p>
        Batch {record.batch} · Semester {record.semester} · Section {record.section}
      </p>
      {record.start && (
        <small>
          {record.temporary ? "Temporary · " : ""}
          {record.status} · {record.start} – {record.end} IST
        </small>
      )}
    </div>
  );
}
export function Code({ ticket }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const tick = () => set(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [ticket]);
  const active = ticket.slots
    ? ticket.slots.find((s) => Date.parse(s.starts) <= now && now < Date.parse(s.expires))
    : ticket;
  const left = active ? Math.ceil((Date.parse(active.expires) - now) / 1000) : 0;
  const url = location.origin + "/desk#" + active?.token;
  return (
    <section className="desk-code">
      {ticket.roll ? <Identity record={ticket} /> : <h3>{ticket.label}</h3>}
      {left > 0 ? (
        <>
          <QRCodeSVG size={216} value={url} marginSize={4} title="Time-limited campus code" />
          <p>Scan with your phone camera · {left}s remaining on this code</p>
          {ticket.slots && (
            <p>
              Code {ticket.slots.indexOf(active) + 1} of {ticket.slots.length} · Session ends in{" "}
              {Math.ceil((Date.parse(ticket.slots.at(-1).expires) - now) / 1000)}s
            </p>
          )}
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
