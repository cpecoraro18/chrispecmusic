/**
 * Sends the gig alert emails. Run by EventBridge Scheduler, not API Gateway:
 *   { "kind": "monthly" }  on the 1st at 10 AM Chicago - shows this month
 *   { "kind": "weekly" }   Mondays at 10 AM Chicago   - shows in the next 7 days
 *
 * Either one sends nothing when there are no shows in its window, so fans hear
 * about a busy weekend once, and about an empty month not at all.
 *
 * The weekly email marks gigs created in Google Calendar after this month's
 * monthly email went out as "Just added", since monthly readers haven't seen them.
 *
 * The weekly email is skipped on a Monday that falls on the 1st-3rd: the
 * monthly email went out within the last three days and already listed that
 * week's shows.
 *
 * For testing, `{ "kind": "weekly", "onlyTo": "someone@example.com" }` sends to
 * that one (confirmed or not) address instead of the list, and `"dryRun": true`
 * logs what would be sent without sending anything.
 */
const google = require('google-auth-library');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');

const TABLE = process.env.TABLE_NAME || 'gig-alert-subscribers';
const FROM_ADDRESS = process.env.FROM_ADDRESS;
const CALENDAR_ID = process.env.CALENDAR_ID;
const GOOGLE_CREDENTIALS = JSON.parse(process.env.GOOGLE_CREDENTIALS || '{}');
const TZ = 'America/Chicago';
const SITE = 'https://chrispecmusic.com';
const API = 'https://api.chrispecmusic.com';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const ses = new SESv2Client({});

/* ---- Dates in Chicago -------------------------------------------------- */

/** The y/m/d (and weekday) a moment falls on in Chicago. */
function chicagoParts(date) {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-US', {
            timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short',
        }).formatToParts(date).map(({ type, value }) => [type, value])
    );
    return { year: +parts.year, month: +parts.month, day: +parts.day, weekday: parts.weekday };
}

/** Chicago's UTC offset at a moment, in ms (negative: Chicago is behind UTC). */
function chicagoOffset(date) {
    const p = Object.fromEntries(
        new Intl.DateTimeFormat('en-US', {
            timeZone: TZ, hourCycle: 'h23',
            year: 'numeric', month: 'numeric', day: 'numeric',
            hour: 'numeric', minute: 'numeric', second: 'numeric',
        }).formatToParts(date).map(({ type, value }) => [type, value])
    );
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
}

/** Midnight at the start of a Chicago calendar day, as a real instant. */
function chicagoMidnight(year, month, day) {
    const guess = Date.UTC(year, month - 1, day);
    const first = guess - chicagoOffset(new Date(guess));
    // Re-check at the result, in case a DST change falls in between.
    return new Date(guess - chicagoOffset(new Date(first)));
}

function windowFor(kind, now) {
    const { year, month, day } = chicagoParts(now);
    if (kind === 'monthly') {
        return {
            from: chicagoMidnight(year, month, 1),
            to: chicagoMidnight(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 1),
        };
    }
    const from = chicagoMidnight(year, month, day);
    const sevenDaysOn = new Date(Date.UTC(year, month - 1, day + 7));
    return {
        from,
        to: chicagoMidnight(sevenDaysOn.getUTCFullYear(), sevenDaysOn.getUTCMonth() + 1, sevenDaysOn.getUTCDate()),
    };
}

/* ---- Calendar ----------------------------------------------------------- */

async function fetchGigs(from, to) {
    const client = google.auth.fromJSON(GOOGLE_CREDENTIALS);
    client.scopes = ['https://www.googleapis.com/auth/calendar.readonly'];
    const { data } = await client.request({
        url: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
        method: 'GET',
        params: {
            singleEvents: true,
            orderBy: 'startTime',
            timeMin: from.toISOString(),
            timeMax: to.toISOString(),
        },
    });

    // Everything on the gigs calendar is public by design, so the emails list
    // exactly what the Events page shows. Only cancelled entries are dropped.
    return (data.items || []).filter((event) => event.status !== 'cancelled');
}

/** "Sean McKee Band" from "Sean McKee Band @ Rosa's Lounge". */
function act(event) {
    return (event.summary || '').split('@')[0].trim() || 'Live show';
}

