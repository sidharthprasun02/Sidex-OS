import { useState } from "react";
import { Button, Input } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { useList, today } from "../teaching/data";
import Printed from "./Printed";
import { Code } from "./Code";

export function StudentCode({ compact = false }) {
  const { user } = useAuth();
  const [purpose, choose] = useState("ID"),
    [event, pick] = useState(""),
    [ticket, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const list = useList(purpose === "Event" ? "/institution" : null, {
    view: "events",
    filter: "Scheduled",
    order: "desc",
    sort: "date",
    size: 10,
  });
  async function generate(e) {
    e.preventDefault();
    set(null);
    fail("");
    wait(true);
    try {
      set((await api.post("/desk/card", { purpose, event: event || undefined })).data.data);
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="my-4">
      {!compact && <Printed />}
      <form onSubmit={generate} className="flex flex-wrap gap-3 items-end">
        <label className="field">
          Show ID for
          <select
            disabled={busy}
            value={purpose}
            onChange={(e) => {
              choose(e.target.value);
              pick("");
              set(null);
              fail("");
            }}
          >
            <option value="ID">Enrollment verification</option>
            {!user.disabled?.includes("campus") && (
              <option value="Library">Library identification</option>
            )}
            <option value="Entry">Campus entry</option>
            <option value="Event">Event registration</option>
          </select>
        </label>
        {purpose === "Event" && (
          <div className="min-w-0 w-full space-y-2">
            <label className="field">
              Scheduled event
              <select
                required
                disabled={busy}
                value={event}
                onChange={(e) => {
                  pick(e.target.value);
                  set(null);
                }}
              >
                <option value="">Select an event</option>
                {list.data?.items.map((r) => (
                  <option
                    key={r._id}
                    value={r._id}
                    disabled={r.joined || r.started || r.count >= r.capacity}
                  >
                    {r.name} · {r.date} · {r.start}{" "}
                    {r.joined
                      ? "(registered)"
                      : r.started || r.count >= r.capacity
                        ? "(closed)"
                        : ""}
                  </option>
                ))}
              </select>
            </label>
            {list.error ? (
              <button type="button" onClick={list.reload}>
                Retry loading events
              </button>
            ) : !list.data ? (
              <p>Loading events…</p>
            ) : (
              list.data.total > 10 && (
                <div className="flex gap-4">
                  {[-1, 1].map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={
                        busy ||
                        (d < 0 ? list.data.page === 1 : list.data.page * 10 >= list.data.total)
                      }
                      onClick={() => {
                        pick("");
                        set(null);
                        list.change({ page: list.data.page + d });
                      }}
                    >
                      {d < 0 ? "Previous" : "Next"} events
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        )}
        <Button busy={busy}>{ticket ? "Refresh code" : "Show my ID"}</Button>
      </form>
      <small>
        {purpose === "ID" ? "Show only to authorized staff." : "Show only to the college office. "}
        {purpose === "Event"
          ? "Confirming the scan registers you for the selected event."
          : purpose === "Entry"
            ? "Confirming the scan records your entry."
            : ""}{" "}
        Codes expire in two minutes.
      </small>
      {ticket && (
        <>
          <Code
            ticket={
              compact
                ? { expires: ticket.expires, token: ticket.token, label: "Live verification" }
                : ticket
            }
          />
          <button type="button" className="student-link" onClick={() => set(null)}>
            Hide code
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

async function portrait(file) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 4000000) throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const side = Math.min(bitmap.width, bitmap.height);
    for (const size of [144, 120, 96]) {
      canvas.width = canvas.height = size;
      canvas
        .getContext("2d")
        .drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          size,
          size,
        );
      const data = canvas.toDataURL("image/png");
      if (data.length < 93000) return data;
    }
    throw new Error();
  } finally {
    bitmap.close();
  }
}
export function IdentityOffice() {
  const { announce } = useAuth();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [photo, set] = useState(undefined);
  async function select(e) {
    const file = e.target.files[0];
    set(undefined);
    fail("");
    if (!file) return;
    wait(true);
    try {
      set(await portrait(file));
    } catch {
      fail("Choose a valid PNG or JPEG up to 4 MB.");
      e.target.value = "";
    } finally {
      wait(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const revoked = data.status === "revoke";
    delete data.status;
    if (
      !window.confirm(
        (revoked ? "Revoke" : "Update") +
          " the ID for " +
          data.roll +
          " (" +
          data.email +
          ")? Existing codes will stop working.",
      )
    )
      return;
    wait(true);
    fail("");
    try {
      await api.patch("/desk/identity", { ...data, photo, revoked });
      form.reset();
      set(undefined);
      announce(revoked ? "ID revoked" : "Student ID updated");
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <details className="my-5">
      <summary className="cursor-pointer font-medium">Issue or revoke a student ID</summary>
      <Printed verify />
      <form onSubmit={save}>
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 w-full min-w-0">
          <Input label="Student email" name="email" type="email" required />
          <Input label="Enrollment number (roll number)" name="roll" required maxLength={20} />
          <Input label="Valid from" name="start" type="date" required defaultValue={today()} />
          <Input label="Valid through" name="end" type="date" required />
          <label className="field">
            Official portrait · optional
            <input type="file" accept="image/png,image/jpeg" onChange={select} />
          </label>
          <div>
            {photo && <img src={photo} width="96" alt="Cropped portrait preview" />}
            <button
              className="student-link"
              type="button"
              onClick={(e) => {
                set("");
                e.currentTarget.form.querySelector("input[type=file]").value = "";
              }}
            >
              Remove portrait
            </button>
            <small>
              {photo === ""
                ? " Portrait will be removed."
                : photo
                  ? " New portrait selected."
                  : " Existing portrait retained."}
            </small>
          </div>
          <label className="field">
            Action
            <select name="status">
              <option value="issue">Issue or renew</option>
              <option value="revoke">Revoke</option>
            </select>
          </label>
          <Button busy={busy}>Save ID decision</Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
