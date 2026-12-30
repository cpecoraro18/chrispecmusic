<template>
  <section class="section-tight">
    <div class="container">
      <article class="policy">
        <h1 class="mb-3">Privacy policy</h1>
        <p class="policy-date">Effective {{ EFFECTIVE_DATE }}</p>

        <p>
          This is the website of Chris Pecoraro, a bassist in Chicago, Illinois, who also goes by
          ChrisPecMusic. This page says what the site collects, why, and who else sees it. I don't
          sell your information, and the site runs no ads.
        </p>

        <h2>What you send me</h2>
        <ul>
          <li>
            <strong>Contact and booking forms:</strong> your name, your email address, your message,
            and a link to your track if you add one. They come to me as an email, and I use them to
            reply and to do the work we agree on. You also get an automatic confirmation email.
          </li>
          <li>
            <strong>Gig alerts:</strong> your email address and when you signed up. I use it only to
            email you about my shows, and only after you confirm. Every alert has an unsubscribe
            link. After you unsubscribe, your address stays on file marked as unsubscribed, unless
            you ask me to delete it.
          </li>
        </ul>

        <h2>What's collected automatically</h2>
        <ul>
          <li>
            <strong>Google Analytics</strong> shows me which pages people visit and what they do
            there, such as playing a sample, searching the sound gallery, clicking a booking button,
            or sending a form. It also records your approximate location, your device and browser,
            and how you found the site. I don't send it your name, your email address, or your
            message. It uses cookies, small files that recognize your browser on a later visit. In
            the European Economic Area, the UK, and Switzerland those cookies are turned off, and
            Google gets only limited, cookieless data. See
            <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener">how Google uses information from sites that use its services</a>.
          </li>
          <li>
            <strong>Google reCAPTCHA</strong> keeps spam bots out of the forms and the full-size
            downloads. It looks at your device and how you use the page, and may set a cookie.
            Google's
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">privacy policy</a>
            and
            <a href="https://policies.google.com/terms" target="_blank" rel="noopener">terms</a>
            apply.
          </li>
          <li>
            <strong>YouTube</strong> provides the videos and their preview images. Most videos load
            only when you press play. The playlist on the Portfolio page loads as you scroll to it.
            YouTube, which is part of Google, can set its own cookies when a player loads.
          </li>
          <li>
            <strong>Hosting companies</strong> see your IP address, as with any website, because they
            need it to send you the page. They are GitHub, Amazon Web Services, and jsDelivr.
          </li>
        </ul>

        <h2>Who else sees it</h2>
        <p>
          Only the companies above and my email provider, so that the site and my email can work.
          Amazon Web Services delivers the form emails and stores the gig alert list. I would also
          share information if the law required it. These companies may handle it in the United
          States, whatever country you're in.
        </p>

        <h2>How long I keep it</h2>
        <p>
          I keep messages for as long as I need them for the conversation, the project, and my
          business records. Gig alert addresses stay on file until you ask me to delete them.
        </p>

        <h2>Your choices</h2>
        <ul>
          <li>
            Email <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a> to see, correct, or
            delete what I have about you. I'll do this wherever you live.
          </li>
          <li>
            You can block or delete cookies in your browser, or use
            <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener">Google's Analytics opt-out add-on</a>.
            The site still works without cookies.
          </li>
          <li>
            The site doesn't respond to browsers' Do Not Track signals. The Google services above may
            recognize your browser on other sites that use them too.
          </li>
          <li>
            In Europe and the UK, you can also object to how I use your information, or complain to
            your local data protection authority. I use what you send me to answer you or to do work
            you asked for, I send gig alerts because you agreed to them, and I use the rest to keep
            the site working and free of spam.
          </li>
        </ul>

        <h2>Children</h2>
        <p>The site isn't meant for children under 13, and I don't knowingly collect their information.</p>

        <h2>Changes</h2>
        <p>If this policy changes, I'll post the new version here with a new date.</p>
      </article>
    </div>
  </section>
</template>

<script setup>
/**
 * Keep this in step with what the site really does: a new form field, tracker,
 * or embed belongs here too, with a new date.
 */
import { CONTACT_EMAIL } from '~/data/service';

const EFFECTIVE_DATE = 'December 30, 2026';

useSeo({
  title: 'Privacy Policy | Chris Pecoraro',
  description: 'What chrispecmusic.com collects, why, who else sees it, and how to have your information deleted.',
});
</script>

<style scoped>
.policy {
  max-width: 44rem;
  margin: 0 auto;
  text-align: left;
}

.policy h1 {
  text-align: center;
}

.policy-date {
  text-align: center;
  color: var(--fg-soft);
  margin-bottom: 2rem;
}

#app .policy h2 {
  font-size: 1.35rem;
  margin: 2.25rem 0 0.75rem;
}

.policy li {
  margin-bottom: 0.75rem;
}

.policy a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 0.15em;
  overflow-wrap: anywhere;
}
</style>
