import type { AppData } from './app-data';

const ONBOARDED_KEY = 'onboarding_done';

/** Shown once, on an empty app. Anyone with existing or restored records goes straight to Home. */
export function needsOnboarding({ repos }: AppData) {
  return repos.settings.get(ONBOARDED_KEY) !== '1' && !repos.settings.get('name')?.trim()
    && !repos.bankAccounts.list().length && !repos.customers.list().length;
}

export function finishOnboarding({ repos }: AppData) {
  repos.settings.set(ONBOARDED_KEY, '1');
}
