import { useEffect, useState } from "react";
import { api, message } from "../api/http";
import { Button, Input, Card } from "../components/ui";
export default function PlatformSupport() {
  const [tickets, set] = useState([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    try {
      set((await api.get("/platform-support")).data.data);
    } catch (e) {
      fail(message(e));
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <Card>
      <h2>Contact Antimatra Lab</h2>
      <p>For account and subscription support. Leave out passwords and personal details.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const form = e.currentTarget;
          wait(true);
          fail("");
          try {
            await api.post("/platform-support", { subject: form.elements.subject.value });
            form.reset();
            await load();
          } catch (e) {
            fail(message(e));
          } finally {
            wait(false);
          }
        }}
      >
        <Input name="subject" label="Request summary" minLength={5} maxLength={240} required />
        <Button busy={busy}>Send request</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {tickets.map((t) => (
        <p key={t._id}>
          {t.subject} · {t.status}
        </p>
      ))}
    </Card>
  );
}
