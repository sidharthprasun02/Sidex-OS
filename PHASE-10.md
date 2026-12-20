# Phase 10 · Student finance

The Fees page uses integer paise for all API amounts and displays INR. No bank, card processor or payment gateway is connected. The portal never asks for bank credentials, PINs or card details.

## Local demonstration

Start the temporary server with npm run demo and the client with npm run dev as described in README.md. Use the student account printed by the demo server and open Fees. The sample semester invoice has ₹7,500 outstanding.

- Choose **Test checkout** to simulate a partial or full payment. A declined test leaves the balance intact. A successful test creates a DEMO receipt in the disposable database. The normal server does not enable this endpoint.
- Choose **Transfers & scholarships** to report an external transfer with its reference or apply for a scholarship with a scheme name. Each type allows one pending application per invoice. Submitted requests do not change balances.
- As an accountant, admin or super admin, filter Fees by Transfers or Scholarships and open **Review requests**. Verify each transfer independently against the institution's bank records. Approve or reject it with a student-visible note. Approving a scholarship reduces the balance without creating a payment. An application cannot be approved twice.
- A pending request can become larger than the remaining balance after another payment or scholarship. Reject the outdated request and invite a new submission. An invoice with any request history is retained. Fifty applications per invoice are supported.
- Open **Financial reports** as finance staff. Invoice totals reflect current balances grouped by due month. Collections use payment posting month in IST. Choose a month or all months to download a CSV. Overdue means a positive unpaid balance after the due date.

## API

| Method | Path | Access |
|---|---|---|
| POST | /api/fees/:id/request | Student who owns the invoice |
| POST | /api/fees/:id/review | Accountant, admin or super admin |
| GET | /api/fees/report | Accountant, admin or super admin |
| POST | /api/fees/:id/demo-checkout | Student in the disposable demo only |

The existing invoice and payment endpoints continue to work. Older invoices are treated as having zero scholarship aid. No new environment variables or dependencies are needed. Release server and client together before approving aid. Earlier versions ignore scholarship credits when calculating balances.

Run npm test in server, then node --test tests/*.test.js and npm run build in client. Before production rollout, verify each application type with a test cohort and reconcile the CSV against known receipts.
