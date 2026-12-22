/**
 * Downloads of the site's biggest files: full-resolution photos and WAVs.
 *
 * CloudFront only serves them to a signed link, so nobody can script endless
 * downloads. The click runs an invisible reCAPTCHA check, and the API answers
 * with a link that works for a minute (backend: getDownload).
 *
 * reCAPTCHA is only loaded on the first download, so pages that merely offer
 * one don't pay for Google's script or show its badge.
 */
const RECAPTCHA_SITE_KEY = '6LdNJd8pAAAAAH6F9mgoS5xWO-PUMOqlSilpbcdF';

let recaptchaScript: Promise<void> | null = null;

function loadRecaptcha(): Promise<void> {
  // The contact and gig alert forms load it themselves.
  if (typeof (window as any).grecaptcha !== 'undefined') return Promise.resolve();

  recaptchaScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://www.google.com/recaptcha/api.js?render=${RECAPTCHA_SITE_KEY}`;
    script.onload = () => resolve();
    script.onerror = () => {
      // Forget the failure, so pressing the button again retries.
      recaptchaScript = null;
      script.remove();
      reject(new Error('reCAPTCHA not loaded'));
    };
    document.head.append(script);
  });
  return recaptchaScript;
}

async function recaptchaToken(): Promise<string> {
  await loadRecaptcha();
  const { grecaptcha } = window as any;
  return new Promise((resolve, reject) => {
    grecaptcha.ready(() => {
      grecaptcha.execute(RECAPTCHA_SITE_KEY, { action: 'DOWNLOAD' }).then(resolve, reject);
    });
  });
}

export function useDownload() {
  const api = useApi();
  /** The file being prepared, or null. */
  const downloading = ref<string | null>(null);
  /** The file whose last download failed, or null. */
  const downloadFailed = ref<string | null>(null);

  /** @param file  Its path in the bucket, e.g. 'audio-wav/upright.wav'. */
  async function download(file: string): Promise<boolean> {
    if (downloading.value) return false;
    downloading.value = file;
    downloadFailed.value = null;
    try {
      const { url } = await api.post<{ url: string }>('/download', {
        file,
        recaptcha: await recaptchaToken(),
      });
      // The files are stored as attachments, so this saves without leaving the page.
      window.location.assign(url);
      return true;
    } catch (error) {
      console.error('Download failed.', error);
      downloadFailed.value = file;
      return false;
    } finally {
      downloading.value = null;
    }
  }

  return { download, downloading, downloadFailed };
}
