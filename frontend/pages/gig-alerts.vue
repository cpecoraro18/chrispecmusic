<template>
  <div>
    <section class="section-tight">
      <div class="container">
        <!-- Confirming: done automatically on load. -->
        <div v-if="mode === 'confirm'" class="alerts-result mx-auto" aria-live="polite">
          <template v-if="state === 'working'">
            <AppIcon name="spinner" spin :scale="2" label="Confirming" />
          </template>
          <template v-else-if="state === 'done'">
            <h1 class="h2 mb-3">You're on the list</h1>
            <p class="lead mb-4">
              You'll get an email at the start of each month with my upcoming shows, and a heads-up
              on weeks with a gig. Every email has a one-click unsubscribe.
            </p>
            <nuxt-link to="/events" class="btn btn-cta">See upcoming shows</nuxt-link>
          </template>
          <template v-else>
            <h1 class="h2 mb-3">That link didn't work</h1>
            <p class="lead mb-4">It may have expired or been copied incompletely. Sign up again below.</p>
            <gig-alerts-signup placement="gig-alerts-page" />
          </template>
        </div>

        <!-- Unsubscribing: a button, never automatic. Mail scanners open every
             link in an email, and that alone mustn't unsubscribe anyone. -->
        <div v-else-if="mode === 'unsubscribe'" class="alerts-result mx-auto" aria-live="polite">
          <template v-if="state === 'done'">
            <h1 class="h2 mb-3">You're unsubscribed</h1>
            <p class="lead mb-4">You won't get any more gig alerts. Thanks for coming out to shows!</p>
            <nuxt-link to="/events" class="btn btn-ghost">See upcoming shows</nuxt-link>
          </template>
          <template v-else-if="state === 'error'">
            <h1 class="h2 mb-3">That link didn't work</h1>
            <p class="lead mb-0">
              Email <a href="mailto:contact@chrispecmusic.com">contact@chrispecmusic.com</a> and I'll
              take you off the list by hand.
            </p>
          </template>
          <template v-else>
            <h1 class="h2 mb-3">Unsubscribe from gig alerts?</h1>
            <p class="lead mb-4">You'll stop getting the monthly and weekly show emails.</p>
            <button class="btn btn-cta" type="button" :disabled="state === 'working'" @click="unsubscribe">
              {{ state === 'working' ? 'Unsubscribing...' : 'Unsubscribe' }}
            </button>
          </template>
        </div>

        <!-- No token: just the sign-up. -->
        <div v-else>
          <h1 class="mb-4">Gig alerts</h1>
          <gig-alerts-signup placement="gig-alerts-page" />
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * Where the links in gig alert emails land: ?confirm=<token> finishes a
 * sign-up, ?unsubscribe=<token> offers the unsubscribe button. The tokens are
 * read on mount because the page is prerendered without them.
 */
const route = useRoute();
const api = useApi();

const mode = ref('signup');
const token = ref('');
const state = ref('idle'); // idle | working | done | error

async function post(path) {
  state.value = 'working';
  try {
    const data = await api.post(path, { token: token.value });
    state.value = data?.status && data.status !== 'invalid' ? 'done' : 'error';
  } catch {
    state.value = 'error';
  }
}

function unsubscribe() {
  post('/alerts/unsubscribe');
  trackEvent('gig_alerts_unsubscribe', {});
}

onMounted(() => {
  const { confirm, unsubscribe: unsub } = route.query;
  if (typeof confirm === 'string' && confirm) {
    mode.value = 'confirm';
    token.value = confirm;
    post('/alerts/confirm').then(() => {
      if (state.value === 'done') trackEvent('gig_alerts_confirmed', {});
    });
  } else if (typeof unsub === 'string' && unsub) {
    mode.value = 'unsubscribe';
    token.value = unsub;
  }
});

useSeo({
  title: 'Gig Alerts | Chris Pecoraro',
  description: 'Get an email when Chris Pecoraro has shows coming up around Chicago.',
  noindex: true,
});
</script>

<style scoped>
.alerts-result {
  max-width: 36rem;
  padding: 2rem 0;
}
</style>
