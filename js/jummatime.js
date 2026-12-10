/* Jumma Time — countdown widget + "find masjids near me" funnel.
   No dependencies. Real masjid + jamat times live in the Takbeer Time app. */
(function () {
  'use strict';

  var WEB_APP = '/app/';
  // Must match the key app/js/app.js reads; keeps coordinates out of the URL
  // and so out of analytics page views.
  var START_LOCATION_KEY = 'jt.startLocation';

  function pageLang() {
    return (document.documentElement.lang || 'en').toLowerCase();
  }

  function pageCampaign() {
    var p = (window.location.pathname || '/').replace(/^\/+|\/+$/g, '').replace(/\.html$/i, '');
    return p ? p.replace(/[^a-z0-9/_-]+/gi, '_').slice(0, 80) : 'home';
  }

  function track(eventName, params) {
    if (typeof window.gtag !== 'function') return;
    try {
      window.gtag('event', eventName, params || {});
    } catch (e) {}
  }

  function buildAppUrl(extra) {
    var parts = [];
    for (var key in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, key) && extra[key]) {
        parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(extra[key]));
      }
    }
    return WEB_APP + (parts.length ? '?' + parts.join('&') : '');
  }

  /* ---- Next Jummah countdown ---- */
  function nextFriday() {
    var now = new Date();
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 13, 0, 0, 0);
    // Friday = day 5. Roll forward to the next Friday 13:00 local.
    var add = (5 - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + add);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 7);
    return d;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function formatTargetDate(target, locale) {
    var opts = { weekday: 'long', month: 'long', day: 'numeric' };
    try {
      return target.toLocaleDateString(locale || undefined, opts);
    } catch (e) {
      return target.toLocaleDateString(undefined, opts);
    }
  }

  function renderCountdown(widget) {
    var target = nextFriday();
    var dateEl = widget.querySelector('[data-jw-date]');
    var locale = widget.getAttribute('data-jw-locale') || document.documentElement.lang || undefined;
    if (dateEl) {
      dateEl.textContent = formatTargetDate(target, locale);
    }
    var dd = widget.querySelector('[data-jw="days"]');
    var hh = widget.querySelector('[data-jw="hours"]');
    var mm = widget.querySelector('[data-jw="mins"]');
    var ss = widget.querySelector('[data-jw="secs"]');

    function tick() {
      var diff = target.getTime() - Date.now();
      if (diff <= 0) {
        target = nextFriday();
        if (dateEl) {
          dateEl.textContent = formatTargetDate(target, locale);
        }
        diff = target.getTime() - Date.now();
      }
      var s = Math.floor(diff / 1000);
      if (dd) dd.textContent = Math.floor(s / 86400);
      if (hh) hh.textContent = pad(Math.floor((s % 86400) / 3600));
      if (mm) mm.textContent = pad(Math.floor((s % 3600) / 60));
      if (ss) ss.textContent = pad(s % 60);
    }
    tick();
    setInterval(tick, 1000);
  }

  /* ---- Find masjids near me ---- */
  function wireGeo(widget) {
    var btn = widget.querySelector('[data-jw-geo]');
    var status = widget.querySelector('[data-jw-status]');
    if (!btn) return;
    var locale = widget.getAttribute('data-jw-locale') || '';
    var city = widget.getAttribute('data-jw-city') || '';
    var langParam = locale && locale !== 'en' ? locale : '';

    function go(url) { window.location.href = url; }

    btn.addEventListener('click', function () {
      track('geo_finder_click', { page_lang: pageLang(), city: city || undefined });
      if (!navigator.geolocation) {
        if (status) status.textContent = widget.getAttribute('data-jw-status-opening') || 'Opening the masjid finder...';
        go(buildAppUrl({ city: city, lang: langParam, utm_source: 'jummatime', utm_medium: 'widget_nogeo' }));
        return;
      }
      if (status) status.textContent = widget.getAttribute('data-jw-status-finding') || 'Finding masjids near you...';
      btn.setAttribute('aria-busy', 'true');
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          track('geo_finder_granted', { page_lang: pageLang(), city: city || undefined });
          var lat = pos.coords.latitude.toFixed(5);
          var lng = pos.coords.longitude.toFixed(5);
          try {
            sessionStorage.setItem(START_LOCATION_KEY, JSON.stringify({ lat: lat, lng: lng }));
          } catch (e) {
            go(buildAppUrl({ lat: lat, lng: lng, lang: langParam, utm_source: 'jummatime', utm_medium: 'widget' }));
            return;
          }
          go(buildAppUrl({ lang: langParam, utm_source: 'jummatime', utm_medium: 'widget' }));
        },
        function () {
          track('geo_finder_denied', { page_lang: pageLang(), city: city || undefined });
          if (status) status.textContent = widget.getAttribute('data-jw-status-location-off') || 'Location off — opening the masjid finder anyway.';
          go(buildAppUrl({ city: city, lang: langParam, utm_source: 'jummatime', utm_medium: 'widget_fallback' }));
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
      );
    });
  }

  /* ---- Instant city directory filter ---- */
  function wireCityFilter() {
    var input = document.querySelector('[data-city-filter]');
    if (!input) return;
    var container = document.querySelector('[data-city-filter-list]') || document.querySelector('.city-grid');
    if (!container) return;
    var items = container.querySelectorAll('[data-city-item]');
    var emptyEl = document.querySelector('[data-city-filter-empty]');
    var emptyLink = document.querySelector('[data-city-filter-app]');
    if (!items.length) return;

    function apply() {
      var q = (input.value || '').trim().toLowerCase();
      var shown = 0;
      for (var i = 0; i < items.length; i++) {
        var hay = items[i].getAttribute('data-city-item') || items[i].textContent.toLowerCase();
        var match = !q || hay.indexOf(q) !== -1;
        items[i].hidden = !match;
        if (match) shown++;
      }
      if (emptyEl) {
        emptyEl.hidden = shown > 0 || !q;
        if (emptyLink && q) {
          var raw = input.value.trim();
          emptyLink.setAttribute('href', buildAppUrl({ q: raw, utm_source: 'jummatime', utm_medium: 'city_filter' }));
          emptyLink.textContent = 'Search "' + raw + '" in JummaTime';
        }
      }
    }
    input.addEventListener('input', apply);
  }

  function init() {
    var widgets = document.querySelectorAll('[data-jummah-widget]');
    for (var i = 0; i < widgets.length; i++) {
      renderCountdown(widgets[i]);
      wireGeo(widgets[i]);
    }
    wireCityFilter();

    var campaign = pageCampaign();
    var lang = pageLang();

    // Tag every Play Store link with Google Play Install Referrer attribution
    // so Play Console Acquisition reports record which page & CTA drove installs.
    var playLinks = document.querySelectorAll('a[data-play]');
    for (var j = 0; j < playLinks.length; j++) {
      (function (el) {
        var href = el.getAttribute('href') || '';
        var src = el.getAttribute('data-play') || 'cta';
        if (href && href.indexOf('play.google.com/') !== -1 && !/[?&]referrer=/.test(href)) {
          var ref = 'utm_source=jummatime&utm_medium=' + src + '&utm_campaign=' + campaign;
          var sep = href.indexOf('?') < 0 ? '?' : '&';
          el.setAttribute('href', href + sep + 'referrer=' + encodeURIComponent(ref));
        }
        el.addEventListener('click', function () {
          track('play_store_click', { placement: src, page_lang: lang, page_campaign: campaign });
        });
      })(playLinks[j]);
    }

    // Tag & track web app links while preserving ?city= and ?lang= deep-link params.
    var webAppLinks = document.querySelectorAll('a[data-webapp]');
    for (var k = 0; k < webAppLinks.length; k++) {
      (function (el) {
        var href = el.getAttribute('href') || '';
        var src = el.getAttribute('data-webapp') || 'cta';
        var city = el.getAttribute('data-city') || undefined;
        if (href && !/[?&]utm_source=/.test(href)) {
          var hashAt = href.indexOf('#');
          var base = hashAt < 0 ? href : href.slice(0, hashAt);
          var hash = hashAt < 0 ? '' : href.slice(hashAt);
          var sep = base.indexOf('?') < 0 ? '?' : (/[?&]$/.test(base) ? '' : '&');
          el.setAttribute('href', base + sep + 'utm_source=jummatime&utm_medium=' + encodeURIComponent(src) + hash);
        }
        el.addEventListener('click', function () {
          track('webapp_open', { placement: src, page_lang: lang, city: city, page_campaign: campaign });
        });
      })(webAppLinks[k]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
