# Freelancer Tracker: Build Spec

An Android app that replaces the Freelance Finance Tracker spreadsheet. It tracks customers, projects, services, invoices and payments, and monthly expenses, in eight currencies with totals in one home currency. All data stays on the phone. Supabase sync comes in a later phase, so the schema is built ready for it.

The spreadsheet is the source of truth for behaviour. When this spec and the spreadsheet disagree, raise it; do not guess.

## Stack

| Concern | Choice | Notes |
|---|---|---|
| UI framework | Expo / React Native with HeroUI Native and Uniwind | The app is in `mobile/`. Use the library's own components and theme tokens. |
| Package manager | npm in `mobile/`, bun at the root | The root holds only the shared logic and its tests. |
| Database | `expo-sqlite` | Opened in `mobile/src/lib/database.ts` behind the `DbClient` interface in `src/data/db.ts`. |
| Navigation | Expo Router | Routes are the files in `mobile/src/app`. |
| Charts | `react-native-gifted-charts` | |
| FX rates | exchangerate-api.com v6 | API key entered in Settings and kept on the device. Never committed or written to a backup. |
| Biometrics, PDF, share, file picker | Expo modules | See Device Features. |
| Tests | `bun test` for `src/` | Shared logic is pure TypeScript with no React Native imports. |

## Folder Layout

```
mobile/       the app: routes, components, theme, assets
src/
  domain/     types, money, calculations, validation
  data/       migrations, repositories, import, backup, FX rates
  pdf/        invoice HTML template
```

## Data Rules

- **IDs**: UUID v7 text primary keys. Human codes (`CUS-001`, `BNK-1`, `SVC-0001`, `INV-0001`, `PAY-0001`) are separate unique columns, generated as max + 1.
- **Every table** has `created_at`, `updated_at` (ISO UTC) and `deleted_at` (soft delete). Queries filter `deleted_at IS NULL`. This is what Supabase sync will use later.
- **Money** is stored as integer minor units (paise, fils). Never floats for amounts.
- **Currencies**: INR, AED, SAR, USD, CAD, AUD, EUR and GBP. All use 2 decimal minor units.
- **Home currency**: totals, estimates and the dashboard are in one home currency, INR by default, set in Settings. A payment keeps the home amount and currency it was saved with.
- **FX rates** are stored as a **rate map**: JSON text of units of each currency per one shared unit, for example `{"USD":1,"INR":85.12,"AED":3.6725}`. Any two entries give a cross rate (`rate(from → to) = map[to] ÷ map[from]`), so one map converts between every currency it holds. Version 1 kept one INR-per-AED number; migration 003 turned each into `{"AED":1,"INR":rate}`.
- **Rounding**: converting to INR rounds to whole rupees. Converting to any other currency rounds to 2 decimals. The spreadsheet does this to avoid amounts like ₹4,999.80.
- **Symbols**: ₹, the new UAE dirham sign (U+20C3), the new Saudi riyal sign (U+20C1), US$, CA$, A$, € and £. The two new signs are added to the bundled fonts by `scripts/add-currency-glyphs.py`, because the fonts and most Android phones do not have them yet.
- **Migrations**: numbered SQL files, applied in order on launch inside a transaction, tracked in `schema_migrations`.

## Schema

### `settings` (key/value)

Business profile printed on invoices: `name`, `professional_title`, `billing_address`, `billing_email`, `phone`, `tax_id_label` (default `PAN`), `tax_id`, `upi_id`, `website`. Plus `first_month_tracked` (YYYY-MM), `opening_savings_inr` (minor units, in the home currency), `home_currency` (default `INR`), `planning_rates_manual` (rate map, nullable).

The app-lock flag `app_lock_enabled` is also stored here.

### `categories`

`id, name UNIQUE, sort`. Seed: SaaS Platform, Website, Cybersecurity, Mobile Apps, E-commerce, ERP Integrations, Backend Service. Editable in Settings.

### `customers`

`id, code (CUS-001), client_name UNIQUE, billing_name, billing_address, billing_email, tax_id, mobile, website, default_payer`.

### `bank_accounts`

`id, code (BNK-1), currency, holder, bank_name, account_number, ifsc_swift, iban, upi_id, nickname`.

### `projects`

