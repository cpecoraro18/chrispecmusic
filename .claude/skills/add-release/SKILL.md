---
name: add-release
description: Add a song, single, EP or album Chris played on to the Discography on chrispecmusic.com. Finds it on Spotify, Apple Music and YouTube, saves the cover art as a WebP, adds the entry to frontend/data/discography.ts in date order, builds, and pushes it live. Use when the user says /add-release, "add <song> to my website", "put <release> on the discography", or "I played on <release>, add it".
---

# Add a release to the discography

The user only gives a title and usually the artist. Find everything else yourself; ask only
when something is genuinely ambiguous (two releases with the same name, or the release isn't
on Spotify yet).

## 1. Find the release

- **Spotify:** `mcp__claude_ai_Spotify__search` with "<title> <artist>". Use the release itself
  (the single/EP/album it came out on), not the copy of the track on a later album. The
  result's `parent` shows which release a track belongs to. Link to the album URL
  `https://open.spotify.com/album/<id>` with no tracking query string.
- **Apple Music + release date:** the public iTunes Search API, read with node (there is no
  python on this machine):
  ```
  curl -s "https://itunes.apple.com/search?term=<title>+<artist>&entity=album&limit=5"
  ```
  Use `collectionViewUrl` minus the `?uo=4`; `releaseDate` gives the year; `trackCount`
  tells you single vs EP/album.
- **YouTube:** fetch `https://www.youtube.com/results?search_query=<artist>+<title>` with a
  browser User-Agent and grep `"videoId"` + titles. Prefer, in order: the artist's official
  video, the "<artist> - Topic" audio upload, or an `OLAK5uy_…` album playlist (as a
  `watch?v=<first id>&list=OLAK5uy_…` link). Confirm the pick with
  `https://www.youtube.com/oembed?url=…&format=json` (title + channel).
- Anything not on a platform yet: `PLATFORM_PENDING` (shows "Coming Soon"). Never omit a key.

## 2. Cover art

Spotify's oEmbed gives the art: `curl -s "https://open.spotify.com/oembed?url=<spotify album url>"`.
In `thumbnail_url`, swap the size prefix `ab67616d00001e02` for `ab67616d0000b273` (640px) and
download from `https://i.scdn.co/image/<that id>`. Then:

```
magick <jpg> -resize 600x600 -quality 80 frontend/public/img/albums/<TitleNoSpaces>.webp
```

Open the WebP with Read to check it's the right cover.

## 3. Add the entry

In `frontend/data/discography.ts`, the list runs newest first. Insert the new entry by release
date. Fields: `name` (exact release title), `artist`, `image`, `year`, `links`.

`credits`: leave it off when Chris just played bass (the default). If the user says he also
mixed, played guitar, etc., add it. On a multi-track EP/album a non-bass credit must name its
track (`{ role: 'Mix', track: '…' }`); see `data/credits.ts`. If unsure, ask, rather than
overclaiming on someone else's record.

## 4. Build, then publish

```
cd frontend && npx nuxi generate
```

It must exit 0, and the new cover should appear in `.output/public/portfolio/index.html`.

Pushing to `main` deploys straight to the live site. Commit only `discography.ts` and the new
WebP (leave any other uncommitted work alone), push, and tell the user it will be live in a
couple of minutes once the "Deploy frontend" action finishes (`gh run watch` if they want to
know when).

Then remind them to add it to their public "songs I've played on" playlists (each one set in
`BASS_PLAYLISTS` in `frontend/data/discography.ts`: YouTube, Spotify, Apple Music); the site
shows whatever is in them but can't add to them.
