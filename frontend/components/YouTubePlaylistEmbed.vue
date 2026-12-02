<template>
  <div class="yt-playlist">
    <div class="yt-player">
      <!-- loading="lazy": the player is below the album grid, so YouTube's
           player only downloads once someone scrolls near it. -->
      <iframe
        :src="src"
        :title="title"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
      ></iframe>
    </div>

    <!-- YouTube's own player hides the playlist behind a small button, so it
         reads as one video. The track list makes "26 songs" obvious, like the
         Spotify player did. -->
    <ol v-if="tracks.length" class="yt-tracks">
      <li v-for="(t, i) in tracks" :key="t.id">
        <button type="button" class="yt-track" @click="play(t.id)">
          <span class="yt-num">{{ i + 1 }}</span>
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
 * YouTube's embedded player for a whole playlist, with its track list.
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
  /** Used as the iframe title, which screen readers announce. */
  title: { type: String, required: true },
  /** [{ id, title, artist, duration }] in playlist order. */
  tracks: { type: Array, default: () => [] },
});

const listId = computed(() => {
  const match = props.playlist.match(/[?&]list=([A-Za-z0-9_-]+)/);
  return match ? match[1] : props.playlist.trim();
});

// Set when a track is picked; the player then starts there and carries on
// through the rest of the playlist.
const picked = ref('');

// youtube-nocookie defers YouTube's tracking cookies until playback.
const src = computed(() =>
  picked.value
    ? `https://www.youtube-nocookie.com/embed/${picked.value}?list=${listId.value}&autoplay=1`
    : `https://www.youtube-nocookie.com/embed/videoseries?list=${listId.value}`
);

function play(id) {
  picked.value = id;
}
</script>

<style scoped>
.yt-playlist {
  max-width: 48rem;
  margin: 0 auto;
  border-radius: 12px;
  overflow: hidden;
  background-color: var(--bg-black);
  text-align: left;
}

.yt-player {
  position: relative;
  aspect-ratio: 16 / 9;
}

.yt-player iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

/* About six rows visible; the rest scroll, so the list never pushes the
   page down by 26 rows. */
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

.yt-num {
  flex: 0 0 1.5rem;
  text-align: right;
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

.yt-title {
  color: #fff;
}

.yt-artist {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.55);
}

.yt-dur {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.5);
  font-variant-numeric: tabular-nums;
}
</style>
