// Pure zero-dependency timezone state shared between I18n and worker threads
// so background index workers never pull in the localization runtime.

let currentTimezone = '';

/** True if `tz` is an IANA zone Intl accepts (so date formatting won't throw). */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** IANA timezone (e.g. "Asia/Hong_Kong"), or '' to use the system zone.
 * Rejects anything Intl won't accept and falls back to the system zone. */
export function setTimezone(tz: string): void {
  const clean = typeof tz === 'string' ? tz.trim() : '';
  currentTimezone = clean && isValidTimeZone(clean) ? clean : '';
}

export function getTimezone(): string {
  return currentTimezone;
}
