# Toucan build specification

Toucan brings freelance work and finances together on iOS and Android. It replaces the Freelance Finance Tracker spreadsheet. It tracks customers, projects, services, invoices and payments, and monthly expenses, in eight currencies with totals in one home currency. All data stays on the phone, and Online Sync can keep a copy in the person's own Supabase project. If the person connects the AI Assistant, the records each question needs are sent to the AI they chose.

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
| Online Sync | `@supabase/supabase-js` | Optional. A small engine in `src/data/sync` works on the existing tables. PowerSync needs a server of its own and WatermelonDB its own database, so neither fits. |
| AI | Claude, ChatGPT, Gemini, Grok and Groq | Optional, each with the person's own key and reached directly over HTTPS. The code is part of this app (MIT), with no AI package. |
| Biometrics, PDF, share, file picker | Expo modules | See Device Features. |
| Tests | `bun test` for `src/` | Shared logic is pure TypeScript with no React Native imports. |

## Folder Layout

```
mobile/       the app: routes, components, theme, assets
src/
  domain/     types, money, calculations, validation
  data/       migrations, repositories, import, backup, sync, FX rates
  pdf/        invoice HTML template
```

## Data Rules

- **IDs**: UUID v7 text primary keys. Human codes (`CUS-001`, `BNK-1`, `SVC-0001`, `INV-0001`, `PAY-0001`) are separate unique columns, generated as max + 1.
- **Every table** has `created_at`, `updated_at` (ISO UTC) and `deleted_at` (soft delete). Queries filter `deleted_at IS NULL`. Online Sync relies on both: a write that skips `updated_at` loses to the other phone's copy, and a hard delete never reaches it.
- **Money** is stored as integer minor units (paise, fils). Never floats for amounts.
- **Currencies**: INR, AED, SAR, USD, CAD, AUD, EUR and GBP. All use 2 decimal minor units.
- **Home currency**: totals, estimates and the dashboard are in one home currency, INR by default, set in Settings. A payment keeps the home amount and currency it was saved with.
- **FX rates** are stored as a **rate map**: JSON text of units of each currency per one shared unit, for example `{"USD":1,"INR":85.12,"AED":3.6725}`. Any two entries give a cross rate (`rate(from → to) = map[to] ÷ map[from]`), so one map converts between every currency it holds. Version 1 kept one INR-per-AED number; migration 003 turned each into `{"AED":1,"INR":rate}`.
- **Rounding**: converting to INR rounds to whole rupees. Converting to any other currency rounds to 2 decimals. The spreadsheet does this to avoid amounts like ₹4,999.80.
- **Symbols**: ₹, the new UAE dirham sign (U+20C3), the new Saudi riyal sign (U+20C1), US$, CA$, A$, € and £. The two new signs are added to the bundled fonts by `scripts/add-currency-glyphs.py`, because the fonts and most Android phones do not have them yet. The dirham and riyal signs are followed by a space (a non-breaking one); the others sit against the amount.
- **Migrations**: numbered SQL files, applied in order on launch inside a transaction, tracked in `schema_migrations`.

## Schema

### `settings` (key/value)

Business profile printed on invoices: `name`, `professional_title`, `billing_address`, `billing_email`, `phone`, `tax_id_label` (default `PAN`), `tax_id`, `upi_id`, `website`. Plus `first_month_tracked` (YYYY-MM), `opening_savings_inr` (minor units, in the home currency), `home_currency` (default `INR`), `planning_rates_manual` (rate map, nullable).

The app-lock flag `app_lock_enabled`, `onboarding_done` and `appearance` (`system`, `light` or `dark`; never set means `system`) are also stored here.

### `categories`

`id, name UNIQUE, sort`. Seed: SaaS Platform, Website, Cybersecurity, Mobile Apps, E-commerce, ERP Integrations, Backend Service. Editable in Settings.

### `expense_categories`

The same columns and rules as `categories`, for expenses. Starts with Software, Equipment, Internet and Phone, Travel, Food, Office, and Fees and Taxes. An expense can have one (`expense_items.category_id`, optional). It is a label only: no total or rule depends on it. The starting rows have the same IDs on every phone, so sync never doubles them.

### `customers`

`id, code (CUS-001), client_name UNIQUE, billing_name, billing_address, billing_email, tax_id, mobile, website, default_payer`.

