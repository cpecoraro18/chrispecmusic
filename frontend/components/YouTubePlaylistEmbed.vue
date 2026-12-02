<template>
  <div ref="root" class="yt-playlist">
    <!-- YouTube's player never says "playlist" — its only playlist control is
         a small icon that reads as "copy link". This header says what it is
         and links to it plainly, like Spotify's player does. -->
    <div class="yt-head">
      <img src="/img/youtube-logo.svg" alt="" class="yt-logo" width="36" height="32" />
      <div class="yt-info">
        <span class="yt-kicker">YouTube playlist</span>
        <span class="yt-list-name">{{ name || 'Playlist' }}</span>
        <span v-if="tracks.length" class="yt-count">{{ tracks.length }} songs · {{ totalTime }}</span>
      </div>
      <a class="yt-open" :href="playlistUrl" target="_blank" rel="noopener">
        Open on YouTube
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14V3zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
        </svg>
      </a>
    </div>

    <div class="yt-player">
      <!-- The IFrame API swaps this div for the player once the section is
           near the screen, so nothing from YouTube loads on page load. -->
      <div ref="playerEl"></div>
    </div>

    <ol v-if="tracks.length" class="yt-tracks">
      <li v-for="(t, i) in tracks" :key="t.id">
        <button
          type="button"
          class="yt-track"
          :class="{ active: i === current }"
          :aria-current="i === current ? 'true' : undefined"
          :aria-label="`Play ${t.title} by ${t.artist}`"
          @click="play(i)"
        >
          <span class="yt-num">
            <span v-if="i === current && playing" class="yt-bars" aria-hidden="true"><i></i><i></i><i></i></span>
            <template v-else>{{ i + 1 }}</template>
          </span>
          <span class="yt-name">
            <span class="yt-title">{{ t.title }}</span>
            <span class="yt-artist">{{ t.artist }}</span>
          </span>
          <span class="yt-dur">{{ t.duration }}</span>
        </button>
      </li>
    </ol>
  </div>
</template>

<script setup>
/**
 * A YouTube playlist that looks and works like one: a header naming it with a
 * plain link to it, the player, and a track list that follows along (the
 * playing song is highlighted, clicking a song plays it).
 *
 * Uses YouTube's IFrame API, loaded only once the section is near the screen,
 * to know which song is playing and to switch songs without reloading.
 *
 * The track list comes from data/bass-playlist.json, which the build reads
 * from the playlist itself (scripts/fetch-bass-playlist.mjs).
 */
const props = defineProps({
  /**
   * The playlist's share link (https://www.youtube.com/playlist?list=PL...,
   * or any video link with &list=) or just the ID. Either works.
   */
  playlist: { type: String, required: true },
  /** The playlist's name, shown in the header. */
  name: { type: String, default: '' },
  /** [{ id, title, artist, duration }] in playlist order. */
  tracks: { type: Array, default: () => [] },
});

const listId = computed(() => {
  const match = props.playlist.match(/[?&]list=([A-Za-z0-9_-]+)/);
  return match ? match[1] : props.playlist.trim();
});

const playlistUrl = computed(() => `https://www.youtube.com/playlist?list=${listId.value}`);

/** "1 hr 32 min" from the tracks' "m:ss" lengths. */
const totalTime = computed(() => {
  const secs = props.tracks.reduce((sum, t) => {
    const parts = (t.duration || '0').split(':').map(Number);
    return sum + parts.reduce((acc, n) => acc * 60 + n, 0);
  }, 0);
  const mins = Math.round(secs / 60);
  return mins >= 60 ? `${Math.floor(mins / 60)} hr ${mins % 60} min` : `${mins} min`;
});

const root = ref(null);
const playerEl = ref(null);
const current = ref(0);
const playing = ref(false);

let player = null;
let ready = false;
let pending = null;
let observer = null;

/** Loads YouTube's IFrame API once per page. */
function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      document.head.appendChild(s);
    }
  });
}

function sync() {
  if (!player?.getPlaylistIndex) return;
  const i = player.getPlaylistIndex();
  if (i >= 0) current.value = i;
  playing.value = player.getPlayerState?.() === 1;
}

