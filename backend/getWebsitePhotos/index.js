const { S3Client, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const s3 = new S3Client({});

// Photos returned per request: the whole gallery, at its current size. The
// response is names and URLs only and the images lazy-load, so there is nothing
// to save by paging — and the mosaic is arranged to end flush, which a page
// boundary partway through would break. Paging still works past this many.
const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 100;

// Every photo exists at two sizes, under two prefixes, sharing one file stem:
//
//   web/    1400px  webp   the grid and the lightbox
//   full/   original jpg   the download
//
// One file serves both grid and lightbox deliberately. The grid renders it at
// ~300px and the lightbox at up to ~1100px, so 1400px covers both — and because
// it is the same URL, opening a photo is a cache hit rather than a second
// download. A separate thumbnail tier would shave the grid but make every
// lightbox open wait on the network.
//
// Only `web/` is listed; the `full/` URL is derived from the stem rather than
// listed separately, which is what keeps the two prefixes to one round trip.
// The page loads `web/` straight from CloudFront. The originals are free too, but
// CloudFront only serves them to a signed link, which the page gets from the
// getDownload function after a reCAPTCHA check.
// The originals are uploaded with `Content-Disposition: attachment` because the
// `download` attribute on an `<a>` is ignored cross-origin.
const LIST_PREFIX = 'web/';
const DOWNLOAD_PREFIX = 'full/';

// CloudFront, in front of the bucket. On its Free plan, so traffic is never billed.
const MEDIA_URL = 'https://d1tj5gun4t07b9.cloudfront.net';

// The gallery order, by file stem, with each photo's tile shape. S3 only lists
// alphabetically, so the order lives here and the whole prefix is listed and
// sorted on every request — at a few dozen photos that is one S3 call. A photo
// uploaded but not yet added here still shows, after the listed ones,
// alphabetically, with no shape (the page then works it out on load); a stem
// listed here with no file behind it is simply skipped.
//
// The shape is stored rather than measured so the page can lay the grid out
// before any image arrives — measuring on load reflowed the mosaic as you
// scrolled and left gaps. `feature` and `tall-feature` are curated, not
// derived, which is the other reason they live here.
const ORDER = require('./photo-order.json');
const entries = new Map(ORDER.map((entry, i) => [entry.name, { rank: i, shape: entry.shape }]));

const listAllStems = async (bucketName) => {
  const stems = [];
  let ContinuationToken;
  do {
    const data = await s3.send(new ListObjectsV2Command({
      Bucket: bucketName,
      Prefix: LIST_PREFIX,
      ContinuationToken,
    }));
    // SDK v3 leaves Contents undefined (v2 gave []) when nothing matches.
    for (const file of data.Contents ?? []) {
      if (file.Key === LIST_PREFIX) continue;
      stems.push(file.Key.slice(LIST_PREFIX.length).replace(/\.[^.]+$/, ''));
    }
    ContinuationToken = data.IsTruncated ? data.NextContinuationToken : undefined;
  } while (ContinuationToken);
  return stems;
};

exports.handler = async (event) => {
  const bucketName = process.env.BUCKET_NAME;

  // Number(...) rather than the previous `|| 8`: a non-numeric ?maxKeys= used
  // to produce NaN, which S3 rejects, so a junk query string turned into a 500
  // rather than a sensible default.
  const requested = Number.parseInt(event.queryStringParameters?.maxKeys, 10);
  const maxKeys = Number.isFinite(requested) && requested > 0
    ? Math.min(requested, MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;

  // The token is now an offset into the sorted list rather than an S3
  // continuation token, which cannot page through a custom order. Anything
  // unparseable — including an old S3 token from a page loaded before this
  // deployed — starts from the top.
  // Digits only: S3 tokens often begin with one, and parseInt would read them as
  // a small offset.
  const token = event.queryStringParameters?.token;
  const start = /^\d+$/.test(token ?? '') ? Number(token) : 0;

  try {
    const stems = await listAllStems(bucketName);
    const position = stem => entries.get(stem)?.rank ?? ORDER.length;
    stems.sort((a, b) => position(a) - position(b) || a.localeCompare(b));

    const photos = stems.slice(start, start + maxKeys).map(stem => ({
      name: stem,
      shape: entries.get(stem)?.shape ?? null,
      web: `${MEDIA_URL}/${LIST_PREFIX}${stem}.webp`,
      // Only for pages opened before downloads went through getDownload. Remove
      // it, and DOWNLOAD_PREFIX, once the bucket is closed to the public.
      full: `https://${bucketName}.s3.amazonaws.com/${DOWNLOAD_PREFIX}${stem}.jpg`,
    }));

    const end = start + maxKeys;
    const isTruncated = end < stems.length;

    return {
      statusCode: 200,
      body: JSON.stringify({
        photos,
        // Kept for one deploy. The two halves of this repo deploy independently
        // off the same push, so an additive response means it does not matter
        // which finishes first. Remove once the frontend reading `photos` is
        // live.
        images: photos.map(photo => photo.web),
        isTruncated,
        token: isTruncated ? String(end) : null,
      }),
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
    };
  }
};
