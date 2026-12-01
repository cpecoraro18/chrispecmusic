<template>
  <div class="spotify-embed">
    <!-- loading="lazy": the player is below the album grid, so it only
         downloads Spotify's JavaScript once someone scrolls near it. -->
    <iframe
      :src="src"
      :title="title"
      :height="height"
      width="100%"
      loading="lazy"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
    ></iframe>
  </div>
</template>

<script setup>
/**
 * Spotify's embedded player for a playlist (or an album or track).
 *
 * Unlike YouTube, Spotify's player can't be faked with a thumbnail facade —
 * the track list is the point — so it is a plain lazy iframe instead.
 */
const props = defineProps({
  /**
   * The Spotify ID (e.g. '37i9dQZF1DXcBWIGoYBM5M') or the full share link
   * (https://open.spotify.com/playlist/...?si=...). Either works.
   */
  id: { type: String, required: true },
  /** 'playlist', 'album' or 'track'. Ignored when id is a full link. */
  type: { type: String, default: 'playlist' },
  /** Used as the iframe title, which screen readers announce. */
  title: { type: String, required: true },
  /**
   * 152 is the compact bar with no track list, 352 Spotify's standard size;
   * taller shows more of the track list before it scrolls.
   */
  height: { type: [Number, String], default: 452 },
});

const src = computed(() => {
  // Accept a pasted share link as-is, so updating it is a copy-paste.
  const link = props.id.match(/open\.spotify\.com\/(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]+)/);
  const [type, id] = link ? [link[1], link[2]] : [props.type, props.id];
  // theme=0 is the dark player, which sits on the site's dark bands.
  return `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`;
});
</script>

<style scoped>
.spotify-embed {
  max-width: 48rem;
  margin: 0 auto;
}

.spotify-embed iframe {
  display: block;
  border: 0;
  border-radius: 12px;
  /* Spotify's own background colour, so there is no flash of the band colour
     through the rounded corners while it loads. */
  background-color: #282828;
}
</style>
