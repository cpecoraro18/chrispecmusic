<template>
  <!-- Just the covers: the page supplies the section, container, and heading. -->
  <SwipeRow :cols="6" class="albums">
    <li v-for="album in discography" :key="album.name">
      <button type="button" class="album" aria-haspopup="dialog" @click="show(album)">
        <img :src="album.image" alt="" class="album-image" loading="lazy" decoding="async" />
        <span class="album-name">{{ album.name }}</span>
        <span class="album-artist">{{ album.artist }}</span>
      </button>
    </li>
  </SwipeRow>

  <LazyBottomSheet
    v-if="active"
    v-model:open="open"
    :title="active.name"
    :subtitle="`${active.artist} · ${active.year}`"
    centered
  >
    <div class="detail">
      <!-- The record slides out of the sleeve as the pop-up opens, with the
           album's own art as its center label. -->
      <div class="detail-art" aria-hidden="true">
        <div class="detail-vinyl">
          <img :src="active.image" alt="" class="detail-vinyl-label" />
        </div>
        <img :src="active.image" alt="" class="detail-cover" />
      </div>
      <div>
        <h3 class="visually-hidden">Credits</h3>
        <ul class="detail-credits">
          <li v-for="credit in creditsFor(active)" :key="creditKey(credit)">{{ formatCredit(credit) }}</li>
        </ul>
      </div>
    </div>

    <ul class="sheet-links">
      <li v-for="platform in platforms" :key="platform.name">
        <!-- A release that is not on a platform yet is a <span>, not a dead
             <a href="#">: an anchor with nowhere to go is still focusable and
             still announced as a link. -->
        <span v-if="isPending(active, platform)" class="sheet-link detail-pending">
          <img :src="platform.icon" alt="" class="detail-link-icon" />
          {{ platform.name }}
          <span class="sheet-link-end">Coming soon</span>
        </span>
        <a v-else :href="active.links[platform.name]" target="_blank" rel="noopener" class="sheet-link">
          <img :src="platform.icon" alt="" class="detail-link-icon" />
          {{ platform.name }}
          <span class="sheet-link-end" aria-hidden="true">↗</span>
        </a>
      </li>
    </ul>
  </LazyBottomSheet>
</template>

<script setup>
import { discography, platforms, PLATFORM_PENDING } from '~/data/discography';
import { creditsFor } from '~/data/credits';

/**
 * The album covers. Tapping one opens a pop-up with the record sliding out of
 * its sleeve, the credits, and the listening links.
 */
const active = ref(null);
const open = ref(false);

function show(album) {
  active.value = album;
  open.value = true;
}

// Fetched once the page is idle, so the first tap doesn't wait on it.
onNuxtReady(() => prefetchComponents('BottomSheet'));

const isPending = (album, platform) => album.links[platform.name] === PLATFORM_PENDING;

// A scoped credit names its track, so it still makes sense read on its own.
const formatCredit = (credit) =>
  typeof credit === 'string' ? credit : `${credit.role} on “${credit.track}”`;
const creditKey = (credit) => (typeof credit === 'string' ? credit : `${credit.role}:${credit.track}`);
</script>

<style scoped>
.albums {
  --swipe-item: min(42vw, 11.5rem);
}

/* ---- Covers ---- */
.album {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--fg);
  font-size: 0.9rem;
  line-height: 1.35;
  text-align: center;
}

.album-image {
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  margin-bottom: 0.65rem;
  object-fit: cover;
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}

.album:hover .album-image,
.album:focus-visible .album-image {
  transform: translateY(-4px);
  box-shadow: 0 0.625em 1.875em rgba(0, 0, 0, 0.5);
}

.album-name,
.album-artist {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.album-name {
  font-weight: 600;
}

.album-artist {
  color: var(--fg-soft);
}

/* ---- Pop-up ---- */
.detail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.25rem;
  margin-bottom: 0.75rem;
  text-align: center;
}

/* One line, "Bass · Mix", wrapping between credits when there are many. */
.detail-credits {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
  font-weight: 550;
}

.detail-credits li:not(:last-child)::after {
  content: '·';
  margin-inline: 0.5rem;
  color: var(--fg-soft);
}

.detail-link-icon {
  width: 1.6rem;
  height: 1.6rem;
  object-fit: contain;
}

.detail-pending {
  opacity: 0.6;
}

/* ---- Cover and record ---- */
/* As wide as the cover plus the part of the record that clears it, so the two
   are centred as a pair. */
.detail-art {
  --cover: 10.5rem;
  position: relative;
  width: calc(var(--cover) * 1.44);
  height: var(--cover);
}

.detail-cover {
  position: relative;
  display: block; /* so the centred text around it can't shift it */
  z-index: 2;
  width: var(--cover);
  height: var(--cover);
  object-fit: cover;
  border-radius: var(--radius-sm);
}

.detail-vinyl {
  position: absolute;
  z-index: 1;
  top: 3%;
  left: 3%;
  width: calc(var(--cover) * 0.94);
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  background:
    linear-gradient(135deg, transparent 35%, rgba(255, 255, 255, 0.1) 50%, transparent 65%),
    repeating-radial-gradient(circle, #151515 0 2px, #1d1d1d 2px 4px);
  animation: vinyl-out 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) 0.1s both;
}

@keyframes vinyl-out {
  from { transform: translateX(0) rotate(0deg); }
  to { transform: translateX(50%) rotate(140deg); }
}

.detail-vinyl-label {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 34%;
  height: 34%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  object-fit: cover;
  box-shadow: 0 0 0 2px #0d0d0d;
}
</style>
