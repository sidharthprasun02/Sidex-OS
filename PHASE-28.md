# Phase 28 · Fee corrections and reconciliation

## Correct a receipt

Open Fees → Reversals on an invoice with payments. An accountant, admin or super admin can select a receipt, enter a partial or full amount in INR and explain the correction. One request per receipt may be pending at a time.

A different admin or super admin can filter Fees by Reversals and approve or reject the request with a review note. The server enforces this separation. It checks the remaining receipt value again before approval and rejects repeated decisions.

Approval reduces the recorded paid amount and restores the corresponding outstanding balance. Scholarships stay unchanged. The original receipt and reference are retained even after a full reversal. The invoice cannot be deleted. If a replacement payment is needed, use a new reference.

These are bookkeeping corrections only. The ERP does not transfer funds or issue bank refunds. A student's printable history includes approved adjustments and net amounts. Internal review notes and pending requests remain private to the finance team.

## Reports

Open Fees → Financial reports. Invoices are grouped by due month. Net collections show gross receipts minus corrections approved in each posting month, using IST. A correction of an older receipt can produce a negative net month. Each payment and approved correction counts as a posting.

Outstanding by age groups unpaid balances into current (including today), 1–30, 31–60, 61–90 and 91+ days overdue. Empty groups are omitted. Export the selected month, age group or complete report in CSV. API amounts are integer paise and CSV amounts are INR.

## API

- POST /api/fees/:id/reversals accepts payment, amount and reason.
- POST /api/fees/:id/reversal-review accepts reversal, approve and decision.
- GET /api/fees?filter=Reversals lists invoices with pending corrections for finance staff.
- GET /api/fees/report returns invoices, receipts, aging and asOf.

No new credentials or migration are required. Deploy the backend before the frontend. Refresh signed-in sessions to load the updated permissions.
