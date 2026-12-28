export interface VideoBitrateRange {
  minimum: number
  maximum: number
  step: number
  default: number
}

// A missing ceiling or zero selects automatic mode. An older device may
// omit its range, in which case there is no local bound to enforce.
export function videoBitrateInRange(value: number | undefined, range: VideoBitrateRange | undefined): boolean {
  return value === undefined || value === 0 || !range
    || (Number.isInteger(value) && value >= range.minimum && value <= range.maximum)
}

export function videoBitratePresets(range: VideoBitrateRange | undefined): number[] {
  if (!range) return []
  return [...new Set([
    range.minimum, range.default, range.maximum,
    500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000,
    15000, 20000, 30000, 40000, 50000, 75000, 100000,
  ])].filter(value => Number.isInteger(value) && value > 0
    && value >= range.minimum && value <= range.maximum)
    .sort((a, b) => a - b)
}
