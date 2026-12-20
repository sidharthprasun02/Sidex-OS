# Phase 21 · Navigation and mobile layouts

This client update builds on release e2f1a9c. It requires no new packages, server settings or migrations.

## Find a page

Use the search button or Ctrl+K on Windows and Command+K on macOS. Type a page name or a task such as hostel, payslip or admission. Use the arrow keys and Enter to open the selected module. Escape closes the dialog. Search uses permitted navigation entries only and does not query personal records. The underlying API continues to enforce permissions.

Desktop navigation groups pages by task. The mobile bar shows shortcuts for the current role. Menu opens the full list. The dashboard provides links to the newer modules. Tabs and shortcuts can scroll horizontally where space is limited.

The sign-in card includes a password visibility control and separate admissions and document verification links. Admissions requires at least one real program. If none are listed, an administrator must create the correct department and program through the directory. The tracking form remains available.

## Verification

Run npm run lint, node --test tests/*.test.js and npm run build in client. Set VITE_API_URL for the production build.

Local browser checks used a disposable super admin account at 320, 375 and 1366 CSS pixels. They covered sign-in, the dashboard, institution overview, sidebar collapse, keyboard search, People records and the mobile menu. Check remaining roles on physical devices before broad rollout. Print layouts, device keyboards and assistive technology have not been tested on hardware.
