/**
 * Gig alerts: sign-up, confirmation and unsubscribe, behind
 *   POST /alerts/subscribe    { email, recaptcha }
 *   POST /alerts/confirm      { token }
 *   POST /alerts/unsubscribe  { token }  (or ?token=, for one-click unsubscribe)
 *
 * The emails themselves are sent by sendGigAlerts on a schedule.
 *
 * Double opt-in: signing up only stores the address as `pending` and emails a
 * confirmation link. Nobody receives a gig alert until they click it, so the
 * form can't be used to sign up someone else, and every address on the list is
 * one a person actually confirmed - which is what keeps SES's sending
 * reputation (and so the contact form's deliverability) intact.
 *
 * Confirm and unsubscribe are POSTs, never GETs. Mail scanners and link
 * previewers fetch every link in an email; a GET that unsubscribed would
 * quietly drop people. The emailed links go to a page on the site, which does
 * the POST from the browser.
 *
 * Responses never reveal whether an address is already on the list.
 */
const crypto = require('crypto');
const axios = require('axios');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
    DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, QueryCommand, ScanCommand,
} = require('@aws-sdk/lib-dynamodb');
const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');

const TABLE = process.env.TABLE_NAME || 'gig-alert-subscribers';
const FROM_ADDRESS = process.env.FROM_ADDRESS; // e.g. contact@chrispecmusic.com
const RECAPTCHA_SECRET = process.env.RECAPTCHA_SECRET;
const RECAPTCHA_SCORE_THRESHOLD = Number(process.env.RECAPTCHA_SCORE_THRESHOLD || 0.5);
/** Where "new subscriber" notices go; defaults to the sending address. */
const OWNER_ADDRESS = process.env.OWNER_ADDRESS || FROM_ADDRESS;
const SITE = 'https://chrispecmusic.com';

/** A pending sign-up isn't re-sent its confirmation more often than this. */
const RESEND_AFTER_MS = 10 * 60 * 1000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const ses = new SESv2Client({});

const respond = (statusCode, body) => ({ statusCode, body: JSON.stringify(body) });

/** Same embedded-metric format as sendContactEmail, so it can be alarmed on. */
function recordOutcome(metric, reason) {
    console.log(JSON.stringify({
        _aws: {
            Timestamp: Date.now(),
            CloudWatchMetrics: [{
                Namespace: 'ChrisPecMusic/GigAlerts',
                Dimensions: [['Function']],
                Metrics: [{ Name: metric, Unit: 'Count' }],
            }],
        },
        Function: 'gigAlerts',
        [metric]: 1,
        reason,
    }));
}

function parseBody(event) {
    try {
        return event.body ? JSON.parse(event.body) : {};
    } catch {
        return null;
    }
}

async function passesRecaptcha(token) {
    const { data } = await axios.post('https://www.google.com/recaptcha/api/siteverify', null, {
        params: { secret: RECAPTCHA_SECRET, response: token },
    });
    return Boolean(data.success) && data.score >= RECAPTCHA_SCORE_THRESHOLD;
}

async function findByToken(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return null;
    const { Items } = await db.send(new QueryCommand({
        TableName: TABLE,
        IndexName: 'token-index',
        KeyConditionExpression: '#t = :t',
        ExpressionAttributeNames: { '#t': 'token' },
        ExpressionAttributeValues: { ':t': token },
        Limit: 1,
    }));
    return Items?.[0] ?? null;
}

