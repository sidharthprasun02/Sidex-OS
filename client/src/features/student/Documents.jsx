import { useState } from "react";
import { useBrand } from "../../hooks/branding";
import { Identity } from "../desk/Code";
import { StudentCode } from "../desk/IdentityTools";
import { Card, Button, Select } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { Download } from "lucide-react";
import { idCard, marksheet } from "./exports";
export default function Documents(props) {
  const brand = useBrand();
  const { enrollment: e, identity, programs, courses, issued } = props;
  const { announce } = useAuth();
  const [choice, select] = useState(""),
    [busy, setBusy] = useState(""),
    [error, fail] = useState("");
  const terms = programs.flatMap((program) =>
    program.terms.map((term) => ({
      program,
      term,
      value: program.program + "/" + term.semester,
      label: program.program + " · Semester " + term.semester,
    })),
  );
  const current =
    terms.find((t) => t.value === choice) ||
    terms.find((t) => t.program.program === e?.program.code && t.term.semester === e.semester) ||
    terms.at(-1);
  async function save(id) {
    setBusy(id ? "id" : "pdf");
    fail("");
    try {
      const file = id
        ? await idCard({ ...props, brand })
        : await marksheet(
            props,
            current.program,
            current.term,
            courses.filter(
              (c) => c.program === current.program.program && c.semester === current.term.semester,
            ),
          );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = id
        ? "Sidex-OS-ID.png"
        : "Marksheet-" + current.program.program + "-S" + current.term.semester + ".pdf";
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      a.click();
      announce("Download started");
    } catch {
      fail("Unable to create your document. Please retry in a current browser.");
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="student-home">
      <h1>My documents</h1>
      <p>Personal copies as of {issued} IST. Keep downloaded files private.</p>
      {error && <p role="alert">{error}</p>}
      <div className="student-grid">
        <Card>
          <h2>Digital student ID</h2>
          {e ? (
            <>
              <div className="student-id text-center">
                <Identity
                  record={
                    identity || {
                      name: props.name,
                      roll: e.rollNumber,
                      ...e,
                      program: e.program.name,
                    }
                  }
                />
              </div>
              {identity?.status === "Valid" ? (
                <>
                  <StudentCode compact />
                  <Button disabled={!!busy} busy={busy === "id"} onClick={() => save(true)}>
                    <Download size={17} /> Download PNG
                  </Button>
                  <p>Downloaded copies do not include a live QR code.</p>
                </>
              ) : (
                <p>Contact the college office to activate your ID.</p>
              )}
            </>
          ) : (
            <p>Your ID will be available after enrollment.</p>
          )}
        </Card>
        <Card>
          <h2>Semester marksheet</h2>
          {current ? (
            <>
              <Select
                label="Program and semester"
                options={terms}
                value={current.value}
                onChange={(event) => select(event.target.value)}
              />
              <div className="student-row">
                <strong>SGPA {current.term.gpa?.toFixed(2) ?? "—"}</strong>
                <strong>CGPA {current.program.gpa?.toFixed(2) ?? "—"}</strong>
              </div>
              <p>
                {current.term.credits} graded credits · {current.term.pending} pending
              </p>
              <p>
                Provisional results include all courses for this semester. Pending grades are
                excluded from averages.
              </p>
              <Button disabled={!!busy} busy={busy === "pdf"} onClick={() => save(false)}>
                <Download size={17} /> Download PDF
              </Button>
            </>
          ) : (
            <p>No course records available.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
