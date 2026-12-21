<template>
    <div>
        <a :href="`mailto:${CONTACT_EMAIL}`" rel="noopener" class="social-link text-white" aria-label="Email">
            <AppIcon name="envelope" class="social-icon" />
        </a>
        <a href="https://www.instagram.com/chrispecmusic" target="_blank" rel="noopener" class="social-link text-white" aria-label="Instagram">
            <AppIcon name="instagram" class="social-icon" />
        </a>
        <a href="https://www.youtube.com/@ChrisPecMusicOfficial" target="_blank" rel="noopener" class="social-link text-white" aria-label="YouTube">
            <AppIcon name="youtube" class="social-icon" />
        </a>
    </div>
</template>

<script setup>
import { CONTACT_EMAIL } from '~/data/service';
</script>

<style scoped>
/* Each icon is about 1em, too small to tap reliably on a phone. The link
   around it is a 44px square (Apple's minimum touch size), with the icon
   centred, so the visible spacing stays about the same. */
.social-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.75rem;
  min-height: 2.75rem;
}

@media (max-width: 576px) {
  .social-icon {
    font-size: 2em;
  }
}
</style>