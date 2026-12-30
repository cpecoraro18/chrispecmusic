<template>
    <div class="contact-card">
        <template v-if="!thankYouMessage">
            <h2 class="h3 mb-2">{{ heading }}</h2>
            <p v-if="intro" class="contact-intro mb-4">{{ intro }}</p>
        </template>

        <form @submit.prevent="submitForm" v-if="!thankYouMessage" novalidate>
            <div class="mb-3 text-start">
                <label for="name" class="form-label">Name</label>
                <input
                    type="text"
                    class="form-control"
                    id="name"
                    v-model="name"
                    autocomplete="name"
                    placeholder="Your name"
                    required
                    :disabled="isLoading"
                >
            </div>
            <div class="mb-3 text-start">
                <label for="email" class="form-label">Email address</label>
                <input
                    type="email"
                    class="form-control"
                    id="email"
                    v-model="email"
                    autocomplete="email"
                    placeholder="you@example.com"
                    required
                    :disabled="isLoading"
                >
            </div>
            <!-- A link rather than an upload: session files run to hundreds of
                 megabytes, and a share link arrives already scanned by the
                 host instead of as an attachment from a stranger. -->
            <div v-if="trackLink" class="mb-3 text-start">
                <label for="track-link" class="form-label">
                    Link to your track <span class="form-optional">(optional)</span>
                </label>
                <input
                    type="url"
                    inputmode="url"
                    class="form-control"
                    id="track-link"
                    v-model="link"
                    autocomplete="off"
                    maxlength="500"
                    placeholder="Dropbox, Google Drive, or WeTransfer link"
                    :disabled="isLoading"
                >
                <p class="form-hint mb-0">No mix yet? Leave it blank and describe the song below.</p>
            </div>
            <div class="mb-4 text-start">
                <label for="message" class="form-label">{{ messageLabel }}</label>
                <textarea
                    class="form-control"
                    id="message"
                    v-model="message"
                    rows="5"
                    :placeholder="messagePlaceholder"
                    required
                    :disabled="isLoading"
                ></textarea>
                <p v-if="messageHint" class="form-hint mb-0">{{ messageHint }}</p>
            </div>
            <button type="submit" class="btn btn-cta w-100" :disabled="isLoading">
                <span v-if="isLoading">
                    <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                    Sending...
                </span>
                <span v-else>{{ submitLabel }}</span>
            </button>
            <p class="form-reassurance mb-0">{{ reassurance }}</p>
            <p class="form-privacy mb-0">
                I only use your details to reply. <nuxt-link to="/privacy">Privacy policy</nuxt-link>
            </p>
        </form>

        <div aria-live="polite">
            <div v-if="thankYouMessage" class="sent" role="status">
                <h3 ref="sentHeading" class="sent-heading" tabindex="-1">{{ thankYouMessage }}</h3>
                <p class="sent-lead">{{ successNext }}</p>

                <ul class="sent-steps">
                    <li>
                        A confirmation is on its way to <strong class="sent-email">{{ sentTo }}</strong>.
                        Not there in a few minutes? Check spam or promotions.
                    </li>
                    <li>
                        In a hurry? Email
                        <a href="mailto:contact@chrispecmusic.com">contact@chrispecmusic.com</a>
                        and mention your deadline.
                    </li>
                </ul>

                <div class="sent-actions">
                    <nuxt-link to="/portfolio" class="btn btn-ghost">Hear my work while you wait</nuxt-link>
                    <button type="button" class="sent-again" @click="resetForm">
                        Wrong email, or something to add? Send another message
                    </button>
                </div>
            </div>
            <div v-if="errorMessage" class="alert alert-danger mt-3 mb-0" role="alert">
                {{ errorMessage }}
            </div>
        </div>
    </div>
</template>

<script setup>
const RECAPTCHA_SITE_KEY = '6LdNJd8pAAAAAH6F9mgoS5xWO-PUMOqlSilpbcdF';

const props = defineProps({
    heading: { type: String, default: 'Get in touch' },
    intro: { type: String, default: '' },
    messageLabel: { type: String, default: 'Message' },
    messagePlaceholder: {
        type: String,
        default: 'Tell me a bit about what you need.',
    },
    messageHint: { type: String, default: '' },
    /** Adds an optional field for a link to the client's rough mix. */
    trackLink: { type: Boolean, default: false },
    submitLabel: { type: String, default: 'Send Message' },
    reassurance: {
        type: String,
        default: "I read every message and usually reply within a day.",
    },
    /** What happens after they hit send, shown on the confirmation. */
    successNext: {
        type: String,
        default: "I read every message myself and will reply personally, usually within a day.",
    },
});

useHead({
    script: [
        {
            src: `https://www.google.com/recaptcha/api.js?render=${RECAPTCHA_SITE_KEY}`,
            async: true,
            defer: true
        },
    ],
});

const name = ref('');
const email = ref('');
const message = ref('');
const link = ref('');

// /contact?message=... pre-fills the message, so a link from elsewhere on the
// site (the "Ask for this sound" button in the sound gallery) arrives with the request
// already written. Read on mount because the page is prerendered without it.
const route = useRoute();
onMounted(() => {
    const prefill = route.query.message;
    if (typeof prefill === 'string' && !message.value) message.value = prefill;
});

const thankYouMessage = ref('');
const sentTo = ref('');
const sentHeading = ref(null);
const errorMessage = ref('');

const resetForm = () => {
    thankYouMessage.value = '';
    sentTo.value = '';
    errorMessage.value = '';
};
const isLoading = ref(false);

const api = useApi();

