import { useEffect, useState } from "react";
import { Button, Card, Modal } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";

export default function SessionSecurity() {
  const { announce } = useAuth();
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [revision, refresh] = useState(0),
    [confirm, ask] = useState(false),
    [busy, wait] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/auth/sessions", { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) set(r.data.data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(message(e));
      });
    return () => controller.abort();
  }, [revision]);
  function reload() {
    set(null);
    fail("");
    refresh((n) => n + 1);
  }
  async function revoke() {
    wait(true);
    try {
      const { data: result } = await api.post("/auth/sessions/revoke-others", {});
      announce("Other sessions signed out · " + result.data.revoked);
      reload();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
      ask(false);
    }
  }
  return (
    <Card>
      <h2>Sign-in security</h2>
      {!data && !error && <p role="status">Checking active sessions…</p>}
      {data && (
        <>
          {data.current && (
            <p>
              This session started {new Date(data.current.createdAt).toLocaleString()} and expires{" "}
              {new Date(data.current.expiresAt).toLocaleString()}.
            </p>
          )}
          <p aria-live="polite" className="my-3">
            Other active sessions · {data.others}
          </p>
          {data.others > 0 && <Button onClick={() => ask(true)}>Sign out other sessions</Button>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {(data || error) && (
        <button className="student-link p-3" disabled={busy} onClick={reload}>
          Refresh session count
        </button>
      )}
      {confirm && (
        <Modal
          title="Sign out other sessions?"
          onClose={() => {
            if (!busy) ask(false);
          }}
        >
          <p className="my-4">
            This session will stay signed in. Other sessions will need to sign in again on their
            next request.
          </p>
          <Button busy={busy} onClick={revoke}>
            Sign out other sessions
          </Button>
          <button className="p-3" disabled={busy} onClick={() => ask(false)}>
            Cancel
          </button>
        </Modal>
      )}
    </Card>
  );
}
