<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/cover-dark.png">
    <img src="docs/media/cover-light.png" alt="SYMBI. A part of your business." width="960">
  </picture>

  <p><strong>Projects, quotations, invoices, expenses, stock and orders in one app, for solo owners and small businesses.</strong></p>

  <p>
    <a href="https://github.com/mustafa-patharia/symbi/releases"><img alt="Browse releases" src="https://img.shields.io/badge/GitHub-Releases-B1FA63?style=for-the-badge&amp;logo=github&amp;labelColor=243837"></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-B2A1FF?style=for-the-badge&amp;labelColor=243837"></a>
  </p>

  <p><a href="#features">Features</a> · <a href="#availability">Availability</a> · <a href="#develop-locally">Development</a> · <a href="docs/SPEC.md">Specification</a></p>
</div>

## Features

[See the module map and status flows](docs/workflows.md).

| | What you can do |
| --- | --- |
| **Projects and services** | Track project fees, additional work, payment stages, recurring services, and billable hours. |
| **Quotations** | Send a quotation as a PDF, record the customer's approval, and invoice it in stages. |
| **Invoices** | Bill a project, its additional work, and its expenses as separate lines on one invoice. Share the PDF, record partial payments, and see what remains due. |
| **Money and expenses** | Manage bank and cash balances, log expenses, transfer funds, pay vendor bills, and track who owes whom. |
| **Stock and orders** | Keep a catalog of goods and services, raise sales and purchase orders, and track stock. |
| **Reports** | Create 28 reports, including Profit and Loss, Receivables Ageing, GST Summary, and Stock Summary. Share them as PDF or Excel. |
| **Reminders** | Choose from 15 reminders, such as unpaid invoices, bills due, month-end expenses, and low stock. |
| **Currencies** | Work in INR, AED, SAR, USD, CAD, AUD, EUR, and GBP. |
| **Data and privacy** | Work offline, lock the app using device authentication, import spreadsheets, and export a backup. |

Switch on the modules your business needs and hide the rest. Hidden modules keep their records.

SQLite keeps your records on your device by default. Optional sync uses your own Supabase project. The optional AI assistant sends the data needed for each question to the provider you connect.

<details>
<summary>How the app is built</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/architecture-dark.png">
  <img src="docs/diagrams/architecture.png" alt="Expo screens call the shared domain, PDF and data layers. The data layer uses on-device SQLite and can connect to Supabase, AI and exchange rate services.">
</picture>

- `mobile/` contains the Expo and React Native app, styled with HeroUI Native and Uniwind.
- `src/domain/` owns money calculations, including integer minor units and payment snapshots.
- `src/data/` owns the SQLite schema, repositories, imports, backups, and sync.
- `src/pdf/` renders invoices, quotations, and orders.
- `src/reports/` builds every report with its PDF and Excel files.
- `src/reminders/` decides which reminders are due.

</details>

## Availability

| Platform | How to try SYMBI |
| --- | --- |
| **iOS** | Run it from source with Xcode. A public iOS build is pending. |
| **Android** | Download the signed APK from the [v1.0.0 release](https://github.com/mustafa-patharia/symbi/releases/tag/v1.0.0). It needs a 64-bit ARM phone. |

See [Releases](https://github.com/mustafa-patharia/symbi/releases) for build details and installation instructions.

## Develop locally

Install [Bun](https://bun.sh) and Node.js with npm. Use Xcode on macOS for iOS development, or the Android SDK for Android development.

```bash
git clone https://github.com/mustafa-patharia/symbi.git
cd symbi
bun install
cd mobile
npm ci
```

Run `npm run ios` for the iOS simulator or `npm run android` for an Android emulator or connected device.

Run `bun test` and `bun run typecheck` from the repository root. Run `npm run typecheck` and `npm run lint` from `mobile/`.

To build a signed ARM64 APK, run `scripts/build-android.sh` from the root. It reads signing settings from `~/.android/freelancer-tracker/signing.properties` or the path set in `SIGNING_PROPERTIES` and writes the APK to `release/`.

## License

[MIT](LICENSE)
