/**
 * Short-lived download links, behind POST /download { file, recaptcha }.
 *
 * CloudFront only serves the full-resolution photos and the WAVs to a signed
 * link, so nobody can script endless downloads of the site's biggest files. The
 * files are still free: this only checks that a person is asking, then hands
 * back a link that works for a minute.
 *
 * The gallery's own images (web/) and the email photos stay public.
 */
const { getSignedUrl } = require('@aws-sdk/cloudfront-signer');

/** MEDIA_URL is the CloudFront address; the key pair is the one it trusts for these folders. */
const { MEDIA_URL, SIGNING_KEY_ID, SIGNING_PRIVATE_KEY, RECAPTCHA_SECRET } = process.env;
const RECAPTCHA_SCORE_THRESHOLD = Number(process.env.RECAPTCHA_SCORE_THRESHOLD || 0.5);
const RECAPTCHA_ACTION = 'DOWNLOAD';

/** Long enough to start the download; one already running isn't cut off. */
const LINK_SECONDS = 60;

/** Only these two folders, so a link can't be made for anything else in the bucket. */
const FILE_PATTERN = /^(full\/[\w-]+\.jpg|audio-wav\/[\w-]+\.wav)$/;

const respond = (statusCode, body) => ({ statusCode, body: JSON.stringify(body) });

async function passesRecaptcha(token) {
    const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        body: new URLSearchParams({ secret: RECAPTCHA_SECRET, response: token }),
    });
    const data = await response.json();
    return Boolean(data.success) && data.action === RECAPTCHA_ACTION && data.score >= RECAPTCHA_SCORE_THRESHOLD;
}

exports.handler = async (event) => {
    let body;
    try {
        body = JSON.parse(event.body || '{}') ?? {};
    } catch {
        return respond(400, { message: 'Invalid JSON in the request body' });
    }

    const { file, recaptcha } = body;
    if (typeof file !== 'string' || !FILE_PATTERN.test(file)) return respond(400, { message: 'Unknown file.' });
    if (typeof recaptcha !== 'string' || !recaptcha) return respond(400, { message: 'Missing reCAPTCHA token.' });

    try {
        if (!(await passesRecaptcha(recaptcha))) return respond(403, { message: 'reCAPTCHA verification failed.' });
        const url = getSignedUrl({
            url: `${MEDIA_URL}/${file}`,
            keyPairId: SIGNING_KEY_ID,
            privateKey: SIGNING_PRIVATE_KEY,
            dateLessThan: new Date(Date.now() + LINK_SECONDS * 1000),
        });
        return respond(200, { url });
    } catch (error) {
        console.error('Download link error:', error);
        return respond(500, { message: 'Could not prepare the download.' });
    }
};