/**
 * "Rosa's Lounge, Chicago, IL" from the calendar's full location. Venue, then
 * town and state, with the street, ZIP and country dropped: an email listing
 * wants where, not the full address (the site has the map).
 */
function where(event) {
    const parts = (event.location || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length && /^(usa|us|united states)$/i.test(parts[parts.length - 1])) parts.pop();
    if (!parts.length) return (event.summary || '').split('@')[1]?.trim() || '';

    const venue = parts[0];
    if (parts.length < 3) return parts.join(', ');
    const state = parts[parts.length - 1].replace(/\s+\d{5}(-\d{4})?$/, '');
    const town = parts[parts.length - 2];
    return `${venue}, ${town}, ${state}`;
}

/** "Fri, Dec 5 · 9 PM", or just the date for an all-day event. */
function when(event) {
    if (event.start?.date && !event.start?.dateTime) {
        const [y, m, d] = event.start.date.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', {
            timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric',
        });
    }
    const start = new Date(event.start.dateTime);
    const date = start.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
    const time = start.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).replace(':00', '');
    return `${date} · ${time}`;
}

/** The pieces of the HTML email's date column: { weekday: 'FRI', weekdayLong: 'Friday', day: '5', month: 'DEC', time: '9 PM' | '' }. */
function dateTile(event) {
    const allDay = event.start?.date && !event.start?.dateTime;
    const start = allDay
        ? new Date(Date.UTC(...event.start.date.split('-').map((n, i) => (i === 1 ? n - 1 : +n)), 12))
        : new Date(event.start.dateTime);
    const zone = allDay ? 'UTC' : TZ;
    const part = (opts) => start.toLocaleDateString('en-US', { timeZone: zone, ...opts });
    return {
        weekday: part({ weekday: 'short' }).toUpperCase(),
        weekdayLong: part({ weekday: 'long' }),
        day: part({ day: 'numeric' }),
        month: part({ month: 'short' }).toUpperCase(),
        time: allDay ? '' : start.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).replace(':00', ''),
    };
}

/* ---- Email -------------------------------------------------------------- */

/**
 * Header photos: 1200x630 JPGs in the bucket's email/ prefix, made from the
 * gallery's wide photos by scripts/make-email-photos.mjs, which also writes
 * this list. Each week gets the next one, so back-to-back emails differ.
 */
const PHOTOS = require('./email-photos.json');
const MEDIA = 'https://chrispecphotos.s3.us-east-2.amazonaws.com/email';

function photoFor(now) {
    const n = PHOTOS.length;
    if (!n) return null;
    // The gallery groups photos by venue, so walking it in order would send
    // the same venue several weeks running. Stepping by a stride that shares no
    // factor with n jumps around the list and still reaches every photo.
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    let stride = Math.max(1, Math.round(n * 0.38));
    while (gcd(stride, n) !== 1) stride += 1;
    const week = Math.floor(now.getTime() / (7 * 24 * 60 * 60 * 1000));
    return `${MEDIA}/${PHOTOS[(week * stride) % n]}.jpg`;
}

/**
 * The HTML email's colours: the site's palette (frontend/styles/main.css).
 * Email can't use CSS variables, and its translucent lines are pre-mixed here
 * (cream at 12% and 20% over Deep Daphne) because not every client blends rgba.
 */
const COLORS = {
    page: "#516371",      // --daphne, the page
    deep: "#34414B",      // --daphne-deep, the events sheet
    charcoal: "#2B2E31",  // --charcoal, header and footer
    accent: "#C2CED7",    // --daphne-light, the month
    cream: "#EFE8DC",     // --cream, text on the sheet
    creamSoft: "#CDCAC2", // --card-text-soft
    hairline: "#4B555C",  // between gigs
    divider: "#596268",   // beside the date
    white: "#FFFFFF",
    footer: "#A9ACB0",
};

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * When this month's monthly email went out: 10 AM Chicago on the 1st, the time
 * the gig-alerts-monthly schedule runs. Keep the two in step.
 */
