export interface MessageCalendarDate {
  readonly key: string;
  readonly label: string;
}

/** Calendar day in the viewer's timezone, always based on the original creation timestamp. */
export function messageCalendarDate(timestamp: string, timeZone?: string): MessageCalendarDate | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const zone = timeZone ? { timeZone } : {};
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: '2-digit', day: '2-digit', ...zone,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(value => value.type === type)!.value;
  return {
    key: `${part('year')}-${part('month')}-${part('day')}`,
    label: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', ...zone }).format(date),
  };
}
