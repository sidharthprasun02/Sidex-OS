import { useEffect, useState } from "react";
import { Card, Button } from "../components/ui";
import { api } from "../api/http";
import { installPrompt, install } from "../mobile";
export default function Mobile() {
  const [prompt, refresh] = useState(Boolean(installPrompt));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    const update = () => refresh(Boolean(installPrompt));
    window.addEventListener("installready", update);
    return () => window.removeEventListener("installready", update);
  }, []);
  async function change(enable) {
    setBusy(true);
    setStatus("");
    try {
      const permission = enable ? await Notification.requestPermission() : null;
      if (enable && permission !== "granted") {
        setStatus("Notification permission is required.");
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active) {
        setStatus("Reopen the installed app and try again.");
        return;
      }
      const manager = reg.pushManager;
      let sub = await manager.getSubscription();
      if (enable) {
        const { data } = await api.get("/push");
        if (!data.data.publicKey) {
          setStatus("Campus alerts have not been configured yet.");
          return;
        }
        if (!sub)
          sub = await manager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: data.data.publicKey,
          });
        await api.post("/push", { endpoint: sub.endpoint });
        setStatus("Important campus alerts enabled for 90 days on this device.");
      } else {
        if (sub) {
          await api.delete("/push", { data: { endpoint: sub.endpoint } });
          await sub.unsubscribe();
        }
        setStatus("Alerts disabled on this device.");
      }
    } catch {
      setStatus("Could not update alerts. Check your connection and browser support.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <h2>Sidex OS on your device</h2>
      {prompt ? (
        <Button onClick={install}>Install Sidex OS</Button>
      ) : (
        <p>
          {window.matchMedia("(display-mode: standalone)").matches
            ? "Running as an installed app."
            : "On iPhone, choose Share → Add to Home Screen. On Android, open the browser menu and choose Install app or Add to Home screen."}
        </p>
      )}
      <p>
        <a href="/offline.html">View or clear saved exams</a>
      </p>
      <p>Anyone using this browser can see saved times and rooms, even after sign-out.</p>
      <h3>Important campus notices</h3>
      {"PushManager" in window && "Notification" in window ? (
        <>
          <p>Alerts stay on after sign-out. Enabling them here replaces your previous device.</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Button disabled={busy} onClick={() => change(true)}>
              Enable alerts
            </Button>
            <button disabled={busy} onClick={() => change(false)}>
              Turn off alerts
            </button>
          </div>
        </>
      ) : (
        <p>Open the installed app in a browser that supports push alerts.</p>
      )}
      <p role="status">{busy ? "Updating alerts…" : status}</p>
    </Card>
  );
}
