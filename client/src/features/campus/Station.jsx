import { useState, useEffect } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Card, Button } from "../../components/ui";
import { useList, today } from "../teaching/data";
import { Records, Tools } from "../teaching/Controls";
const clock = (t) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const fields = (form) => Object.fromEntries(new FormData(form));
export default function Station({ beds, refresh }) {
  const [settings, set] = useState(null);
  const title = beds ? "Bed reservations" : "Library gate";
  return (
    <details className="my-4">
      <summary>{title}</summary>
      <Card>
        <form
          className="flex flex-wrap gap-3 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            set(fields(e.currentTarget));
          }}
        >
          {beds ? (
            <>
              <label>
                Room code
                <input required name="room" maxLength={32} />
              </label>
              <label>
                Arrival
                <input required type="date" name="start" min={today()} defaultValue={today()} />
              </label>
              <label>
                Checkout
                <input required type="date" name="end" min={today()} />
              </label>
            </>
          ) : (
            <>
              <label>
                Branch code
                <input required name="branch" maxLength={32} />
              </label>
              <label>
                Station
                <input required name="station" maxLength={32} />
              </label>
              <label>
                Visit date
                <input name="date" type="date" required defaultValue={today()} />
              </label>
            </>
          )}
          <Button>Open {title}</Button>
        </form>
        {settings && (
          <Board key={JSON.stringify(settings)} beds={beds} config={settings} refresh={refresh} />
        )}
      </Card>
    </details>
  );
}
function Board({ beds, config, refresh }) {
  const { station, ...query } = config;
  const url = beds ? "/campus/beds" : "/campus/visits";
  const list = useList(url, {
    ...query,
    sort: beds ? "unit" : "createdAt",
    order: beds ? "asc" : "desc",
  });
  const { announce } = useAuth();
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  const { data, reload } = list;
  const [tick, time] = useState(0);
  useEffect(() => {
    const t = setInterval(() => time(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  async function save(body, suffix = "", form) {
    if (busy) return;
    set(true);
    fail("");
    try {
      const { data } = await api.post(url + suffix, body);
      announce(
        data.data.name
          ? body.mode + " · " + data.data.name + " · " + data.data.erp
          : "Record updated",
      );
      form?.reset();
      reload();
      refresh();
    } catch (e) {
      fail(message(e));
    } finally {
      set(false);
    }
  }
  return (
    <div className="grid gap-4 my-4">
      {beds ? (
        <>
          <p>
            {query.room} · {query.start} to {query.end} · Checkout date excluded. Holds last 15
            minutes. Check in from the arrival date.
          </p>
          {data && (
            <p role="status">
              {data.available} of {data.capacity} available · {clock(data.stamp)} IST{" "}
              {tick - Date.parse(data.stamp) > 60000 ? "· Refresh before booking" : ""}
            </p>
          )}
          <form
            className="flex flex-wrap gap-3 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              if (!f.email) delete f.email;
              save({ ...query, ...f, unit: Number(f.unit) }, "", e.currentTarget);
            }}
          >
            <label>
              Bed
              <input required type="number" name="unit" min={1} max={data?.capacity} />
            </label>
            <label>
              Action
              <select name="mode">
                <option>Hold</option>
                <option>Maintenance</option>
              </select>
            </label>
            <label>
              Student email for hold
              <input name="email" type="email" />
            </label>
            <Button busy={busy}>Reserve or block</Button>
          </form>
        </>
      ) : (
        <>
          <p>
            {query.branch} · {station} · {query.date} · Scan a fresh Library code for each visit
            action. No class attendance is recorded.
          </p>
          {data && (
            <p>
              {data.inside} inside now · {data.unique} unique visitors · {data.visits - data.unique}{" "}
              repeat visits on selected date
            </p>
          )}
          {query.date === today() && (
            <form
              className="flex flex-wrap gap-3 items-end"
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                save({ branch: query.branch, station, ...fields(f) });
                f.elements.token.value = "";
              }}
            >
              <label>
                Mode
                <select name="mode">
                  <option>Entry</option>
                  <option>Exit</option>
                </select>
              </label>
              <label>
                Library code
                <input required name="token" autoComplete="off" maxLength={32} />
              </label>
              <Button busy={busy}>Record scan</Button>
            </form>
          )}
        </>
      )}
      <button className="student-link" disabled={busy} onClick={reload}>
        Refresh
      </button>
      {error && <p role="alert">{error}</p>}
      <Tools
        list={list}
        disabled={busy}
        placeholder={beds ? "Bed number" : "Exact ERP number"}
        filters={
          beds ? ["Available", "Occupied", "Hold", "Reserved", "Maintenance"] : ["Inside", "Exited"]
        }
        sorts={beds ? { unit: "Bed" } : { createdAt: "Arrival" }}
      />
      <Records
        list={list}
        disabled={busy}
        caption={beds ? "Bed availability" : "Library visits"}
        columns={
          beds
            ? {
                Bed: (r) => r.unit,
                Status: (r) => r.status,
                Bookings: (r) =>
                  r.bookings.map((b) => (
                    <div key={b._id}>
                      {b.student?.name} · {b.status} · {b.start} – {b.end}{" "}
                      {b.status === "Hold" && " · Expires " + clock(b.expires)}
                      <div className="flex gap-3">
                        {[
                          "Cancel",
                          ...(b.status === "Hold"
                            ? ["Confirm"]
                            : b.status === "Reserved" && b.start <= today()
                              ? ["Check in"]
                              : []),
                        ].map((action) => (
                          <button
                            className="student-link"
                            disabled={busy}
                            key={action}
                            onClick={() => save({ booking: b._id, action }, "/change")}
                          >
                            {action}
                          </button>
                        ))}
                      </div>
                    </div>
                  )),
              }
            : {
                Student: (r) => (
                  <>
                    {r.student?.name}
                    <p>{r.erp}</p>
                  </>
                ),
                Entry: (r) => clock(r.createdAt),
                Exit: (r) => (r.open ? "Inside" : clock(r.exit)),
                Minutes: (r) =>
                  Math.floor(
                    (Date.parse(r.exit || new Date().toISOString()) - Date.parse(r.createdAt)) /
                      60000,
                  ),
                Correction: (r) =>
                  r.open ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        save({ visit: r._id, station, ...fields(e.currentTarget) }, "/correct");
                      }}
                    >
                      <input
                        required
                        name="reason"
                        aria-label="Reason for missed exit"
                        minLength={8}
                        maxLength={240}
                      />
                      <Button busy={busy}>Close missed exit</Button>
                    </form>
                  ) : (
                    r.correction
                  ),
              }
        }
      />
    </div>
  );
}
