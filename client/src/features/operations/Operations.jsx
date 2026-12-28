import { useLocation } from "react-router-dom";
import Learning, { Attachment } from "./Learning";
import { useState } from "react";
import { Card, Button, Badge, Modal } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { roles } from "../../utils/roles";
import { Records, Tools } from "../teaching/Controls";
import { today, useList } from "../teaching/data";
import { date, money, options, opsMenu } from "./menu";
import { WorkHistory, WorkFile, Rubric } from "./Work";
import Form from "./Forms";
import Alerts from "../family/Alerts";
import { Cheques } from "./Demand";
import Demand from "./Demand";
import { Applications, Reports, DemoCheckout } from "./FinancePanel";
import { balance, receiptBalance } from "./finance";
import Reversals from "./Reversals";
import OnlinePayments from "./OnlinePayments";
import FeePlans, { LateFee } from "./FeePlans";
import "./operations.css";

function Receipts({ row }) {
  return (
    <div className="receipts">
      <h2>Sidex OS · Payment history</h2>
      <p>
        {row.student.name} · {row.student.email}
      </p>
      <p>
        {row.title} · Due {date(row.due)}
      </p>
      {row.lines?.map((l) => (
        <div key={l._id} className="flex justify-between gap-3">
          <span>{l.label}</span>
          <strong>{money(l.amount)}</strong>
        </div>
      ))}
      {row.concession > 0 && <p>Concession · −{money(row.concession)}</p>}
      {row.creditNote && <p>Credit reason · {row.creditNote}</p>}
      {row.payments.map((p) => (
        <article key={p._id}>
          <strong>{money(p.amount)}</strong>
          <p>
            Receipt {p.reference} · {date(p.date)} · {p.method || "Unspecified"}{" "}
            {p.online && "· Razorpay test"}
          </p>
          <small>{p._id}</small>
          {row.reversals
            ?.filter((x) => x.payment === p._id && x.status === "Approved")
            .map((x) => (
              <p key={x.reviewedAt}>
                {x.kind === "Refund" ? "Refund" : "Reversed"} {money(x.amount)} ·{" "}
                {date(x.reviewedAt)} {x.refundReference}
              </p>
            ))}
          {receiptBalance(row, p) !== p.amount && (
            <strong>Net receipt {money(receiptBalance(row, p))}</strong>
          )}
        </article>
      ))}
      {!row.payments.length && <p>No payments recorded.</p>}
      <p>
        Invoice {money(row.amount)} · Scholarships {money(row.aid || 0)} · Outstanding{" "}
        {money(balance(row))}
      </p>
      {!!row.payments.length && <Button onClick={() => window.print()}>Print receipts</Button>}
    </div>
  );
}
function audience(r) {
  if (r.course)
    return [
      r.course.code,
      r.course.name,
      r.course.batch,
      "S" + r.course.semester,
      r.course.section,
    ].join(" · ");
  return (
    [r.department?.name, r.role && roles[r.role][0], r.batch && "Batch " + r.batch]
      .filter(Boolean)
      .join(" · ") || "Campus"
  );
}
import Statement from "./Statement";
import Intake from "./Intake";
export default function Operations({ kind, task, onBack, refresh }) {
  const [editor, set] = useState(null);
  const { user, can } = useAuth();
  const { state } = useLocation();
  const list = useList("/" + kind, {
    ...(kind === "fees" &&
    can("review", "fees") &&
    ["Transfers", "Scholarships", "Reversals"].includes(state?.filter)
      ? { filter: state.filter }
      : {}),
    sort: "createdAt",
    order: "desc",
    ...(task ? { assignment: task._id } : {}),
  });
  const config = options[kind],
    title = opsMenu.find((m) => m[3] === kind)?.[1] || "Submissions";
  const [selected, select] = useState(null);
  const action = (label, mode, path, row) => (
    <button className="op-link" onClick={() => set({ label, mode, path, row })}>
      {label}
    </button>
  );
  const remove = (r) =>
    can("delete", kind) && action("Remove", "remove", "/" + kind + "/" + r._id, r);
  const student = user.role === "student";
  const columns = {
    audit: {
      "Date (IST)": (r) =>
        new Date(r.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      Person: (r) => (
        <>
          {r.name}
          <small>{r.actor}</small>
        </>
      ),
      Change: (r) => r.action + " · " + r.resource,
      Records: (r) => r.count,
      Target: (r) => r.target,
    },
    assignments: {
      Assignment: (r) => (
        <>
          <strong>{r.title}</strong>
          <small>{audience(r)}</small>
        </>
      ),
      Deadline: (r) => (
        <>
          {date(r.due)}
          <small>
            {r.opens > today()
              ? "Upcoming"
              : r.due < today()
                ? r.allowLate
                  ? "Late work accepted"
                  : "Closed"
                : "Open"}{" "}
            · {r.maximum} points
          </small>
        </>
      ),
      Progress: (r) =>
        student
          ? r.status + (r.recheck ? " · Re-evaluation requested" : "")
          : r.reviewed +
            " of " +
            r.submitted +
            " reviewed" +
            (r.rechecks ? " · " + r.rechecks + " re-evaluation requests" : ""),
      Actions: (r) => (
        <div className="op-actions">
          <button className="op-link" onClick={() => select(r)}>
            {student ? "View work" : "View submissions"}
          </button>
          {can("update", "assignments") &&
            action("Extend deadline", "deadline", "/assignments/" + r._id + "/deadline", r)}
          {!r.submitted && remove(r)}
        </div>
      ),
    },
    submissions: {
      Student: (r) => (
        <>
          {r.student.name}
          <small>
            {r.student.email} · {date(r.submittedAt || r.createdAt)} {r.late ? " · Late" : ""}
          </small>
        </>
      ),
      Answer: (r) => (
        <div className="op-body">
          {r.body}
          <Attachment url={r.attachment} />
          <WorkFile file={r.file} />
          {action("Submission history", "history", "", r)}
        </div>
      ),
      Review: (r) => (
        <>
          {r.revision ? (
            "Resubmission required"
          ) : r.score == null ? (
            "Pending"
          ) : (
            <>
              <Badge>
                {r.score} / {task.maximum}
              </Badge>
              <Rubric task={task} row={r} />
            </>
          )}
          <div className="op-body">{r.feedback}</div>
          {r.request && <p>Re-evaluation requested · {r.request}</p>}
        </>
      ),
      Actions: (r) => (
        <div className="op-actions">
          {student &&
            r.revision &&
            (task.due >= today() || task.allowLate) &&
            action("Resubmit", "submit", "/assignments/" + task._id + "/submit", r)}
          {student &&
            r.score != null &&
            !r.request &&
            action("Request re-evaluation", "recheck", "/submissions/" + r._id + "/recheck", r)}
          {can("update", "assignments") && !r.revision && (
            <>
              {action(
                r.request ? "Re-evaluate" : r.score == null ? "Review" : "Edit review",
                "review",
                "/submissions/" + r._id + "/review",
                r,
              )}
              {action("Request resubmission", "revision", "/submissions/" + r._id + "/review", r)}
            </>
          )}
        </div>
      ),
    },
    notices: {
      Announcement: (r) => (
        <>
          {r.important && <Badge>Important</Badge>}
          <strong>{r.title}</strong>
          {r.expires && <small>Through {r.expires} IST</small>}
          <div className="op-body">
            {r.meetingDate && <p>Parent meeting · {r.meetingDate}</p>}
            {r.body}
          </div>
        </>
      ),
      Audience: audience,
      Posted: (r) => (
        <>
          {r.author.name}
          <small>{date(r.createdAt)}</small>
        </>
      ),
      ...(can("delete", "notices")
        ? {
            Actions: (r) =>
              (["super_admin", "admin"].includes(user.role) ||
                r.author._id === (user.id || user._id)) &&
              remove(r),
          }
        : {}),
    },
    fees: {
      Invoice: (r) => (
        <>
          <strong>{r.title}</strong>
          <small>
            {r.student.name} · {r.student.email}
          </small>
        </>
      ),
      Due: (r) => (
        <>
          {date(r.due)}
          <small>{r.status}</small>
        </>
      ),
      Amount: (r) => money(r.amount),
      Balance: (r) => (
        <>
          {money(balance(r))}
          {r.aid > 0 && <small>Scholarship {money(r.aid)}</small>}
        </>
      ),
      Actions: (r) => (
        <div className="op-actions">
          <Demand invoice={r._id} />
          <Cheques row={r} reload={list.reload} />
          {action("Receipts", "receipt", null, r)}
          {list.data?.onlineCheckout &&
            ((student && balance(r) > 0) || r.onlineOrders?.length > 0) &&
            action(student ? "Online payment" : "Online reconciliation", "online", null, r)}
          {can("reverse", "fees") &&
            r.payments.some((p) => !p.online) &&
            action(
              r.reversals?.some((x) => x.status === "Pending")
                ? "Reversals · pending"
                : "Reversals",
              "reversals",
              null,
              r,
            )}
          {student &&
            list.data?.demoCheckout &&
            balance(r) > 0 &&
            action("Test checkout", "checkout", null, r)}
          {(can("review", "fees") || balance(r) > 0 || r.requests?.length > 0) &&
            action(
              (student ? "Transfers & scholarships" : "Review requests") +
                (r.requests?.some((x) => x.status === "Pending") ? " · Pending" : ""),
              "applications",
              null,
              r,
            )}
          {can("update", "fees") &&
            balance(r) > 0 &&
            action("Record payment", "payments", "/fees/" + r._id + "/payments", r)}
          {can("update", "fees") &&
            r.lateFee > 0 &&
            !r.lateAppliedAt &&
            r.status === "Overdue" &&
            action("Apply late fee", "late", null, r)}
          {!r.plan &&
            !r.onlineOrders?.length &&
            !r.payments.length &&
            !r.requests?.length &&
            remove(r)}
        </div>
      ),
    },
  };
  if (selected)
    return (
      <Operations
        key={selected._id}
        kind="submissions"
        task={selected}
        onBack={() => select(null)}
        refresh={list.reload}
      />
    );
  const create = {
    fees: "Issue invoice",
    assignments: "Post assignment",
    notices: "Publish notice",
  }[kind];
  return (
    <div className="ops">
      {kind === "fees" && ["super_admin", "accountant"].includes(user.role) && <Intake />}
      {task && (
        <button className="op-link" onClick={onBack}>
          ← Assignments
        </button>
      )}
      <div className="op-heading flex flex-wrap justify-between items-center gap-3">
        <h1>{task?.title || title}</h1>
        {kind === "fees" && can("report", "fees") && (
          <>
            <Reports />
            <Statement />
          </>
        )}
        {kind === "fees" && can("create", "fees") && <FeePlans reload={list.reload} />}
        {create && can("create", kind) && (
          <Button onClick={() => set({ label: create, mode: kind, path: "/" + kind })}>
            {create}
          </Button>
        )}
      </div>
      {kind === "assignments" && !user.disabled?.includes("lessons") && <Learning />}
      {task ? (
        <Card>
          <Badge>{audience(task)}</Badge>
          <p className="op-body">{task.body}</p>
          <Attachment url={task.attachment} />
          <WorkFile file={task.file} />
          <Rubric task={task} />
          {task.opens && <p>Opens {date(task.opens)} IST</p>}
          {task.allowLate && <p>Late submissions accepted</p>}
          {task.exemption && <p>Exempted · {task.exemption}</p>}
          {can("update", "assignments") && (
            <>
              {action(
                "Manage exemption",
                "exemption",
                "/assignments/" + task._id + "/exemption",
                task,
              )}
              {task.exemptions?.map((x) => (
                <p key={x.student?._id}>
                  {x.student?.email} · {x.reason}
                </p>
              ))}
            </>
          )}
          <p>
            Due {date(task.due)} · End of day IST · {task.maximum} points
          </p>
          {student &&
            list.data &&
            !list.data.total &&
            !task.exemption &&
            (!task.opens || task.opens <= today()) &&
            (task.due >= today() || task.allowLate) &&
            action("Submit answer", "submit", "/assignments/" + task._id + "/submit")}
        </Card>
      ) : (
        <p>{config.hint}</p>
      )}
      {kind === "notices" && <Alerts />}
      <Card>
        {!(task && student) && (
          <Tools
            list={list}
            filters={
              kind === "assignments" && student
                ? [
                    "Upcoming",
                    "Pending",
                    "Submitted",
                    "Overdue",
                    "Late submitted",
                    "Evaluated",
                    "Resubmission required",
                    "Exempted",
                  ]
                : kind === "fees" && can("reverse", "fees")
                  ? [...config.filters, "Reversals"]
                  : config.filters
            }
            sorts={{ createdAt: "Created", ...config.sorts }}
          />
        )}
        <Records
          columns={columns[kind]}
          list={list}
          caption={title}
          empty={task ? "No answers found." : "No matching records."}
        />
      </Card>
      {editor && (
        <Modal title={editor.label} onClose={() => set(null)}>
          {editor.mode === "online" ? (
            <OnlinePayments
              row={editor.row}
              done={() => {
                set(null);
                list.reload();
              }}
            />
          ) : editor.mode === "late" ? (
            <LateFee
              row={editor.row}
              done={() => {
                set(null);
                list.reload();
              }}
            />
          ) : editor.mode === "history" ? (
            <WorkHistory row={editor.row} task={task} />
          ) : editor.mode === "checkout" ? (
            <DemoCheckout
              row={editor.row}
              done={() => {
                set(null);
                list.reload();
              }}
            />
          ) : editor.mode === "applications" ? (
            <Applications
              row={editor.row}
              done={() => {
                set(null);
                list.reload();
              }}
            />
          ) : editor.mode === "reversals" ? (
            <Reversals
              row={editor.row}
              done={() => {
                set(null);
                list.reload();
              }}
            />
          ) : editor.mode === "receipt" ? (
            <Receipts row={editor.row} />
          ) : (
            <Form
              {...editor}
              task={task}
              done={() => {
                set(null);
                list.reload();
                refresh?.();
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
