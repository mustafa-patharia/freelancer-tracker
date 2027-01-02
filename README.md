<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/cover-dark.png">
    <img src="docs/media/cover-light.png" alt="SYMBI. A part of your business." width="100%">
  </picture>

  <p><strong>Projects, quotations, invoices, expenses, stock and orders in one app, for solo owners and small businesses.</strong></p>
</div>

<img src="docs/media/readme/home.svg" alt="See your whole business at a glance. The app moves through Work, Money and the Dashboard." width="100%">

<img src="docs/media/readme/invoices.svg" alt="Bill every part of the job. Three invoice lines add up to one total." width="100%">

<p align="center">
  <img src="docs/media/readme/reports.svg" alt="28 reports to share as PDF or Excel, GST included." width="49%">
  <img src="docs/media/readme/reminders.svg" alt="It remembers, so you don't. 15 reminders, each with its own time." width="49%">
</p>

<img src="docs/media/readme/modules.svg" alt="Use only what you need. Module switches turn on and off." width="100%">

### And There Is More

- **Quotations:** send one as a PDF, record the approval, and invoice it in stages.
- **Stock and orders:** keep a catalog, raise sales and purchase orders, and see what is running low.
- **Eight currencies:** INR, AED, SAR, USD, CAD, AUD, EUR, and GBP.
- **Your data stays yours:** SYMBI works offline and keeps your records on your phone. You can lock the app, export a backup, or sync through your own Supabase project.
- **Ask AI, if you want to:** connect your own AI key and ask about your records. The app sends the data each question needs to the provider you choose.

<a href="https://github.com/mustafa-patharia/symbi/releases/latest"><img src="docs/media/readme/download.svg" alt="Get SYMBI for Android. Download the APK." width="100%"></a>

It needs a 64-bit ARM phone with Android 7.0 or later. An iOS build is pending, but you can run the app from source with Xcode.

## For Developers

Read the [specification](docs/SPEC.md), or see the [module map and status flows](docs/workflows.md).

<details>
<summary><strong>How the app is built</strong></summary>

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

### Run It Locally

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
