import { useState } from "react";
import { createPortal } from "react-dom";
import { Button, Modal } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
export default function ResumeBuilder() {
  const { user } = useAuth();
  const [draft, show] = useState(null);
  const resume = draft && (
    <article
      style={{
        lineHeight: 1.55,
        overflowWrap: "anywhere",
        whiteSpace: "pre-wrap",
        textAlign: "left",
      }}
    >
      <h1 style={{ fontSize: "24pt", fontWeight: 600 }}>{draft.name}</h1>
      <p>{draft.contact}</p>
      {Object.entries(draft)
        .filter(([k, v]) => !["name", "contact"].includes(k) && v.trim())
        .map(([k, v]) => (
          <section key={k} style={{ marginTop: "1.1em" }}>
            <h2 style={{ fontWeight: 600, borderBottom: "1px solid", breakAfter: "avoid" }}>{k}</h2>
            <p>{v}</p>
          </section>
        ))}
    </article>
  );
  return (
    <details className="my-4">
      <summary>Build a printable résumé</summary>
      <p>
        Preview and print locally. No draft is uploaded or shared with employers. Save your PDF
        before leaving.
      </p>
      <form
        className="record-form"
        onSubmit={(e) => {
          e.preventDefault();
          show(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <label>
          Name
          <input required name="name" maxLength={100} defaultValue={user.name} />
        </label>
        <label>
          Contact
          <input name="contact" required maxLength={150} defaultValue={user.email} />
        </label>
        {["Profile", "Education", "Skills", "Projects", "Experience", "Achievements"].map((k) => (
          <label key={k}>
            {k}
            <textarea required={k === "Education"} name={k} rows={3} maxLength={1200} />
          </label>
        ))}
        <Button>Preview résumé</Button>
      </form>
      {draft && (
        <>
          <Modal title="Résumé preview" onClose={() => show(null)}>
            {resume}
            <Button onClick={() => window.print()}>Print or save PDF</Button>
          </Modal>
          {createPortal(
            <div id="resume-print">
              <style>{`#resume-print{display:none}@media print{body > :not(#resume-print){display:none!important}body > #resume-print{display:block!important;color:black;background:white}body{overflow:visible!important}}`}</style>
              {resume}
            </div>,
            document.body,
          )}
        </>
      )}
    </details>
  );
}