async function createPlayer() {
  if (player) return;
  const YT = await loadApi();
  player = new YT.Player(playerEl.value, {
    // youtube-nocookie defers YouTube's tracking cookies until playback.
    host: 'https://www.youtube-nocookie.com',
    width: '100%',
    height: '100%',
    playerVars: { listType: 'playlist', list: listId.value, rel: 0, playsinline: 1 },
    events: {
      onReady: () => {
        ready = true;
        // Screen readers announce the iframe's title.
        player.getIframe().title = `YouTube playlist: ${props.name || 'Bass Credits'}`;
        if (pending !== null) {
          player.playVideoAt(pending);
          pending = null;
        }
        sync();
      },
      onStateChange: sync,
    },
  });
}

function play(i) {
  current.value = i;
  if (ready) {
    player.playVideoAt(i);
  } else {
    pending = i;
    createPlayer();
  }
}

onMounted(() => {
  // Start loading a little before it scrolls into view.
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        createPlayer();
      }
    },
    { rootMargin: '600px 0px' }
  );
  observer.observe(root.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  player?.destroy?.();
});
</script>

<style scoped>
.yt-playlist {
  max-width: 48rem;
  margin: 0 auto;
  border-radius: 12px;
  overflow: hidden;
  background-color: #181818;
  color: #fff;
  text-align: left;
}

/* ---- Header ---- */
.yt-head {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem 1.25rem;
}

.yt-logo {
  flex: 0 0 auto;
  width: 2.25rem;
  height: auto;
}

.yt-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.yt-kicker {
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.55);
}

.yt-list-name {
  font-weight: 600;
  font-size: 1.05rem;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.yt-count {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.55);
}

.yt-open {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.9rem;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 999px;
  font-size: 0.85rem;
  color: #fff;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.yt-open:hover,
.yt-open:focus-visible {
  background-color: #fff;
  border-color: #fff;
  color: #181818;
}

/* ---- Player ---- */
.yt-player {
  position: relative;
  aspect-ratio: 16 / 9;
  background-color: #000;
}

.yt-player :deep(iframe) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

/* ---- Track list ---- */
/* About six rows visible; the rest scroll, so the list never pushes the
   page down by every song. */
.yt-tracks {
  list-style: none;
  margin: 0;
  padding: 0.5rem 0;
  max-height: 22rem;
  overflow-y: auto;
}

.yt-track {
  display: flex;
  align-items: center;
  gap: 1rem;
  width: 100%;
  padding: 0.55rem 1.25rem;
  border: 0;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.yt-track:hover,
.yt-track:focus-visible {
  background-color: rgba(255, 255, 255, 0.07);
}

.yt-track.active {
  background-color: rgba(255, 255, 255, 0.12);
}

.yt-num {
  flex: 0 0 1.5rem;
  display: flex;
  justify-content: flex-end;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.5);
}

.yt-name {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.yt-title,
.yt-artist {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.yt-artist {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.55);
}

.yt-track.active .yt-title {
  color: #ff4e45;
}

.yt-dur {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.5);
  font-variant-numeric: tabular-nums;
}

/* The little "now playing" equaliser in place of the track number. */
.yt-bars {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 0.85rem;
}

.yt-bars i {
  width: 3px;
  height: 100%;
  background-color: #ff4e45;
  animation: yt-bounce 0.9s ease-in-out infinite;
}

.yt-bars i:nth-child(2) { animation-delay: -0.3s; }
.yt-bars i:nth-child(3) { animation-delay: -0.6s; }

@keyframes yt-bounce {
  0%, 100% { transform: scaleY(0.3); transform-origin: bottom; }
  50% { transform: scaleY(1); transform-origin: bottom; }
}

@media (prefers-reduced-motion: reduce) {
  .yt-bars i { animation: none; }
}

@media (max-width: 575.98px) {
  .yt-head { flex-wrap: wrap; }
  .yt-open { width: 100%; justify-content: center; }
}
</style>
