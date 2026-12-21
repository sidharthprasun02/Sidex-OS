# Sidex OS 2.0 · Institution settings

One operating system for your entire campus. Built by Antimatra Lab.

## Configure an institution

Sign in as Super Admin and open System settings. The Profile tab shares the institution name, code and revision with the Phase 32 checklist. Changing the name or code requires another setup review. Only enter public information. The login screen shows the institution identity and lists office contact details under Help and support.

Logo and favicon accept PNG files up to 70,000 bytes and 1024 pixels per side. They are stored with the profile in MongoDB. No persistent web server disk or third-party image host is needed. The larger 210 KB JSON limit applies only to the institution profile PATCH. Other requests retain the 12 KB limit. Login remains usable with the existing local brand fallback if the profile is unavailable.

The time zone drives dashboard dates and activity timestamps. The currency preference is stored and previewed in regional settings. Existing invoices, receipts, payments and reports remain in INR. Academic dates, timetables and check-in windows retain their original India time convention. No conversion or rescheduling occurs.

## Publish academic rules

Open Academic rules. The links to Administration and Programs manage actual sessions and program lengths. New program and timetable forms use the semester and duration defaults. Working days and holidays affect class schedules, check-in, attendance entry and exam scheduling. Existing saved timetable rows and historical lectures remain stored. Existing examination types are retained on edits.

Grade thresholds and points descend to 0,F,0. The lowest passing band determines the pass mark. The internal and external limits sum to 100. Publishing writes a new version and leaves existing versions intact. The screen lists up to 20 recent versions. To restore an earlier policy for future courses, publish its values as another version.

- The first mark record, including a partial record, establishes the course scale. Both faculty registers and exam workflows reuse it. Unversioned records use version 0 with the original 30/70 limits and credit weighting. Each new mark stores its scale. For GPA, equal-weight courses contribute one unit and credit-weighted courses contribute their credits. Earned credit totals still use course credits.
- Attendance warnings and promotion checks use the current policy. The optional backlog ceiling counts released failures in the same program through the current semester. Requiring results checks every current course for every student before promotion. A policy change between preview and confirmation requires a new preview.
- Editing the profile or publishing rules checks the submitted revision or version, uses the existing transaction lock and records an audit entry. The API rejects stale writes.

## API and authentication

GET /api/public/branding exposes public profile fields only. GET /api/academic-options supplies signed-in forms with calendar and program defaults. GET and PATCH /api/settings/institution and POST /api/settings/rules require Super Admin permissions.

The optional Google Workspace and Microsoft Entra registration fields in server/.env.example provide a configuration checklist. Only presence flags reach the settings UI. No OAuth redirects, callback handlers, account linking or provider login buttons are active. Provider authentication requires a separate implementation and provider-backed testing. Password login, forced changes and recovery retain the existing API.

## Verification and release

Both linters passed, along with 74 server tests and 32 client tests. The production build passed with Vite's large-chunk warning. Local Chrome checks used API fixtures for seven roles, nine dashboard widths, mobile preferences, profile changes, policy submission, provider status, branded login, password visibility and recovery navigation. Integration tests used disposable MongoDB instances and checked access, invalid profile data, revisions, holiday restrictions and grade preservation. No live accounts or production services were used.

Baseline 46b8dc1. No data backfill or mandatory new environment variables. The new rule collection and optional profile, mark and exam fields are additive. Deploy the API before the client only after release authorization. Once custom grades exist, keep a scale-aware API and client during rollback. Earlier releases assume fixed limits and can misrepresent custom marks. Preserve rule versions and mark snapshots in backups.