# Sané Beauty

A responsive salon management Progressive Web App for a solo salon owner, built with React, Vite, Material UI, IndexedDB, and Supabase.

## Run locally

Requires Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Open the address shown in the terminal. New accounts start with an editable default service menu and no clients, appointments, inventory, or financial transactions. Use a **Cloud account** to sync across devices. **On this device** stores data only in the current browser.

```bash
npm run build
npm run preview
npm test
```

## Enable cloud synchronization

1. Create a project at [Supabase](https://supabase.com).
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it. The script can be run again safely. It creates the database, enables access controls, and removes sample data left by earlier versions while preserving real records.
3. In the app, choose **Connect cloud database** on the sign-in screen. Enter the project URL and the publishable or anon key.
4. Create a **Cloud account**, then sign in with the same account on your other devices.

To configure the connection for a deployed build, copy `.env.example` to `.env` and fill in:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
```

Never put a Supabase secret or service role key in the frontend.

Supabase may require email confirmation for new accounts. Configure this under **Authentication**. Set the Site URL to your deployed app address so confirmation and password recovery links return to the app.

## Invoices

Create invoices from completed visits, appointments or the service menu, record full or partial payments, and share them as PDFs. Set your tax rate, due date, logo and payment notes under Settings.

**Updating an existing cloud account:** run the latest `supabase/schema.sql` in the Supabase SQL Editor before deploying this version. Until then, invoices stay on the device that created them; everything else keeps syncing.

## Install and use offline

Deploy the contents of `dist/` to any static HTTPS host. Service workers are enabled in production builds.

- **iPhone and iPad:** open in Safari, tap Share, then Add to Home Screen.
- **Android:** open in Chrome and choose Install app or Add to Home screen.
- **Mac and Windows:** use the app in a browser, or install it from a supported browser.

The installed production app caches its files for offline use. Changes are saved in IndexedDB and synchronized when the connection returns. Concurrent edits to the same record use the last write received by the server.

Appointment reminders are delivered while the app is open or running in the browser. Web browsers, particularly on iOS, can suspend background web apps.

## Security

Cloud accounts use Supabase authentication, and database row-level security restricts each account to its own data. Local device passwords and PINs are hashed with PBKDF2. Optional biometric unlock uses WebAuthn.

Local device accounts do not encrypt the browser's IndexedDB. Use a cloud account and a protected device for sensitive client information, and keep regular backups.

## Project structure

```text
src/
  components/       Shared interface components and feature forms
  lib/
    store.js        Authentication, offline persistence, and synchronization
    domain.js       Business operations for clients, scheduling, services, and stock
    invoices.js     Invoice totals, statuses and payments
    invoiceDocument.js  Invoice PDF and print layout
    seed.js         Default service menu, expense categories, and settings
    backup.js       Backup and restore
  pages/            Application screens
supabase/
  schema.sql        Cloud database schema and access policies
tests/              Business logic and persistence tests
```
