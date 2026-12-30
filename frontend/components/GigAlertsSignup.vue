<template>
  <div class="alerts-card">
    <template v-if="!done">
      <h2 class="alerts-heading">Never miss a show</h2>
      <p class="alerts-intro">
        One email at the start of each month with where I'm playing, plus a heads-up on weeks
        with a gig. No shows coming up, no email.
      </p>

      <form class="alerts-form" novalidate @submit.prevent="submit">
        <label for="alerts-email" class="visually-hidden">Email address</label>
        <input
          id="alerts-email"
          v-model="email"
          type="email"
          class="form-control"
          autocomplete="email"
          placeholder="you@example.com"
          required
          :disabled="loading"
        >
        <button type="submit" class="btn btn-cta" :disabled="loading">
          <span v-if="loading">Signing up...</span>
          <span v-else>Get gig alerts</span>
        </button>
      </form>
      <p class="alerts-fine">Unsubscribe any time with one click. <nuxt-link to="/privacy">Privacy policy</nuxt-link></p>
    </template>

    <div aria-live="polite">
      <div v-if="done" class="alerts-done" role="status">
        <h2 ref="doneHeading" class="alerts-heading" tabindex="-1">Almost done</h2>
        <p class="alerts-intro mb-0">
          Check <strong>{{ sentTo }}</strong> for a confirmation email and click the link inside.
          Not there in a few minutes? Look in spam or promotions.
        </p>
      </div>
      <p v-if="error" class="alerts-error" role="alert">{{ error }}</p>
    </div>
  </div>
</template>

<script setup>
/**
 * Sign-up for the monthly and weekly gig emails (backend: gigAlerts and
 * sendGigAlerts). Double opt-in: this only sends a confirmation email, and the
 * link in it lands on /gig-alerts, which finishes the sign-up.
 */
const RECAPTCHA_SITE_KEY = '6LdNJd8pAAAAAH6F9mgoS5xWO-PUMOqlSilpbcdF';

const props = defineProps({
  /** Where on the site the sign-up happened, for analytics. */
  placement: { type: String, default: 'events' },
});

useHead({
  script: [{ src: `https://www.google.com/recaptcha/api.js?render=${RECAPTCHA_SITE_KEY}`, async: true, defer: true }],
});

const api = useApi();
const email = ref('');
const sentTo = ref('');
const loading = ref(false);
const done = ref(false);
const error = ref('');
const doneHeading = ref(null);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function submit() {
  if (loading.value) return;
  error.value = '';

  const address = email.value.trim();
  if (!EMAIL_PATTERN.test(address)) {
    error.value = 'Please enter a valid email address.';
    return;
  }

  loading.value = true;
  try {
    if (typeof grecaptcha === 'undefined') throw new Error('reCAPTCHA not loaded');
    const token = await new Promise((resolve, reject) => {
      grecaptcha.ready(() => {
        grecaptcha.execute(RECAPTCHA_SITE_KEY, { action: 'GIG_ALERTS_SIGNUP' }).then(resolve).catch(reject);
      });
    });

    const data = await api.post('/alerts/subscribe', { email: address, recaptcha: token });
    if (data?.status !== 'success') throw new Error(data?.message || 'Sign-up failed');

    trackEvent('sign_up', { method: 'gig_alerts', placement: props.placement });
    sentTo.value = address;
    email.value = '';
    done.value = true;
    await nextTick();
    doneHeading.value?.focus();
  } catch (err) {
    console.error('Gig alerts sign-up failed.', err);
    trackEvent('form_error', { form_heading: 'gig_alerts', error_message: err?.message });
    error.value = 'Something went wrong signing you up. Please try again in a moment.';
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.alerts-card {
  max-width: 36rem;
  margin: 0 auto;
  padding: 2rem;
  background-color: var(--charcoal);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

/* `#app` because main.css sizes every heading as `#app h2`. */
#app .alerts-heading {
  font-size: 1.5rem;
  margin-bottom: 0.5rem;
  outline: none;
}

.alerts-intro {
  color: var(--fg-soft);
  margin-bottom: 1.25rem;
}

.alerts-intro strong {
  color: var(--fg);
  overflow-wrap: anywhere;
}

.alerts-form {
  display: flex;
  gap: 0.6rem;
}

.alerts-form .form-control {
  flex: 1 1 auto;
  min-width: 0;
  background-color: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(var(--fg-rgb), 0.22);
  color: var(--fg);
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-sm);
}

.alerts-form .form-control:focus {
  background-color: rgba(255, 255, 255, 0.09);
  color: var(--fg);
  border-color: var(--accent);
  box-shadow: none;
}

.alerts-form .form-control::placeholder {
  color: rgba(var(--fg-rgb), 0.42);
}

.alerts-form .btn {
  flex: 0 0 auto;
}

.alerts-fine {
  margin: 0.75rem 0 0;
  font-size: 0.82rem;
  color: var(--fg-soft);
}

.alerts-fine a {
  color: inherit;
  text-decoration: underline;
}

.alerts-error {
  margin: 0.75rem 0 0;
  font-size: 0.9rem;
  color: #ffb4ab;
}

@media (max-width: 575px) {
  .alerts-card {
    padding: 1.5rem;
  }

  .alerts-form {
    flex-direction: column;
  }
}
</style>
