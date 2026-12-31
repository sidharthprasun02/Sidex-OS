import { useState, useRef } from "react";
import axios from "axios";
import { api, message } from "../api/http";
import { Card, Button, Input } from "../components/ui";
import "./platform.css";

const transport = axios.create({ baseURL: api.defaults.baseURL + "/platform", timeout: 90000 });
const plans = {
  Starter: [500, 50, 250],
  Professional: [2500, 250, 2000],
  Enterprise: [10000, 1000, 10000],
  Custom: [500, 50, 250],
};
const modules = ["careers", "campus", "support", "lessons"];
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const limits = ["studentLimit", "facultyLimit", "storageMB"];
const fields = (e) => Object.fromEntries(new FormData(e.currentTarget));
function Contract({ org, run, busy, base }) {
  const [values, set] = useState(
    org
      ? Object.fromEntries(
          ["plan", "status", ...limits, "disabled", "start", "expiry", "trial", "grace"].map(
            (k) => [k, org[k]],
          ),
        )
      : {
          plan: "Starter",
          studentLimit: 500,
          facultyLimit: 50,
          storageMB: 250,
          status: "active",
          disabled: [],
          start: day(0),
          expiry: day(365),
          trial: null,
          grace: 7,
        },
  );
  const update = (key, value) => set({ ...values, [key]: value });
  return (
    <Card>
      <h2>{org ? "Subscription" : "Register institution"}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = fields(e);
          run(
            org ? "/" + org._id : "/institutions",
            org
              ? { revision: org.revision, contract: values }
              : { name: f.name, slug: f.slug, contract: values },
            org ? "patch" : "post",
          );
        }}
      >
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
          {!org && (
            <>
              <Input label="Institution name" name="name" required minLength={2} maxLength={100} />
              <Input
                label={"Subdomain under " + base}
                name="slug"
                required
                placeholder="college-a"
                minLength={3}
                maxLength={40}
              />
            </>
          )}
          <label className="field">
            Plan
            <select
              aria-label="Plan"
              value={values.plan}
              onChange={(e) => {
                const plan = e.target.value;
                set({
                  ...values,
                  plan,
                  ...(plan === "Custom"
                    ? {}
                    : Object.fromEntries(limits.map((k, i) => [k, plans[plan][i]]))),
                });
              }}
            >
              {Object.keys(plans).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Access
            <select value={values.status} onChange={(e) => update("status", e.target.value)}>
              {["active", "read-only", "suspended"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          {Object.entries({
            studentLimit: "Student licences",
            facultyLimit: "Faculty licences",
            storageMB: "Storage (MiB)",
            grace: "Grace days",
            start: "Start",
            expiry: "Renew by",
            trial: "Trial through (optional)",
          }).map(([k, label]) => {
            const numeric = limits.includes(k) || k === "grace";
            return (
              <Input
                key={k}
                label={label}
                type={numeric ? "number" : "date"}
                required={k !== "trial"}
                min={numeric ? (k === "storageMB" ? 1 : 0) : undefined}
                value={values[k] ?? ""}
                onChange={(e) =>
                  update(
                    k,
                    e.target.value ? (numeric ? Number(e.target.value) : e.target.value) : null,
                  )
                }
              />
            );
          })}
          <div className="sm:col-span-2">
            <h3>Enabled modules</h3>
            <div className="flex flex-wrap gap-3">
              {modules.map((m) => (
                <label key={m}>
                  <input
                    type="checkbox"
                    checked={!values.disabled.includes(m)}
                    onChange={(e) =>
                      update(
                        "disabled",
                        e.target.checked
                          ? values.disabled.filter((k) => k !== m)
                          : [...values.disabled, m],
                      )
                    }
                  />{" "}
                  {m}
                </label>
              ))}
            </div>
          </div>
          <Button busy={busy}>{org ? "Save subscription" : "Register institution"}</Button>
        </fieldset>
      </form>
    </Card>
  );
}
export default function Platform() {
  const [data, set] = useState(null),
    [selected, select] = useState(""),
    [usage, show] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [note, say] = useState(""),
    [tab, choose] = useState("Institutions");
  const token = useRef(""),
    lock = useRef(false);
  function logout() {
    token.current = "";
    set(null);
    select("");
    show(null);
    say("");
    choose("Institutions");
  }
  async function run(path = "", body, method = body ? "post" : "get") {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    say("");
    const send = async (url, method, data) =>
      (
        await transport.request({
          url,
          method,
          data,
          headers: token.current ? { Authorization: "Bearer " + token.current } : {},
        })
      ).data.data;
    try {
      if (path === "/login") token.current = (await send(path, "post", body)).token;
      else if (path.endsWith("/usage")) {
        show(await send(path, "get"));
        return;
      } else if (path) {
        const result = await send(path, method, body);
        if (result.id) select(result.id);
        say("Saved successfully.");
      }
      set(await send("/", "get"));
    } catch (e) {
      if (e.response?.status === 401) logout();
      fail(message(e));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const org = data?.items.find((t) => t._id === selected),
    name = (id) => data.items.find((t) => t._id === id)?.name || "Platform";
  const link = org ? "/" + org._id : "";
  const due = data?.items.filter((t) => t.renewalDays <= 30);
  return (
    <main className="platform34">
      <header>
        <div>
          <small>ANTIMATRA LAB / SIDEX OS</small>
          <h1>Platform administration</h1>
        </div>
        {data && (
          <button disabled={busy} onClick={logout}>
            Sign out
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {!data ? (
        <Card className="platform-login">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              run("/login", fields(e));
            }}
          >
            <Input
              name="email"
              label="Platform email"
              autoComplete="username"
              type="email"
              required
            />
            <Input
              name="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              required
            />
            <Button busy={busy}>Sign in</Button>
          </form>
        </Card>
      ) : (
        <>
          <p>
            {data.items.length} institutions · {due.length} renewals due within 30 days or overdue ·
            API connected · Database {data.database ? "connected" : "unavailable"}
          </p>
          <nav>
            {["Institutions", "Renewals", "Billing", "Support", "Audit"].map((t) => (
              <button key={t} disabled={busy} aria-pressed={tab === t} onClick={() => choose(t)}>
                {t}
              </button>
            ))}
            <button disabled={busy} onClick={() => run()}>
              Refresh
            </button>
          </nav>
          {tab === "Institutions" ? (
            <div className="platform-grid">
              <div>
                <Card>
                  <h2>Institutions</h2>
                  <button
                    disabled={busy}
                    onClick={() => {
                      select("");
                      show(null);
                    }}
                  >
                    + New institution
                  </button>
                  {data.items.map((t) => (
                    <button
                      disabled={busy}
                      className="org34"
                      aria-pressed={selected === t._id}
                      key={t._id}
                      onClick={() => {
                        select(t._id);
                        show(null);
                        say("");
                      }}
                    >
                      <strong>{t.name}</strong>
                      <br />
                      {t.plan} · {t.state}
                    </button>
                  ))}
                </Card>
              </div>
              <section>
                {org && (
                  <Card>
                    <h2>{org.name}</h2>
                    <p>
                      {org.domain} · {org.state}
                    </p>
                    <small>Institution ID · {org._id}</small>
                    <p>
                      <button disabled={busy} onClick={() => run(link + "/usage")}>
                        Check usage
                      </button>
                    </p>
                    {usage && (
                      <p>
                        {usage.accounts} accounts · {usage.students}/{org.studentLimit} students ·{" "}
                        {usage.faculty}/{org.facultyLimit} faculty ·{" "}
                        {(usage.bytes / 1048576).toFixed(2)}/{org.storageMB} MiB
                        {usage.indexBytes != null && (
                          <>
                            {" "}
                            · {(usage.indexBytes / 1048576).toFixed(2)} MiB in indexes ·{" "}
                            {usage.collections} collections
                          </>
                        )}
                        {usage.storageWarning && (
                          <strong role="status"> Storage is at least 80% full.</strong>
                        )}
                      </p>
                    )}
                  </Card>
                )}
                <Contract
                  key={org ? org._id + org.revision : "new"}
                  org={org}
                  run={run}
                  busy={busy}
                  base={data.base}
                />
                {org && (
                  <>
                    <Card>
                      <h2>Custom domain</h2>
                      <p>{org.verified || "No verified custom domain"}</p>
                      <form
                        key={org._id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(link + "/domain", fields(e));
                        }}
                      >
                        <Input
                          label="Customer hostname"
                          name="domain"
                          placeholder="erp.example.edu"
                          required
                        />
                        <Button busy={busy}>Request verification</Button>
                      </form>
                      {org.challenge && (
                        <>
                          <p>Publish this TXT record at _sidex.{org.challenge.domain}</p>
                          <code>{org.challenge.token}</code>
                          <p>
                            <button disabled={busy} onClick={() => run(link + "/verify", {})}>
                              Verify DNS
                            </button>
                          </p>
                        </>
                      )}
                      {(org.challenge || org.verified) && (
                        <button disabled={busy} onClick={() => run(link + "/domain", {}, "delete")}>
                          Remove custom domain
                        </button>
                      )}
                    </Card>
                    <Card>
                      <h2>Billing entry</h2>
                      <p>Records only. No payment is initiated.</p>
                      <form
                        key={org._id}
                        className="grid gap-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = fields(e);
                          run(link + "/billing", { ...f, amount: Number(f.amount) });
                        }}
                      >
                        <Input required label="Reference" name="reference" />
                        <Input
                          required
                          label="Amount in minor units"
                          type="number"
                          name="amount"
                          min="1"
                        />
                        <Input label="Currency code" name="currency" defaultValue="INR" required />
                        <label className="field">
                          Entry type
                          <select name="kind">
                            <option>Invoice</option>
                            <option>Payment</option>
                            <option>Credit</option>
                          </select>
                        </label>
                        <Button busy={busy}>Record entry</Button>
                      </form>
                    </Card>
                  </>
                )}
              </section>
            </div>
          ) : (
            <Card>
              <h2>{tab}</h2>
              {tab === "Renewals" &&
                due.map((t) => (
                  <p key={t._id}>
                    {t.name} · {t.expiry} · {t.state}
                  </p>
                ))}
              {tab === "Billing" &&
                data.billing.map((r) => (
                  <p key={r._id}>
                    {name(r.institution)} · {r.kind} · {r.reference} · {r.amount} {r.currency} minor
                    units · {r.createdAt.slice(0, 10)}
                  </p>
                ))}
              {tab === "Support" &&
                data.tickets.map((r) => (
                  <label className="field" key={r._id}>
                    {name(r.institution)} · {r.subject}
                    <select
                      disabled={busy}
                      value={r.status}
                      onChange={(e) =>
                        run("/" + r.institution + "/ticket", {
                          ticket: r._id,
                          status: e.target.value,
                        })
                      }
                    >
                      {["Open", "In progress", "Resolved"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                ))}
              {tab === "Audit" &&
                data.events.map((r) => (
                  <p key={r._id}>
                    {new Date(r.createdAt).toLocaleString()} · {r.actor} · {name(r.institution)} ·{" "}
                    {r.action}
                  </p>
                ))}
              {!{ Renewals: due, Billing: data.billing, Support: data.tickets, Audit: data.events }[
                tab
              ].length && <p>Nothing to review.</p>}
            </Card>
          )}
        </>
      )}
    </main>
  );
}
