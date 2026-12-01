#!/usr/bin/env node
/**
 * Makes the header photos for the gig alert emails.
 *
 * For every landscape or feature photo in photo-order.json that isn't in the
 * bucket's email/ prefix yet, it downloads the full-size JPG, crops it to a
 * 1200x630 JPG (email clients can't all show WebP, and a fixed size means no
 * client has to scale it), uploads it to email/, then rewrites
 * backend/sendGigAlerts/email-photos.json, the list the Lambda rotates through.
 * Deploy the Lambda (push to main) for a new photo to be used.
 *
 * Also uploads the white logo the emails' header uses, as a PNG, if missing.
 *
 *   node scripts/make-email-photos.mjs            make what's missing
 *   node scripts/make-email-photos.mjs --dry-run  show what it would do
 *
 * Needs ImageMagick (`magick`) and the AWS CLI, like upload-photo.mjs.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORDER_FILE = join(ROOT, 'backend/getWebsitePhotos/photo-order.json');
const LIST_FILE = join(ROOT, 'backend/sendGigAlerts/email-photos.json');
const LOGO = join(ROOT, 'frontend/public/img/CPMusic-Logo-White.webp');
const BUCKET = 'chrispecphotos';
const WIDE = new Set(['landscape', 'feature']);
const dryRun = process.argv.includes('--dry-run');

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
// `aws s3 ls` exits 1 for an empty prefix, which the first run is.
let listing = '';
try { listing = run('aws', ['s3', 'ls', `s3://${BUCKET}/email/`]); } catch { /* nothing there yet */ }
const have = new Set(listing.split('\n').map((l) => l.trim().split(/\s+/).pop()).filter(Boolean));
const upload = (file, key, type) => {
  console.log(`  ${dryRun ? 'would upload' : 'uploading'} ${key}`);
  if (!dryRun) {
    run('aws', ['s3', 'cp', file, `s3://${BUCKET}/${key}`, '--content-type', type, '--cache-control', 'public, max-age=31536000']);
  }
};

const work = mkdtempSync(join(tmpdir(), 'email-photos-'));
try {
  if (!have.has('logo-white.png')) {
    const png = join(work, 'logo-white.png');
    run('magick', [LOGO, '-resize', '360x120>', png]);
    upload(png, 'email/logo-white.png', 'image/png');
  }

  const wide = JSON.parse(readFileSync(ORDER_FILE, 'utf8')).filter((e) => WIDE.has(e.shape)).map((e) => e.name);
  for (const name of wide) {
    if (have.has(`${name}.jpg`)) continue;
    console.log(name);
    const full = join(work, `${name}-full.jpg`);
    const out = join(work, `${name}.jpg`);
    if (dryRun) { upload(out, `email/${name}.jpg`, 'image/jpeg'); continue; }
    run('aws', ['s3', 'cp', `s3://${BUCKET}/full/${name}.jpg`, full, '--only-show-errors']);
    run('magick', [full, '-auto-orient', '-resize', '1200x630^', '-gravity', 'center', '-extent', '1200x630',
      '-strip', '-sampling-factor', '4:2:0', '-interlace', 'JPEG', '-quality', '80', out]);
    upload(out, `email/${name}.jpg`, 'image/jpeg');
    rmSync(full);
  }

  // Gallery order, so the rotation follows the order the gallery was curated in.
  if (!dryRun) writeFileSync(LIST_FILE, JSON.stringify(wide, null, 2) + '\n');
  console.log(`\n${wide.length} photos in email-photos.json${dryRun ? ' (dry run, not written)' : ''}.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
