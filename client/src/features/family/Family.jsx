import { useState } from "react";
import { Link } from "react-router-dom";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Card, Button, Modal, Input, Badge } from "../../components/ui";
import { useList } from "../teaching/data";
import { Tools, Records } from "../teaching/Controls";
import { money, date } from "../operations/menu";

function LinkForm({ row, close, done }) {
  const { announce } = useAuth();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    wait(true);
    fail("");
    try {
      if (row) await api.delete("/family/" + row._id, { data: {} });
      else await api.post("/family", fields);
      announce(row ? "Access revoked" : "Parent linked");
      done();
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <Modal
      title={row ? "Revoke access" : "Link a parent"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form className="grid gap-4" onSubmit={save}>
        {row ? (
          <p>
            Remove {row.parent.email}’s access to {row.student.name}?
          </p>
        ) : (
          <>
            <p>
              Confirm the relationship and permission to share student records before linking these
              existing accounts.
            </p>
            <Input type="email" name="parent" label="Parent email" maxLength={254} required />
            <Input type="email" name="student" label="Student email" maxLength={254} required />
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <Button busy={busy}>{row ? "Revoke access" : "Link accounts"}</Button>
      </form>
    </Modal>
  );
}

function Summary({ data }) {
  const { enrollment: e, fees, grades, attendance } = data;
  return (
    <div className="student-home">
      <h2>{data.name}</h2>
      {data.meetings?.length > 0 && (
        <Card>
          <h2>Upcoming parent meetings</h2>
          {data.meetings.map((m) => (
            <div key={m._id}>
              <strong>
                {m.meetingDate} · {m.title}
              </strong>
              <p>{m.body}</p>
            </div>
          ))}
        </Card>
      )}
      <p>
        {e
          ? [e.program.name, "Semester " + e.semester, "Section " + e.section, e.rollNumber].join(
              " · ",
            )
          : "No current enrollment."}
      </p>
      <dl className="stats">
        {Object.entries({
          Billed: fees.billed,
          Paid: fees.paid,
          Scholarships: fees.aid,
          Outstanding: fees.balance,
        }).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{money(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="student-grid">
        <Card>
          <h2>Attendance</h2>
          <p>Minimum {data.minimum}% per subject</p>
          {attendance.map((c) => (
            <div key={c._id} className="student-row">
              <div>
                <strong>
                  {c.code} · {c.name}
                </strong>
                <p>
                  {c.program} · Semester {c.semester} · {c.present} of {c.held} attended
                </p>
              </div>
              <div>
                {c.low && <Badge>Below minimum</Badge>} {c.percent === null ? "—" : c.percent + "%"}
              </div>
            </div>
          ))}
          {!attendance.length && <p>No courses available.</p>}
        </Card>
        <Card>
          <h2>Released grades</h2>
          {grades.map((c) => (
            <div key={c._id} className="student-row">
              <div>
                <strong>
                  {c.code} · {c.name}
                </strong>
                <p>
                  {c.program} · Semester {c.semester}
                </p>
              </div>
              <strong>
                {c.total} / 100 · {c.letter}
              </strong>
            </div>
          ))}
          {!grades.length && <p>No released grades.</p>}
        </Card>
      </div>
    </div>
  );
}
export default function Family() {
  const { can } = useAuth();
  const staff = can("link", "family");
  const list = useList("/family", { sort: "createdAt", order: "desc" });
  const [editor, edit] = useState(null),
    [data, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function view(row) {
    wait(true);
    fail("");
    try {
      set((await api.get("/family/" + row._id)).data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const person = (user) => (
    <>
      <strong>{user.name}</strong>
      <p>{user.email}</p>
      {user.active === false && <Badge>Inactive</Badge>}
    </>
  );
  const columns = {
    ...(staff ? { Parent: (r) => person(r.parent) } : {}),
    Student: (r) => person(r.student),
    Linked: (r) => date(r.createdAt),
    Access: (r) => (
      <button
        className="student-link"
        disabled={busy}
        onClick={() => (staff ? edit({ row: r }) : view(r))}
      >
        {staff ? "Revoke" : "View summary"}
      </button>
    ),
  };
  return (
    <section className="directory teaching">
      <h1>{staff ? "Family access" : "Family overview"}</h1>
      {data ? (
        <>
          <button
            className="student-link my-5"
            onClick={() => {
              set(null);
              list.reload();
            }}
          >
            ← All linked students
          </button>
          <Summary data={data} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <p>
              {staff
                ? "Manage parent access to academic and fee summaries."
                : "Choose a student to view their records."}
            </p>
            {staff ? (
              <Button onClick={() => edit({})}>Link a parent</Button>
            ) : (
              <Link className="student-link" to="/notices">
                Announcements →
              </Link>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {busy && <p role="status">Loading summary…</p>}
          <Card>
            <Tools
              list={list}
              placeholder={staff ? "Name or email" : "Student name"}
              sorts={{ createdAt: "Date linked" }}
              filters={staff ? ["Active", "Inactive"] : []}
            />
            <Records
              list={list}
              columns={columns}
              caption="Family links"
              empty={
                staff
                  ? "No matching links."
                  : "No matching students. Contact the office if a link is missing."
              }
            />
          </Card>
          {editor && (
            <LinkForm
              row={editor.row}
              close={() => edit(null)}
              done={() => {
                edit(null);
                list.reload();
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
