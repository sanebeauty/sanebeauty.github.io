# Sané Beauty development guide

React 19 + Vite + Material UI 7. JavaScript/JSX. All application code is in `src/`.

## Shared application API

```jsx
import { useApp } from '../context.jsx';
const app = useApp();
const {
  data, settings, user,
  go, page, params,
  open, closeAll,
  run, remove, confirm, notify,
  money, date, time,
} = app;
```

- `data`: object containing arrays for every table in `src/lib/constants.js`.
- `go(page, params)`: navigate. Pages: `dashboard`, `clients`, `client` (`{id}`), `calendar`, `records`, `services`, `inventory`, `invoices`, `finances`, `reports`, `followups`, `settings`.
- `open(type, props)`: open a modal. Every modal receives `onClose`.
- `money(n)`, `date(d)`, `time(t)`: format using user settings.
- `await run(tx => {...}, { message: 'Saved', throwError: true })`: synchronous transaction callback. Use domain functions from `src/lib/domain.js`. By default errors show a toast and return `false`; with `throwError: true`, errors propagate to `FormDialog`, which displays them inline.
- `await remove(tx => {...}, { title, message, success })`: confirmation dialog, deletion, and undo toast. Returns false if cancelled or failed.
- `await confirm({ title, message, confirmText, danger })`: boolean.
- `notify(message, severity)`: severity is success, info, warning, or error.

## Shared components

See `src/components/common.jsx`:
`Logo`, `PageHeader`, `Section`, `StatCard`, `Empty`, `Grid`, `SearchField`, `ClientAvatar`, `StatusChip`, `ImageUpload`, `Fields`, `validateFields`, `FormDialog`, `EntityForm`, `ContactButtons`, `ClientPicker`, `Detail`.

`FormDialog` wraps children in a form. Its `onSubmit` can throw errors.
`EntityForm`: `{title, initial, fields, onSave, onClose, onDelete, maxWidth}`.
`Fields`: `{fields, values, onChange, errors}`; `onChange` receives a React state updater.

MUI 7: use `slotProps`, not deprecated `InputProps`. Avoid using MUI Grid; use the shared `Grid`.

## Modal registry

| Type | Props | Export |
|---|---|---|
| `clientForm` | `id?`, `initial?`, `onSaved?(client)` | `ClientForm` from `src/pages/Clients.jsx` |
| `recordForm` | `id?`, `clientId?`, `appointmentId?`, `repeatId?` | `RecordForm` from `src/pages/Records.jsx` |
| `recordView` | `id` | `RecordView` from `src/pages/Records.jsx` |
| `receipt` | `recordId?`, `paymentId?` | `Receipt` from `src/pages/Records.jsx` |
| `appointmentForm` | `id?`, `clientId?`, `date?`, `time?` | `AppointmentForm` from `src/pages/Calendar.jsx` |
| `appointmentView` | `id` | `AppointmentView` from `src/pages/Calendar.jsx` |
| `blockForm` | `id?`, `date?` | `BlockForm` from `src/pages/Calendar.jsx` |
| `serviceForm` | `id?`, `categoryId?` | `ServiceForm` from `src/pages/Services.jsx` |
| `categoryForm` | `id?` | `CategoryForm` from `src/pages/Services.jsx` |
| `productForm` | `id?` | `ProductForm` from `src/pages/Inventory.jsx` |
| `productView` | `id` | `ProductView` from `src/pages/Inventory.jsx` |
| `stockAdjust` | `id` | `StockAdjust` from `src/pages/Inventory.jsx` |
| `expenseForm` | `id?` | `ExpenseForm` from `src/pages/Finances.jsx` |
| `incomeForm` | `id?` | `IncomeForm` from `src/pages/Finances.jsx` |
| `invoiceForm` | `id?`, `clientId?`, `recordId?`, `appointmentId?` | `InvoiceForm` from `src/pages/Invoices.jsx` |
| `invoiceView` | `id` | `InvoiceView` from `src/pages/Invoices.jsx` |
| `invoicePayment` | `id` (invoice) | `InvoicePaymentForm` from `src/pages/Invoices.jsx` |

Each page file has a default export for its page. `src/pages/ClientProfile.jsx` reads `params.id`.

## Data model

Read `src/lib/seed.js` for concrete examples of every entity and `src/lib/domain.js` for business operations.
Always use the domain save/delete functions where they exist, because they maintain related payments, inventory, and history.

- Clients store consent records in `clients.consents`: `{id, date, type, note, signature}`.
- Hair profiles are separate in `hair_profiles`.
- Appointments and blocked time share `appointments`; blocked time has `type: 'block'`.
- Service snapshots: `{serviceId, name, price, duration, categoryId, categoryName, kind}`.
- Inventory quantity is measured in product units (for example, 1.5 tubes). Formula amounts may be in g/ml; `usageInUnits` converts them.
- Payments are the source of truth for income. `amount` includes tips.
- Invoices never store a paid amount or a paid status. `src/lib/invoices.js` derives both from linked payments: those with the invoice's `invoiceId`, plus deposits and service payments of its appointment or service record.
- A service record with payment method `Invoice` creates no payment of its own; it is paid through its invoice.
- New accounts contain no sample business records. `src/lib/cleanup.js` removes legacy sample records created by earlier versions.
