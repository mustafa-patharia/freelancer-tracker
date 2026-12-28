<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/cover-dark.png">
    <img src="docs/media/cover-light.png" alt="Toucan. Your freelance companion." width="960">
  </picture>

  <p><strong>A companion for freelancers on iOS and Android.</strong></p>
  <p>Manage client work, send invoices, and see what you’re owed and what you’ve been paid.</p>

  <p>
    <a href="https://github.com/mustafa-patharia/freelancer-tracker/releases"><img alt="Browse releases" src="https://img.shields.io/badge/GitHub-Releases-B1FA63?style=for-the-badge&amp;logo=github&amp;labelColor=243837"></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-B2A1FF?style=for-the-badge&amp;labelColor=243837"></a>
  </p>

  <p><a href="#features">Features</a> · <a href="#availability">Availability</a> · <a href="#develop-locally">Development</a> · <a href="docs/SPEC.md">Specification</a></p>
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

## Availability

| Platform | How to try Toucan |
| --- | --- |
| **iOS** | Run it from source with Xcode. A public iOS build is pending. |
| **Android** | Download the signed APK from the [v1.2.3 Android preview](https://github.com/mustafa-patharia/freelancer-tracker/releases/tag/v1.2.3). This earlier build installs as **Freelancer Tracker**. |

See [Releases](https://github.com/mustafa-patharia/freelancer-tracker/releases) for build details and installation instructions.

## Develop locally

Install [Bun](https://bun.sh) and Node.js with npm. Use Xcode on macOS for iOS development, or the Android SDK for Android development.

```bash
git clone https://github.com/mustafa-patharia/freelancer-tracker.git
cd freelancer-tracker
bun install
cd mobile
npm ci
```

Run `npm run ios` for the iOS simulator or `npm run android` for an Android emulator or connected device.

Run `bun test` and `bun run typecheck` from the repository root. Run `npm run typecheck` and `npm run lint` from `mobile/`.

To build a signed ARM64 APK, run `scripts/build-android.sh` from the root. It reads signing settings from `~/.android/freelancer-tracker/signing.properties` or the path set in `SIGNING_PROPERTIES` and writes the APK to `release/`.

## License

[MIT](LICENSE)
