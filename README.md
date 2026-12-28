<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/cover-dark.png">
    <img src="docs/media/cover-light.png" alt="Freelancer Tracker. Projects, invoices and money in one place." width="960">
  </picture>

  <p><strong>A local-first Android app for freelance work and finances.</strong></p>
  <p>Track what you quoted, what you billed, what arrived, and where it went.</p>

  <p>
    <a href="https://github.com/mustafa-patharia/freelancer-tracker/releases/tag/v1.2.3"><img alt="Get the Android preview" src="https://img.shields.io/badge/Android-Get_the_APK-B1FA63?style=for-the-badge&amp;logo=android&amp;logoColor=B1FA63&amp;labelColor=243837"></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-B2A1FF?style=for-the-badge&amp;labelColor=243837"></a>
  </p>

  <p><a href="#features">Features</a> · <a href="#install-on-android">Install</a> · <a href="#develop-locally">Development</a> · <a href="docs/SPEC.md">Specification</a></p>
</div>

## Features

| | What you can do |
| --- | --- |
| **Clients and work** | Track project quotes, milestones, recurring services, and billable hours. |
| **Invoices and receipts** | Create and share PDFs, record partial payments, and see what remains due. |
| **Accounts and spending** | Manage bank and cash balances, log expenses, transfer funds, and pay vendor bills. |
| **Reports and currencies** | Review monthly activity by account or currency. Work in INR, AED, SAR, USD, CAD, AUD, EUR, and GBP. |
| **Data and privacy** | Work offline with SQLite, lock the app using device authentication, and import spreadsheets or export a backup. |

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
- `src/pdf/` renders invoices and receipts.

</details>

## Install on Android

1. Open the [v1.2.3 Android preview](https://github.com/mustafa-patharia/freelancer-tracker/releases/tag/v1.2.3).
2. Under **Assets**, download `Freelancer_Tracker_v1.2.3.apk` for ARM64 Android devices.
3. Open the APK on your phone and follow Android’s installation prompts. If you already use the app, export a backup before upgrading.

The release page includes the build details and SHA-256 checksum.

## Develop locally

Install [Bun](https://bun.sh), Node.js with npm, and the Android SDK. Start an Android emulator or connect a device with USB debugging enabled.

```bash
git clone https://github.com/mustafa-patharia/freelancer-tracker.git
cd freelancer-tracker
bun install
cd mobile
npm ci
npm run android
```

Run `bun test` and `bun run typecheck` from the repository root. Run `npm run typecheck` and `npm run lint` from `mobile/`.

To build a signed ARM64 APK, run `scripts/build-android.sh` from the root. It reads signing settings from `~/.android/freelancer-tracker/signing.properties` or the path set in `SIGNING_PROPERTIES` and writes the APK to `release/`.

## License

[MIT](LICENSE)
