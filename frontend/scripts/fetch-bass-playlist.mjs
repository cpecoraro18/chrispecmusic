/**
 * Reads the YouTube "Bass Credits" playlist and writes its track list to
 * data/bass-playlist.json, which /portfolio shows under the player.
 *
 * Runs on every build (nuxt.config.ts `build:before`), so the list on the site
 * is whatever is in the YouTube playlist; nothing here is edited by hand. The
 * deploy workflow also rebuilds weekly, so a song added on YouTube shows up
 * within a week without anything being pushed.
 *
 * YouTube has no keyless API for this, so it reads the data YouTube embeds in
 * the public playlist page. If that ever fails (network, YouTube changes its
 * page), it keeps the committed JSON and warns: the build never fails over it
 * and the site keeps the last good list.
 *
 * Run by hand: node scripts/fetch-bass-playlist.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { get } from 'node:https';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(rootDir, 'data/bass-playlist.json');

/**
 * Channel names that aren't the artist's name. Only needed for an upload whose
 * channel reads wrong ("Topic" channels need nothing: " - Topic" is dropped).
 */
const ARTIST_FOR_CHANNEL = {
  SeanMcKeeTV: 'Sean McKee Band',
  Release: 'The 2024 International Symphonina Orchestra',
};

/** Pulls the playlist ID out of a pasted link, or takes a bare ID. */
export function playlistId(link) {
  const m = link.match(/[?&]list=([A-Za-z0-9_-]+)/);
  return m ? m[1] : link.trim();
}

/** "Sean McKee Band - "Poison Ivy" Official Music Video" -> "Poison Ivy". */
function cleanTitle(raw, artist) {
  let t = raw;
  // A leading "Artist - " (or en dash), when it's the artist we already show.
  const dash = t.match(/^(.+?)\s+[-–]\s+(.+)$/);
  if (dash && dash[1].toLowerCase() === artist.toLowerCase()) t = dash[2];
  t = t
    .replace(/\s*[-–]\s*(official\s+)?(music\s+|lyric\s+)?video\s*$/i, '')
    .replace(/\s*[(\[]\s*official[^)\]]*[)\]]/i, '')
    .replace(/\s*\bofficial\s+(music\s+|lyric\s+)?(video|audio)\b/i, '')
    .replace(/["“”]/g, '')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return t || raw;
}

/**
 * Not fetch(): YouTube's response headers (cookies, CSP) are bigger than the
 * 16 KB fetch allows, which fails with UND_ERR_HEADERS_OVERFLOW.
 */
function getPage(url) {
  return new Promise((ok, fail) => {
    const req = get(
      url,
      { headers: { 'Accept-Language': 'en-US,en;q=0.9' }, maxHeaderSize: 256 * 1024, timeout: 20000 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return fail(new Error(`HTTP ${res.statusCode}`));
        }
        res.setEncoding('utf8');
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => ok(body));
      }
    );
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', fail);
  });
}

function artistFor(channel) {
  const name = channel.replace(/\s+-\s+Topic$/, '');
  return ARTIST_FOR_CHANNEL[name] ?? name;
}

export async function fetchBassPlaylist(link) {
  if (!link) return;
  const id = playlistId(link);
  try {
    const html = await getPage(`https://www.youtube.com/playlist?list=${id}`);
    const start = html.indexOf('var ytInitialData = ');
    if (start === -1) throw new Error('no ytInitialData on the page');
    const json = html.slice(start + 20, html.indexOf(';</script>', start));
    const data = JSON.parse(json);

    const tracks = [];
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      const l = o.lockupViewModel;
      if (l && l.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
        const meta = l.metadata?.lockupMetadataViewModel;
        const raw = meta?.title?.content ?? '';
        const channel =
          meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content ?? '';
        const duration = JSON.stringify(l.contentImage ?? {}).match(/"text":"(\d+:\d{2}(?::\d{2})?)"/)?.[1] ?? '';
        const artist = artistFor(channel);
        tracks.push({ id: l.contentId, title: cleanTitle(raw, artist), artist, duration });
        return;
      }
      for (const k in o) walk(o[k]);
    })(data);

    if (!tracks.length) throw new Error('found no videos on the page');
    const name = data.metadata?.playlistMetadataRenderer?.title ?? '';
    const out = JSON.stringify({ playlist: id, name, tracks }, null, 2) + '\n';
    let old = '';
    try { old = readFileSync(OUT, 'utf8'); } catch {}
    if (out !== old) writeFileSync(OUT, out);
    console.info(`[bass-playlist] ${tracks.length} tracks from YouTube playlist ${id}`);
  } catch (err) {
    console.warn(`[bass-playlist] could not read the YouTube playlist (${err.message}); keeping the saved list`);
  }
}

/** Uses the YouTube link in BASS_PLAYLISTS (data/discography.ts). */
export async function updateBassPlaylist() {
  const src = readFileSync(resolve(rootDir, 'data/discography.ts'), 'utf8');
  const block = src.match(/BASS_PLAYLISTS\s*=\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  await fetchBassPlaylist(block.match(/youtube:\s*'([^']*)'/)?.[1]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await updateBassPlaylist();
}
