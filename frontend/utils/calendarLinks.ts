/**
 * "Add to calendar" for a single gig: a Google Calendar link, and an .ics file
 * for everything else (Apple Calendar, Outlook, most Android calendars).
 *
 * Built entirely in the browser from the event the page already has, so there's
 * no endpoint to call and nothing to keep in sync: if the gig moves in Google
 * Calendar, the page shows the new time and the button adds the new time.
 */
import type { FormattedEvent } from './events';

/**
 * Assumed set length when the calendar entry has no end time. A calendar entry
 * has to end somewhere, and two hours is a typical club set.
 */
const DEFAULT_LENGTH_MS = 2 * 60 * 60 * 1000;

type CalendarEventFields = Pick<
  FormattedEvent,
  'id' | 'act' | 'venue' | 'start' | 'endsAt' | 'end' | 'allDay' | 'description' | 'mapQuery'
>;

const pad = (n: number) => String(n).padStart(2, '0');

/** 20261212T020000Z: the UTC form both Google and .ics accept for a timed event. */
function utcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * 20261212: an all-day date. Read from local fields because all-day dates are
 * built in local time (see parseDateOnly in events.ts), so these are the date
 * Google stored, wherever the visitor is.
 */
function dayStamp(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/** Start and end in calendar format. All-day ends are exclusive in both formats. */
function range(event: CalendarEventFields): { start: string; end: string } | null {
  if (!event.start) return null;

  if (event.allDay) {
    const lastDay = event.end ?? event.start;
    const dayAfter = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate() + 1);
    return { start: dayStamp(event.start), end: dayStamp(dayAfter) };
  }

  const endsAt = event.endsAt ?? new Date(event.start.getTime() + DEFAULT_LENGTH_MS);
  return { start: utcStamp(event.start), end: utcStamp(endsAt) };
}

function title(event: CalendarEventFields): string {
  return event.venue ? `${event.act} at ${event.venue}` : event.act;
}

/** The gig's own notes, then the link back to its page. */
function details(event: CalendarEventFields, pageUrl: string): string {
  return [event.description.trim(), pageUrl].filter(Boolean).join('\n\n');
}

/** Opens Google Calendar's "new event" screen with everything filled in. */
export function googleCalendarUrl(event: CalendarEventFields, pageUrl: string): string | null {
  const dates = range(event);
  if (!dates) return null;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title(event),
    dates: `${dates.start}/${dates.end}`,
    details: details(event, pageUrl),
    // The full calendar location rather than the trimmed display address, so
    // the calendar app's own map link finds the place.
    location: event.mapQuery,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Text values in .ics escape backslashes, semicolons, commas and newlines. */
function icsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Lines longer than 75 octets must be folded (RFC 5545): broken up, with each
 * continuation starting with a space. Measured in bytes, not characters, so a
 * venue name with accents can't produce an over-long line.
 */
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const pieces: string[] = [];
  let current = '';
  for (const char of line) {
    const limit = pieces.length ? 74 : 75; // continuation lines lose one to the space
    if (encoder.encode(current + char).length > limit) {
      pieces.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  pieces.push(current);
  return pieces.join('\r\n ');
}

/** The .ics file's contents, or null for an event with no date. */
export function icsContent(event: CalendarEventFields, pageUrl: string): string | null {
  const dates = range(event);
  if (!dates) return null;

  const valueType = event.allDay ? ';VALUE=DATE' : '';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//chrispecmusic.com//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    // Stable per gig, so adding the same gig twice updates rather than duplicates
    // in calendars that honour it.
    `UID:${icsText(event.id)}@chrispecmusic.com`,
    `DTSTAMP:${utcStamp(new Date())}`,
    `DTSTART${valueType}:${dates.start}`,
    `DTEND${valueType}:${dates.end}`,
    `SUMMARY:${icsText(title(event))}`,
    event.mapQuery ? `LOCATION:${icsText(event.mapQuery)}` : '',
    `DESCRIPTION:${icsText(details(event, pageUrl))}`,
    `URL:${pageUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return lines.map(fold).join('\r\n') + '\r\n';
}

/**
 * A data: URL rather than a blob: URL. iOS Safari hands a text/calendar data
 * URL straight to the Calendar app's "Add event" sheet, where a blob URL just
 * downloads a file nobody opens.
 */
export function icsDataUrl(event: CalendarEventFields, pageUrl: string): string | null {
  const ics = icsContent(event, pageUrl);
  return ics ? `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}` : null;
}