function lastMonthlySend(now) {
    const { year, month } = chicagoParts(now);
    return new Date(chicagoMidnight(year, month, 1).getTime() + 10 * 60 * 60 * 1000);
}

/**
 * Whether a gig went into the calendar after this month's monthly email, so the
 * weekly one can flag it: people who read the monthly list haven't seen it.
 * Google's `created` is when the entry was first made; moving a gig's time
 * later doesn't count as new. If no monthly went out this month (there were no
 * gigs then), everything in the weekly genuinely is new to subscribers.
 */
function isNewSinceMonthly(event, now) {
    const created = event.created ? new Date(event.created) : null;
    return Boolean(created) && created > lastMonthlySend(now);
}

/**
 * Whether this month's monthly email actually went out. It only sends when
 * the month had gigs, so: did any of this month's gigs exist in the calendar
 * before it ran? Without one, nothing was announced, and calling every gig
 * "just added" would be noise.
 */
function monthlyWentOut(monthGigs, now) {
    const sentAt = lastMonthlySend(now);
    return monthGigs.some((g) => g.created && new Date(g.created) <= sentAt);
}

function compose(kind, gigs, now, { flagNew = false } = {}) {
    const monthName = now.toLocaleDateString('en-US', { timeZone: TZ, month: 'long' });
    const count = gigs.length === 1 ? '1 show' : `${gigs.length} shows`;

    const lines = gigs.map((g) => ({
        when: when(g),
        tile: dateTile(g),
        act: act(g),
        where: where(g),
        isNew: flagNew && isNewSinceMonthly(g, now),
    }));
    const added = lines.filter((l) => l.isNew).length;

    const heading = kind === 'monthly' ? `${monthName} shows` : 'This week';

    let subject;
    let intro;
    if (kind === 'monthly') {
        subject = `Shows in ${monthName}: ${count} - Chris Pecoraro`;
        intro = `Here's where I'm playing in ${monthName}:`;
    } else if (gigs.length === 1) {
        subject = `This week: ${act(gigs[0])} at ${where(gigs[0]).split(',')[0]}${added ? ' (just added)' : ''} - Chris Pecoraro`;
        intro = added ? `Just added since my monthly email, I'm playing this week:` : `I'm playing this week:`;
    } else {
        subject = `This week: ${count}${added ? ` (${added} just added)` : ''} - Chris Pecoraro`;
        intro = added === gigs.length
            ? `I'm playing ${gigs.length} shows this week, all added since my monthly email:`
            : added
                ? `I'm playing ${gigs.length} shows this week, including ${added === 1 ? 'one' : added} added since my monthly email:`
                : `I'm playing ${gigs.length} shows this week:`;
    }

    return { subject, heading, intro, lines, photo: photoFor(now) };
}

