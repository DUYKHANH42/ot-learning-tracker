export const DEFAULT_TIME_ZONE = 'Asia/Ho_Chi_Minh'
const DATE_LOCALE = 'vi-VN'

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0)
    return true
  } catch {
    return false
  }
}

export function dateKeyInTimeZone(value: string | Date, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return new Intl.DateTimeFormat(DATE_LOCALE, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
}

export function formatTimestamp(value: string | null | undefined, timeZone: string, includeTime = false): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    timeZone: isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE,
    day: '2-digit', month: '2-digit', year: 'numeric',
    ...(includeTime ? { hour: '2-digit' as const, minute: '2-digit' as const, hourCycle: 'h23' as const } : {}),
  }).format(date)
}

export function formatTime(value: string | null | undefined, timeZone: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    timeZone: isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE,
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date)
}

function localDateTimeParts(epochMs: number, timeZone: string): string[] {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(epochMs))
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return [get('year'), get('month'), get('day'), get('hour'), get('minute'), get('second')]
}

export function toDateTimeLocal(value: string, timeZone: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const [year, month, day, hour, minute] = localDateTimeParts(date.getTime(), isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE)
  return `${year}-${month}-${day}T${hour}:${minute}`
}

export function fromDateTimeLocal(value: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) throw new Error('Enter a valid date and time.')
  const target = match.slice(1).map(Number)
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE
  const desiredUtc = Date.UTC(target[0], target[1] - 1, target[2], target[3], target[4])
  const candidates = new Set<number>()

  // Sample offsets around the entered wall time; this handles daylight-saving changes
  // without changing the stored instant or applying the browser offset a second time.
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = desiredUtc + hours * 60 * 60 * 1000
    const [year, month, day, hour, minute, second] = localDateTimeParts(sample, zone).map(Number)
    const offset = Date.UTC(year, month - 1, day, hour, minute, second) - sample
    const candidate = desiredUtc - offset
    const parts = localDateTimeParts(candidate, zone).map(Number)
    if (parts[0] === target[0] && parts[1] === target[1] && parts[2] === target[2] && parts[3] === target[3] && parts[4] === target[4]) candidates.add(candidate)
  }
  if (!candidates.size) throw new Error('That local time does not exist in the selected timezone because of a clock change. Choose another time.')
  return new Date(Math.min(...candidates)).toISOString()
}
