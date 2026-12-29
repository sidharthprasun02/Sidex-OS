import { useEffect, useState } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button } from "../../components/ui";
export default function Alerts() {
  const { announce, user } = useAuth();
  const [data, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/notifications", { signal: controller.signal })
      .then((r) => set(r.data.data))
      .catch((e) => {
        if (!controller.signal.aborted) fail(message(e));
      });
    return () => controller.abort();
  }, []);
  const [failures, review] = useState();
  async function check(payload) {
    wait(true);
    fail("");
    try {
      if (payload) {
        await api.post("/notifications/retry", payload);
        announce("Queued for another delivery attempt.");
      }
      review((await api.get("/notifications/failures")).data.data);
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  async function toggle(key) {
    wait(true);
    fail("");
    try {
      const { data: result } = await api.post(
        "/notifications",
        data.configured
          ? { enabled: data.enabled, digest: data.digest, [key]: !data[key] }
          : { enabled: false, digest: false },
      );
      set({ ...data, ...result.data });
      announce("Email preferences saved");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="flex flex-wrap gap-4 items-center my-5">
      {data &&
        (data.configured ? (
          <>
            <p>Get an email when new notices arrive.</p>
            <Button busy={busy} onClick={() => toggle("enabled")}>
              {data.enabled ? "Disable notice emails" : "Enable notice emails"}
            </Button>
            {user.role !== "parent" && (
              <div className="w-full flex flex-wrap items-center gap-4">
                <p>Get one daily email for unread reminders after 8 am IST.</p>
                <Button busy={busy} onClick={() => toggle("digest")}>
                  {data.digest ? "Disable daily reminders" : "Enable daily reminders"}
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <small>Email alerts are not configured for this campus.</small>
            {(data.enabled || data.digest) && (
              <Button busy={busy} onClick={() => toggle("enabled")}>
                Disable all emails
              </Button>
            )}
          </>
        ))}
      {user.role === "super_admin" && (
        <details className="w-full">
          <summary>Email delivery failures</summary>
          <p>
            Check provider credentials and quotas before retrying. The oldest 20 failures per type
            appear here.
          </p>
          <Button busy={busy} onClick={() => check()}>
            Refresh delivery queue
          </Button>
          {failures &&
            Object.entries(failures).map(([kind, group]) => (
              <section key={kind}>
                <h3>
                  {kind === "notice" ? "Notices" : "Daily reminders"} · {group.total}
                </h3>
                {group.items.map((r) => (
                  <p key={r._id}>
                    {new Date(r[kind + "Failed"]).toLocaleString()} · Attempts{" "}
                    {r[kind + "Attempts"]} ·{" "}
                    {r[kind + "Code"]
                      ? "Provider status " + r[kind + "Code"]
                      : "Connection or processing error"}{" "}
                    <button
                      type="button"
                      className="student-link"
                      disabled={busy || !data?.configured}
                      onClick={() =>
                        check({ subscription: r._id, kind, failedAt: r[kind + "Failed"] })
                      }
                    >
                      Retry
                    </button>
                  </p>
                ))}
              </section>
            ))}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