`id, start_date, name UNIQUE, status, customer_id, category_id, agreed_hours REAL, rate_per_hour (minor), contract_currency, planning_rates (rate map) NULL`.

`status` is one of: Completed, In Progress, Quotation Sent, In Discussion, Rejected. It maps to **counts as**:

| Status | Counts as |
|---|---|
| Completed, In Progress | Committed |
| Quotation Sent, In Discussion | Pipeline |
| Rejected | Excluded from every total |

### `services`

`id, code (SVC-0001), customer_id, description, currency, service_month (YYYY-MM), billing_period (Weekly | Monthly | One-off), hours_reserved REAL NULL, manual_billable_hours REAL NULL, hourly_rate NULL, excess_hourly_rate NULL, fixed_fee NULL, linked_project_id NULL, notes`.

Validation: a linked project must belong to the same customer.

### `service_time_logs`

`id, service_id, work_date, hours REAL > 0, description`.

### `invoices`

`id, code (INV-0001), invoice_date, currency, billed_amount, pay_to_bank_id, invoice_pct REAL NULL (milestone share 0–1), bonus_received NULL, fx_rates (rate map) NULL, customer_id, project_id NULL, short_pay_approved_at NULL, short_pay_amount NULL (minor)`.

An invoice covers **at most one project**. A project can have many invoices, one per milestone or percentage of completion (`invoice_pct`).

`fx_rates` holds the rates for the invoice date, fetched when the invoice is created; the user can override the invoice currency's rate before saving.

### `invoice_services`

Join table (`invoice_id, service_id`) with `service_id` UNIQUE: a service is billed on exactly one invoice and is never split across invoices. A monthly service goes whole onto a single invoice.

An invoice has a project, one or more services, or both. The project and every service must have the same customer as the invoice; block the save with "These belong to different customers." if not.

For a services-only invoice, prefill `billed_amount` with the service subtotal. For an invoice with a project and services (combined) the user enters the full billed amount.

### `payments` (immutable once Received)

Inputs: `id, code (PAY-0001), invoice_id, date_received, payer, bank_account_id, amount (in the bank account's currency), status (Received | Pending), fx_rates (rate map) NULL, project_credit_override NULL`.

Snapshot columns, computed by `src/domain` and written once when the payment is saved as Received: `rates_used (rate map), settled_invoice_ccy, amount_home, home_currency, project_credit (project ccy), project_receipt_home`.

Rules:

- **One payment per invoice.** An invoice has at most one payment that is not voided. Recording a second one is blocked with "This invoice already has a payment." After a void, a new payment can be recorded.
- A **Pending** payment can be edited, deleted or marked Received.
- A **Received** payment is read-only. No edit, no delete. Repositories reject the update; the UI shows no edit control.
- To correct a mistake, the user **voids** it. Void needs a reason and a biometric check, keeps the original row and writes a reversal row (`reverses_payment_id`, negated amounts). Both show in history.
- `fx_rates` prefills from the rate API for `date_received`. The user confirms the bank-to-invoice rate before saving, because it is locked afterwards.

Storing snapshots means past totals never move when rates change later.

### `expenses`

`id, month (YYYY-MM UNIQUE), personal_inr, business_inr, notes`. One row per month, editable.

### `fx_rates`

`date, base, quote, rate, fetched_at`. Primary key (date, base, quote). One fetch per day at most, cached: a fetch stores every supported currency against USD. Days from version 1 hold one AED → INR row. Both read back as a rate map for the day.

## Calculations (`src/domain`)

Port these exactly from the spreadsheet formulas. Each one is a pure function with unit tests that use the spreadsheet's own rows as fixtures.

**Project**
- `expected = agreed_hours × rate_per_hour` (contract currency)
- `received = Σ project_credit` of its Received payments
- `paid_bonus = Σ paid bonus` of its invoices in the contract currency
- `balance = max(0, expected − received + paid_bonus)`
- `paid_milestone_pct = Σ invoice_pct` of its fully paid invoices
- `planning rates = project planning_rates` when they cover the contract currency, else the app planning rates
- `expected_home_est`, `received_home_est` and `balance_home_est` convert from the contract currency to home with the planning rates
- `received_home = Σ project_receipt_home`

