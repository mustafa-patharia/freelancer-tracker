import { roundDecimal } from './money'
import type { Service, ServiceTimeLog } from './types'

export function calculateService(service: Service, logs: readonly ServiceTimeLog[]) {
  const validLogs = logs.filter(log =>
    log.service_id === service.id && log.work_date && Number.isFinite(log.hours) && log.hours > 0,
  )
  const hours_utilized = validLogs.length
    ? validLogs.reduce((total, log) => total + log.hours, 0)
    : null
  const bill_hours = hours_utilized ?? service.manual_billable_hours
  const standard_hours = service.hours_reserved ?? bill_hours
  const excess_hours = bill_hours == null ? null : roundDecimal(
    service.hours_reserved == null ? 0 : Math.max(0, bill_hours - service.hours_reserved), 8,
  )
  const excess = excess_hours ?? 0
  const requires_excess_rate = excess > 0 && service.excess_hourly_rate == null
  const canCalculate = standard_hours != null &&
    (standard_hours <= 0 || service.hourly_rate != null) && !requires_excess_rate
  const amount = service.fixed_fee ?? (canCalculate
    ? roundDecimal(standard_hours * (service.hourly_rate ?? 0) + excess * (service.excess_hourly_rate ?? 0))
    : null)
  return { hours_utilized, bill_hours, excess_hours, standard_hours, amount, requires_excess_rate }
}
