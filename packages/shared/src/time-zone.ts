/** True when `value` is an IANA time zone the runtime knows, such as `Asia/Manila`. */
export function isValidTimeZone(value: string): boolean {
  if (value.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
