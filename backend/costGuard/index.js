/**
 * The site's spending shut-off. AWS has no built-in spending cap, so alarms and
 * the AWS budget call this function, and it turns off whatever could run up a bill:
 *
 *   photos  downloads from the public media bucket (gallery, WAVs, email photos)
 *   email   all sending from SES in this region (contact form and gig alerts)
 *
 * Nothing turns itself back on, because whatever caused the spike may still be
 * going. To restore, invoke this function with { "restore": "photos" },
 * { "restore": "email" } or { "restore": "all" }.
 *
 * Callers:
 *   CloudWatch alarms   invoke it directly; the alarm's name picks the target
 *   AWS Budgets         through the SNS topic `cost-guard`
 *   { "dryRun": true }  added to { "stop": ... } or { "restore": ... } changes nothing
 *
 * The AWS SDK comes with the Lambda runtime, so there is nothing to install.
 */
const { S3Client, PutPublicAccessBlockCommand } = require('@aws-sdk/client-s3');
const { SESClient, UpdateAccountSendingEnabledCommand } = require('@aws-sdk/client-ses');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const { BUCKET_NAME, ALERT_TOPIC_ARN } = process.env;
const TARGETS = ['photos', 'email'];

const s3 = new S3Client({});
const ses = new SESClient({});
const sns = new SNSClient({});

/**
 * RestrictPublicBuckets overrides the bucket's public-read policy without
 * editing it, so restoring is just clearing the flag. Blocked downloads are
 * 403s, which S3 doesn't bill to the bucket's owner.
 */
const setPhotosPublic = (isPublic) => s3.send(new PutPublicAccessBlockCommand({
    Bucket: BUCKET_NAME,
    PublicAccessBlockConfiguration: {
        BlockPublicAcls: false,
        IgnorePublicAcls: false,
        BlockPublicPolicy: false,
        RestrictPublicBuckets: !isPublic,
    },
}));

const setEmailEnabled = (Enabled) => ses.send(new UpdateAccountSendingEnabledCommand({ Enabled }));

const SWITCH = { photos: setPhotosPublic, email: setEmailEnabled };

function targetsFor(value) {
    if (value === 'all') return TARGETS;
    if (TARGETS.includes(value)) return [value];
    throw new Error(`Unknown target: ${value}`);
}

/** Works out what to do from whichever caller this is; null means ignore it. */
function parse(event) {
    if (event.restore) return { on: true, targets: targetsFor(event.restore), reason: 'Manual restore' };
    if (event.stop) return { on: false, targets: targetsFor(event.stop), reason: 'Manual stop' };

    if (event.alarmData) {
        const { alarmName, state } = event.alarmData;
        if (state?.value !== 'ALARM') return null;
        const target = TARGETS.find((name) => alarmName.startsWith(`cost-guard-${name}`));
        if (!target) throw new Error(`No target for alarm: ${alarmName}`);
        return { on: false, targets: [target], reason: `Alarm ${alarmName}: ${state.reason ?? ''}` };
    }

    // The only publisher on the cost-guard topic is AWS Budgets, at the shut-off
    // amount. It doesn't say what is costing money, so everything goes off.
    if (event.Records?.some((record) => record.Sns)) {
        return { on: false, targets: TARGETS, reason: 'The AWS budget reached its shut-off amount' };
    }
    throw new Error('Unrecognised event');
}

exports.handler = async (event) => {
    const action = parse(event);
    if (!action) return { ignored: true };

    const { on, targets, reason } = action;
    const verb = on ? 'turned back on' : 'SHUT OFF';
    if (event.dryRun) return { dryRun: true, on, targets, reason };

    // Each is tried even if another fails, and a failure is thrown at the end so
    // Lambda retries it. Both switches are safe to repeat.
    const results = await Promise.allSettled(targets.map((target) => SWITCH[target](on)));
    const failed = targets.filter((_, i) => results[i].status === 'rejected');
    results.forEach((r) => r.status === 'rejected' && console.error(r.reason));
    console.log(JSON.stringify({ on, targets, failed, reason }));

    const lines = targets.map((t) => `- ${t}: ${failed.includes(t) ? 'FAILED, still trying' : verb}`);
    await sns.send(new PublishCommand({
        TopicArn: ALERT_TOPIC_ARN,
        Subject: `chrispecmusic.com: ${targets.join(' and ')} ${verb}`,
        Message: `${lines.join('\n')}

Why: ${reason}
${on ? '' : `
"photos" is the gallery, the WAV downloads and the photos in gig alert emails.
"email" is the contact form and the gig alerts.

These stay off until someone turns them back on. Find out what caused the spike
first. Then run the costGuard function in AWS (us-east-2) with this test event:

  { "restore": "all" }
`}`,
    }));

    if (failed.length) throw new Error(`Could not switch: ${failed.join(', ')}`);
    return { on, targets };
};
