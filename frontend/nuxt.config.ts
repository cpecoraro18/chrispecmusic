import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { generateSitemap } from './scripts/generate-sitemap.mjs'
import { updateBassPlaylist } from './scripts/fetch-bass-playlist.mjs'

const rootDir = dirname(fileURLToPath(import.meta.url))

/** Country codes: the European Economic Area, then the UK and Switzerland. */
const NO_ANALYTICS_COOKIES = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV',
  'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
]

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2024-04-03',
  devtools: { enabled: true },
  ssr: true,
  css: ['~/styles/main.css'],
  features: {
    // Nuxt 4 inlines only component CSS by default. Inline main.css too, so the
    // first paint doesn't wait on one more stylesheet request.
    inlineStyles: true,
  },
  experimental: {
    // The entry import map needs Safari 16.4+. Without it, older iPhones still
    // get a working contact form (see build.target below).
    entryImportMap: false,
  },
  runtimeConfig: {
    public: {
      // The API Gateway in front of the Lambdas. Overridable at build time with
      // NUXT_PUBLIC_API_BASE, so a branch can be pointed at a different stage
      // without editing source. This used to be hardcoded in three components.
      apiBase: 'https://api.chrispecmusic.com',
    },
  },
  hooks: {
    // Rebuild public/sitemap.xml from the pages directory on every build. The
    // previous sitemap was maintained by hand and had drifted badly — it listed
    // /bio and /services, which 404, and omitted five real pages. Deriving it
    // from the filesystem means adding a page is enough to list it.
    // Lives here rather than in an npm script because CI invokes
    // `npx nuxi generate` directly, which would skip package.json scripts.
    'build:before': async () => {
      const routes = generateSitemap(
        resolve(rootDir, 'pages'),
        resolve(rootDir, 'public/sitemap.xml')
      )
      console.info(`[sitemap] wrote ${routes.length} routes to public/sitemap.xml`)
      // The track list under the YouTube player on /portfolio, read from the
      // playlist itself so it never needs editing. Never fails the build.
      await updateBassPlaylist()
    },
  },
  vite: {
    build: {
      // Vite's own default now starts at Safari 16.4 and writes media queries
      // older browsers ignore, which would break the phone layout there. This
      // is the browser list the site was built for under Nuxt 3.
      target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
      rollupOptions: {
        output: {
          // Adjusting entry and chunk file names for JS files
          entryFileNames: 'assets/[name]-[hash].js',  // Main JS file
          chunkFileNames: 'assets/[name]-[hash].js',  // Chunk JS files
        }
      }
    }
  },
  app: {
    buildAssetsDir: 'assets',
    head: {
      // Screen readers need this to pick a pronunciation; Nuxt does not set it.
      htmlAttrs: { lang: 'en' },
      title: 'Chris Pecoraro | Remote Session Bass Player, Chicago',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content:
            'Remote session bass player based in Chicago. Upright and electric bass recorded in my studio and delivered mix-ready.'
        },
        { name: 'author', content: 'Chris Pecoraro' },
        { name: 'theme-color', content: '#426075' },
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        // Bootstrap comes from a third-party origin, so the browser pays a DNS
        // lookup plus TLS handshake before it can even start downloading.
        // Warming the connection while the HTML is still parsing takes that off
        // the critical path.
        { rel: 'preconnect', href: 'https://cdn.jsdelivr.net', crossorigin: '' },
        { rel: 'stylesheet', href: "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css"},
      ],
      script: [
        // Deferred: it is not needed to paint, and without `defer` a
        // <script src> in <head> blocks HTML parsing until it has downloaded
        // and executed. Deferred scripts still run before DOMContentLoaded, so
        // Bootstrap's data-attribute components (collapse, dropdown, carousel)
        // still auto-initialise as they did before.
        //
        // The Font Awesome kit script used to sit here. Icons are now inline
        // SVGs rendered by components/AppIcon.vue, which drops a third-party
        // origin and the wait for that script before any icon could paint.
        { src: "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js", defer: true },
        {
          // Analytics cookies are off in the EEA, the UK, and Switzerland, where
          // they'd need a consent banner, and ad cookies are off everywhere. This
          // has to come before the Tag Manager loader. /privacy describes it.
          innerHTML: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
          gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted'});
          gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',region:${JSON.stringify(NO_ANALYTICS_COOKIES)}});
          (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
            new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
            j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
            'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
          })(window,document,'script','dataLayer','GTM-MFS3DSBM');`,
          type: 'text/javascript',
        },
      ],
      noscript: [
        {
          tagPosition: 'bodyOpen',
          innerHTML: `<iframe src="https://www.googletagmanager.com/ns.html?id=GTM-MFS3DSBM"
            height="0" width="0" style="display:none;visibility:hidden"></iframe>`,
        },
      ]
    }
  },
})