### `bank_accounts`

`id, code (BNK-1 or CSH-1), kind (bank | cash), currency, holder, bank_name, account_number, ifsc_swift, iban, upi_id, nickname, opening_balance, show_on_dashboard, use_for_expenses, receive_payments`.

Cash is an account like a bank. It has its own balance and currency, takes payments, pays expenses and bills, and moves money to and from any other account through a transfer. It only needs a name (`bank_name`; `holder` repeats it) and never stores bank details. An account stays bank or cash once created. The app calls the list **Payment Methods** everywhere; New Account inside it switches between Bank Account and Cash.

No new record takes an account below zero. This covers transfers, expenses, bill payments, and giving an old monthly expense an account; adding and editing work the same. When the account is short, a Cover section shows by itself under the amount, with no pop-up first, and goes away when the account has enough. The person picks another account there. On saving, the missing amount moves into the first account as its own transfer, then the record is saved, so the account ends at exactly zero. Saving without picking an account shows an error. Both are saved together or not at all. An account in another currency also asks for the amount that left it. If no single account can cover it, nothing is saved. An edit that takes nothing more out of an account is never stopped, even if the account is already below zero. For transfers, the form shows what is available, and an account already at zero can't send anything.

When a record leaves an account on the dashboard at exactly zero, a pop-up offers to hide it from the dashboard. Removing a transfer that would take the receiving account below zero says so before it is removed. Import rows are not blocked, because they can be in any order; accounts that end below zero are named instead.

Each account has three switches, all on at first: **Use for Expenses** (offered for expenses and bills), **Receive Invoice Payments** (offered on invoices and client payments) and **Show on Dashboard** (a card on Home). Switching one off only hides the account from new choices; saved records keep theirs. Transfers always offer every account. The Transfers list opens from a row under the accounts on Payment Methods, shown once there are two accounts or a saved transfer; it is not on the More list. On a saved account the switches are on its details and save as they are tapped; the form shows them only for a new account.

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

- **Several payments per invoice.** An invoice takes any number of payments, each into its own account (bank or cash), until it is paid in full. After that another one is blocked with "This invoice is already paid in full." Voiding one payment opens only its part again.
- The payment form fills in what is still to pay. Money noted as Pending does not count until it is received.
- Payments in the invoice's second currency count through the share of the invoice they cover. Paying the exact remainder closes the invoice with no rounding left over.
- Splitting an invoice credits its project exactly what one payment would: each payment gets the credit for everything received so far, less what earlier payments were credited.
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
- Fully invoiced: `Σ (billed − services − reimbursed costs)` of its invoices reaches `expected`, give or take under 1.00. Project Details then hides Create Invoice, unless extra costs are still unbilled.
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

## Onboarding

Shown once, when the app has no business name, bank account or customer. Existing or restored data skips it.

1. A swipeable tour of what the app does: money, work, invoices and spending. Each feature has its own animal, and a link to restore a backup stays below.
2. Business name, title, email, phone and website.
3. Default currency, billing address, tax ID and UPI ID.
4. Ready, with a button to add the first bank account.

The form screens carry no illustration: an animal appears only where it helps explain something.

Every field is optional and "Skip setup" is on each step before the last. Details are saved on Continue and can be changed later in Settings, Business Details.

## Invoice Preview

The Preview button on Invoice Details opens the invoice inside the app, drawn in the app's own style, with Share PDF below it. Share PDF is also in the ⋮ menu on Invoice Details, for sending without a look first. The preview and the PDF read the same content from `invoiceDocument` in `src/pdf/invoice.ts`, so they always say the same thing. With more than one payment, or while partly paid, both list each payment with its date and method (bank name or Cash).

## Payment Receipts

A payment can have one optional receipt: a PDF or image up to 10 MB. It can be added, replaced or removed at any time until the payment is reversed, including on a Received payment, because it never changes the locked amounts. The file is stored in the database, so backups include it.

## App Lock

- Settings toggle "Unlock with fingerprint". Turning it on requires one successful authentication first.
- When it is on, lock on cold start and when the app returns from background after more than 30 seconds.
- The lock screen shows the app mark and one Unlock button. No screen is mounted before the first unlock.
- If the device has no biometric or screen lock set up, the toggle is disabled with the reason shown under it.

