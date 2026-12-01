const AWS = require('aws-sdk');
const axios = require('axios');

const EMAIL_ADDRESS = process.env.EMAIL_ADDRESS;
const RECAPTCHA_KEY = process.env.RECAPTCHA_KEY;
const RECAPTCHA_SECRET = process.env.RECAPTCHA_SECRET;
const AWS_REGION = process.env.AWS_REGION || 'us-east-2';
const RECAPTCHA_SCORE_THRESHOLD = process.env.RECAPTCHA_SCORE_THRESHOLD || 0.5;

const ses = new AWS.SES({ region: AWS_REGION });

// Caps on what a single submission can contain. Without these a bot can POST a
// multi-megabyte body, which SES would reject anyway but only after we have
// paid for the reCAPTCHA round trip and the invocation time.
const MAX_LENGTHS = {
    name: 100,
    email: 254, // the maximum length of an address per RFC 5321
    message: 5000,
};

// Deliberately loose: the address is used as the Reply-To, so it only has to be
// well-formed enough that SES will accept it. Anything stricter starts
// rejecting real addresses.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const METRIC_NAMESPACE = 'ChrisPecMusic/ContactForm';

/**
 * Records an outcome as a CloudWatch metric so it can be alarmed on.
 *
 * This exists because every error below is caught and returned as a 500
 * response, which Lambda counts as a *successful* invocation — the built-in
 * `Errors` metric stays at zero while every inquiry on the site fails. An alarm
 * on `Errors` would never fire for the one thing worth being woken up for.
 *
 * Uses CloudWatch's embedded metric format: a log line in this shape is turned
 * into a metric automatically, so there is no SDK call to make, nothing extra
 * to install, and no added latency on the request. `reason` is a plain property
 * rather than a dimension, so a new failure kind cannot multiply the number of
 * billed metrics.
 */
function recordOutcome(metric, reason) {
    console.log(JSON.stringify({
        _aws: {
            Timestamp: Date.now(),
            CloudWatchMetrics: [{
                Namespace: METRIC_NAMESPACE,
                Dimensions: [['Function']],
                Metrics: [{ Name: metric, Unit: 'Count' }],
            }],
        },
        Function: 'sendContactEmail',
        [metric]: 1,
        reason,
    }));
}

/**
 * reCAPTCHA error codes that mean *our* configuration is broken rather than
 * that the submitter is a bot. These matter more than any other failure here:
 * if the secret is rotated or unset, Google returns success:false for every
 * request, and without this distinction each genuine inquiry is silently
 * written off as spam with a 400 and nothing to alarm on.
 */
const RECAPTCHA_CONFIG_ERRORS = new Set([
    'missing-input-secret',
    'invalid-input-secret',
    'bad-request',
]);

/**
 * The confirmation a visitor gets right after submitting the form.
 *
 * Fixed text on purpose: nothing the visitor typed (name, message, link) is
 * echoed back. The form lets anyone enter any address, so an auto-reply that
 * repeated their input would let a spammer send their own text, from this
 * domain, to whoever they liked. With fixed text the worst they can do is make
 * a stranger receive one polite "thanks", and reCAPTCHA plus the API's rate
 * limit keep even that small.
 *
 * Prices are linked rather than written in, so they can't drift from the site.
 */
const AUTO_REPLY_SUBJECT = 'Thanks for reaching out - Chris Pec Music';
const AUTO_REPLY_TEXT = `Hi,

Thanks for getting in touch! Your message came through, and I'll get back to you personally within a day, usually sooner.

While you wait:
- Session pricing and what's included: https://chrispecmusic.com/book-session
- Hear my bass work: https://chrispecmusic.com/portfolio

If you have a demo, chart or reference track you didn't include, just reply to this email with a link.

Talk soon,
Chris Pecoraro
Session bassist, Chicago
https://chrispecmusic.com
`;

async function sendAutoReply(to) {
    try {
        await ses.sendEmail({
            Destination: { ToAddresses: [to] },
            ReplyToAddresses: [EMAIL_ADDRESS],
            Message: {
                Body: { Text: { Data: AUTO_REPLY_TEXT } },
                Subject: { Data: AUTO_REPLY_SUBJECT },
            },
            Source: `Chris Pecoraro <${EMAIL_ADDRESS}>`,
        }).promise();
        recordOutcome('AutoReplySent', 'sent');
    } catch (error) {
        // Expected while SES is still in sandbox mode (it can only send to
        // verified addresses). Logged and counted, never surfaced to the visitor.
        console.error('Auto-reply failed:', error.message);
        recordOutcome('AutoReplyFailed', error.code || 'ses_error');
    }
}