**Service**
- `hours_utilized = Σ log hours` (null when there are no logs)
- `bill_hours = hours_utilized ?? manual_billable_hours`
- `excess_hours = hours_reserved set ? max(0, bill_hours − hours_reserved) : 0`
- `standard_hours = hours_reserved ?? hours_utilized ?? manual_billable_hours`
- `amount = fixed_fee ?? round2(standard_hours × hourly_rate + excess_hours × excess_hourly_rate)`. If excess hours exist and there is no excess rate, the amount cannot be computed; show "Enter the excess hourly rate."

**Payment conversion** (rates = the payment's `fx_rates` when they cover the bank and invoice currencies, else the invoice's; used only when bank currency ≠ invoice currency)
- `settled_invoice_ccy`: same currency → `amount`; otherwise `amount × rate(bank → invoice)`, rounded for the invoice currency
- `rates_used`: the rates above, kept to the bank, invoice, home and project currencies
- `amount_home`: bank in home → amount; else invoice in home → settled; else project in home → project_credit; else empty. As in the spreadsheet, a payment with none of these in the home currency adds nothing to home income.
- `project_share` (combined invoices only) = `(billed − service_portion + paid_bonus) ÷ (billed + paid_bonus)`, where `service_portion` is the service subtotal converted to the invoice currency
- `project_credit` = override ?? (invoice has no services ? the amount in the project's currency, taken from the bank amount or the settled amount : `round2(that × project_share)`)
- `project_receipt_home` = override when the project is in home ?? (no services ? amount_home : `round2(amount_home × project_share)`)

**Invoice**
- `applied = Σ settled_invoice_ccy` of Received payments
- `receivable = max(0, billed − applied)`
- `status`: no applied amount → **Unpaid**; receivable 0 → **Paid**; otherwise **Partially paid**
- An invoice closes as **Paid** only when it is paid in full. **Short-pay tolerance**: when a Received payment leaves a receivable greater than 0 but less than 1.00 in the invoice currency (₹1, US$1.00 and so on), the app shows a popup: "Short by ₹0.60. Mark this invoice as Paid?" with **Mark as paid** and **Keep partially paid**. Accepting stores `short_pay_approved_at` and `short_pay_amount` on the invoice, and the status becomes **Paid**. A shortfall of 1.00 or more always stays **Partially paid**. Voiding the payment clears the approval.
- `paid_bonus = min(bonus_received, max(0, applied − billed))`
- PDF title is **Payment receipt** when Paid, otherwise **Invoice**.

**Dashboard (home currency)**
- Income received = Σ amount_home of Received payments
- Pending income = Σ amount_home of Pending payments (shown, never counted as income)
- Expenses = Σ business + personal. Left over = income − expenses
- Coverage = income ÷ expenses (– when there are no expenses)
- Verdict: no expenses → "No expenses yet"; left over ≥ 0 → "Within income"; otherwise "Overspending"
- Left to collect = Σ balance_home_est of Committed projects. Pipeline = Σ expected_home_est of Pipeline projects
- Savings balance = opening savings + Σ monthly left-over

**Month by month** (from `first_month_tracked` up to the current month): income (Received payments by `date_received`), business expenses, personal expenses, total, left over, added to savings `max(left, 0)`, taken from savings `max(−left, 0)`, running savings balance, status (–, On track, Overspent). A Received payment with no date counts in the headline totals but not in this table.

**Portfolio by category**: committed count, committed home est., received home, left to collect, pipeline. **By status**: count and home est. value.

**Planning rates**: for each currency, the home price of one unit averaged over the cached days in the last 180 (today excluded); otherwise the latest day. A manual rate in Settings replaces one currency's average and leaves the others. The free API gives only the latest rates, so the averages build up from daily fetches.

## Device Features

| Feature | Module | Behaviour |
|---|---|---|
| App lock | `expo-local-authentication` | Biometrics, with the device PIN as fallback. |
| Invoice PDF | `expo-print` | Turns the invoice HTML into a PDF in the app cache. |
| Share | `expo-sharing` | Opens the system share sheet. Shared files stay in the cache for an hour so the receiving app can finish reading them. |
| File picker | `expo-document-picker` | Used for spreadsheet import, backup restore and payment receipts. |

## Payment Receipts

A payment can have one optional receipt: a PDF or image up to 10 MB. It can be added, replaced or removed at any time until the payment is reversed, including on a Received payment, because it never changes the locked amounts. The file is stored in the database, so backups include it.

## App Lock

- Settings toggle "Unlock with fingerprint". Turning it on requires one successful authentication first.
- When it is on, lock on cold start and when the app returns from background after more than 30 seconds.
- The lock screen shows the app mark and one Unlock button. Before it unlocks, no data is rendered behind it.
- If the device has no biometric or screen lock set up, the toggle is disabled with the reason shown under it.

## Invoice PDF

Built only for **Download** and **Share** on an invoice. No other screen makes a PDF.

Layout, following the spreadsheet's Invoice Template:

1. Title (Invoice / Payment receipt), invoice number.
2. **From**: name, title, address, email | phone, tax ID label + value, website.
3. **Bill to**: billing name, address, email | mobile, tax ID, website.
4. Invoice date, billed in (currency).
5. Line table: description (`Freelance services - <project>` and `<service description> (<Mon YYYY>)` joined by ` + `), Qty % (only for project invoices), Project fee (contract currency, project invoices only), Amount.
6. Totals: bonus (if any), invoice total, amount received (if any), balance due, status.
7. When Unpaid and the invoice is INR with a UPI ID on the pay-to bank: "UPI ID <id>".
8. When Unpaid, the invoice is not in the home currency and its rates cover both: "Reference equivalent: <home amount>" and "Invoice-date rate: 1 <invoice currency> = <home symbol>x".
9. Pay to / Paid to: holder, bank, account number, IFSC/SWIFT, IBAN.
10. Footer: "Invoice enquiries · email | phone".

File name: `INV-0001_<Customer>.pdf`. Use the app palette and fonts, printed on white.

## Excel Import and Backup

- **Import from Excel** (Settings): pick the `.xlsx` and parse it with SheetJS (`xlsx`, pure JS). Read cached values only, input columns only: Customers, Bank, Projects, Services, Service Time Logs, Invoice, Payments, Expenses, Settings (business profile, first month, default currency). Recompute every derived value with `src/domain`. Show a preview with counts per table and the rows that will be skipped and why, then import in one transaction. Imported Received payments become locked like any other.
- **Backup**: "Export backup" writes all tables to one JSON file and opens the share sheet. "Restore backup" replaces all data after a biometric check and a typed confirmation. Android Auto Backup is off, so the unencrypted database is not copied to a Google account. The exchange rate API key is left out of backups.
- **No personal data in the repo.** No seed file with real customers, banks or tax IDs. Test fixtures use made-up names.

## Information Architecture

Floating dark pill tab bar, 4 tabs, plus one lime **+** button:

| Tab | Contents |
|---|---|
| Home | Balance hero card, quick actions, this month vs last, attention list, savings streak |
| Work | Projects (filter chips by counts-as and status), Services, time logs |
| Money | Invoices (chips: Unpaid, Partially paid, Paid), Payments history |
| More | Customers, Bank accounts, Expenses, Reports, Settings |

The **+** button opens a sheet with: Record payment, New invoice, Log hours, Add expense, New project. Record payment always starts from an invoice, matching the spreadsheet flow.

**Attention list** (replaces the spreadsheet's "rows to review"): Pending payments, Unpaid invoices older than 30 days, projects missing hours or rate, services whose amount cannot be computed.

## Design System

Source: the samples in `design-refs/` (local only). Look: neutral light-grey canvas, white cards with rounded corners, lime and ink accents, pill buttons and chips, floating dark tab bar, hatched bar charts, pastel category cards.

### Colour Tokens

| Token | Hex | Use |
|---|---|---|
| `lime` | `#C5F04A` | Primary button, active tab dot, money-in highlights. Text on lime is always `ink`. |
| `ink` | `#1C1C1E` | Tab bar, secondary buttons, dark hero card, body text |
| `mustard` | `#F2C14E` | Balance hero card background, reward moments |
| `canvas` | `#F4F4F5` | Screen background (neutral grey, not cream) |
| `card` | `#FFFFFF` | Cards and sheets |
| `muted` | `#6B6B70` | Secondary text (AA on canvas and card) |
| `lavender` | `#B9B0E8` | Pipeline, In discussion |
| `peach` | `#FBE3BD` | Services |
| `mint` | `#D7EBDD` | Completed, Paid |
| `coral` | `#F26A3D` | Overspent, overdue, Unpaid over 30 days |
| `danger` | `#D93B3B` | Destructive actions and errors only |

Never put lime or mustard text on white. Colour is never the only signal: statuses also carry a label.

### Type

- **Plus Jakarta Sans** (600/700/800): screen titles, card titles, big amounts. Matches the geometric grotesques in samples 1, 5 and 6.
- **Albert Sans** (400/500/600): body, labels, tables, inputs.
- Amounts use tabular figures, set in Plus Jakarta Sans (Albert Sans has no `tnum` feature). Indian digit grouping for INR (`₹2,45,300`), standard grouping with 2 decimals for the rest (`⃃1,149.00`, `US$1,149.00`).
- Scale follows the golden ratio: each step is √φ (1.272) times the last, so two steps make φ. Hero 39, h1 31, h2 24, title 19, body 15, caption 12.
- Line height: body and caption are size × φ (24, 19); headings are size × √φ.

### Orientation

Portrait only. Landscape is locked off for every screen, the lock screen and the share flow included.

### Shape and Spacing

- Spacing uses Fibonacci steps, whose ratio approaches φ: 5, 8, 13, 21, 34, 55. Screen gutter 21, card padding 21, 8 between items inside a group, 21 between blocks on a screen.
- Card radius 21, input radius 16, button and chip radius 999 (pill).
- **Nested corners:** an element inside a rounded parent uses radius = parent radius − inset, with the same inset on every side, so both curves share one centre. Example: the MoneyField currency pill sits 5 dp inside a 16 dp field, so its radius is 11.
- **Pill edges:** a pill's radius is always its real height ÷ 2, never 999. The rounded end visually eats 2r²(1 − π/4) ÷ h of space, so text beside it gets that back on top of its padding (about 0.21 × the radius for a full pill; `pillEdge` in `tokens.ts`). An icon or badge in a rounded end sits concentric: the same gap on top, bottom and end.
- **Continuous corners:** every rounded surface uses `cornerCurve: 'continuous'` (Apple's squircle), on Android too.
- **List rows** use the same inset on all four sides, so the first row's icon tile is concentric with the group's corner. Dividers and footers start where the text starts.
- Fields are 56 dp tall. Chips are 44 dp; buttons and icon buttons are 48 dp.
- Touch targets at least 44 × 44 dp.

### Components

Use HeroUI Native components. Shared compositions in `mobile/src/components`: `MoneyField`, `DateField`, `ContactFields`, `ReceiptField`, `EmptyState` and the Home insight cards.

One primary (lime) button per screen. Other actions are ink or ghost.

### Restraint Rules

Each of these is used only where it carries meaning:

- Back and other self-explaining actions are icons, not text buttons.
- No "·" runs between words. Use separate lines, label-over-value columns, or a comma.
- No eyebrow labels above headings and no decorative dots (status pills carry their label only).
- No card per list row. Related rows share one `ListGroup`.
- Only the primary button keeps the 3D hard shadow; secondary, ghost and icon buttons are flat.
- No create button in a tab screen's footer: the + button already holds every create action. Empty states keep their own button.
- Filter chips sit on one line that scrolls sideways, starting on the screen gutter. Rare filters move into a filter sheet behind the filter icon.

### Motion and Feel

- **Buttons**: the primary button scales to 0.96 and drops its 4 dp ink "shadow" to 0, so it looks pushed down. Flat buttons only scale. Light haptic on press. Spring back on release.
- **Feedback** in under 100 ms for any tap. Number changes count up over 400 ms.
- **Reward moments**:
  - Recording a payment: lime coin burst from the button and a medium haptic.
  - An invoice becoming Paid: short confetti and the status pill flips to mint.
  - A month closing On track: the streak counter ticks up.
- **Lists**: items fade and rise 8 dp, staggered 30 ms, on first load only.
- Respect the system "remove animations" setting: skip all non-essential motion.

## Workflow

- Branch per phase (`phase-1-engine`, `phase-2-data`, ...). Do not commit or push until told.
- After each phase: `bun test` passes, `tsc --noEmit` is clean, the Android debug build installs and launches, and the phase acceptance checks below are shown working.
- Report in `AI_HANDOFF.md`: what was done, what was tested and how, open questions.

## Phases

| Phase | Owner | Scope | Done When |
|---|---|---|---|
| 1. Engine | Codex | `src/domain`: types, money, FX, every calculation above, validation messages. | Tests reproduce the spreadsheet's derived values for its sample rows. |
| 2. Data | Gemini | Migrations, repositories, payment immutability and void, FX fetch + cache. | Repository tests pass. Updating a Received payment is rejected. |
| 3. Shell | Gemini | Design tokens, fonts, components, tab bar, + sheet, lock screen. | Component gallery screen shows every component and state. |
| 4. Masters | Gemini | Customers, banks, categories, settings, app lock toggle. | CRUD works. Lock behaves as specified. |
| 5. Work | Gemini | Projects, services, time logs. | Values match the engine. |
| 6. Money | Gemini | Invoices, record payment, void, payment history. | Invoice status and project balances update. Received payments are read-only. |
| 7. PDF | Gemini | Invoice template, download, share, WhatsApp. | PDF matches the layout above for Unpaid, Partially paid and Paid. |
| 8. Insights | Gemini | Expenses, Home dashboard, Reports, attention list. | Totals match the spreadsheet after import. |
| 9. Import/Backup | Gemini | Excel import, JSON backup/restore. | Importing the real spreadsheet on the phone reproduces its Dashboard numbers. |
| 10. Release | Gemini | Accessibility pass, empty states, release signing, `v1.0.0` APK. | Pre-ship checklist passes. |
| Later | — | Supabase auth + sync using `updated_at`/`deleted_at`. | — |

## December 21 follow-up: expense and cash flow model

The following rules supersede the earlier monthly-only expenses and per-currency
dashboard requirements. Each bank has its own native-currency opening balance
and optional dashboard visibility. Opening balances are entered on bank setup or
edit (or on the Banks import sheet), never in Tracking Settings. The default
currency is a preference only. Old currency-level opening savings remain
unassigned until explicitly allocated to one or more banks of the same currency;
allocation atomically moves money from unassigned cash to that bank’s opening
balance, without creating income or expense. Receipts post to their actual bank; paid
expenses post to the selected bank; transfers debit the source and credit the
destination with the stored received amount. Transfer rates may be explicitly
entered or taken from the latest rate API; they are saved rather than revalued.
Expenses are individual purchases of three kinds: freelance operational,
project, or personal. A project expense can be included in the quote (reduces
net earnings, leaves quotation intact) or excluded (eligible for client
reimbursement, adds to billable money). Costs in another currency have an
explicit project-currency equivalent. Excluded expenses can be selected on a
project invoice once; reimbursements do not reduce contract receivables as if
they were milestone earnings. Historical monthly totals remain separately
allocatable to a bank. Vendor bills track AP, with same-currency partial payments.
An operational per-currency debit/credit ledger derives from recorded sources
and classifies internal FX via clearing, not revenue. It is not a statutory
accounting ledger or a cross-currency valuation engine.

UI direction: migrate to React Native with the official free Gluestack UI
components and provider/theming, with no handwritten replicas and no paid
templates. Preserve functionality, local data, and source modules until the
migration has been verified; do not adapt web-only components or claim library
installation that was not completed.

### December 21 functionality follow-up (React Native / HeroUI Native)

- Keep one active receipt per invoice (user explicitly confirmed). Pending receipts do
  not affect cash or clear receivables and may be undated; a received receipt needs
  a valid calendar date. An incorrect received receipt is corrected by reversal.
- Projects support either a fixed quote or hours × rate. The quote is independent
  of project costs; included costs reduce net earnings; excluded costs are billed
  separately as reimbursements.
- The combined invoice freezes the billed service subtotal when saved so later
  service time logs and price changes cannot change project-credit allocation.
  Existing legacy invoices use the reconstructed service subtotal if available;
  immutable receipt credits are not rewritten.
- Home bank cards respect per-account visibility. The financial overview and
  reports include all accounts, with cash, receivables, payables and credits in
  their native currencies. Project contract balances include any open invoices
  and must not be added to accounts receivable. Transfers affect account cash
  movement but are not client income or expenses.
- Bank detail includes transaction history; due/overdue vendor bills appear in
  dashboard attention. Import preview applies the same SQL and repository rules
  as a real import inside a transaction that is rolled back.
- React Native uses HeroUI Native and existing controls, not Gluestack or
  handwritten component replicas. Visual/touch refinement and native device
  acceptance testing remain subsequent work.
