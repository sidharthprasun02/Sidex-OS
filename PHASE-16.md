# Sidex OS on mobile

Build the client with the production API URL and serve dist over HTTPS or localhost. The development server intentionally skips worker registration. On a new release that changes offline files, increment cacheName in client/public/sw.js.

## Device checks

1. Visit My profile. Use Install Sidex OS if offered, the Android browser install menu, or Share → Add to Home Screen in iPhone Safari.
2. In Exams choose Save offline on a personal device. Confirm the prompt. Only the course code, date, start, end and room are saved. Anyone with access to the browser can read them after sign-out.
3. Close the app, switch to airplane mode and reopen. Check the saved times in IST. Reconnect before relying on the schedule. Changes and cancellations do not sync. Clear old entries through My profile → View or clear saved exams before saving a revised schedule.
4. Verify that signing in, notices, marks and payments require a connection. The worker caches only the offline page, its script and one icon. Clearing site data removes offline access.

## Optional campus alerts

Generate one signing key in a private terminal. Store the output as PUSH_PRIVATE_KEY in the Render environment only. Set PUSH_CONTACT to a monitored address such as mailto:admin@example.org. Keep the key stable across deployments. Never expose it through VITE variables.

```sh
node -e "console.log(require('node:crypto').generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'der',type:'pkcs8'}).toString('base64'))"
```

Authenticated GET /api/push returns the public application key. POST /api/push registers a browser endpoint and DELETE /api/push removes that account's matching endpoint. The device registry is excluded from ERP archives. Re-enable alerts after recovery. Each account has one device for 90 days. Alerts persist after sign-out. Turn them off before switching accounts on a shared browser.

On a test deployment opt in under My profile and create an important campus-wide notice. Check that tapping the generic alert opens Notices. Repeat with a targeted notice and confirm no push. Turn alerts off and repeat. Delivery is best effort, with no persistent queue. Only the configured Google, Mozilla and Apple push hosts are accepted. The implementation uses [VAPID](https://www.rfc-editor.org/rfc/rfc8292) and [Web Push](https://www.rfc-editor.org/rfc/rfc8030) without a message payload.