exports.handler = async (event) => {
    try {
        let body;
        try {
            body = JSON.parse(event.body);
        } catch (error) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: 'Invalid JSON in the request body', error: error.message })
            };
        }

        // Check if required fields are missing
        if (!body.email || !body.message || !body.recaptcha) {
            console.error('Missing required form data:', body);
            return {
                statusCode: 400,
                body: JSON.stringify({ message: 'Missing email, message, or reCAPTCHA response in form data' })
            };
        }

        // The name input carries `required`, but the form is `novalidate` and
        // nothing checks it before submitting, so an empty name genuinely does
        // reach here. Treat it as optional rather than reject a real inquiry
        // over a field the visitor was never actually forced to fill in.
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const email = String(body.email).trim();
        const message = String(body.message).trim();

        const tooLong = Object.entries({ name, email, message })
            .find(([field, value]) => value.length > MAX_LENGTHS[field]);

        if (tooLong) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: `The ${tooLong[0]} field is too long (max ${MAX_LENGTHS[tooLong[0]]} characters)`
                })
            };
        }

        if (!EMAIL_PATTERN.test(email)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: 'Invalid email address' })
            };
        }

        // Verify reCAPTCHA
        try {
            const response = await axios.post('https://www.google.com/recaptcha/api/siteverify', null, {
                params: {
                    secret: RECAPTCHA_SECRET,
                    response: body.recaptcha
                }
            });

            const data = response.data;

            const configError = (data['error-codes'] || []).find((code) => RECAPTCHA_CONFIG_ERRORS.has(code));
            if (configError) {
                console.error('reCAPTCHA is misconfigured:', data['error-codes']);
                recordOutcome('Failure', `recaptcha_${configError}`);
                return {
                    statusCode: 500,
                    body: JSON.stringify({ status: 'error', message: 'Unable to verify the request' })
                };
            }

            if (!data.success || data.score < RECAPTCHA_SCORE_THRESHOLD) {
                // A rejected submission is the system working, not a failure, so
                // it is counted separately and never alarms.
                recordOutcome('Rejected', 'recaptcha_score');
                return {
                    statusCode: 400,
                    body: JSON.stringify({ message: 'reCAPTCHA verification failed' })
                };
            }
        } catch (error) {
            // Google being unreachable is our problem, not the submitter's:
            // it blocks every legitimate inquiry for as long as it lasts.
            console.error('reCAPTCHA verification error:', error);
            recordOutcome('Failure', 'recaptcha_unreachable');
            return {
                statusCode: 500,
                body: JSON.stringify({ status: 'error', message: 'Unable to verify the request' })
            };
        }

        // Send email using SES.
        //
        // Source has to stay as the verified sender address — SES will not send
        // on behalf of an arbitrary submitter — so the visitor's address goes in
        // ReplyToAddresses instead. Without it, hitting Reply in a mail client
        // replies to Chris rather than to the person who filled in the form.
        const subjectName = name
            ? ` from ${name.replace(/[\r\n]+/g, ' ')}` // never let a newline reach a header
            : '';

        const params = {
            Destination: {
                ToAddresses: [EMAIL_ADDRESS]
            },
            ReplyToAddresses: [email],
            Message: {
                Body: {
                    Text: {
                        Data: `You have a new booking inquiry from your website.\n\nFrom: ${name || 'Not provided'}\nReply to: ${email}\n\nMessage:\n${message}`
                    }
                },
                Subject: { Data: `New Booking Inquiry${subjectName} - Chris Pec Music` }
            },
            Source: EMAIL_ADDRESS
        };

        try {
            await ses.sendEmail(params).promise();
        } catch (error) {
            console.error('SES error:', error);
            recordOutcome('Failure', 'ses_error');
            return {
                statusCode: 500,
                body: JSON.stringify({
                    status: "error",
                    message: 'Error sending email',
                    error: error.message || 'An unknown error occurred with SES'
                })
            };
        }

        // Counted as well as the failures: an alarm that has never fired looks
        // identical to one that is broken, and this is what proves the metric
        // pipeline is alive.
        recordOutcome('Success', 'sent');

        // Only after the inquiry itself is safely in Chris's inbox. A failed
        // auto-reply must never turn a delivered inquiry into an error.
        await sendAutoReply(email);

        return {
            statusCode: 200,
            body: JSON.stringify({
                status: "success",
                message: 'Email sent successfully'
            })
        };

    } catch (error) {
        console.error('Unexpected error:', error);
        recordOutcome('Failure', 'unexpected');
        return {
            statusCode: 500,
            body: JSON.stringify({ 
                status: "error",
                message: 'Error sending email',
                error: error.message || 'An unknown error occurred'
            })
        };
    }
};
