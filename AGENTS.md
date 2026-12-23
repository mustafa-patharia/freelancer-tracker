# Freelancer Tracker

- `mobile/` is the app: Expo, React Native, HeroUI Native and Uniwind. Read [mobile/AGENTS.md](mobile/AGENTS.md) before changing it. It uses npm (`package-lock.json`).
- `src/` is the logic the app imports: `domain` (calculations), `data` (SQLite schema, repositories, import, backup) and `pdf` (invoice HTML). Keep it free of React Native imports so its tests run in Bun.
- Money is stored in integer minor units and never converted between currencies. Received payments are immutable; correct them with a reversal.
- A schema change needs a new migration in `src/data/migrations`, and the table added to `src/data/backup`.
- The repository is public. Never commit real customer, bank or tax details, or API keys.

Before calling work done, run `bun test` and `bun run typecheck` here, then `npm run typecheck` and `npm run lint` in `mobile/`.