## Hidden Amounts

- Amounts are covered (`₹••••`) every time the app opens and every time it comes back from the background. The cover has one length, so it does not hint at the size, and it drops the minus sign.
- The eye beside the title on Home, Work and Money shows or hides every amount at once. The eye means only this, never preview. Every other screen with amounts carries the same eye all the time, so amounts can be hidden again. Ask AI shows it only while they are hidden.
- Security has a "Hide Amounts on Open" switch, on by default.
- Forms and the invoice (preview, PDF and share) always show their amounts. A screen that only shows money takes `formatMoney` from `useMoney()` in `mobile/src/lib/privacy.ts`.

## Online Sync

The phone keeps the main copy and works without a connection. Sync is off until the person connects a Supabase project of their own.

- **Connecting** (Settings, Online Sync) shows one step at a time: run the setup script in Supabase, enter the project ID or URL with the publishable key, then sign in with an email and password. The secret key is refused, because it skips every access rule.
- **Online**: one table, `tracker_records`, holds each record as JSON, so a new version of the app never needs a new script. Row level security lets a signed-in person reach only their own records. The script is `src/data/sync/setup.ts` and can be run again safely.
- **What is sent**: triggers note every changed row in `sync_queue`, so no screen can save something that sync misses. A migration that rebuilds a synced table must call `installSyncTriggers` again. A new table must be added to `SYNC_KEYS`.
- **What stays on the phone**: the exchange rate API key, the AI keys, app lock, hidden amounts, appearance, daily exchange rates, and the connection itself.
- **When**: on opening the app, on leaving it, and within about 30 seconds of a change.
- **Same record changed on two phones**: the newest change wins, for the whole record.
- **Same number or name used on two phones**: both records stay. The one made later gets the next free number, or "(2)" after its name, and the screen says so.
- **First sync**: an empty phone receives the online copy. If both sides hold different records, the person chooses Keep Both or Use Online Copy.
- **Restoring a backup** turns sync off, so older records never replace newer ones online unasked.
- An older version of the app stops syncing, and asks for an update, once another phone uses a newer one.

## AI Assistant

Ask AI (first row under More) answers questions about the person's own records in plain words, draws charts and explains them.

- **Connecting** (Settings, AI Assistant): choose Claude, ChatGPT, Gemini, Grok or Groq, enter its key, then pick a model. Any number can be connected. A good everyday model comes first, then the newest. Five show, and Show All opens the rest with a search. The list comes from the AI itself, so new models appear by themselves.
- **Changing AI**: the name above the question box opens the connected AIs. The chat goes on with the new one, which gets the earlier questions and answers as plain text. Once two have answered, each answer shows whose it is.
- **Adding an AI**: one entry in `ais.ts`. `formats.ts` holds the three ways they are spoken to: Claude's Messages, OpenAI's Responses (ChatGPT and Grok) and Chat Completions (Gemini and Groq). There is no gateway, and any package added here must be MIT.
- **The app does the maths.** The AI can only ask for a look-up or a chart, and the app answers with the same calculations its screens use. It never supplies a number for a chart, and currencies are never added together.
- **It cannot change anything.** `src/data/assistant/tools.ts` holds its only two tools, and both read.
- **What is sent**: the question, earlier messages in the same chat, and the records a look-up returns. `datasets.ts` lists every field it can see. Account numbers, IBAN, UPI, tax IDs, contact details, receipts and keys are not in that list and must not be added. Each request goes only to the AI being asked. ChatGPT and Grok are told not to store it. Google may use questions asked on its free plan to improve its products, and the Gemini screen says so.
- **The keys** stay on the phone: not in backups, not in Online Sync.
- **The chat** is kept until the app closes, or until New Chat.
- **How an answer looks**: the answer itself in large type, then its chart, then the explanation, with "- Name: value" lines set as rows. Nothing but the chart sits in a card. Suggested questions come from the records (`starters.ts`).
- **Charts**: bars, a line or a pie. Sliding a finger over a month chart reads out each month. A pie has at most five slices and other charts ten bars or 24 months; the rest is added up as Others. Every value can also be read as text.
- While amounts are hidden, figures in answers and charts are covered too.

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

