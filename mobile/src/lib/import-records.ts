import type { ImportRecord } from '../../../src/data/import';

let shown: { name: string; records: ImportRecord[] } | null = null;

/** The rows live only in memory, so the import hands them to the list screen here. */
export const showImportRecords = (name: string, records: ImportRecord[]) => { shown = { name, records }; };
export const shownImportRecords = () => shown;
