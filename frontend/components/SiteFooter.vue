<template>
  <footer class="footer surface-charcoal on-dark text-center py-3 mt-auto">
    <div class="container d-flex justify-content-between align-items-center">
      <p class="footer-text mb-0">
        <span>&copy; 2026 ChrisPecMusic</span>
        <nuxt-link to="/privacy" class="footer-link">Privacy</nuxt-link>
      </p>
      <div class="footer-social">
        <social-links></social-links>
      </div>
    </div>
  </footer>
</template>

<script>
export default {
  name: 'SiteFooter',
}
</script>

<style scoped>
/* Side by side, and stacked where a phone has no room for both. */
.footer-text {
  display: flex;
  flex-wrap: wrap;
  column-gap: 1rem;
  text-align: left;
}

.footer-social {
  flex-shrink: 0;
}

.footer-link {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.footer {
  bottom: 0;
  width: 100%;
  /* Charcoal like the header, and like the closing CTA band that usually sits
     right above it, so a hairline keeps the two from running together. */
  border-top: 1px solid rgba(var(--fg-rgb), 0.12);
}
</style>