- **Import from Excel** (Settings): pick the `.xlsx` and parse it with SheetJS (`xlsx`, pure JS). Read cached values only, input columns only: Customers, Payment Methods, Projects, Services, Service Time Logs, Invoices, Payments, Transfers, Expenses by Date, Expenses (monthly totals), Settings (business profile, first month, default currency). Transfers and dated expenses have no code, so a row counts as already imported when its date, accounts and amount (and an expense's description) match one in the app. An invoice can have several payment rows; one that already had a payment in the app is left alone. A transfer between currencies gives both amounts, and the rate comes from them. Recompute every derived value with `src/domain`. Show a preview with counts per table and the rows that will be skipped and why, then import in one transaction. The screen shows one step at a time: the template and file buttons hide during review, which offers Choose Another File. A finished import has its own screen, never the review again: a kangaroo with its baby safe in the pouch, drawn only for this screen, how many records were added, any rows to check, a tile per sheet that opens its records, then Go to Home and Import Another File. Tapping a sheet in the review opens the records found in it, and marks the rows that already exist or have a problem. An account already in the app with no opening balance gets the one in the file; one the person typed is never replaced. The review and the result name each account filled in this way, and any that ends below zero. Imported Received payments become locked like any other.
- **Backup**: "Export backup" writes all tables to one JSON file and opens the share sheet. "Restore backup" replaces all data after a biometric check and a typed confirmation. Android Auto Backup is off, so the unencrypted database is not copied to a Google account. The exchange rate API key is left out of backups.
- **Reset All Data** (Settings, last row): deletes every record, setting and key on this phone, then opens first-time setup. It offers a backup first, and asks for a confirmation and the device's own unlock. It turns Online Sync off before deleting, so the online copy is not changed and comes back only if the person connects again. A new table must be added to `BACKUP_TABLES`, or a reset would miss it.
- **No personal data in the repo.** No seed file with real customers, banks or tax IDs. Test fixtures use made-up names.

## Information Architecture

Floating dark pill tab bar, 4 tabs, plus one lime **+** button. The area behind it fades from clear at the top to blurred at the bottom, so content scrolling underneath shows through. It is one blur with an eased gradient mask, so no edge or line is visible where it starts. Android 11 and older show the fade without the blur.

| Tab | Contents |
|---|---|
| Home | Balance hero card, quick actions, this month vs last, attention list, savings streak |
| Work | Projects (filter chips by counts-as and status), Services, time logs |
| Money | Invoices (chips: Unpaid, Partially paid, Paid), Payments history, Expenses (chips: Freelance, Project, Personal; old monthly totals in their own list below) |
| More | Ask AI, Customers, Payment Methods (Transfers inside), Vendor Bills, Reports, Settings |

**Settings** is a list of rows only: Business Details, Tracking Preferences, Lists (Project Categories, Expense Categories), Exchange Rates, Appearance, Security, Online Sync, AI Assistant, Import Spreadsheet, Backup and Restore, Reset All Data. Each row shows its current value and opens its own screen, where the fields and the Save button are. Never put a field directly on the Settings page. Rows in a sub-list like this have no icons; only the main More list does. A screen that asks for a key shows the site's address as a link to tap (`SiteLink`), beside short steps for getting the key.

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

### Illustrations and App Icon

- Empty states and onboarding use geometric animals drawn as SVG code in `mobile/src/lib/art.ts`. There are no image files to replace.
- Each animal is built from large blocks split into two or three tones of ink, lime and silver. Every shape is part of the body: a wing, haunch, chest or patch. Never lay decoration on top, such as a diamond on the forehead or a ring on the side. Detail comes from shades and from parts that overlap, with sizes stepped by the golden ratio where the animal allows it.
- The app icon is the whole toucan on lime (`#B1FA63`). Its lime shades become white and deeper green there, so the beak stays clear. Run `bun scripts/render-icons.ts` after changing it; the script rewrites the launcher, splash and favicon files.

### Type

- **Plus Jakarta Sans** (600/700/800): screen titles, card titles, big amounts. Matches the geometric grotesques in samples 1, 5 and 6.
- **Albert Sans** (400/500/600): body, labels, tables, inputs.
- Amounts use tabular figures, set in Plus Jakarta Sans (Albert Sans has no `tnum` feature). Indian digit grouping for INR (`₹2,45,300`), standard grouping with 2 decimals for the rest (`⃃ 1,149.00`, `US$1,149.00`).
- Scale follows the golden ratio: each step is √φ (1.272) times the last, so two steps make φ. Hero 39, h1 31, h2 24, title 19, body 15, caption 12.
- Line height: body and caption are size × φ (24, 19); headings are size × √φ.

### Orientation

Portrait only. Landscape is locked off for every screen, the lock screen and the share flow included.

### Shape and Spacing

- Spacing uses Fibonacci steps, whose ratio approaches φ: 5, 8, 13, 21, 34, 55. Screen gutter 21, card padding 21, 8 between items inside a group, 21 between blocks on a screen.
- Card radius 32 (squircle, see Continuous corners), input radius 16, button and chip radius 999 (pill).
- **Nested corners:** an element inside a rounded parent uses radius = parent radius − inset, with the same inset on every side, so both curves share one centre. Example: the MoneyField currency pill sits 5 dp inside a 16 dp field, so its radius is 11.
- **Pill edges:** a pill's radius is always its real height ÷ 2, never 999. The rounded end visually eats 2r²(1 − π/4) ÷ h of space, so text beside it gets that back on top of its padding (about 0.21 × the radius for a full pill; `pillEdge` in `tokens.ts`). An icon or badge in a rounded end sits concentric: the same gap on top, bottom and end.
- **Continuous corners:** cards, lists and alerts are squircles, the smooth shape of Mac icons, on Android too. Android has no such setting, so the shape is drawn behind the content (`figma-squircle`, MIT, with `react-native-svg`). Always take `Card`, `ListGroup` and `Alert` from `mobile/src/components/surfaces.tsx`, never from HeroUI. A card under 96 points tall uses a third of its height as its radius, so it never turns into a pill. Colour that reaches a card's edge goes through the shape: `art` for a pattern, `Squircle top` for a header.
- **List rows** use the same inset on all four sides, so the first row's icon tile is concentric with the group's corner. Dividers and footers start where the text starts.
- Fields are 56 dp tall. Chips are 44 dp; buttons and icon buttons are 48 dp.
- Touch targets at least 44 × 44 dp.
- Title Case for every name: screen titles, menu items, headings, buttons, field labels, options and statuses. Sentence case only for real sentences: descriptions, hints, errors and messages.
- Edit and Share for a whole record are small icons in the top right corner of its screen (`HeaderActions`), never full-width buttons. Invoices are the exception: Preview is the lime button on Invoice Details, and Share PDF is the lime button on the preview.
- `Card.Footer` has no spacing of its own. Unless the card sets a `gap`, give the footer `pt-3`, or `pt-4` on the large coloured cards, so a button never sits against the text above it.
- The records are on the phone, so there is no pull to refresh. The database announces every saved change (`mobile/src/lib/live.ts`) and open screens read again by themselves; a screen that shows records uses `useLiveData`, a tab uses `useBackgroundVersion`. Home, Work and Money read once per change, never while typing, filtering or swiping.
- Text boxes have the same border as dropdowns and date boxes, with a gunmetal cursor and focus border. Lime on white is too faint for either. Import inputs from `mobile/src/components/inputs.tsx`. A screen with a text box scrolls with `FormScroll`, so the keyboard never covers the box being typed in.

### Components

Use HeroUI Native components. Shared compositions in `mobile/src/components`: `MoneyField`, `DateField`, `Dropdown`, `ContactFields`, `ReceiptField`, `EmptyState` and the Home insight cards.

Buttons follow one rule on every screen:

- **Gunmetal**: the main button. This is the default `Button`.
- **Lime** (`LimeButton`): only the + button, the one action that matters on a money screen (save, preview or share an invoice, save a payment, expense or transfer, pay a bill) and the main button on a gunmetal card. It stands out because the buttons around it are gunmetal or outline.
- **Outline or ghost**: everything secondary.
- **Soft red**: delete, remove and reverse. Solid red is only for restoring a backup and resetting the app, which replace or delete everything.

### Where Actions Go

- **Light and dark**: the app follows the phone unless Settings, Appearance says otherwise. Dark is built from the gunmetal scale (screen 900, card 700, raised part 600), never plain black or grey. Use the role tokens in `global.css` (`tint-*`, `on-*`, `gain`, `spend`, `mark-*`) for anything that must change between the two; use a numbered shade only where both look the same, such as the gunmetal and violet account cards, the tab bar and full lime. Gunmetal buttons and selected parts turn silver in dark. The animals keep their shapes, with gunmetal drawn two shades lighter (`onDarkArt`). Invoice PDFs are always light.
- **Home widgets** have no buttons and no arrows. Tapping anywhere on a widget opens its screen (`CardButton`), one screen per widget; a widget with nowhere to go is a plain card. Account cards follow the same rule: transfers start from Account Details or the Transfers screen, never from Home.
- **Records** show their main action as a button. Edit and Share are header icons, and rare or destructive actions such as Delete and Reverse Receipt sit behind the ⋮ button (`MoreMenu`).
- **List screens** (Customers, Payment Methods, Vendor Bills, Transfers, Project and Expense Categories, Services, Invoices) add a record with the round + button in the bottom right corner, exactly where the tabs have theirs, so it is always in reach of the thumb. Never put an Add button at the top. Use `ListScreen` with `add`. An empty list shows no +, because its empty card already has the button.
- **Invoice Details** names its project in a row under the amount; tapping the row opens the project. An invoice for services only has no such row.
- **Lists inside a record** carry their own small create button beside their heading, such as Create Invoice beside Invoices.

### Starting Height

The window behind the app takes the theme's background colour (`paintWindow`), so the status bar, the navigation bar and the blur never show white in dark mode.

Every screen starts at the same height as the tabs: 20 dp below the status bar, one 51 dp title line, then 16 dp to the first card. Screens outside the tabs get this from `ScreenHeader`, which replaces the system header, and their content uses `px-5 pt-4`.

### Dropdowns

Every dropdown opens attached to its own field and as wide as the field, never as a pop-up in the middle of the screen. Use `Dropdown`. The list opens below, or above when the field is low on the screen, so it never covers the field. It grows out of the field and the chevron turns. An open keyboard closes first, because the form moves when it goes. The country code list has a search box and leaves room for the keyboard.

A list of currencies offers only those with an account, plus the one already on the record (`currencyOptions`). A new record starts in the default currency, or in the first account's when no account has it. Business setup and a new account offer every currency, and so does everything else until the first account is added.

### Pop-Ups and Dates

The app never shows Android's own pop-ups or date picker. Both use one panel (`Panel`) that slides up from the bottom, the same as Filters.

- **Pop-ups**: call `showPopUp`. Buttons are full width and stacked, with Cancel last. Remove and delete are soft red; solid red is only for restore, reset and replace all.
- **Dates**: use `DateField`. One tap on a day picks it and closes the calendar. Tapping the month's name shows the twelve months. The chosen day is gunmetal and today is lime.

### Reordering

A list whose order is the user's own, such as Project Categories, has no move buttons. Tap a row to edit it; hold it and drag to move it (`react-native-sortables`). A small grip on the row shows it can move, and screen readers get Move Up and Move Down actions.

### Panels From the Bottom

A panel slides up and stops at the edge with a plain ease-out. Never a spring: it runs past the edge and shows a gap underneath. Use the app's `Dialog`, not React Native's `Modal`, whose window opens short of the bottom bar for a moment on Android.

### Money on Project Cards

A project card says what has been paid in one line, never as two amounts at two ends: "₹2,00,000 of 3,00,000 received". The currency sign and "received" appear once. With nothing received it reads "₹3,00,000 quoted", and when paid, "₹3,00,000 received in full" (`receivedSoFar`).

### Search and Filters

A list with a search box has one filter icon beside it (`SearchFilter`), never a dropdown per filter. The icon opens a panel from the bottom with every extra filter as pills: options in one group widen the list, groups narrow it. When filters are on, the icon turns gunmetal and shows how many. Status stays outside as quick filters under the search, and their counts follow the panel. Groups with only one option in use are hidden.

| List | In the Panel |
| --- | --- |
| Projects | Customer, Payment, Invoicing, Category, Currency |
| Services | Customer, Payment, Billing Period, Currency |
| Invoices | Customer, Invoice Date, Billed For, Currency |
| Payments | Customer, Payment Method, Date Received, Currency |

### Colour by Meaning

- **Gunmetal**: work in hand, and bank accounts.
- **Violet**: planned work and time (pipeline, services, hours), and cash.
- **Orange**: money waiting for you (to collect, unbilled, due bills), and spending.
- **Lime tint**: done or paid.
- A card never uses the background's own grey (`silver-100`), or it disappears into the screen.

### Account Cards

Home shows one card per account. One swipe moves one card, with a 12 gap and the next card showing at the edge. The swipe is a spring on the UI thread (`AccountCards`), because a snapping scroll view drops quick flicks when a frame is slow. Behind them is a geometric pattern, never an animal: tiles of quarter circles, leaves, rings and arcs on a square grid, climbing the bottom right corner in steps, one and two tones darker than the card. Banks take turns with four patterns and cash has its own (`mobile/src/lib/patterns.ts`).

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

## Android Release

`scripts/build-android.sh` generates the Android project, builds the signed APK and saves it as `release/Freelancer_Tracker_v<version>.apk`. It needs Java 17 and the Android SDK.

- `mobile/android` is generated and ignored by git. Change `mobile/app.json` instead.
- The signing key and passwords are read from `~/.android/freelancer-tracker/signing.properties`, outside the repo. Every update must use the same key, or phones refuse to install it over the old version.
- The APK is for 64-bit ARM phones only.
- Raise `version` and `android.versionCode` in `mobile/app.json` for each release.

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
| 11. Invoice Details by Currency | Claude | Bank, tax and payment fields change with the chosen currency, in onboarding, the bank form and the invoice PDF. UPI ID appears for INR only. | The agreed field list per currency is shown, saved and printed for all eight currencies. |
| Later | — | Family Sharing: one account shared with a relative, with View or Edit permission, on top of Online Sync. | — |

## December 21 follow-up: expense and cash flow model

The following rules supersede the earlier monthly-only expenses and per-currency
dashboard requirements. Each bank has its own native-currency opening balance
and optional dashboard visibility. Opening balances are entered on bank setup or
edit (or on the Payment Methods import sheet), never in Tracking Settings. The default
currency is a preference only. Old currency-level opening savings remain
unassigned until explicitly allocated to one or more banks of the same currency;
allocation atomically moves money from unassigned cash to that bank’s opening
balance, without creating income or expense. Receipts post to their actual bank; paid
expenses post to the selected bank; transfers debit the source and credit the
destination with the stored received amount. Transfer rates may be explicitly
entered or taken from the latest rate API; they are saved rather than revalued.
Expenses are individual purchases of three kinds: freelance operational,
project, or personal. One checkbox, Include in Quoted Fee (checked at first), decides
whether a project expense is included in the quote (reduces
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

- An invoice takes several receipts (changed December 22; it was one). Pending receipts do
  not affect cash or clear receivables and may be undated; a received receipt needs
  a valid calendar date. An incorrect received receipt is corrected by reversal.
- Projects support either a fixed quote or hours × rate. The quote is independent
  of project costs; included costs reduce net earnings; excluded costs are billed
  separately as reimbursements.
- The combined invoice freezes the billed service subtotal when saved so later
  service time logs and price changes cannot change project-credit allocation.
  Existing legacy invoices use the reconstructed service subtotal if available;
  immutable receipt credits are not rewritten.
- Reports are for one account, or for all accounts in one currency together
  (`accountReport`). The picker lists every account, then only the currencies that
  have an account; currencies are never added to each other. The lines add up from
  the opening balance to the current balance, and each month ends with its closing
  balance. Together, a transfer between two of the accounts is left out. Unpaid
  invoices count toward the account they ask to be paid into, outside the balance.
  Vendor bills have no account until paid, so what is owed stays on Home.
- Home bank cards respect per-account visibility. The financial overview on Home
  includes all accounts, with cash, receivables, payables and credits in
  their native currencies. Project contract balances include any open invoices
  and must not be added to accounts receivable. Transfers affect account cash
  movement but are not client income or expenses.
- Bank detail includes transaction history; due/overdue vendor bills appear in
  dashboard attention. Import preview applies the same SQL and repository rules
  as a real import inside a transaction that is rolled back.
- React Native uses HeroUI Native and existing controls, not Gluestack or
  handwritten component replicas. Visual/touch refinement and native device
  acceptance testing remain subsequent work.
