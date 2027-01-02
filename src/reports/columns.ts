import type { Column } from './types'

export const text = (label: string): Column => ({ label, kind: 'text' })
export const date = (label: string): Column => ({ label, kind: 'date' })
export const money = (label: string): Column => ({ label, kind: 'money' })
export const number = (label: string): Column => ({ label, kind: 'number' })
export const percent = (label: string): Column => ({ label, kind: 'percent' })
