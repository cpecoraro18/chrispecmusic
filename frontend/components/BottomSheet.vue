<template>
  <component :is="parts.Root" :open="open" @update:open="(value) => emit('update:open', value)">
    <component :is="parts.Portal" to="#app">
      <component :is="parts.Overlay" class="sheet-veil" />
      <component
        :is="parts.Content"
        :class="phone ? 'sheet' : 'sheet-dialog'"
        :aria-describedby="undefined"
        @touchstart.passive="pulled = 0"
        @touchmove.passive="trackPull"
        @touchend="closeIfPulled"
      >
        <DrawerHandle v-if="phone" class="sheet-grab" />
        <div class="sheet-body">
          <div class="sheet-head" :class="{ 'sheet-head--centered': centered }">
            <div>
              <component :is="parts.Title" as="h2" class="h3 sheet-title">{{ title }}</component>
              <p v-if="subtitle" class="sheet-subtitle">{{ subtitle }}</p>
            </div>
            <component :is="parts.Close" class="sheet-close" aria-label="Close">
              <AppIcon name="xmark" />
            </component>
          </div>
          <slot />
        </div>
      </component>
    </component>
  </component>
</template>

<script setup>
import {
  DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle,
  DrawerClose, DrawerContent, DrawerHandle, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle,
} from 'reka-ui';

/**
 * A pop-up that slides up from the bottom and drags closed on phones, and is a
 * centred dialog on wider screens. Reka UI handles the focus trap, Escape,
 * scroll lock and dragging; the look is all here.
 *
 * Reka's Drawer is still marked alpha, which is why reka-ui is pinned to an
 * exact version in package.json. Try the records and gear pop-ups on a phone
 * before taking an update.
 *
 * Use it as <LazyBottomSheet v-if="…">, so pages don't load Reka until a
 * pop-up is opened.
 */
defineProps({
  open: { type: Boolean, required: true },
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  /** Centres the title and subtitle. */
  centered: { type: Boolean, default: false },
});
const emit = defineEmits(['update:open']);

const DRAWER = { Root: DrawerRoot, Portal: DrawerPortal, Overlay: DrawerOverlay, Content: DrawerContent, Title: DrawerTitle, Close: DrawerClose };
const DIALOG = { Root: DialogRoot, Portal: DialogPortal, Overlay: DialogOverlay, Content: DialogContent, Title: DialogTitle, Close: DialogClose };

// Only ever rendered in the browser, after a tap, so window is safe here.
const media = window.matchMedia('(max-width: 767.98px)');
const phone = ref(media.matches);
const parts = computed(() => (phone.value ? DRAWER : DIALOG));
const onMediaChange = (event) => { phone.value = event.matches; };
onMounted(() => media.addEventListener('change', onMediaChange));
onBeforeUnmount(() => media.removeEventListener('change', onMediaChange));

// Reka closes after a fast flick, or a drag past half the sheet's height. A
// shorter pull closes it here too, which is what phone apps have taught people
// to expect.
const PULL_TO_CLOSE = 80;
let pulled = 0;
function trackPull(event) {
  pulled = parseFloat(event.currentTarget.style.getPropertyValue('--drawer-swipe-movement-y')) || 0;
}
function closeIfPulled() {
  if (phone.value && pulled > PULL_TO_CLOSE) emit('update:open', false);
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

.sheet,
.sheet-dialog {
  position: fixed;
  z-index: 1050;
  background-color: var(--panel);
  border: 1px solid var(--line);
  color: var(--fg);
  text-align: left;
  outline: 0;
}

/* The extra 60px hangs below the screen, so pulling the sheet up past its top
   never shows a gap under it. */
.sheet {
  inset: auto 0 0;
  display: flex;
  flex-direction: column;
  max-height: calc(88dvh + 60px);
  margin-bottom: -60px;
  padding-bottom: 60px;
  border-width: 1px 0 0;
  border-radius: 1.1rem 1.1rem 0 0;
  transform: translateY(var(--drawer-swipe-movement-y, 0px));
  transition: transform 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}

.sheet[data-state='open'] {
  animation: sheet-in 0.42s cubic-bezier(0.32, 0.72, 0, 1);
}

.sheet[data-state='closed'] {
  animation: sheet-out 0.3s cubic-bezier(0.32, 0.72, 0, 1) forwards;
}

.sheet[data-swiping] {
  transition-duration: 0s;
}

.sheet-dialog {
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  width: min(30rem, calc(100vw - 2rem));
  max-height: 88vh;
  overflow: auto;
  border-radius: 0.875rem;
  animation: sheet-fade 0.2s;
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

.sheet-dialog .sheet-body {
  padding: 1.5rem;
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
</style>
