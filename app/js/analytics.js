// JummaTime website analytics.
// Runs only on the public web domain. It intentionally stays disabled on
// localhost, LAN test hosts, and native app shells so Android app traffic is
// not counted as website traffic and no analytics SDK is introduced there.
(function () {
  const MEASUREMENT_ID = 'G-W9QBC0PLVN';
  const host = window.location.hostname.toLowerCase();
  const isProductionWeb = host === 'jummatime.com' || host === 'www.jummatime.com';
  const isNativeShell = !!(
    window.Capacitor &&
    window.Capacitor.isNativePlatform &&
    window.Capacitor.isNativePlatform()
  );
  const isAdminPage = window.location.pathname.endsWith('/admin.html');

  if (!isProductionWeb || isNativeShell || isAdminPage) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtag() {
    window.dataLayer.push(arguments);
  };

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
  document.head.appendChild(script);

  // The masjid finder may be opened with ?lat=&lng=; never send a visitor's
  // coordinates as part of the page view.
  // The referrer can carry them too (an older link into /app/).
  function withoutCoords(href) {
    try {
      const url = new URL(href);
      url.searchParams.delete('lat');
      url.searchParams.delete('lng');
      return url.href;
    } catch (e) {
      return '';
    }
  }
  const pageLocation = withoutCoords(window.location.href)
    || window.location.origin + window.location.pathname;
  const pageReferrer = document.referrer ? withoutCoords(document.referrer) : '';

  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, {
    page_location: pageLocation,
    page_referrer: pageReferrer,
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
})();
