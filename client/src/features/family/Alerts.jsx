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
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
