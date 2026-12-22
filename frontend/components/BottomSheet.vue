<template>
  <DialogRoot :open="open" @update:open="(value) => emit('update:open', value)">
    <DialogPortal to="#app">
      <DialogOverlay class="sheet-veil" />
      <DialogContent
        class="sheet"
        :class="{ 'sheet--dragging': dragging }"
        :style="{ '--pull': `${pull}px` }"
        :aria-describedby="undefined"
        @touchstart.passive="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="settle"
      >
        <span class="sheet-grab" aria-hidden="true" />
        <div ref="body" class="sheet-body">
          <div class="sheet-head" :class="{ 'sheet-head--centered': centered }">
            <div>
              <DialogTitle as="h2" class="h3 sheet-title">{{ title }}</DialogTitle>
              <p v-if="subtitle" class="sheet-subtitle">{{ subtitle }}</p>
            </div>
            <DialogClose class="sheet-close" aria-label="Close">
              <AppIcon name="xmark" />
            </DialogClose>
          </div>
          <slot />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup>
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';

/**
 * A pop-up that slides up from the bottom and drags closed on phones, and is a
 * centred dialog on wider screens. Reka UI's Dialog handles the focus trap,
 * Escape and scroll lock; the look and the dragging are here.
 *
 * Reka also has a Drawer with dragging built in, but it was still alpha in
 * December 2026, and the older Vaul libraries are no longer maintained.
 *
 * Use it as <LazyBottomSheet v-if="…">, so pages don't load Reka until a
 * pop-up is opened.
 */
const props = defineProps({
  open: { type: Boolean, required: true },
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  /** Centres the title and subtitle. */
  centered: { type: Boolean, default: false },
});
const emit = defineEmits(['update:open']);

/* ---- Drag to close, on phones ---- */
const CLOSE_DISTANCE = 80; // px
const FLICK_DISTANCE = 25; // px
const FLICK_SPEED = 0.4; // px per ms, over the whole gesture

const body = ref(null);
const pull = ref(0);
const dragging = ref(false);
/** The touch being followed, or null when it is a scroll or not ours. */
let touch = null;

function settle() {
  touch = null;
  dragging.value = false;
  pull.value = 0;
}

// Closing leaves the sheet where it was let go, so it slides away from there.
watch(() => props.open, (isOpen) => { if (isOpen) settle(); });

function onTouchStart(event) {
  if (event.touches.length > 1 || !window.matchMedia('(max-width: 767.98px)').matches) {
    settle();
    return;
  }
  const { clientX: x, clientY: y } = event.touches[0];
  touch = { x, y, time: event.timeStamp };
}

function onTouchMove(event) {
  if (!touch) return;
  const { clientX: x, clientY: y } = event.touches[0];
  const moved = y - touch.y;

  if (!dragging.value) {
    if (moved === 0 && x === touch.x) return;
    // Only a downward pull from the top of the content drags the sheet.
    // Anything else is a scroll, and stays one until the finger lifts.
    const isPull = moved > 0 && moved > Math.abs(x - touch.x) && body.value.scrollTop <= 0;
    if (!isPull || !event.cancelable) {
      touch = null;
      return;
    }
    dragging.value = true;
  }

  event.preventDefault();
  pull.value = Math.max(0, moved);
}

function onTouchEnd(event) {
  if (!dragging.value) return;
  const speed = pull.value / (event.timeStamp - touch.time);
  const flicked = pull.value > FLICK_DISTANCE && speed > FLICK_SPEED;
  if (pull.value > CLOSE_DISTANCE || flicked) {
    touch = null;
    dragging.value = false;
    emit('update:open', false);
  } else {
    settle();
  }
}
</script>

<!-- Not scoped: the sheet is teleported, and its root elements are Reka's. -->
<style>
.sheet-veil {
  position: fixed;
  inset: 0;
  z-index: 1040;
  background-color: rgba(14, 18, 22, 0.62);
  animation: sheet-fade 0.3s;
}

.sheet-veil[data-state='closed'] {
  animation: sheet-fade 0.25s reverse forwards;
}

/* The extra 60px hangs below the screen, so no gap ever shows under it. */
.sheet {
  position: fixed;
  inset: auto 0 0;
  z-index: 1050;
  display: flex;
  flex-direction: column;
  max-height: calc(88dvh + 60px);
  margin-bottom: -60px;
  padding-bottom: 60px;
  background-color: var(--panel);
  box-shadow: var(--shadow-lg);
  border: 1px solid var(--line);
  border-width: 1px 0 0;
  border-radius: 1.1rem 1.1rem 0 0;
  color: var(--fg);
  text-align: left;
  outline: 0;
  /* `transform` follows the finger and `translate` runs the open and close
     animations, so letting go mid-drag carries on from the same spot. */
  transform: translateY(var(--pull, 0px));
  transition: transform 0.4s cubic-bezier(0.32, 0.72, 0, 1);
  animation: sheet-in 0.42s cubic-bezier(0.32, 0.72, 0, 1);
}

.sheet[data-state='closed'] {
  animation: sheet-out 0.3s cubic-bezier(0.32, 0.72, 0, 1) forwards;
}

.sheet--dragging {
  transition-duration: 0s;
}

@keyframes sheet-fade { from { opacity: 0; } }
@keyframes sheet-in { from { translate: 0 100%; } }
@keyframes sheet-out { to { translate: 0 100%; } }

.sheet-grab {
  flex: none;
  display: block;
  width: 2.5rem;
  height: 5px;
  margin: 0.65rem auto 0;
  border-radius: 5px;
  background-color: rgba(var(--fg-rgb), 0.35);
}

.sheet-body {
  padding: 1.25rem 1.25rem max(1.5rem, env(safe-area-inset-bottom));
  overflow: auto;
  overscroll-behavior: contain;
}

.sheet-head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.1rem;
}

/* Side padding the width of the close button keeps a long title clear of it. */
.sheet-head--centered {
  position: relative;
  justify-content: center;
  padding-inline: 2.5rem;
  text-align: center;
}

.sheet-head--centered .sheet-close {
  position: absolute;
  top: 0;
  right: 0;
}

#app .sheet-title {
  margin: 0;
}

#app .sheet-subtitle {
  margin: 0.2rem 0 0;
  color: var(--fg-soft);
}

.sheet-close {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  margin: -0.5rem -0.6rem 0 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--fg);
}

.sheet-close:hover {
  background-color: rgba(var(--fg-rgb), 0.12);
}

/* A list of tappable rows, for links out of a sheet. */
.sheet-links {
  margin: 0;
  padding: 0;
  list-style: none;
}

.sheet-links li + li {
  border-top: 1px solid var(--line);
}

#app .sheet-link {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-height: 3.5rem;
  color: var(--fg);
  font-weight: 550;
  text-decoration: none;
}

#app a.sheet-link:hover {
  text-decoration: underline;
  text-underline-offset: 0.25em;
}

.sheet-link-end {
  margin-left: auto;
  color: var(--fg-soft);
  font-weight: 400;
}

@media (min-width: 768px) {
  .sheet {
    inset: 50% auto auto 50%;
    translate: -50% -50%;
    width: min(30rem, calc(100vw - 2rem));
    max-height: 88vh;
    margin: 0;
    padding: 0;
    border-width: 1px;
    border-radius: 0.875rem;
    animation: sheet-fade 0.2s;
  }

  .sheet[data-state='closed'] {
    animation: sheet-fade 0.2s reverse forwards;
  }

  .sheet-grab {
    display: none;
  }

  .sheet-body {
    padding: 1.5rem;
  }
}
</style>
