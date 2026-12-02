<template>
  <div class="yt-playlist">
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
</template>

<script setup>
/**
 * YouTube's embedded player for a whole playlist.
 *
 * Unlike YouTubeEmbed.vue this has no thumbnail facade: a playlist ID alone
 * doesn't give a thumbnail without the YouTube API, and there is only one of
 * these on the page, so a lazy iframe is cheap enough.
 */
const props = defineProps({
  /**
   * The playlist's share link (https://www.youtube.com/playlist?list=PL...,
   * or any video link with &list=) or just the ID. Either works.
   */
  playlist: { type: String, required: true },
  /** Used as the iframe title, which screen readers announce. */
  title: { type: String, required: true },
});

const src = computed(() => {
  // Accept a pasted link as-is, so updating it is a copy-paste.
  const match = props.playlist.match(/[?&]list=([A-Za-z0-9_-]+)/);
  const id = match ? match[1] : props.playlist.trim();
  // youtube-nocookie defers YouTube's tracking cookies until playback.
  return `https://www.youtube-nocookie.com/embed/videoseries?list=${id}`;
});
</script>

<style scoped>
.yt-playlist {
  position: relative;
  max-width: 48rem;
  margin: 0 auto;
  aspect-ratio: 16 / 9;
  border-radius: 12px;
  overflow: hidden;
  background-color: var(--bg-black);
}

.yt-playlist iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
