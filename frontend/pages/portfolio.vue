<template>
  <div>
    <!-- ================= INTRO ================= -->
    <section class="section-tight">
      <div class="container">
        <SectionHeader level="h1" title="Portfolio" lead="Records I've played on, plus videos with the bands and projects I play with." />
      </div>
    </section>

    <!-- Every section below is built the same way, so the page reads as one
         thing: a full-width band, a centred heading and one line under it, and
         the content. Only the band colour alternates. Booking is left to the
         closing CTA band rather than repeated in each section. -->

    <!-- Finished work only. The sound gallery is a tool for finding a tone, so
         it lives on the home page, under the reel. -->

    <!-- ================= DISCOGRAPHY ================= -->
    <section id="discography" class="section band band-deep">
      <div class="container">
        <SectionHeader title="Discography" lead="Albums and singles I've played on." />
        <DiscographyList />

        <!-- Every track in one player, for someone who wants to just press
             play rather than open the albums one at a time. -->
        <div v-if="BASS_PLAYLISTS.youtube || BASS_PLAYLISTS.spotify" class="playlist">
          <h3 class="playlist-title">Every song I've played on</h3>
          <YouTubePlaylistEmbed
            v-if="BASS_PLAYLISTS.youtube"
            :playlist="BASS_PLAYLISTS.youtube"
            :tracks="bassPlaylist.tracks"
            title="YouTube playlist: every song Chris Pecoraro plays bass on"
          />
          <SpotifyEmbed
            v-else
            :id="BASS_PLAYLISTS.spotify"
            title="Spotify playlist: every song Chris Pecoraro plays bass on"
          />

          <!-- Small links for people who'd rather listen in their own app.
               Spotify is only listed here when it isn't already the player. -->
          <p v-if="otherPlaylists.length" class="playlist-also">
            <span>Also on</span>
            <a
              v-for="p in otherPlaylists"
              :key="p.name"
              :href="p.url"
              target="_blank"
              rel="noopener"
              class="playlist-link"
            >
              <img :src="p.icon" alt="" width="18" height="18" />{{ p.name }}
            </a>
          </p>
        </div>
      </div>
    </section>

    <!-- ================= VIDEOS ================= -->
    <section id="videos" class="section band">
      <div class="container">
        <SectionHeader title="Videos" lead="Performances with the bands and projects I play with." />

        <FilterPills
          v-model="selectedGenre"
          :options="genreOptions"
          label="Filter videos by genre"
          select-id="video-genre"
          class="mb-5"
        />

        <div class="row g-4 text-start">
          <div class="col-12 col-md-6 col-xl-4" v-for="video in shownVideos" :key="video.id">
            <!-- Band above the song, like a show listing, rather than the
                 whole "Band - Song" string as one title. -->
            <MediaCard :eyebrow="splitTitle(video.title).band" :title="splitTitle(video.title).song" :badge="video.genre">
              <template #media>
                <YouTubeEmbed :id="video.id" :title="video.title" />
              </template>
              <p class="video-credits mb-0">{{ creditLine(video) }}</p>
            </MediaCard>
          </div>
        </div>

        <div v-if="hiddenCount > 0" class="band-next">
          <button type="button" class="btn btn-ghost" @click="showAllVideos = true">
            Show {{ hiddenCount }} more
          </button>
        </div>
      </div>
    </section>

    <!-- ================= CTA ================= -->
    <CtaBand
      title="Want bass like this on your track?"
      lead="Send me your song and I'll record it in my studio and send back mix-ready files."
    >
      <nuxt-link class="btn btn-cta" to="/book-session">Book a Recording Session</nuxt-link>
      <nuxt-link class="btn btn-ghost" to="/book-live-gig">Book a Live Gig</nuxt-link>
    </CtaBand>
  </div>
</template>

<script setup>
import { videos } from '~/data/videos';
import { creditLine } from '~/data/credits';
import { BASS_PLAYLISTS } from '~/data/discography';
// Written by the build from the YouTube playlist; see scripts/fetch-bass-playlist.mjs.
import bassPlaylist from '~/data/bass-playlist.json';

const otherPlaylists = [
  { name: 'Spotify', url: BASS_PLAYLISTS.youtube ? BASS_PLAYLISTS.spotify : '', icon: '/img/spotify-logo.svg' },
  { name: 'Apple Music', url: BASS_PLAYLISTS.appleMusic, icon: '/img/apple-music-logo.svg' },
].filter((p) => p.url);

const {
  selected: selectedGenre,
  options: genreOptions,
  filtered: filteredVideos,
} = useFilter(videos, 'genre');

/**
 * Two rows to start. All twenty at once ran seven rows deep and pushed the
 * booking band out of reach; someone who wants more asks for it. Picking a
 * genre narrows the list, so it shows everything in that genre.
 */
const INITIAL_VIDEOS = 6;

/**
 * Video titles are written "Band - Song". Splits at the first " - " so a song
 * title with its own dash ("Live at Madcats - Fragile") stays whole; a title
 * without one is all song.
 */
function splitTitle(title) {
  const i = title.indexOf(' - ');
  return i === -1 ? { band: '', song: title } : { band: title.slice(0, i), song: title.slice(i + 3) };
}
const showAllVideos = ref(false);

const shownVideos = computed(() =>
  showAllVideos.value || selectedGenre.value
    ? filteredVideos.value
    : filteredVideos.value.slice(0, INITIAL_VIDEOS)
);

const hiddenCount = computed(() => filteredVideos.value.length - shownVideos.value.length);

useSeo({
  title: 'Portfolio | Chris Pecoraro, Chicago Bassist',
  description: 'Hear Chris Pecoraro on upright and electric bass: records he has played on and performance videos with the Sean McKee Band and others across rock, blues, jazz, and pop.',
});
</script>

<style scoped>
/* ---- Bands ---- */
.band {
  border-top: 1px solid rgba(var(--fg-rgb), 0.14);
  /* The fixed header would otherwise cover the top of a section reached by a
     link like /portfolio#videos. */
  scroll-margin-top: 5rem;
}

/* The "Show more" button under the videos, centred like the heading
   above them. Booking lives in the closing CTA band, not in each section. */
.band-next {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 2.5rem;
}

/* The playlist under the album grid. */
.playlist {
  margin-top: 3.5rem;
  text-align: center;
}

.playlist-title {
  font-size: 1.25rem;
  margin-bottom: 1.25rem;
}

/* Deliberately small: the player is the point, these are a courtesy. */
.playlist-also {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.5rem 1.25rem;
  margin: 1rem 0 0;
  font-size: 0.85rem;
  color: rgba(var(--fg-rgb), 0.65);
}

.playlist-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: inherit;
  text-decoration: none;
}

.playlist-link:hover,
.playlist-link:focus-visible {
  color: rgb(var(--fg-rgb));
  text-decoration: underline;
}

/* The roles are worth stating, but not worth outranking the title of the
   video. */
.video-credits {
  font-size: 0.85rem;
  color: rgba(var(--fg-rgb), 0.65);
}
</style>