async function sendConfirmation(email, token) {
    const link = `${SITE}/gig-alerts?confirm=${token}`;
    await ses.send(new SendEmailCommand({
        FromEmailAddress: `Chris Pecoraro <${FROM_ADDRESS}>`,
        Destination: { ToAddresses: [email] },
        Content: {
            Simple: {
                Subject: { Data: 'Confirm your gig alerts - Chris Pec Music' },
                Body: {
                    Text: {
                        Data: `Hi,

Thanks for signing up for gig alerts! Please confirm your email address:

${link}

Once you do, you'll get a short email at the start of each month listing my upcoming shows, and a heads-up on Mondays for weeks with a gig. No shows coming up means no email.

If you didn't sign up, ignore this email and you won't hear from me again.

Chris Pecoraro
https://chrispecmusic.com
`,
                    },
                    Html: {
                        Data: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#2B2E31;max-width:520px">
<p>Hi,</p>
<p>Thanks for signing up for gig alerts! Please confirm your email address:</p>
<p style="margin:28px 0"><a href="${link}" style="background:#34414B;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;display:inline-block;font-weight:bold">Confirm my email</a></p>
<p>Once you do, you'll get a short email at the start of each month listing my upcoming shows, and a heads-up on Mondays for weeks with a gig. No shows coming up means no email.</p>
<p style="color:#6b6f73;font-size:14px">If you didn't sign up, ignore this email and you won't hear from me again.</p>
<p>Chris Pecoraro<br><a href="${SITE}" style="color:#516371">chrispecmusic.com</a></p>
</div>`,
                    },
                },
            },
        },
    }));
}

async function subscribe(body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
        return respond(400, { message: 'Please enter a valid email address.' });
    }
    if (!body.recaptcha) return respond(400, { message: 'Missing reCAPTCHA token.' });

    try {
        if (!(await passesRecaptcha(body.recaptcha))) {
            recordOutcome('Rejected', 'recaptcha');
            return respond(400, { message: 'reCAPTCHA verification failed.' });
        }
    } catch (error) {
        console.error('reCAPTCHA error:', error.message);
        recordOutcome('Failure', 'recaptcha_unreachable');
        return respond(500, { message: 'Unable to verify the request.' });
    }

    const { Item: existing } = await db.send(new GetCommand({ TableName: TABLE, Key: { email } }));

    // Already confirmed: say "check your inbox" like everyone else, and send
    // nothing. Re-sending would let anyone spam a subscriber with confirmations.
    if (existing?.status === 'confirmed') return respond(200, { status: 'success' });

    if (existing?.status === 'pending' && Date.now() - existing.updatedAt < RESEND_AFTER_MS) {
        return respond(200, { status: 'success' });
    }

    const token = existing?.token ?? crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    await db.send(new PutCommand({
        TableName: TABLE,
        Item: {
            email,
            token,
            status: 'pending',
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
        },
    }));

    try {
        await sendConfirmation(email, token);
        recordOutcome('ConfirmationSent', 'sent');
    } catch (error) {
        console.error('SES error:', error.message);
        recordOutcome('Failure', 'ses_error');
        return respond(500, { message: 'Could not send the confirmation email.' });
    }
    return respond(200, { status: 'success' });
}

async function confirmedSubscribers() {
    const items = [];
    let ExclusiveStartKey;
    do {
        const page = await db.send(new ScanCommand({
            TableName: TABLE,
            FilterExpression: '#s = :c',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: { ':c': 'confirmed' },
            ExclusiveStartKey,
        }));
        items.push(...(page.Items ?? []));
        ExclusiveStartKey = page.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

const chicagoDate = (ms) => new Date(ms).toLocaleDateString('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: 'short', day: 'numeric',
});

/**
 * Tells Chris someone new confirmed, with the whole confirmed list. Plain text
 * only, so a subscriber's address can never inject markup into his inbox.
 */
async function notifyOwner(newEmail) {
    const subscribers = await confirmedSubscribers();
    const list = subscribers
        .map((s, i) => `${i + 1}. ${s.email}  (confirmed ${chicagoDate(s.updatedAt)})`)
        .join('\n');
    await ses.send(new SendEmailCommand({
        FromEmailAddress: `Chris Pec Music website <${FROM_ADDRESS}>`,
        Destination: { ToAddresses: [OWNER_ADDRESS] },
        Content: {
            Simple: {
                Subject: { Data: `New gig alert subscriber (${subscribers.length} total)` },
                Body: {
                    Text: {
                        Data: `${newEmail} just confirmed their gig alert sign-up.

All ${subscribers.length} confirmed subscribers, newest first:

${list}
`,
                    },
                },
            },
        },
    }));
}

async function setStatus(token, status) {
    const item = await findByToken(token);
    if (!item) return respond(404, { status: 'invalid' });

    await db.send(new UpdateCommand({
        TableName: TABLE,
        Key: { email: item.email },
        UpdateExpression: 'SET #s = :s, updatedAt = :now',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':s': status, ':now': Date.now() },
    }));
    recordOutcome(status === 'confirmed' ? 'Confirmed' : 'Unsubscribed', 'ok');

    // Only on a real new confirm: re-opening the confirm link mustn't re-notify.
    // A failure here is logged and never affects the subscriber's response.
    if (status === 'confirmed' && item.status !== 'confirmed') {
        try {
            await notifyOwner(item.email);
            recordOutcome('OwnerNotified', 'sent');
        } catch (error) {
            console.error('Owner notification error:', error.message);
            recordOutcome('OwnerNotifyFailed', 'ses_or_scan_error');
        }
    }
    return respond(200, { status });
}

exports.handler = async (event) => {
    try {
        const path = event.rawPath || event.requestContext?.http?.path || '';
        const body = parseBody(event);
        if (body === null) return respond(400, { message: 'Invalid JSON in the request body' });

        if (path.endsWith('/alerts/subscribe')) return await subscribe(body);
        if (path.endsWith('/alerts/confirm')) return await setStatus(body.token, 'confirmed');
        if (path.endsWith('/alerts/unsubscribe')) {
            // Mail apps' one-click unsubscribe (RFC 8058) POSTs to the URL in the
            // List-Unsubscribe header, with the token in the query string.
            const token = body.token ?? event.queryStringParameters?.token;
            return await setStatus(token, 'unsubscribed');
        }
        return respond(404, { message: 'Not found' });
    } catch (error) {
        console.error('Unexpected error:', error);
        recordOutcome('Failure', 'unexpected');
        return respond(500, { message: 'Something went wrong.' });
    }
};
