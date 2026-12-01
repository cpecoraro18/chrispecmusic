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

    return (data.items || []).filter((event) => {
        if (event.status === 'cancelled' || event.visibility === 'private') return false;
        // Anything written as private stays off the list.
        return !/\bprivate\b/i.test(`${event.summary || ''} ${event.description || ''}`);
    });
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

/* ---- Email -------------------------------------------------------------- */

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
        act: act(g),
        where: where(g),
        isNew: flagNew && isNewSinceMonthly(g, now),
    }));
    const added = lines.filter((l) => l.isNew).length;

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

    return { subject, intro, lines };
}

function render({ intro, lines }, token) {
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

    const rows = lines.map((l) => `
<tr><td style="padding:14px 0;border-top:1px solid #e3ddd2">
${l.isNew ? '<div style="display:inline-block;margin-bottom:6px;padding:2px 8px;border-radius:4px;background:#34414B;color:#ffffff;font-size:11px;font-weight:bold;letter-spacing:.08em">JUST ADDED</div>' : ''}
<div style="font-size:13px;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;color:#516371">${escapeHtml(l.when)}</div>
<div style="font-size:18px;font-weight:bold;color:#2B2E31;margin-top:2px">${escapeHtml(l.act)}</div>
${l.where ? `<div style="font-size:15px;color:#5b5f63">${escapeHtml(l.where)}</div>` : ''}
</td></tr>`).join('');

    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#2B2E31;max-width:520px">
<p>Hi,</p>
<p>${escapeHtml(intro)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:8px 0 24px">${rows}
<tr><td style="border-top:1px solid #e3ddd2"></td></tr></table>
<p><a href="${SITE}/events" style="background:#34414B;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;display:inline-block;font-weight:bold">Details, maps &amp; add to calendar</a></p>
<p>Hope to see you there!<br>Chris Pecoraro</p>
<p style="color:#8a8588;font-size:12px;margin-top:32px">You're getting this because you signed up for gig alerts at chrispecmusic.com.<br><a href="${unsubscribePage}" style="color:#8a8588">Unsubscribe</a></p>
</div>`;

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
