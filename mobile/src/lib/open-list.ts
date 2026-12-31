import { router } from 'expo-router';

const TABS = { Projects: '/work', Services: '/work', Invoices: '/money', Payments: '/money', Expenses: '/money' } as const;

/** Opens one list in its tab. `at` makes the tab switch even if it was opened this way before. */
export const openList = (section: keyof typeof TABS) => router.navigate({ pathname: TABS[section], params: { section, at: String(Date.now()) } });
