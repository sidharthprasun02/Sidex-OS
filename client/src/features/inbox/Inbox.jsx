import { useState } from "react";
import { Link } from "react-router-dom";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Card, Button } from "../../components/ui";
import { Tools, Records } from "../teaching/Controls";
import { useList } from "../teaching/data";
import Alerts from "../family/Alerts";

export default function Inbox() {
  const { announce, user } = useAuth();
  const list = useList("/inbox", { sort: "date", order: "desc", size: 10 });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const unread = list.data?.items.filter((r) => !r.read) || [];
  async function mark(items, read) {
    setBusy(true);
    setError("");
    try {
      await api.post("/inbox/read", { keys: items.map((r) => r._id), read });
      list.reload();
      announce(read ? "Marked as read" : "Marked as unread");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-6 min-w-0">
      <header>
        <h1>Inbox</h1>
        <p aria-live="polite">
          {list.data && list.data.unread + " unread · "}Recent notices and upcoming reminders
        </p>
      </header>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link className="underline" to="/notices">
            All notices
          </Link>
          <Button disabled={!unread.length || busy} onClick={() => mark(unread, true)}>
            Mark page as read
          </Button>
        </div>
        <Tools
          list={list}
          disabled={busy}
          placeholder="Search inbox"
          sorts={{ date: "Date", title: "Title", kind: "Category" }}
          filters={[
            "Unread",
            "Read",
            "Important",
            "Notice",
            ...(["student", "faculty", "hod"].includes(user.role)
              ? ["Transfer", "Timetable", "Attendance"]
              : []),
            ...(user.role === "student" ? ["Assignment", "Exam", "Campus", "Fees"] : []),
            ...(user.role === "faculty" ? ["Exam"] : []),
            ...(user.role === "parent" ? [] : ["Event"]),
            ...(user.role === "student" ? ["Interview", "Offer"] : []),
          ]}
        />
        {error && <p role="alert">{error}</p>}
        <Records
          list={list}
          caption="Personal inbox"
          disabled={busy}
          empty="No messages match this view."
          columns={{
            Message: (r) => (
              <div className="whitespace-normal break-words max-w-md">
                <Link to={r.path} className={r.read ? "underline" : "underline font-semibold"}>
                  {r.title}
                </Link>
                {r.kind === "Notice" ? (
                  <details>
                    <summary className="cursor-pointer">Read notice</summary>
                    <p className="whitespace-pre-wrap">{r.detail}</p>
                  </details>
                ) : (
                  <p>{r.detail}</p>
                )}
              </div>
            ),
            Category: (r) => r.kind + (r.important ? " · Important" : ""),
            Date: (r) => r.date,
            Status: (r) => (
              <button
                className="underline"
                disabled={busy}
                aria-label={(r.read ? "Mark unread · " : "Mark read · ") + r.title}
                onClick={() => mark([r], !r.read)}
              >
                {r.read ? "Mark unread" : "Mark read"}
              </button>
            ),
          }}
        />
      </Card>
      <Card>
        <h2>Email preferences</h2>
        <Alerts />
      </Card>
    </div>
  );
}
