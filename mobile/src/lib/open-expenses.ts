import { router } from 'expo-router';

/** Expenses are a section of the Money tab. `at` makes it switch even if it was opened this way before. */
export const openExpenses = () => router.navigate({ pathname: '/money', params: { section: 'Expenses', at: String(Date.now()) } });
