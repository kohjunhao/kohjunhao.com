// The time in Singapore. No imports: the tests load this file straight into Node.

export const MINUTES_PER_DAY = 1440;

/** `21:04` */
export function clock(minute: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minute / 60))}:${pad(Math.round(minute) % 60)}`;
}

/**
 * The minute of the day it is in Singapore, 0 to 1439.
 *
 * components/front.ts inlines this function's source in a script that sets the page to day or
 * night before React loads, so nothing in here may refer to a name outside the function.
 */
export function singaporeMinute(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Singapore",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (part("hour") % 24) * 60 + part("minute");
}