function render({ heading, intro, lines, photo }, token) {
    const unsubscribePage = `${SITE}/gig-alerts?unsubscribe=${token}`;
    const text = `Hi,

${intro}

${lines.map((l) => `${l.isNew ? 'JUST ADDED\n' : ''}${l.when}\n${l.act}${l.where ? ` - ${l.where}` : ''}`).join('\n\n')}

Details, maps and "add to calendar": ${SITE}/events

Hope to see you there!
Chris Pecoraro

--
You're getting this because you signed up for gig alerts at chrispecmusic.com.
Unsubscribe: ${unsubscribePage}
`;

    // Tables and inline styles throughout: it's what Gmail, Outlook and Apple
    // Mail all render the same. It copies the Events page: a charcoal header,
    // a Daphne page, and the gigs on a Deep Daphne sheet with a date column.
    //
    // Dark mode: the design is already dark, so it asks clients not to recolour
    // it (color-scheme), and for the Gmail app, which recolours anyway:
    //  - bg() repeats each background as a one-colour gradient. Gmail inverts
    //    background-color but leaves background-image alone.
    //  - txt() wraps light text in two blend layers (screen, then difference
    //    over black) that turn Gmail's darkened text back to light. The rules
    //    only match in Gmail (`u + .body`), and are a no-op on undarkened text.
    //  - nothing has dark text on a light fill: the button and the "just added"
    //    tag are outlined, like the site's Contact and filter buttons, since
    //    dark text there can't be protected.
    const C = COLORS;
    const FONT = "'Avenir Next',Avenir,'Segoe UI',Roboto,Arial,sans-serif";
    const bg = (c) => `background-color:${c};background-image:linear-gradient(${c},${c})`;
    const txt = (inner) => `<div class="gs"><div class="gd">${inner}</div></div>`;

    const rows = lines.map((l, i) => `
<tr><td style="padding:0 20px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse${i ? `;border-top:1px solid ${C.hairline}` : ''}">
<tr>
<td width="64" valign="middle" align="center" style="width:64px;padding:18px 0;border-right:1px solid ${C.divider};font-family:${FONT}">${txt(`
<div style="font-size:11px;font-weight:bold;letter-spacing:.1em;color:${C.accent}">${l.tile.month}</div>
<div style="font-size:30px;font-weight:bold;line-height:1.1;color:${C.cream}">${l.tile.day}</div>`)}
</td>
<td valign="middle" style="padding:18px 0 18px 20px;font-family:${FONT}">${txt(`
${l.isNew ? `<div style="display:inline-block;margin-bottom:6px;padding:2px 8px;border:1px solid ${C.cream};border-radius:5px;color:${C.cream};font-size:11px;font-weight:bold;letter-spacing:.08em">JUST ADDED</div>` : ''}
<div style="font-size:19px;font-weight:bold;color:${C.cream};line-height:1.3">${escapeHtml(l.act)}</div>
${l.where ? `<div style="font-size:15px;font-weight:bold;color:${C.cream};margin-top:2px">${escapeHtml(l.where)}</div>` : ''}
<div style="font-size:13px;color:${C.creamSoft};margin-top:4px">${escapeHtml(l.tile.weekdayLong)}${l.tile.time ? ` &middot; ${escapeHtml(l.tile.time)}` : ''}</div>`)}
</td>
</tr>
</table>
</td></tr>`).join('');

    const html = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>
:root { color-scheme: light dark; supported-color-schemes: light dark; }
u + .body .gs { background: #000; mix-blend-mode: screen; }
u + .body .gd { background: #000; mix-blend-mode: difference; }
</style>
</head>
<body class="body" style="margin:0;padding:0;${bg(C.page)}">
<div style="margin:0;padding:0;${bg(C.page)}">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;${bg(C.page)};font-family:${FONT};color:${C.white}">
<tr><td align="center" style="${bg(C.charcoal)};padding:22px 24px">
<a href="${SITE}" style="text-decoration:none"><img src="${MEDIA}/logo-white.png" width="150" alt="Chris Pec Music" style="display:block;width:150px;max-width:60%;height:auto;border:0;color:#ffffff;font-size:20px;font-weight:bold"></a>
</td></tr>
<tr><td align="center" style="padding:0">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;border-collapse:collapse">
${photo ? `<tr><td style="line-height:0;padding:0"><img src="${photo}" width="600" alt="Chris Pecoraro playing bass live" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>` : ''}
<tr><td align="center" style="padding:32px 20px 8px">${txt(`
<div style="font-size:12px;font-weight:bold;letter-spacing:.16em;text-transform:uppercase;color:${C.white}">Gig alert</div>
<div style="font-size:32px;font-weight:bold;line-height:1.2;color:${C.white};margin:6px 0 10px">${escapeHtml(heading)}</div>
<p style="font-size:16px;line-height:1.5;margin:0;color:${C.white}">${escapeHtml(intro)}</p>`)}
</td></tr>
<tr><td style="padding:20px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;${bg(C.deep)};border-radius:6px">
<tr><td style="height:8px;line-height:8px;font-size:0">&nbsp;</td></tr>${rows}
<tr><td style="height:8px;line-height:8px;font-size:0">&nbsp;</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:8px 20px 28px">
<a href="${SITE}/events" style="${bg(C.charcoal)};border:1px solid ${C.white};color:${C.white};text-decoration:none;padding:14px 26px;border-radius:6px;display:inline-block;font-weight:bold;font-size:15px">${txt('Details, maps &amp; add to calendar')}</a>
</td></tr>
<tr><td align="center" style="padding:0 20px 36px;font-size:16px;line-height:1.5;color:${C.white}">${txt(`
<span style="color:${C.white}">Hope to see you there!<br><b>Chris</b></span>`)}
</td></tr>
</table>
</td></tr>
<tr><td align="center" style="${bg(C.charcoal)};padding:20px 24px;color:${C.footer};font-size:12px;line-height:1.6;font-family:${FONT}">${txt(`
You're getting this because you signed up for gig alerts at <a href="${SITE}" style="color:${C.footer}">chrispecmusic.com</a>.<br>
<a href="${unsubscribePage}" style="color:${C.footer}">Unsubscribe</a>`)}
</td></tr>
</table>
</div>
</body></html>`;

    return { text, html };
}

async function confirmedSubscribers() {
    const people = [];
    let ExclusiveStartKey;
    do {
        const page = await db.send(new ScanCommand({
            TableName: TABLE,
            FilterExpression: '#s = :c',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: { ':c': 'confirmed' },
            ExclusiveStartKey,
        }));
        people.push(...(page.Items || []));
        ExclusiveStartKey = page.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return people;
}

async function sendOne(to, token, message) {
    const { text, html } = render(message, token);
    await ses.send(new SendEmailCommand({
        FromEmailAddress: `Chris Pecoraro <${FROM_ADDRESS}>`,
        Destination: { ToAddresses: [to] },
        ReplyToAddresses: [FROM_ADDRESS],
        Content: {
            Simple: {
                Subject: { Data: message.subject },
                Body: { Text: { Data: text }, Html: { Data: html } },
                // One-click unsubscribe from the mail app's own button (RFC 8058).
                // Gmail and Yahoo expect this on anything sent to a list.
                Headers: [
                    { Name: 'List-Unsubscribe', Value: `<${API}/alerts/unsubscribe?token=${token}>` },
                    { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' },
                ],
            },
        },
    }));
}

exports.handler = async (input = {}) => {
    const kind = input.kind === 'monthly' ? 'monthly' : 'weekly';
    const now = input.now ? new Date(input.now) : new Date();

    if (kind === 'weekly' && chicagoParts(now).day <= 3 && !input.onlyTo) {
        console.log('Skipped: the monthly email went out in the last three days.');
        return { sent: 0, reason: 'monthly-just-sent' };
    }

    const { from, to } = windowFor(kind, now);
    const gigs = await fetchGigs(from, to);
    console.log(`${kind}: ${gigs.length} gig(s) between ${from.toISOString()} and ${to.toISOString()}`);
    if (!gigs.length) return { sent: 0, reason: 'no-gigs' };

    let flagNew = false;
    if (kind === 'weekly') {
        const month = windowFor('monthly', now);
        flagNew = monthlyWentOut(await fetchGigs(month.from, month.to), now);
    }
    const message = compose(kind, gigs, now, { flagNew });
    const recipients = input.onlyTo
        ? [{ email: input.onlyTo, token: '0'.repeat(48) }]
        : await confirmedSubscribers();

    if (input.dryRun) {
        console.log(JSON.stringify({ subject: message.subject, recipients: recipients.length, ...render(message, 'TOKEN') }, null, 2));
        return { sent: 0, reason: 'dry-run', subject: message.subject, recipients: recipients.length };
    }

    let sent = 0;
    let failed = 0;
    for (const person of recipients) {
        try {
            await sendOne(person.email, person.token, message);
            sent += 1;
        } catch (error) {
            // One bad address mustn't stop the rest of the list.
            failed += 1;
            console.error(`Send failed for one subscriber: ${error.name}: ${error.message}`);
        }
    }

    console.log(JSON.stringify({
        _aws: {
            Timestamp: Date.now(),
            CloudWatchMetrics: [{
                Namespace: 'ChrisPecMusic/GigAlerts',
                Dimensions: [['Function']],
                Metrics: [{ Name: 'Sent', Unit: 'Count' }, { Name: 'SendFailed', Unit: 'Count' }],
            }],
        },
        Function: 'sendGigAlerts',
        Sent: sent,
        SendFailed: failed,
    }));
    return { sent, failed, subject: message.subject };
};