// The link travels at the top of the message rather than as a field of its
// own, so the Lambda needs no change and it can never be dropped by a backend
// that predates it. It also means a link with no message still sends.
const composeMessage = () => {
    const trackUrl = link.value.trim();
    const text = message.value.trim();
    if (!trackUrl) return text;
    return text ? `Track: ${trackUrl}\n\n${text}` : `Track: ${trackUrl}`;
};

const sendMessage = async (token) => {
    const data = await api.post('/contact', {
        name: name.value,
        email: email.value,
        message: composeMessage(),
        recaptcha: token
    });

    if (data?.status !== 'success') {
        throw new Error(data?.message || 'Failed to send email');
    }

    // The conversion. page_path comes along automatically, which is what
    // separates a lead from /book-session from one from /contact.
    trackEvent('generate_lead', { form_heading: props.heading });

    // Kept before the fields are cleared, so the confirmation can show the
    // address the reply is going to. A typo there is otherwise a lost lead.
    sentTo.value = email.value.trim();
    thankYouMessage.value = 'Message sent';
    name.value = '';
    email.value = '';
    message.value = '';
    link.value = '';
};

const submitForm = async () => {
    if (isLoading.value) return;
    isLoading.value = true;
    errorMessage.value = '';
    thankYouMessage.value = '';

    try {
        if (typeof grecaptcha === 'undefined') {
            throw new Error('reCAPTCHA not loaded');
        }

        // grecaptcha.ready takes a callback, so wrap it to keep the error
        // handling in one place instead of nesting a second try/catch inside.
        const token = await new Promise((resolve, reject) => {
            grecaptcha.ready(() => {
                grecaptcha
                    .execute(RECAPTCHA_SITE_KEY, { action: 'CONTACT_FORM_SUBMIT' })
                    .then(resolve)
                    .catch(reject);
            });
        });

        await sendMessage(token);
        // The form the visitor was focused in has just disappeared; move
        // focus to the confirmation so keyboard and screen-reader users land on it.
        await nextTick();
        sentHeading.value?.focus();
    } catch (error) {
        console.error('A problem occurred while sending the message.', error);
        // A lead that failed to send is worth more attention than one that
        // succeeded — a console error nobody is looking at is how a broken form
        // stays broken for a month.
        trackEvent('form_error', {
            form_heading: props.heading,
            error_message: error?.message,
        });
        errorMessage.value =
            'Something went wrong sending your message. Please try again, or email contact@chrispecmusic.com directly.';
    } finally {
        isLoading.value = false;
    }
};
</script>

<style scoped>
.contact-card {
    background-color: var(--charcoal);
    border-radius: var(--radius-lg);
    padding: 2rem;
    box-shadow: var(--shadow-lg);
}

.contact-intro {
    color: var(--fg-soft);
}

.form-label {
    font-size: 0.9rem;
    font-weight: 600;
    margin-bottom: 0.35rem;
}

/* A shade lighter than the charcoal card rather than near-black: a black
   field inside a charcoal card read as a hole in it. */
input.form-control,
textarea.form-control {
    background-color: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(var(--fg-rgb), 0.22);
    color: var(--fg);
    padding: 0.7rem 0.85rem;
    border-radius: var(--radius-sm);
}

input.form-control:focus,
textarea.form-control:focus {
    background-color: rgba(255, 255, 255, 0.09);
    color: var(--fg);
    border-color: var(--accent);
    box-shadow: none;
}

input.form-control::placeholder,
textarea.form-control::placeholder {
    color: rgba(var(--fg-rgb), 0.42);
}

.form-optional {
    font-weight: 400;
    color: var(--fg-soft);
}

.form-hint,
.form-reassurance {
    font-size: 0.82rem;
    color: var(--fg-soft);
}

.form-hint {
    margin-top: 0.4rem;
}

.form-privacy {
    margin-top: 0.35rem;
    text-align: center;
    font-size: 0.82rem;
    color: var(--fg-soft);
}

.form-privacy a {
    color: inherit;
    text-decoration: underline;
}

.form-reassurance {
    margin-top: 0.85rem;
    text-align: center;
}

/* Confirmation: replaces the form in the same card, so the page doesn't jump. */
.sent {
    text-align: center;
    padding: 0.5rem 0 0;
    animation: sent-in 0.35s ease-out;
}

.sent-heading {
    font-size: 1.5rem;
    margin-bottom: 0.5rem;
    outline: none;
}

.sent-lead {
    color: var(--fg-soft);
    margin: 0 auto 1.5rem;
    max-width: 30rem;
}

.sent-steps {
    list-style: none;
    padding: 0;
    margin: 0 0 1.5rem;
    text-align: left;
    display: grid;
    gap: 0.75rem;
}

.sent-steps li {
    padding: 0.85rem 1rem;
    border-radius: var(--radius-md);
    background-color: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(var(--fg-rgb), 0.12);
    font-size: 0.92rem;
    color: var(--fg-soft);
}

/* Long addresses must wrap rather than push the card wider on phones. */
.sent-email {
    color: var(--fg);
    overflow-wrap: anywhere;
}

.sent-steps a {
    color: var(--fg);
    overflow-wrap: anywhere;
}

.sent-actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.85rem;
}

.sent-again {
    background: none;
    border: none;
    padding: 0;
    font-size: 0.85rem;
    color: var(--fg-soft);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
}

.sent-again:hover,
.sent-again:focus-visible {
    color: var(--fg);
}

@keyframes sent-in {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
    .sent { animation: none; }
}

@media (max-width: 575px) {
    .contact-card {
        padding: 1.5rem;
    }
}
</style>
