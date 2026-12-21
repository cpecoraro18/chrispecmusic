<template>
  <div class="swipe-row">
    <ul ref="list" class="swipe-list" :style="{ '--cols': cols }" @scroll.passive="onScroll">
      <slot />
    </ul>
    <div v-if="dots" class="swipe-dots" aria-hidden="true">
      <i v-for="n in dots" :key="n" :class="{ on: n - 1 === current }" />
    </div>
  </div>
</template>

<script setup>
/**
 * A grid on wide screens that becomes one sideways-swiping row on phones.
 *
 * It uses the browser's own scrolling and scroll-snap rather than a carousel
 * library, so it moves the way everything else on the phone does. The row runs
 * to the screen's edge and the next item peeks in, which is what shows there is
 * more. Put <li> elements in the slot, and set --swipe-item for their width.
 */
const props = defineProps({
  /** Columns on wide screens. */
  cols: { type: Number, required: true },
  /** Number of dots to show under the row on phones; 0 for none. */
  dots: { type: Number, default: 0 },
});

const list = ref(null);
const current = ref(0);

function onScroll() {
  const { scrollLeft, scrollWidth, clientWidth } = list.value;
  const range = scrollWidth - clientWidth;
  current.value = range > 0 ? Math.round((scrollLeft / range) * (props.dots - 1)) : 0;
}
</script>

<style scoped>
.swipe-list {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: 1.5rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.swipe-dots {
  display: none;
}

@media (max-width: 767.98px) {
  /* Runs past the container's padding to both edges of the screen. --edge is
     the page margin, so items still line up with the heading above. */
  .swipe-list {
    --edge: 0.75rem;
    display: flex;
    gap: 0.75rem;
    margin-inline: calc(-1 * var(--edge));
    padding-inline: var(--edge);
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scroll-padding-inline: var(--edge);
    scrollbar-width: none;
  }

  .swipe-list::-webkit-scrollbar {
    display: none;
  }

  .swipe-list > :slotted(li) {
    flex: 0 0 var(--swipe-item, 80%);
    min-width: 0;
    scroll-snap-align: start;
  }

  .swipe-dots {
    display: flex;
    justify-content: center;
    gap: 7px;
    margin-top: 1rem;
  }

  .swipe-dots i {
    width: 6px;
    height: 6px;
    border-radius: 6px;
    background-color: rgba(var(--fg-rgb), 0.35);
    transition: width 0.25s, background-color 0.25s;
  }

  .swipe-dots .on {
    width: 20px;
    background-color: var(--fg);
  }
}

/* Bootstrap centres a 540px container at these widths. */
@media (min-width: 576px) and (max-width: 767.98px) {
  .swipe-list {
    --edge: calc(50vw - 270px + 0.75rem);
  }
}
</style>
