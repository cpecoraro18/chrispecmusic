<template>
  <div>
    <section class="section-tight">
      <div class="container">
        <h1 class="mb-3">Photos</h1>
        <p class="lead measure mb-5">
          Shots from shows and sessions. Click any photo to view it larger.
        </p>

        <!-- A mosaic rather than a uniform grid: each tile takes the shape of
             its photo, and a few hand-picked ones are large features. Dense
             packing lets later tiles fill any gap a narrower screen leaves. -->
        <div class="photo-wall">
          <div
            v-for="photo in photos"
            :key="photo.name"
            :class="['photo-tile', 'photo-tile--' + tileShape(photo)]"
          >
            <div class="photo-card">
              <button class="photo-trigger" @click="openModal(photo)">
                <!-- Same file the lightbox uses, so opening a photo is a cache
                     hit rather than a second download. loading="lazy" keeps the
                     grid from fetching every photo up front. -->
                <img
                  :src="photo.web"
                  :alt="photoAlt(photo.name)"
                  class="photo-image"
                  loading="lazy"
                  decoding="async"
                  @load="onPhotoLoad($event, photo)"
                />
                <span class="visually-hidden">View larger</span>
              </button>
              <div class="photo-actions">
                <button
                  type="button"
                  class="action-icon"
                  :disabled="downloading !== null"
                  title="Download at full resolution"
                  @click="downloadOriginal(photo)"
                >
                  <AppIcon name="download" />
                  <span class="visually-hidden">Download at full resolution: {{ photoAlt(photo.name) }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div v-if="loadingPhotos" class="text-center py-5">
          <AppIcon name="spinner" spin :scale="2" />
          <span class="visually-hidden">Loading photos</span>
        </div>

        <!-- The failure used to be console-only, so a visitor got a blank page
             with no explanation and nothing to click. -->
        <div v-else-if="loadError" class="text-center py-5" role="alert">
          <p class="text-muted mb-3">
            {{ photos.length ? "The next batch of photos couldn't be loaded." : "The photos couldn't be loaded just now." }}
          </p>
          <button class="btn btn-ghost" @click="fetchPhotos">Try again</button>
        </div>

        <div v-else-if="token" class="text-center mt-5">
          <button class="btn btn-ghost" @click.prevent="fetchPhotos">Load More Photos</button>
        </div>

        <p class="photo-credit mt-5 mb-0">
          Photos by AJ Thiede, Lex Tobyn, and many others. Thank you for your work.
        </p>
      </div>
    </section>

    <!-- Above the lightbox, so it shows whichever button was pressed. -->
    <p v-if="downloadFailed" class="download-error" role="alert">
      The download couldn't start. Please try again.
    </p>

    <!-- Lightbox -->
    <div
      v-if="modalPhoto"
      ref="lightbox"
      class="photo-modal"
      role="dialog"
      aria-modal="true"
      :aria-label="photoAlt(modalPhoto.name)"
      @click.self="closeModal"
    >
      <button ref="closeButton" class="modal-close" @click="closeModal" aria-label="Close">
        <AppIcon name="xmark" />
      </button>
      <div class="modal-inner">
        <img :src="modalPhoto.web" :alt="photoAlt(modalPhoto.name)" class="modal-image" />
        <button
          type="button"
          class="btn btn-cta mt-3"
          :disabled="downloading !== null"
          @click="downloadOriginal(modalPhoto)"
        >
          <AppIcon name="download" class="me-2" />{{ downloading ? 'Preparing…' : 'Download full resolution' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { photoAlt } from '~/data/photoAlts';

useSeo({
  title: 'Photos | Chris Pecoraro, Chicago Bassist',
  description: 'Photo gallery of Chris Pecoraro performing on upright and electric bass at shows and studio sessions.',
});

const photos = ref([]);
const modalPhoto = ref(null);
const token = ref(null);
const loadingPhotos = ref(false);
const loadError = ref(false);

const api = useApi();
const { download, downloading, downloadFailed } = useDownload();

/** The original shares the photo's name, in the bucket's full/ folder. */
const downloadOriginal = (photo) => {
  // Reported as outbound_click, as it was when this was a plain link to S3, so
  // the existing Tag Manager trigger keeps counting it.
  trackEvent('outbound_click', {
    link_domain: 'chrispecphotos.s3.amazonaws.com',
    link_url: `https://chrispecphotos.s3.amazonaws.com/full/${photo.name}.jpg`,
    link_text: `Download ${photo.name} at full resolution`,
  });
  return download(`full/${photo.name}.jpg`);
};

// Each photo's tile shape comes from the API (photo-order.json in the Lambda),
// so the mosaic is laid out before any image arrives. A photo not yet listed
// there has no shape; it is measured when it loads instead, and until then
// laid out as a portrait, the most common shape.
const orientations = ref({});

const onPhotoLoad = (event, photo) => {
  if (photo.shape) return;
  const { naturalWidth: w, naturalHeight: h } = event.target;
  if (!w || !h) return;
  orientations.value[photo.name] = w / h > 1.1 ? 'landscape' : 'portrait';
};

const tileShape = (photo) =>
  photo.shape ?? orientations.value[photo.name] ?? 'portrait';

const fetchPhotos = async () => {
  loadingPhotos.value = true;
  loadError.value = false;
  try {
    const data = await api.get('/photos', { token: token.value });
    // The Lambda returns {name, web, full} per photo.
    if (data.photos) {
      photos.value = [...photos.value, ...data.photos];
    }
    // No token in the response means there are no further pages.
    token.value = data.token ?? null;
  } catch (error) {
    console.error('Error fetching photos:', error);
    loadError.value = true;
  } finally {
    loadingPhotos.value = false;
  }
};

const lightbox = ref(null);
const closeButton = ref(null);
let openedFrom = null;

// Focus moves into the lightbox and back to the photo afterwards, so keyboard
// and screen-reader users aren't left on the page behind it.
const openModal = async (photo) => {
  openedFrom = document.activeElement;
  modalPhoto.value = photo;
  await nextTick();
  closeButton.value?.focus();
};

const closeModal = () => {
  if (!modalPhoto.value) return;
  modalPhoto.value = null;
  openedFrom?.focus({ preventScroll: true });
  openedFrom = null;
};

/** Tab goes around the lightbox's own buttons rather than out to the page. */
const keepFocusInside = (event) => {
  const buttons = [...lightbox.value.querySelectorAll('button:not(:disabled)')];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement);
  const next = (at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
  event.preventDefault();
  buttons[at === -1 ? 0 : next].focus();
};

// The lightbox was previously dismissable only by clicking it; Escape is what
// people reach for first.
const onKeydown = (event) => {
  if (event.key === 'Escape') closeModal();
  else if (event.key === 'Tab' && modalPhoto.value) keepFocusInside(event);
};

onMounted(() => {
  fetchPhotos();
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
});
</script>

<style scoped>
/* ---------------- Mosaic ---------------- */
/* Six columns, four on tablets, two on phones. Row height follows the column
   width (via container units), so a portrait tile keeps roughly a photo's
   proportions at every screen size instead of turning into a sliver. */
.photo-wall {
  --cols: 6;
  --gap: 12px;
  container-type: inline-size;
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  grid-auto-rows: calc((100cqw - (var(--cols) - 1) * var(--gap)) / var(--cols) * 0.45);
  grid-auto-flow: dense;
  gap: var(--gap);
}

@media (max-width: 991.98px) {
  .photo-wall {
    --cols: 4;
  }
}

@media (max-width: 575.98px) {
  .photo-wall {
    --cols: 2;
    --gap: 10px;
  }
}

/* Every tile is three rows tall or six, never two or four. Mixed heights that
   don't divide into each other are what left gaps in the mosaic; on a common
   three-row band, tiles can only ever leave a gap at the very end. */
.photo-tile--portrait { grid-row: span 3; }
.photo-tile--landscape { grid-column: span 2; grid-row: span 3; }
.photo-tile--tall-feature { grid-column: span 2; grid-row: span 6; }
.photo-tile--feature { grid-column: span 4; grid-row: span 6; }
@media (max-width: 575.98px) {
  /* Four columns don't exist on a phone; a feature drops to a landscape. */
  .photo-tile--feature { grid-column: span 2; grid-row: span 3; }
}

.photo-card {
  position: relative;
  height: 100%;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background-color: var(--charcoal);
  box-shadow: var(--shadow-sm);
  transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.3s ease;
}

.photo-card:hover,
.photo-card:focus-within {
  transform: translateY(-4px) rotate(-0.6deg);
  box-shadow: 0 18px 34px rgba(0, 0, 0, 0.45);
  z-index: 1;
}

.photo-trigger {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
}

.photo-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.photo-card:hover .photo-image {
  transform: scale(1.06);
}

@media (prefers-reduced-motion: reduce) {
  .photo-card,
  .photo-image {
    transition: none;
  }

  .photo-card:hover,
  .photo-card:focus-within,
  .photo-card:hover .photo-image {
    transform: none;
  }
}

.photo-actions {
  position: absolute;
  top: 0.6rem;
  right: 0.6rem;
  opacity: 0;
  transition: opacity 0.25s ease;
}

.photo-card:hover .photo-actions,
.photo-card:focus-within .photo-actions {
  opacity: 1;
}

.action-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.6);
  color: var(--white);
  font-size: 1rem;
  border: none;
}

.action-icon:disabled {
  opacity: 0.6;
}

.download-error {
  position: fixed;
  bottom: 1.25rem;
  left: 50%;
  z-index: 1090;
  width: max-content;
  max-width: calc(100vw - 2rem);
  margin: 0;
  padding: 0.6rem 1rem;
  transform: translateX(-50%);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background-color: var(--panel);
  color: #ffb4ab;
}

.action-icon:hover {
  background-color: rgba(0, 0, 0, 0.85);
  color: var(--white);
}

.photo-credit {
  font-size: 0.85rem;
  color: var(--fg-soft);
}

/* ---------------- Lightbox ---------------- */
.photo-modal {
  position: fixed;
  inset: 0;
  z-index: 1080;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  background-color: rgba(0, 0, 0, 0.85);
}

.modal-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 100%;
}

.modal-image {
  max-width: min(92vw, 70rem);
  max-height: 78vh;
  object-fit: contain;
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-lg);
}

.modal-close {
  position: absolute;
  top: 1rem;
  right: 1rem;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  border: none;
  background-color: rgba(255, 255, 255, 0.14);
  color: var(--white);
  font-size: 1.25rem;
  cursor: pointer;
  transition: background-color 0.18s ease;
}

.modal-close:hover {
  background-color: rgba(255, 255, 255, 0.28);
}
</style>
