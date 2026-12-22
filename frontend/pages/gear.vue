<template>
  <div>
    <section class="section-tight">
      <div class="container">
        <SectionHeader
          level="h1"
          title="Gear"
          lead="The basses, amps, pedals, and microphones I use on sessions and live dates. Tap anything for details, and to hear it where I have a clip."
        />
      </div>
    </section>

    <!-- The basses lead, shown large: they are what a client is choosing
         between. Everything after is grouped by kind, all of it in view. -->
    <section id="basses" class="section-tight gear-section band-deep">
      <div class="container">
        <h2>Basses</h2>
        <SwipeRow :cols="6" class="basses">
          <li v-for="item in basses" :key="item.name">
            <button type="button" class="gear-tile" aria-haspopup="dialog" @click="show(item)">
              <span class="gear-photo bass-photo" :class="{ 'bass-photo--turned': !item.portrait }">
                <img :src="item.image" alt="" loading="lazy" decoding="async" />
              </span>
              <span class="gear-name">{{ item.name }}</span>
            </button>
          </li>
        </SwipeRow>
      </div>
    </section>

    <section class="section-tight gear-section gear-rest">
      <div class="container gear-groups">
        <div
          v-for="section in sections"
          :id="section.id"
          :key="section.id"
          class="gear-group"
          :style="{ '--n': Math.min(section.items.length, 6) }"
        >
          <h2 class="h3">{{ section.label }}</h2>
          <ul class="gear-grid" :class="{ 'gear-grid--pairs': section.items.length % 2 === 0 && section.items.length < 6 }">
            <li v-for="item in section.items" :key="item.name">
              <button type="button" class="gear-tile" aria-haspopup="dialog" @click="show(item)">
                <span class="gear-photo"><img :src="item.image" alt="" loading="lazy" decoding="async" /></span>
                <span class="gear-name">{{ item.name }}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <LazyBottomSheet v-if="active" v-model:open="open" :title="active.name" :subtitle="active.type">
      <span class="gear-photo gear-photo--large" :class="{ 'gear-photo--tall': active.portrait }">
        <img :src="active.image" :alt="active.name" />
      </span>
      <p class="mt-3 mb-0">{{ active.description }}</p>
      <template v-if="clips.length">
        <h3 class="h4 mt-4 mb-0">Hear it</h3>
        <ul class="sheet-links">
          <li v-for="clip in clips" :key="clip.id">
            <NuxtLink :to="{ path: '/', query: { clip: clip.id }, hash: '#sounds' }" class="sheet-link">
              <AppIcon name="circle-play" />
              {{ clip.title }}
            </NuxtLink>
          </li>
        </ul>
      </template>
    </LazyBottomSheet>

    <CtaBand
      title="Want these tones on your track?"
      lead="This is the gear I record with. Send me your song and I'll put it to work."
    >
      <nuxt-link class="btn btn-cta" to="/book-session">Book a Recording Session</nuxt-link>
    </CtaBand>
  </div>
</template>

<script setup>
import { gear } from '~/data/gear';

/**
 * The sections under the basses, in order, and which gear types land in each.
 * A type not listed here doesn't appear on the page, so a new one needs adding.
 */
const GEAR_SECTIONS = [
  { id: 'pedals', label: 'Pedals', types: ['Pedal'] },
  { id: 'amps', label: 'Amps & cabinets', types: ['Amp', 'Cabinet'] },
  { id: 'dis', label: 'DIs', types: ['DI'] },
  { id: 'mics', label: 'Microphones', types: ['Microphone'] },
  { id: 'board', label: 'Board & power', types: ['Pedalboard', 'Power Supply'] },
];

const basses = gear.filter((item) => item.type === 'Bass');
const sections = GEAR_SECTIONS.map((section) => ({
  ...section,
  items: gear.filter((item) => section.types.includes(item.type)),
})).filter((section) => section.items.length);

const active = ref(null);
const open = ref(false);

function show(item) {
  active.value = item;
  open.value = true;
}

// Fetched once the page is idle, so the first tap doesn't wait on it.
onNuxtReady(() => prefetchComponents('BottomSheet'));

/** The clips in "Hear the tones" that were played on, or through, this item. */
const clips = computed(() =>
  soundClips.filter(
    (clip) => clip.bass === active.value?.name || clip.gear?.includes(active.value?.name)
  )
);

useSeo({
  title: 'Gear | Chris Pecoraro, Chicago Bassist',
  description: 'The basses, amps, cabinets, DIs, pedals, and microphones Chris Pecoraro uses for remote recording sessions and live performances.',
});
</script>

<style scoped>
.gear-section {
  scroll-margin-top: 5rem; /* clears the fixed header when jumped to */
}

.gear-section h2 {
  margin-bottom: 1.25rem;
}

.basses {
  --swipe-item: min(38vw, 10.5rem);
}

/* ---- Tiles ---- */
.gear-tile {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--fg);
  text-align: center;
}

/* Every product photo has a transparent background and sits on this mid blue-
   grey: light enough to show the black gear, dark enough that a wall of tiles
   doesn't glare against the dark page. A new photo needs a transparent
   background too, or it shows up as a box. */
.gear-photo {
  --pad: 14%;
  position: relative;
  display: block;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-radius: var(--radius-md);
  background-color: #93A3AF;
}

.gear-photo img {
  position: absolute;
  inset: var(--pad);
  width: calc(100% - 2 * var(--pad));
  height: calc(100% - 2 * var(--pad));
  object-fit: contain;
  transition: scale 0.25s ease;
}

.gear-tile:hover img {
  scale: 1.04;
}

.gear-name {
  display: block;
  margin-top: 0.6rem;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.3;
}

/* ---- Basses ---- */
.bass-photo {
  --pad: 0.9rem;
  height: 30rem;
  aspect-ratio: auto;
  container-type: size;
}

/* The electric basses are photographed lying down. Turned neck-up, they stand
   next to the upright like a wall in a shop. */
.bass-photo--turned img {
  inset: auto;
  top: 50%;
  left: 50%;
  width: 92cqh;
  max-width: none;
  height: auto;
  translate: -50% -50%;
  rotate: -90deg;
}

/* ---- Everything else ---- */
/* Tiles are a sixth of the row whatever the group, so short groups sit side
   by side when they fit. */
.gear-groups {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3rem 1rem;
}

.gear-group {
  --tile: calc((100% - 5rem) / 6);
  width: calc(var(--tile) * var(--n) + 1rem * (var(--n) - 1));
  scroll-margin-top: 6rem;
}

.gear-grid {
  display: grid;
  grid-template-columns: repeat(var(--n), minmax(0, 1fr));
  gap: 1.25rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* ---- Pop-up ---- */
.gear-photo--large {
  --pad: 1rem;
  height: 12rem;
  aspect-ratio: auto;
}

.gear-photo--tall {
  height: 20rem;
}

@media (max-width: 767.98px) {
  .bass-photo {
    height: 21rem;
  }

  .gear-groups {
    gap: 2.5rem;
  }

  .gear-group {
    width: 100%;
  }

  .gear-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1rem 0.65rem;
  }

  .gear-grid .gear-name {
    font-size: 0.82rem;
  }

  /* Groups of two or four fill a phone better two across. */
  .gear-grid--pairs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .gear-grid--pairs .gear-photo {
    aspect-ratio: 4 / 3;
  }
}
</style>
