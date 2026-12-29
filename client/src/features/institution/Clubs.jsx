import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { Button } from "../../components/ui";
import { api, message } from "../../api/http";
import { Tools, Records } from "../teaching/Controls";
import { useList, today } from "../teaching/data";
const filters = {
  Directory: ["Open", "Closed"],
  Members: ["Joined", "Withdrawn"],
  Achievements: ["Submitted", "Verified", "Returned"],
};
export default function Clubs() {
  const { user, can, announce } = useAuth();
  const student = can("joinClub", "institution"),
    office = can("organize", "institution"),
    owner = can("verifyAchievement", "institution");
  const list = useList("/institution/clubs", {
    view: "Directory",
    year: Number(today().slice(0, 4)),
    size: 10,
    order: "desc",
    sort: "createdAt",
  });
  const { view, year } = list.params;
  const mine = list.data?.mine;
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function save(e, action, extra = {}) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (action === "join") data.choices = data.choices.split(",").map((c) => c.trim());
    if (action === "create") data.capacity = Number(data.capacity);
    wait(true);
    fail("");
    try {
      await api.post(list.path + "/" + action, { ...data, ...extra });
      form.reset();
      announce("Club records updated");
      list.reload();
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="grid gap-4">
      <h2>Clubs and achievements</h2>
      <div className="flex items-center flex-wrap gap-3">
        <label>
          Year
          <select value={year} onChange={(e) => list.change({ year: Number(e.target.value) })}>
            {Array.from({ length: 12 }, (_, i) => Number(today().slice(0, 4)) + 1 - i).map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        {Object.keys(filters)
          .filter((v) => v === "Directory" || student || owner || (v === "Members" && office))
          .map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              className={view === v ? "student-link" : ""}
              onClick={() => list.change({ view: v, filter: undefined, q: "" })}
            >
              {v}
            </button>
          ))}
      </div>
      {office && view === "Directory" && (
        <details>
          <summary>Open a club</summary>
          <form className="record-form" onSubmit={(e) => save(e, "create", { year })}>
            <label>
              Name
              <input name="name" required maxLength={100} />
            </label>
            <label>
              Club code
              <input name="code" required maxLength={20} />
            </label>
            <label>
              Faculty email
              <input name="faculty" type="email" required />
            </label>
            <label>
              Membership limit
              <input type="number" required min={1} max={5000} name="capacity" />
            </label>
            <label>
              Last day to join
              <input required type="date" min={today()} name="until" />
            </label>
            <Button busy={busy}>Open membership</Button>
          </form>
        </details>
      )}
      {student &&
        list.data &&
        (mine ? (
          <>
            <p>Member · {mine.club.name}</p>
            <details>
              <summary>Submit achievement</summary>
              <form
                className="record-form"
                onSubmit={(e) => save(e, "submit", { membership: mine._id })}
              >
                <label>
                  Achievement
                  <input name="title" required minLength={3} maxLength={120} />
                </label>
                <label>
                  HTTPS evidence link
                  <input name="url" type="url" required maxLength={500} />
                </label>
                <Button busy={busy}>Send for verification</Button>
              </form>
            </details>
            <details>
              <summary>Leave club</summary>
              <form onSubmit={(e) => save(e, "withdraw", { membership: mine._id })}>
                <p>Your seat will be released immediately.</p>
                <Button busy={busy}>Confirm withdrawal</Button>
              </form>
            </details>
          </>
        ) : (
          <form className="record-form" onSubmit={(e) => save(e, "join", { year })}>
            <label>
              Rank up to three codes, separated by commas
              <input name="choices" placeholder="ART, ROBOTICS, MUSIC" required maxLength={66} />
            </label>
            <p>One membership per year. You join the first available choice immediately.</p>
            <Button busy={busy}>Join by preference</Button>
          </form>
        ))}
      {error && <p role="alert">{error}</p>}
      <Tools
        list={list}
        disabled={busy}
        filters={filters[view]}
        sorts={{ createdAt: "Created" }}
        placeholder="Club name or code"
      />
      <Records
        list={list}
        caption={view}
        disabled={busy}
        columns={
          view === "Directory"
            ? {
                Club: (r) => r.name + " · " + r.code,
                Faculty: (r) => r.owner?.name,
                Seats: (r) => r.remaining + " of " + r.capacity + " available",
                Deadline: (r) => (r.until < today() ? "Closed" : r.until),
              }
            : {
                Club: (r) => r.club.name,
                ...(!student ? { Student: (r) => r.student?.name } : {}),
                Status: (r) => r.status,
                ...(view === "Achievements"
                  ? {
                      Evidence: (r) => (
                        <a className="student-link" href={r.url} target="_blank" rel="noreferrer">
                          {r.title}
                        </a>
                      ),
                      Decision: (r) =>
                        owner && r.status === "Submitted" ? (
                          <form
                            className="grid gap-2"
                            onSubmit={(e) => save(e, "review", { achievement: r._id })}
                          >
                            <label>
                              Decision
                              <select name="status">
                                <option>Returned</option>
                                <option>Verified</option>
                              </select>
                            </label>
                            <label>
                              Reason
                              <input name="decision" minLength={4} maxLength={300} required />
                            </label>
                            <Button busy={busy}>Record decision</Button>
                          </form>
                        ) : (
                          r.decision
                        ),
                    }
                  : student
                    ? { Preferences: (r) => r.choices.map((c) => c.code).join(" → ") }
                    : {}),
              }
        }
      />
      {user.role === "faculty" && (
        <p>Membership and evidence are restricted to clubs you coordinate.</p>
      )}
    </section>
  );
}
