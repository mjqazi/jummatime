// ═══════════════════════════════════════════════════════════════════
// Jamat — App
// Wires DOM, real geolocation, Leaflet map, default-mosque persistence,
// and a simple email-as-identity login (server uses dev-auth bypass).
// ═══════════════════════════════════════════════════════════════════

(() => {
  const R = window.JAMAT_RENDER;
  const $ = (sel) => document.querySelector(sel);
  const STORAGE_EMAIL = 'jamat_dev_email';

  // ───── DOM refs ─────
  const tabs = document.querySelectorAll('.dir-tab');
  const panels = {
    nearby: $('#list-nearby'),
    favorites: $('#list-favorites'),
  };
  const heroEls = {
    // The eyebrow line ('Your default masjid' / 'Showing nearest masjid')
    // was removed from the hero header (owner); the writes below stay
    // null-safe so the state logic is untouched.
    eyebrow: $('#next-eyebrow'),
    mosque: $('#next-mosque'),
    sub: $('#next-sub'),
    clock: $('#next-clock'),
    prayer: $('#next-prayer'),
    at: $('#next-at'),
    h: $('#cd-h'),
    m: $('#cd-m'),
    s: $('#cd-s'),
    navigate: $('#next-navigate'),
    locate: $('#next-locate'),
    refresh: $('#next-refresh'),
    // Timetable photo scan — "Take a pic" / "Enter the time yourself"
    // share the keeper row; scanFile is the hidden gallery fallback.
    scan: $('#next-scan'),
    enter: $('#next-enter'),
    scanFile: $('#scan-file'),
    keeperRow: $('#next-keeper-row'),
    jummahWrap: $('#next-jummah'),
    jummahTimes: $('#next-jummah-times'),
    allWrap: $('#next-all-wrap'),
    allCount: $('#next-all-count'),
    allList: $('#next-all-list'),
  };
  const qazaDrawer = $('#qaza-drawer');
  const qazaEls = {
    pill: $('#qaza-pill'),
    pillCount: $('#qaza-pill-count'),
    summary: $('#qaza-summary'),
    date: $('#qaza-date'),
    prayers: $('#qaza-prayers'),
    recordBtn: $('#qaza-record-btn'),
    todayBtn: $('#qaza-today-btn'),
    list: $('#qaza-list'),
    empty: $('#qaza-empty'),
    nextHint: $('#qaza-next-hint'),
  };
  const drawer = $('#drawer');
  const drawerEls = {
    status: $('#drawer-status'),
    title: $('#drawer-title'),
    addr: $('#drawer-addr'),
    distance: $('#drawer-distance'),
    renameBtn: $('#btn-rename-masjid'),
    times: document.querySelector('#drawer-times tbody'),
    timesUpdated: $('#drawer-times-updated'),
    stalePill: $('#stale-pill'),
    staleKeeperName: $('#stale-keeper-name'),
    staleNudgeBtn: $('#btn-open-nudge'),
    amenities: $('#drawer-amenities'),
    rateBtn: $('#btn-rate-masjid'),
    contributors: $('#drawer-contributors'),
    favoriteBtn: $('#btn-favorite'),
    navigateBtn: $('#btn-navigate'),
    setDefaultBtn: $('#btn-set-default'),
    editBtn: $('#btn-edit-mosque'),
    editForm: $('#edit-mosque-form'),
    editHint: $('#edit-mosque-hint'),
    editConfirm: $('#btn-edit-confirm'),
    editCancel: $('#btn-edit-cancel'),
    closeBtn: $('#btn-close-mosque'),
    reactivateBtn: $('#btn-reactivate-mosque'),
    submitToggleBtn: $('#btn-submit-update'),
    submitForm: $('#submit-form'),
    submitConfirm: $('#btn-submit-confirm'),
    submitCancel: $('#btn-submit-cancel'),
  };
  const ratingEls = {
    modal: $('#rating-modal'),
    target: $('#rating-target'),
    kind: $('#rating-kind'),
    stars: $('#rating-stars'),
    save: $('#rating-save'),
  };
  const nudgeEls = {
    sheet: $('#nudge-sheet'),
    list: $('#nudge-prayer-list'),
    summary: $('#nudge-summary'),
    count: $('#nudge-count'),
    avatar: $('#nudge-keeper-avatar'),
    keeperName: $('#nudge-keeper-name'),
    masjidName: $('#nudge-masjid-name'),
    sendBtn: $('#btn-send-nudge'),
    becomeBtn: $('#btn-nudge-become-keeper'),
  };
  const nudgeTimeEls = {
    popup: $('#nudge-time-popup'),
    title: $('#nudge-time-title'),
    current: $('#nudge-time-current'),
    input: $('#nudge-time-input'),
    applyBtn: $('#btn-nudge-time-apply'),
    clearBtn: $('#btn-nudge-time-clear'),
  };
  const authBtn = $('#auth-btn');
  const shareAppBtn = $('#share-app-btn');
  const accountMenu = $('#account-menu');
  const accountEmail = $('#account-email');
  const accountFollowersCount = $('#account-followers-count');
  const accountFollowersLabel = $('#account-followers-label');
  const accountLogout = $('#account-logout');
  const loginModal = $('#login-modal');
  const loginForm = $('#login-form');
  const mapview = $('#mapview');
  const QAZA_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const QAZA_LABELS = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
  const AMENITY_KINDS = ['size', 'wudu', 'washrooms', 'accessibility'];
  const AMENITY_LABELS = {
    size: 'Size',
    wudu: 'Wudu area',
    washrooms: 'Washrooms',
    accessibility: 'Accessibility',
  };
  const AMENITY_RATING_STORAGE = 'takbeer_amenity_ratings_v1';
  let qazaServerSyncInFlight = null;
  let qazaLastServerOwner = null;
  let pendingAmenityRating = 0;
  let nudgeState = { keeper: null, currentTimes: {}, proposed: {} };
  let nudgeEditingPrayer = null;

  // ───── State ─────
  // Exposed on window so e2e tests can introspect during diagnostics.
  // (No production code reads window.__jamatView.)
  window.__jamatView = null;
  const view = {
    activeTab: 'nearby',
    nearby: [],
    favorites: [],
    filter: '',
    searchResults: null,
    selected: null,
    me: null,                // /users/me payload (incl. defaultMosque)
    loginAttempt: null,
    defaultMosqueObj: null,  // hydrated mosque used for the hero
    countdownTimer: null,
    map: null,
    userMarker: null,
    mosqueMarkers: [],
    lastUserPos: null,    // remembered so map repaints (e.g. after add) can re-center
    addMode: false,       // true while user is dropping a pin to add a mosque
    pendingMarker: null,  // L.marker for the temp brass pin
    pendingPin: null,     // {lat,lng} of the temp pin
    addCaptcha: null,     // {id, question} for the server-side human check
    suppressNextHashChange: false, // avoid re-applying state when WE pushed it
  };
  window.__jamatView = view;

  // ───── Boot ─────
  document.addEventListener('DOMContentLoaded', async () => {
    // i18n must run BEFORE the rest so all the data-i18n strings get
    // their initial pass before app code starts toggling visibility.
    if (window.i18n) {
      await window.i18n.init();
      wireLangPicker();
    }
    renderAppVersion();
    refreshAuthBtn();
    // Skeleton on the hero until the first render lands. Avoids the brief
    // flash of "Find a masjid nearby" / placeholder copy on cold loads with
    // a slow network. renderHero() removes the class as soon as it paints
    // anything (real data OR a deliberate empty-state).
    document.querySelector('.next-card')?.classList.add('is-loading');
    wireHistory();
    wireTabs();
    wireSearch();
    wireDrawer();
    wireMasjidRating();
    wireNudgeSheet();
    wireQaza();
    wireLocate();
    wireMapToggle();
    wireLogin();
    wireShareApp();
    wireReminders();
    wireRefreshButton();
    wirePullToRefresh();
    wirePushUpdates();
    wireSuggestions();
    wireSunCard();
    wireNativeScanNotice();
    wirePermissionRevocationBanner();
    wireAuthExpired();
    wireLoadRetry();
    renderQazaSummary();

    // While the page is still loading the user has not asked for anything,
    // so a session that ran out is tidied up without an error message. The
    // sign-in window explains it the next time it opens.
    view.booting = true;
    dropExpiredSessionQuietly();
    try {
      await loadProfile();
      await loadFavorites();
    } finally {
      view.booting = false;
    }
    await loadInitialList();
    await applyDiscoveryParams();
    hydrateDefaultMosque();
    refreshInbox();
    applyHashState();
  });

  async function renderAppVersion() {
    // Two surfaces show this: the footer (#app-version) on the home view,
    // and the login modal (#login-version) so users can read the version
    // on the very first screen they see — useful for support handoffs and
    // for telling Internal-track installs apart from Production.
    const targets = ['#app-version', '#login-version']
      .map(sel => $(sel))
      .filter(Boolean);
    if (!targets.length) return;

    try {
      const info = await window.Capacitor?.Plugins?.App?.getInfo?.();
      if (!info) return;

      const version = info.version || 'unknown';
      const build = info.build ? ` (${info.build})` : '';
      const text = `Version ${version}${build}`;
      for (const el of targets) {
        el.textContent = text;
        el.hidden = false;
      }
    } catch (err) {
      console.debug('Native app version unavailable:', err);
    }
  }

  // ─── History API: keep the back button INSIDE the app ───
  // Each overlay (map, drawer, login) pushes a hash state when it opens.
  // When the user hits the browser's back button, we close the topmost
  // overlay instead of leaving the site.
  function wireHistory() {
    window.addEventListener('popstate', () => {
      // popstate means the URL changed (back/forward). Re-derive UI state
      // from the URL — close any overlay that's no longer represented.
      applyHashState();
    });
    window.addEventListener('hashchange', () => {
      if (view.suppressNextHashChange) {
        view.suppressNextHashChange = false;
        return;
      }
      applyHashState();
    });
  }

  function pushHash(name, replace = false) {
    view.suppressNextHashChange = true;
    const url = name ? `#${name}` : location.pathname + location.search;
    if (replace) history.replaceState({ overlay: name }, '', url);
    else history.pushState({ overlay: name }, '', url);
  }

  // Read the current hash and reconcile the UI against it.
  // Does NOT push new history entries — only opens/closes overlays.
  function applyHashState() {
    const hash = location.hash.replace(/^#/, '');
    const isMap = hash === 'map' || hash.startsWith('mosque/');
    const mosqueId = hash.startsWith('mosque/') ? hash.slice('mosque/'.length) : null;
    const isLogin = hash === 'login';
    // #inbox is the deep-link target for the new-suggestion push (and
    // anywhere else that wants to open the inbox programmatically).
    const isInbox = hash === 'inbox';
    const isQaza = hash === 'qaza';

    // Map. Skipped when Leaflet failed to load so a #mosque/ link still
    // reaches the drawer below.
    if (isMap && window.L && mapview.getAttribute('aria-hidden') !== 'false') {
      openMapInternal(view.lastUserPos);
    } else if (!isMap && mapview.getAttribute('aria-hidden') === 'false') {
      closeMapInternal();
    }

    // Drawer
    if (mosqueId && (!view.selected || view.selected.id !== mosqueId)) {
      openDetailInternal(mosqueId);
    } else if (!mosqueId && drawer.getAttribute('aria-hidden') === 'false') {
      closeDrawerInternal();
    }

    // Personal qaza drawer
    if (isQaza && qazaDrawer?.getAttribute('aria-hidden') !== 'false') {
      openQazaInternal();
    } else if (!isQaza && qazaDrawer?.getAttribute('aria-hidden') === 'false') {
      closeQazaInternal();
    }

    // Login
    if (isLogin && loginModal.getAttribute('aria-hidden') !== 'false') {
      openLoginInternal();
    } else if (!isLogin && loginModal.getAttribute('aria-hidden') === 'false') {
      closeLoginInternal();
    }

    // Inbox (suggestion deep-link). Refresh first so the latest suggestion
    // is rendered when the modal opens — the user just got a push for
    // something the local state may not know about yet.
    const inboxModal = document.getElementById('inbox-modal');
    if (isInbox && inboxModal && inboxModal.getAttribute('aria-hidden') !== 'false') {
      refreshInbox().finally(() => {
        if (typeof openInboxModal === 'function') openInboxModal();
      });
    } else if (!isInbox && inboxModal && inboxModal.getAttribute('aria-hidden') === 'false') {
      // Don't auto-close on hash change — user may have opened it via the
      // bell, then navigated. The X / Esc / [data-close-modal] handlers
      // own the close path.
    }
  }

  // ─── Auth ───
  function devAuthEnabled() {
    const flag = window.JAMAT_CONFIG?.devAuthEnabled;
    if (typeof flag === 'boolean') return flag;
    const h = window.location?.hostname || '';
    return h === 'localhost' || h === '127.0.0.1' || h === '' || h.endsWith('.local') || h.endsWith('.trycloudflare.com');
  }
  function hasStoredAppJwt() {
    try { return !!window.authExchange?.getStoredAppJwt?.(); } catch { return false; }
  }
  function getEmail() {
    const email = localStorage.getItem(STORAGE_EMAIL);
    if (!email) return null;
    // In production the mirrored email is only a display hint; a real
    // app JWT must also be present. Local dev can still use email-only
    // identity through the explicit dev-auth fallback.
    if (hasStoredAppJwt() || devAuthEnabled()) return email;
    return null;
  }
  function setEmail(e) {
    if (e) localStorage.setItem(STORAGE_EMAIL, e);
    else localStorage.removeItem(STORAGE_EMAIL);
  }

  function qazaOwnerKey() {
    return getEmail() || 'anonymous';
  }

  function isSignedInForServerSync() {
    return !!getEmail();
  }

  // ─── Local-first preferences (work without an account) ───
  // Anonymous / signed-out users can still pick a default mosque, set
  // reminders, etc. Their preferences live in localStorage on this device
  // only. Signing in is an *upgrade* that mirrors prefs to the server so
  // they sync across devices — it's not a gate for using the app.
  const STORAGE_LOCAL_DEFAULT = 'jamat.localDefaultMosqueId';
  function getLocalDefaultMosqueId() {
    return localStorage.getItem(STORAGE_LOCAL_DEFAULT);
  }
  function setLocalDefaultMosqueId(id) {
    if (id) localStorage.setItem(STORAGE_LOCAL_DEFAULT, id);
    else localStorage.removeItem(STORAGE_LOCAL_DEFAULT);
  }
  // Effective default. The server's defaultMosqueId is only trusted when
  // we *know* we're signed in (have an email in localStorage) — otherwise
  // it could be a leaked/cached server response (cookie auth, dev fallback,
  // proxy caching) and we'd mislabel a stranger's pick as "your default."
  // The localStorage value is always trusted: it's per-device.
  function effectiveDefaultMosqueId() {
    if (getEmail() && view.me?.defaultMosqueId) return view.me.defaultMosqueId;
    return getLocalDefaultMosqueId();
  }
  function userPickedDefault() {
    if (getEmail() && view.me?.defaultMosqueId) return true;
    if (getLocalDefaultMosqueId()) return true;
    return false;
  }

  // Gate for actions that write to other users' data on the server
  // (submitting times, suggesting updates, following keepers). These
  // change shared records, so they require an account. Reading mosques,
  // setting your own local default / reminders does NOT — those work
  // anonymously on this device.
  // Returns true if the user is signed-in (action can proceed).
  // Returns false if signed-out and shows the login modal — the caller
  // should bail out.
  // Pass `resumeAfterLogin` to continue the interrupted flow once sign-in
  // succeeds: the login modal sits on top of whatever screen the user was
  // on, so their form state survives, and the callback re-runs the action
  // they originally tapped instead of dumping them on a reset screen.
  // `reasonKey` is an i18n key holding a whole sentence ("Sign in to save
  // this masjid."). It is shown inside the sign-in window, where the user
  // is looking, not in a toast underneath it.
  function requireSignIn(reasonKey, resumeAfterLogin = null) {
    if (getEmail()) return true;
    view.pendingAuthAction = typeof resumeAfterLogin === 'function' ? resumeAfterLogin : null;
    pushHash('login');
    openLoginInternal(signInReasonText(reasonKey));
    return false;
  }

  // Reasons that only touch the user's own things; every other gated
  // action changes times or details that everyone sees.
  const PERSONAL_SIGN_IN_REASONS = new Set(['signin.why.favorite', 'signin.why.followKeeper']);
  function signInReasonText(reasonKey) {
    const tr = window.i18n?.t;
    if (!reasonKey || !tr) return '';
    const reason = tr(reasonKey);
    if (!reason || reason === reasonKey) return '';
    return PERSONAL_SIGN_IN_REASONS.has(reasonKey) ? reason : `${reason} ${tr('signin.why.shared')}`;
  }

  // Return to the home base view (hero + directory list) from any overlay.
  // Used after actions that complete a journey — e.g. picking a default
  // masjid from the map or detail drawer — so the user lands back on the
  // screen that reflects the result instead of having to back out manually.
  function goHome() {
    closeDrawerInternal();
    closeMapInternal();
    if (location.hash) {
      // Collapse the current overlay's history entry rather than pushing a
      // new one, so pressing Back doesn't reopen the overlay we just closed.
      history.replaceState({ overlay: '' }, '', location.pathname + location.search);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function refreshAuthBtn() {
    const email = getEmail();
    const label = authBtn.querySelector('.auth-btn__label');
    const avatar = authBtn.querySelector('.auth-btn__avatar');
    const followers = authBtn.querySelector('.auth-btn__followers');
    if (email) {
      authBtn.dataset.state = 'signed-in';
      authBtn.setAttribute('aria-expanded', accountMenu && !accountMenu.hidden ? 'true' : 'false');
      authBtn.setAttribute('aria-controls', 'account-menu');
      authBtn.setAttribute('aria-label', window.i18n?.t('account.openAria') ?? 'Open account menu');
      label.textContent = email.split('@')[0];
      avatar.textContent = email[0]?.toUpperCase() || '·';
      const followerCount = Number(view.me?.timeKeeperFollowerCount) || 0;
      if (followers && followerCount > 0) {
        followers.hidden = false;
        followers.textContent = String(followerCount);
        followers.title = followerCount === 1 ? '1 follower' : `${followerCount} followers`;
        followers.setAttribute('aria-label', followers.title);
      } else if (followers) {
        followers.hidden = true;
        followers.textContent = '';
        followers.removeAttribute('aria-label');
        followers.removeAttribute('title');
      }
    } else {
      delete authBtn.dataset.state;
      authBtn.removeAttribute('aria-expanded');
      authBtn.removeAttribute('aria-controls');
      authBtn.setAttribute('aria-label', window.i18n?.t('auth.signIn') ?? 'Sign in or sign up');
      label.textContent = window.i18n?.t('auth.signIn') ?? 'Sign in or sign up';
      avatar.textContent = '?';
      if (followers) {
        followers.hidden = true;
        followers.textContent = '';
        followers.removeAttribute('aria-label');
        followers.removeAttribute('title');
      }
      closeAccountMenu();
    }
    refreshAccountMenu();
  }

  function wireKeeperIntro() {
    const modal = document.getElementById('keeper-intro-modal');
    if (!modal) return;
    const storageKey = 'takbeer_keeper_intro_seen_v2';
    const close = () => {
      modal.setAttribute('aria-hidden', 'true');
      try { localStorage.setItem(storageKey, 'true'); } catch {}
    };
    modal.querySelectorAll('[data-close-keeper-intro]').forEach(el => {
      el.addEventListener('click', close);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.getAttribute('aria-hidden') === 'false') close();
    });
    let seen = false;
    try { seen = localStorage.getItem(storageKey) === 'true'; } catch {}
    if (!seen) {
      setTimeout(() => modal.setAttribute('aria-hidden', 'false'), 650);
    }
  }

  function wireShareApp() {
    if (!shareAppBtn) return;
    shareAppBtn.addEventListener('click', async () => {
      const websiteUrl = 'https://jummatime.com/app/';
      const title = window.i18n?.t('share.title') ?? 'JummaTime';
      const text = window.i18n?.t('share.message')
        ?? `Assalamu alaikum, find your masjid's Jummah time on JummaTime.\n${websiteUrl}`;
      try {
        if (navigator.share) {
          await navigator.share({ title, text });
          return;
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
      const messageParts = [text];
      if (!text.includes(websiteUrl)) messageParts.push(websiteUrl);
      const message = messageParts.join('\n');
      const target = `https://wa.me/?text=${encodeURIComponent(message)}`;
      // A 'noopener' feature string makes window.open return null even on
      // success, so detach the opener by hand and fall back only on a real block.
      const opened = window.open(target, '_blank');
      if (opened) opened.opener = null;
      else window.location.href = target;
    });
  }

  function refreshAccountMenu() {
    if (!accountMenu) return;
    const email = getEmail();
    const followerCount = Number(view.me?.timeKeeperFollowerCount) || 0;
    if (accountEmail) accountEmail.textContent = email || '';
    if (accountFollowersCount) accountFollowersCount.textContent = String(followerCount);
    if (accountFollowersLabel) {
      accountFollowersLabel.textContent = followerCount === 1
        ? (window.i18n?.t('account.follower') ?? 'follower')
        : (window.i18n?.t('account.followers') ?? 'followers');
    }
  }

  function openAccountMenu() {
    if (!accountMenu || !getEmail()) return;
    refreshAccountMenu();
    accountMenu.hidden = false;
    authBtn.setAttribute('aria-expanded', 'true');
  }

  function closeAccountMenu() {
    if (!accountMenu) return;
    accountMenu.hidden = true;
    if (authBtn?.dataset?.state === 'signed-in') authBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleAccountMenu() {
    if (!accountMenu) return;
    if (accountMenu.hidden) openAccountMenu();
    else closeAccountMenu();
  }

  async function signOutCurrentUser() {
    const wasEmail = getEmail();
    closeAccountMenu();
    // Drop FCM topic subscriptions before clearing identity. Without this,
    // the device keeps receiving keeper-update pushes for the signed-out user.
    window.takbeerPush?.unsubscribeAll?.().catch(() => {});
    window.authExchange?.clearStoredAppJwt?.();
    // Android app: queued board photos of this account leave the device.
    window.JAMAT_TIMETABLE_UPLOAD?.dropOtherAccounts?.().catch(() => {});
    await window.auth?.signOut?.().catch(() => {});
    setEmail(null);
    view.me = null;
    refreshInbox();
    refreshAuthBtn();
    renderQazaDrawer();
    renderQazaSummary();
    refreshQazaFromServer();
    await loadProfile().then(loadFavorites).then(renderActivePanel);
    hydrateDefaultMosque();
    toast(window.i18n?.t('toast.signedOut') ?? (wasEmail ? `Signed out ${wasEmail}` : 'Signed out'));
  }

  // Listen for the api.js "your token went stale" signal. This fires
  // when a 401 comes back from a request that DID carry a bearer token
  // (token expired, account soft-deleted server-side, secret rotated).
  // api.js already wiped the token+user from localStorage; we just need
  // to refresh the UI so the auth button stops claiming we're signed in
  // and the next protected action prompts the login modal.
  // The stored session says by itself that it has run out (30 days): sign
  // out locally before any request is sent with it, so the page never
  // shows the account name and then takes it away with an error.
  function dropExpiredSessionQuietly() {
    try {
      const exch = window.authExchange;
      const token = exch?.getStoredAppJwt?.();
      // 12 hours' leeway so a phone whose clock runs fast isn't signed
      // out at every launch; the server's own 401 still covers the gap.
      if (!token || !exch?.isAppJwtExpired?.(token, Date.now() - 12 * 60 * 60 * 1000)) return false;
      const hadAccount = !!getEmail();
      exch.clearStoredAppJwt();
      setEmail(null);
      view.me = null;
      view.favorites = [];
      try { window.JAMAT_TIMETABLE_UPLOAD?.dropOtherAccounts?.().catch(() => {}); } catch {}
      // auth.js loads as a module and may not be here yet; its own load
      // is awaited inside signOut(), so a late call still clears Google's
      // side and no request falls back to that token.
      const dropGoogle = () => { try { window.auth?.signOut?.().catch(() => {}); } catch {} };
      if (window.auth) dropGoogle(); else window.addEventListener('load', dropGoogle, { once: true });
      view.sessionEndedQuietly = hadAccount;
      refreshAuthBtn();
      // Missed-prayer counts are kept per account; redraw them for the
      // signed-out state.
      try { renderQazaDrawer(); renderQazaSummary(); } catch {}
      return true;
    } catch {
      return false;
    }
  }

  function wireAuthExpired() {
    let lastToastAt = 0;
    window.addEventListener('jamat:auth-expired', () => {
      try { setEmail(null); } catch {}
      // Same cleanup as a manual sign-out: no profile, favourites or inbox
      // of the expired account may stay on screen, and no Firebase session
      // may linger for api.js to fall back to.
      view.me = null;
      view.favorites = [];
      try { window.JAMAT_TIMETABLE_UPLOAD?.dropOtherAccounts?.().catch(() => {}); } catch {}
      try { window.auth?.signOut?.().catch(() => {}); } catch {}
      try { refreshAuthBtn(); } catch {}
      try { refreshInbox(); } catch {}
      try { renderActivePanel(); } catch {}
      try { renderQazaDrawer(); renderQazaSummary(); } catch {}
      // Found while the page was loading: the user did nothing, so no
      // message pops up. The account button already reads "Sign in", and
      // the sign-in window says why when it is next opened.
      if (view.booting) {
        view.sessionEndedQuietly = true;
        return;
      }
      // Throttle the toast so a burst of parallel 401s (favorites +
      // notifications + profile) doesn't spam the user.
      const now = Date.now();
      if (now - lastToastAt > 5000) {
        lastToastAt = now;
        toast(window.i18n?.t('toast.sessionEnded') ?? "You've been signed out. Sign in again when you're ready.", 6000);
      }
    });
  }

  function wireLogin() {
    const canUseDevAuth = devAuthEnabled();
    const passwordInput = loginForm.elements['password'];
    const passwordHint = loginForm.querySelector('.login-form__hint');
    if (passwordInput) {
      passwordInput.required = !canUseDevAuth;
    }
    // Local development only: say that an email alone is enough there.
    if (passwordHint && canUseDevAuth) {
      passwordHint.removeAttribute('data-i18n');
      passwordHint.textContent = window.i18n?.t('login.passwordHint') ?? 'Email-only sign-in is available in local development only.';
    }

    authBtn.addEventListener('click', () => {
      if (getEmail()) {
        toggleAccountMenu();
        return;
      }
      pushHash('login');
      openLoginInternal();
    });

    accountLogout?.addEventListener('click', () => {
      // Everything that matters (the stored session) is cleared before
      // anything in there can fail, so a late hiccup is not the user's
      // problem: log it and leave the signed-out screen as it is.
      signOutCurrentUser().catch((err) => {
        console.warn('Sign-out cleanup failed:', err);
        refreshAuthBtn();
      });
    });

    document.addEventListener('click', (e) => {
      if (!accountMenu || accountMenu.hidden) return;
      const target = e.target;
      if (accountMenu.contains(target) || authBtn.contains(target)) return;
      closeAccountMenu();
    });

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(loginForm);
      const email = fd.get('email')?.toString().trim().toLowerCase();
      const password = fd.get('password')?.toString() || '';
      if (!email) return;

      if (view.loginAttempt?.busy || !document.getElementById('signup-confirmation').hidden) return;
      const attempt = { email, busy: true };
      view.loginAttempt = attempt;
      setLoginBusy(true);
      try {
        if (password) {
          const exch = window.authExchange;
          if (!exch) throw new Error('Auth exchange module not loaded');
          if (e.submitter?.id === 'login-create-account') {
            // Preview never creates an account; creation requires confirmation.
            try {
              const preview = await api.authRegister(email, password, { preview: true });
              if (view.loginAttempt !== attempt) return;
              if (preview?.registrationRequired !== true || preview.email !== email) {
                throw new Error(window.i18n.t('login.signupCheckFailed'));
              }
              document.getElementById('signup-email').textContent = email;
              document.getElementById('login-entry').hidden = true;
              document.getElementById('signup-confirmation').hidden = false;
              setLoginBusy(false);
              document.getElementById('signup-confirm').focus();
              return;
            } catch (err) {
              if (view.loginAttempt !== attempt) return;
              if (err.status === 409) {
                setLoginStatus(window.i18n.t('login.existingAccount'));
                return;
              }
              throw err;
            }
          }
          const res = await api.authLogin(email, password);
          await completePasswordSignIn(res, attempt);
          return;
        } else {
          if (!canUseDevAuth) {
            toast(window.i18n?.t('login.passwordRequired') ?? 'Enter your password to sign in.');
            return;
          }
          // Email-only fallback (local/dev-auth path).
          setEmail(email);
        }
        await afterSignIn(email);
      } catch (err) {
        if (view.loginAttempt === attempt) {
          console.warn('Sign-in failed:', err);
          setLoginStatus(passwordSignInMessage(err, 'login.err.signIn'));
        }
      } finally {
        if (view.loginAttempt === attempt) {
          attempt.busy = false;
          setLoginBusy(false);
        }
      }
    });

    document.getElementById('signup-cancel').addEventListener('click', () => {
      resetLoginStep();
      loginForm.elements.email.focus();
      loginForm.elements.email.select();
    });
    document.getElementById('signup-confirm').addEventListener('click', async () => {
      const attempt = view.loginAttempt;
      if (!attempt || attempt.busy || document.getElementById('signup-confirmation').hidden) return;
      attempt.busy = true;
      setLoginBusy(true);
      try {
        const res = await api.authRegister(attempt.email, loginForm.elements.password.value);
        await completePasswordSignIn(res, attempt);
      } catch (err) {
        if (view.loginAttempt !== attempt) return;
        if (err.status !== 409) console.warn('Sign-up failed:', err);
        toast(err.status === 409 ? window.i18n.t('login.existingAccount') : passwordSignInMessage(err, 'login.err.signUp'), 6000);
        if (err.status === 409) resetLoginStep();
      } finally {
        if (view.loginAttempt === attempt) {
          attempt.busy = false;
          setLoginBusy(false);
        }
      }
    });

    // Google sign-in button. Hidden unless Firebase web config is filled
    // in (config.js → JAMAT_CONFIG.firebase). When visible, clicking it:
    //   1. opens the Firebase popup (handled by js/auth.js)
    //   2. exchanges the resulting Firebase ID token for our app JWT via
    //      POST /api/auth/google (handled by js/auth-exchange.js)
    //   3. mirrors the email into local state so the rest of the app
    //      (auth-btn label, dev-auth header for endpoints not yet behind
    //      the JWT, getEmail() checks) keeps working unchanged.
    const googleBtn = document.getElementById('login-google');
    const loginDivider = document.getElementById('login-divider');
    if (googleBtn) {
      const fbConfigured = !!window.auth?.isConfigured?.();
      googleBtn.hidden = !fbConfigured;
      if (loginDivider) loginDivider.hidden = !fbConfigured;
      googleBtn.addEventListener('click', handleGoogleSignIn);
    }

    document.querySelectorAll('[data-close-modal]').forEach(el =>
      el.addEventListener('click', closeLogin)
    );
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && accountMenu && !accountMenu.hidden) closeAccountMenu();
      if (e.key === 'Escape' && loginModal.getAttribute('aria-hidden') === 'false') closeLogin();
    });
  }

  // Inline status inside the login modal. Toasts alone are easy to miss
  // behind the modal card, and a sign-in failure needs to stay readable.
  function setLoginStatus(msg, kind = 'error') {
    const el = document.getElementById('login-status');
    if (!el) { if (msg) toast(msg, 6000); return; }
    el.textContent = msg || '';
    el.hidden = !msg;
    el.dataset.kind = msg ? kind : '';
  }

  // Facebook / Instagram / LINE style in-app browsers: Google refuses
  // OAuth there (disallowed_useragent), so the popup can never succeed.
  function isEmbeddedBrowser() {
    if (window.auth?.isNative?.()) return false;
    return /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|Snapchat|; wv\)/i.test(navigator.userAgent || '');
  }

  // Plain words for a failed email + password sign-in or sign-up. The
  // server's own sentence is kept only for a request it rejected as
  // wrong (4xx); connection and server faults get our wording.
  function passwordSignInMessage(err, fallbackKey) {
    const tr = (key, fallback) => window.i18n?.t(key) ?? fallback;
    const status = err?.status;
    const msg = String(err?.message || '');
    if (status === 0 || /network error|failed to fetch|load failed/i.test(msg)) {
      return tr('login.err.network', 'Could not reach the sign-in service. Check your connection and try again.');
    }
    if (status === 401) return tr('login.err.credentials', "That email or password isn't right. Check them and try again.");
    if (status === 429) return tr('login.err.tooMany', 'Too many attempts. Wait a minute and try again.');
    if (status === 403) return tr('login.err.disabled', 'This account cannot sign in. Contact us if you think this is a mistake.');
    if (status >= 500) return tr('login.err.server', 'Something went wrong on our side. Please try again in a minute.');
    if (status >= 400 && msg && msg.length <= 140) return msg;
    // Our own already-translated sentence (it has no status code).
    if (msg && msg === window.i18n?.t('login.signupCheckFailed')) return msg;
    return tr(fallbackKey, "We couldn't sign you in. Please try again.");
  }

  function googleSignInMessage(err) {
    const t = (key, fallback) => window.i18n?.t(key) ?? fallback;
    const code = err?.code || '';
    const msg = String(err?.message || err || '');
    if (code === 'auth/popup-blocked') {
      return t('login.err.popupBlocked', 'Your browser blocked the Google window. Allow pop-ups for this site, then tap Continue with Google again.');
    }
    if (code === 'auth/network-request-failed' || err?.status === 0 || /dynamically imported module|Importing a module script failed/i.test(msg)) {
      return t('login.err.network', 'Could not reach the sign-in service. Check your connection and try again.');
    }
    if (code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
      return t('login.err.unsupported', 'This browser cannot open Google sign-in. Open jummatime.com in Chrome or Safari, or use email and password.');
    }
    if (code === 'auth/unauthorized-domain') {
      return t('login.err.domain', 'Google sign-in is not enabled for this address. Use jummatime.com, or sign in with email and password.');
    }
    if (code === 'auth/too-many-requests') {
      return t('login.err.tooMany', 'Too many attempts. Wait a minute and try again.');
    }
    if (code === 'auth/user-disabled' || err?.status === 403) {
      return t('login.err.disabled', 'This account cannot sign in. Contact us if you think this is a mistake.');
    }
    // Setup faults in the Android build. The user cannot fix these, so
    // the technical detail goes to the log and they are pointed at the
    // way that does work.
    if (/not registered to use OAuth2\.0|package name and SHA-1|plugin missing|not configured for this Android build|DEVELOPER_ERROR/i.test(msg)) {
      console.error('Google sign-in Android configuration failed:', err);
      return t('login.err.androidSetup', "Google sign-in isn't working in this version of the app yet. Please use email and password for now.");
    }
    if (err?.status >= 500) {
      return t('login.err.server', 'Something went wrong on our side. Please try again in a minute.');
    }
    console.error('Google sign-in failed:', err);
    return t('login.err.generic', 'Google sign-in did not finish. Please try again.');
  }

  function isSignInCancel(err) {
    const code = err?.code || '';
    // Web (Firebase JS SDK popup) uses err.code; native (Capacitor plugin
    // -> Android Credential Manager) only says "cancel" in the message.
    return code === 'auth/popup-closed-by-user'
      || code === 'auth/cancelled-popup-request'
      || code === 'auth/user-cancelled'
      || /cancel(l)?ed/i.test(String(err?.message || err || ''));
  }

  let googleSignInInFlight = false;

  async function handleGoogleSignIn() {
    if (googleSignInInFlight) return;
    if (!window.auth?.signInWithGoogle || !window.authExchange?.exchangeFirebaseToken) {
      setLoginStatus(window.i18n?.t('login.err.unavailable') ?? 'Google sign-in is not available right now. Use email and password instead.');
      return;
    }
    if (isEmbeddedBrowser()) {
      setLoginStatus(window.i18n?.t('login.err.embedded') ?? 'Google does not allow sign-in inside this in-app browser. Open jummatime.com in Chrome or Safari, or use email and password.');
      return;
    }
    googleSignInInFlight = true;
    setLoginStatus('');
    // signInWithGoogle() is called before any await so the popup opens
    // inside the tap (a later open gets blocked as a pop-up). Controls
    // are disabled after the call for the same reason.
    const pending = window.auth.signInWithGoogle();
    setLoginBusy(true);
    // Say what is happening while Google's window is open; otherwise the
    // greyed-out form looks frozen.
    setLoginStatus(window.i18n?.t('login.waitingGoogle') ?? 'Choose your Google account to continue…', 'info');
    let firebaseSignedIn = false;
    try {
      const credential = await pending;
      firebaseSignedIn = true;
      setLoginStatus(window.i18n?.t('login.finishing') ?? 'Finishing sign-in…', 'info');
      const idToken = await credential.user.getIdToken();
      let data;
      try {
        data = await window.authExchange.exchangeFirebaseToken(idToken);
      } catch (err) {
        // One retry for a dropped connection or a restarting server; the
        // user already picked an account and should not have to redo it.
        if (!(err?.status === 0 || err?.status >= 500)) throw err;
        await new Promise(r => setTimeout(r, 1200));
        data = await window.authExchange.exchangeFirebaseToken(idToken);
      }
      const email = data.user?.email || credential.user?.email;
      if (!email) throw new Error('Account has no email address');
      // Mirror the email into the existing dev-auth slot so getEmail()
      // and the auth-btn UI both keep working without a refactor. The
      // app JWT in localStorage is what api.js actually sends.
      setEmail(email);
      setLoginStatus('');
      await afterSignIn(email);
    } catch (err) {
      // Half-finished sign-in: Google accepted the account but the app
      // session was not established. Drop both sides so no request goes
      // out carrying a Firebase token while the UI says signed out.
      if (firebaseSignedIn && !getEmail()) {
        window.authExchange?.clearStoredAppJwt?.();
        await window.auth.signOut?.().catch(() => {});
      }
      // Cancellation isn't an error: the user just dismissed the picker.
      setLoginStatus(isSignInCancel(err) ? '' : googleSignInMessage(err));
    } finally {
      googleSignInInFlight = false;
      setLoginBusy(false);
    }
  }

  // Shared post-auth sequence for every sign-in path (email+password,
  // dev email-only, Google). Syncs local state with the account, then
  // resumes the action that triggered the sign-in gate (if any) so the
  // user continues exactly where they left off — same screen, same form
  // values — instead of being dropped back on a reset view.
  async function afterSignIn(email) {
    // Android app: photos queued by a previous account are never sent
    // with this account's credentials.
    window.JAMAT_TIMETABLE_UPLOAD?.dropOtherAccounts?.().catch(() => {});
    // Capture the interrupted action BEFORE closing the modal: the close
    // path clears view.pendingAuthAction (that's the user-cancel path).
    const resume = view.pendingAuthAction;
    view.pendingAuthAction = null;
    view.sessionEndedQuietly = false;
    refreshAuthBtn();
    migrateAnonymousQazaToOwner();
    renderQazaDrawer();
    renderQazaSummary();
    refreshQazaFromServer();
    closeLogin();
    await loadProfile();
    // The first authenticated call can reject the new token (account
    // removed, server secret rotated). api.js has already cleared the
    // session and said so; do not then welcome the user or replay the
    // action as if sign-in had worked.
    if (!getEmail()) return;
    await loadFavorites();
    renderActivePanel();
    hydrateDefaultMosque();
    toast(window.i18n?.t('toast.signedIn', { name: email }) ?? `Signed in as ${email}`);
    if (resume) {
      try { await resume(); } catch { /* the action surfaces its own errors */ }
    }
  }

  function setLoginBusy(busy) {
    // A Google sign-in owns the modal until it settles; an email attempt
    // finishing meanwhile must not re-enable the controls under it.
    if (!busy && googleSignInInFlight) return;
    loginModal.querySelectorAll('#login-form input, #login-form button, #login-google, #signup-confirm, #signup-cancel')
      .forEach(el => { el.disabled = busy; });
    loginModal.setAttribute('aria-busy', String(busy));
  }

  function resetLoginStep() {
    view.loginAttempt = null;
    setLoginStatus('');
    document.getElementById('login-entry').hidden = false;
    document.getElementById('signup-confirmation').hidden = true;
    document.getElementById('signup-email').textContent = '';
    setLoginBusy(false);
  }

  async function completePasswordSignIn(res, attempt) {
    if (view.loginAttempt !== attempt || loginModal.getAttribute('aria-hidden') !== 'false') return;
    window.authExchange.storeAppJwt(res.token, res.user);
    setEmail(res.user.email);
    await afterSignIn(res.user.email);
  }

  // `reason` is one plain sentence saying why sign-in is being asked for
  // ("Sign in to save this masjid."). With none given, a session that
  // ended by itself is explained here instead, once.
  function openLoginInternal(reason = '') {
    resetLoginStep();
    const reasonEl = document.getElementById('login-reason');
    const introEl = document.getElementById('login-intro');
    let why = typeof reason === 'string' ? reason : '';
    if (!why && view.sessionEndedQuietly) {
      why = window.i18n?.t('login.sessionEnded') ?? 'You were signed out. Sign in again to carry on.';
    }
    view.sessionEndedQuietly = false;
    if (reasonEl) {
      reasonEl.textContent = why;
      reasonEl.hidden = !why;
    }
    // The general "what an account is for" line only when nothing more
    // specific is being said.
    if (introEl) introEl.hidden = !!why;
    // Retry a failed SDK load now, so the Google tap can open its popup
    // immediately instead of waiting on the network.
    window.auth?.init?.().catch(() => {});
    loginModal.setAttribute('aria-hidden', 'false');
    setTimeout(() => {
      const google = document.getElementById('login-google');
      // Focusing the email field on a phone raises the keyboard over the
      // Google button, the option most people want.
      if (google && !google.hidden) google.focus();
      else loginForm.querySelector('input')?.focus();
    }, 60);
  }
  function closeLoginInternal() {
    resetLoginStep();
    loginForm.elements.password.value = '';
    loginModal.setAttribute('aria-hidden', 'true');
    const reasonEl = document.getElementById('login-reason');
    if (reasonEl) { reasonEl.textContent = ''; reasonEl.hidden = true; }
    const introEl = document.getElementById('login-intro');
    if (introEl) introEl.hidden = false;
    // Closing without signing in abandons the interrupted action — don't
    // let it fire on a later, unrelated sign-in.
    view.pendingAuthAction = null;
  }
  function closeLogin() {
    view.loginAttempt = null;
    if (location.hash === '#login' && history.state?.overlay === 'login') {
      history.back();
      return;
    }
    // Opened by a direct link to #login: there is no entry of ours to go
    // back to, and history.back() would leave the site.
    if (location.hash === '#login') history.replaceState({ overlay: '' }, '', location.pathname + location.search);
    closeLoginInternal();
  }

  // ─── Data loading ───
  async function loadProfile() {
    // Don't make /users/me calls when we don't have credentials. The server
    // *should* 401 anonymous calls but a misconfigured server / proxy /
    // cache could return another user's data. Belt-and-braces: if we
    // know we're not signed in, skip the call entirely and force view.me
    // to null. The signed-out UI then has no chance of showing leaked
    // user data.
    if (!getEmail()) {
      view.me = null;
      refreshAuthBtn();
      return;
    }
    try {
      view.me = await api.getMyProfile();
      refreshAuthBtn();
      // Reminder prefs live server-side under notificationPreferences.reminderPrefs
      // so the same user on a second browser inherits the same config.
      // Server is the source of truth; we hydrate localStorage on sign-in.
      const np = view.me?.notificationPreferences;
      if (np && typeof np === 'object' && np.reminderPrefs && window.reminders?.hydrateFromServer) {
        window.reminders.hydrateFromServer(np.reminderPrefs);
      }
      // Subscribe this device to the user's per-account inbox topic so
      // server-side notifyOnSuggest pushes actually land. Use the
      // permitted-only variant: if the user hasn't granted notification
      // permission yet, queue the topic and subscribe once they grant
      // (typically via a Follow tap). This preserves the "ask only when
      // the value is obvious" rule — signin alone won't prompt.
      // No-op in the browser shell (takbeerPush is only installed by
      // native-bridge in the Capacitor wrapper).
      if (view.me?.id) {
        ensureInboxPushSubscription({ prompt: false }).catch(() => {});
        refreshInbox();
      }
    } catch {
      view.me = null;
      refreshAuthBtn();
    }
  }

  async function loadFavorites() {
    // Skip /favorites for signed-out users — they have no account so
    // there's nothing to fetch. Same defensive pattern as loadProfile.
    if (!getEmail()) {
      view.favorites = [];
      return;
    }
    try {
      const list = await api.listFavorites();
      view.favorites = (list || []).filter(m => !R.isTestFixture(m));
    } catch { view.favorites = []; }
  }

  // A brief network or server hiccup on the very first request used to
  // leave a bare "Nothing to show here." with no way forward. Retry a
  // couple of times quietly, and if it still fails say so plainly with a
  // "Try again" button (it also retries by itself when the device comes
  // back online).
  async function loadInitialList({ attempts = 3 } = {}) {
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      try {
        // Small preview only — this list is unfiltered (no geo context yet),
        // so 50 entries is mostly noise to a user who hasn't tapped "Find
        // masjids near me". Show ~10 as a directory teaser; the locate flow
        // replaces this with the real geo-bounded set.
        const res = await api.listMosques({ limit: 10 });
        // A locate or search that finished while we were retrying wins.
        if (view.nearby.length && view.initialLoadFailed !== true && i > 0) return true;
        // Hide automated-test fixtures (e.g. "E2E Test Masjid …") that
        // leak from the test DB into the user-visible list.
        view.nearby = (res.data || []).filter(m => !R.isTestFixture(m));
        view.nearbySource = 'preview';
        view.initialLoadFailed = false;
        directoryListGeneration.nearby++;
        panLoadedNearbyIds.clear();
        renderActivePanel();
        hydrateDirectoryTimings(view.nearby);
        return true;
      } catch (err) {
        lastErr = err;
        // A 4xx is a real answer, not a hiccup: retrying won't change it.
        if (err?.status >= 400 && err?.status < 500) break;
        if (i < attempts - 1) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      }
    }
    console.warn('Could not load the masjid list', lastErr);
    if (!view.nearby.length) {
      view.initialLoadFailed = true;
      renderActivePanel();
    }
    return false;
  }

  function wireLoadRetry() {
    let busy = false;
    const retry = async () => {
      if (busy || !view.initialLoadFailed || view.nearby.length) return;
      busy = true;
      const btn = $('#load-retry');
      if (btn) btn.disabled = true;
      try {
        if (await loadInitialList({ attempts: 2 })) hydrateDefaultMosque();
      } finally {
        busy = false;
        if (btn) btn.disabled = false;
      }
    };
    $('#load-retry')?.addEventListener('click', retry);
    window.addEventListener('online', retry);
  }

  // After mosques + profile are loaded, find the user's default and use it
  // for the hero. If none chosen, fall back to first nearby with timings.
  async function hydrateDefaultMosque() {
    // Effective default: server choice (when signed-in) takes priority,
    // then the device's localStorage choice (works for signed-out users
    // who picked a mosque on this device). Only fall through to "nearest
    // with timings" when the user has explicitly chosen nothing.
    const defaultId = effectiveDefaultMosqueId();
    const signedInServerDefaultId = getEmail() && view.me?.defaultMosqueId
      ? view.me.defaultMosqueId
      : null;
    if (signedInServerDefaultId && view.defaultMosqueObj?.id !== signedInServerDefaultId) {
      view.defaultMosqueObj = null;
      renderHero();
      renderActivePanel();
    }
    let m = null;
    if (defaultId) {
      // Paint from the on-device cache first so the hero renders the
      // user's masjid times immediately, even on a cold page load with
      // a slow network. The fresh fetch below replaces it if the
      // server returns something better.
      const cached = storage.getMosqueCache?.(defaultId);
      if (cached) {
        view.defaultMosqueObj = cached;
        renderHero();
        renderActivePanel();
      }
      m = view.nearby.find(x => x.id === defaultId)
        || view.favorites.find(x => x.id === defaultId);
      if (!m || (!R.timingsFromMosque(m) && !m.effectiveTimings)) {
        try { m = await api.getMosque(defaultId); } catch {}
      }
    }
    if (!m && !defaultId) {
      m = view.favorites.find(x => R.timingsFromMosque(x))
        || view.nearby.find(x => R.timingsFromMosque(x));
    }
    // Only replace what we already painted from cache if the new
    // candidate actually has timings — otherwise a partial response
    // (e.g. /favorites without schedules) would clear the hero.
    if (m && (R.timingsFromMosque(m) || m.effectiveTimings)) {
      const needsDetail = !Object.prototype.hasOwnProperty.call(m, 'effectiveTimings')
        || !Object.prototype.hasOwnProperty.call(m, 'effectiveKeeperName')
        || !Object.prototype.hasOwnProperty.call(m, 'effectiveKeeperId');
      if (needsDetail) {
        try { m = { ...m, ...(await api.getMosque(m.id)) }; } catch {}
      }
      view.defaultMosqueObj = m;
    } else if (!view.defaultMosqueObj) {
      view.defaultMosqueObj = m || null;
    }
    renderHero();
    renderActivePanel(); // re-mark default card
  }

  // ─── Hero ───
  function scheduleDefaultMosqueReminders() {
    if (!window.reminders) return [];
    const m = view.defaultMosqueObj;
    const chosenId = effectiveDefaultMosqueId();
    // Only ring for a masjid the user chose, and never for a closed one.
    // Cancel only when that is known: a signed-in user's server-side default
    // is unknown until the profile loads, and a chosen default may not be
    // hydrated yet (resume, offline); alarms already set are kept meanwhile.
    if (!chosenId) {
      const profileUnresolved = !!getEmail() && !view.me;
      if (!profileUnresolved) window.reminders.cancel();
      refreshReminderUi();
      return [];
    }
    if (!m || String(m.id) !== String(chosenId)) {
      refreshReminderUi();
      return [];
    }
    if (m.status === 'closed') {
      window.reminders.cancel();
      refreshReminderUi();
      return [];
    }
    const timings = R.timingsFromMosque(m);
    if (!timings) return [];
    const scheduled = window.reminders.schedule(timings, m?.name || 'your masjid');
    refreshReminderUi();
    return scheduled || [];
  }

  function renderHero() {
    // First paint always clears the skeleton — empty-state copy is
    // legitimate content (signed-out user prompted to find a mosque),
    // not a "still loading" state.
    const card = document.querySelector('.next-card');
    if (card) card.classList.remove('is-loading');
    const m = view.defaultMosqueObj;
    if (card) card.hidden = !m;
    if (!m) {
      card?.classList.remove('is-closed');
      // Two empty-state shapes to keep the eyebrow and body coherent:
      //  - Signed-in (no default picked): "YOUR DEFAULT MOSQUE / No mosque
      //    selected yet — tap one and Make this my default."
      //  - Signed-out (no data yet): "FIND A MOSQUE / Tap 'Find mosques
      //    near me' below to see your local options."
      // Without this, the eyebrow said "SHOWING NEAREST MOSQUE" while the
      // body said "no mosque selected yet" — contradictory.
      const signedIn = !!getEmail();
      if (signedIn) {
        if (heroEls.eyebrow) heroEls.eyebrow.textContent = window.i18n?.t('next.eyebrow') ?? 'Your default masjid';
        heroEls.mosque.textContent = window.i18n?.t('next.empty') ?? 'No masjid selected yet';
        heroEls.sub.textContent = window.i18n?.t('next.emptyHint') ?? 'Tap a masjid below and choose “Make this my default”.';
      } else {
        if (heroEls.eyebrow) heroEls.eyebrow.textContent = window.i18n?.t('next.eyebrowNearest') ?? 'Showing nearest masjid';
        heroEls.mosque.textContent = window.i18n?.t('next.emptyAnonName') ?? 'Find a masjid nearby';
        heroEls.sub.textContent = window.i18n?.t('next.emptyAnonHint') ?? 'Tap “Find masjids near me” below to see your local options.';
      }
      heroEls.clock.hidden = true;
      if (heroEls.navigate) heroEls.navigate.hidden = true;
      if (heroEls.locate) heroEls.locate.hidden = false;
      if (heroEls.refresh) heroEls.refresh.hidden = true;
      if (heroEls.jummahWrap) heroEls.jummahWrap.hidden = true;
      if (heroEls.allWrap) heroEls.allWrap.hidden = true;
      if (heroEls.keeperRow) heroEls.keeperRow.hidden = true;
      renderQazaSummary();
      stopCountdown();
      return;
    }

    // Only call it "your default" if the user is actually signed in AND
    // they explicitly picked one. The server can return user data even
    // when we don't think we're authenticated (cookie, dev fallback,
    // cached identity), so gate on the *client's* known auth state too.
    // Without this, signed-out users saw "YOUR DEFAULT MOSQUE" labelled
    // over a nearby mosque, which makes it look like they share an
    // account globally.
    // "User picked it" includes both a server-side default (signed-in)
    // and a localStorage default (signed-out, device-only). Either way
    // it's the user's choice, so the eyebrow says "Your default mosque".
    const isFromUserChoice = userPickedDefault();
    const isClosed = m.status === 'closed';
    card?.classList.toggle('is-closed', isClosed);
    if (heroEls.eyebrow) {
      heroEls.eyebrow.textContent = window.i18n?.t(isFromUserChoice ? 'next.eyebrow' : 'next.eyebrowNearest')
        ?? (isFromUserChoice ? 'Your default masjid' : 'Showing nearest masjid');
    }
    heroEls.mosque.textContent = R.prettifyMosqueName(m.name);
    if (isClosed) {
      heroEls.sub.textContent = 'Shown as permanently closed. You can still review time keepers, vote, and choose a trusted keeper if the community needs to correct this.';
    } else {
      renderLocation(heroEls.sub, [m.city, m.country]);
    }
    const navTarget = navigationTarget(m);
    if (heroEls.navigate) {
      heroEls.navigate.hidden = !navTarget;
      if (navTarget) {
        heroEls.navigate.onclick = () => openNavigation(m);
        heroEls.navigate.setAttribute('aria-label',
          window.i18n?.t('nav.navigateTo', { name: R.prettifyMosqueName(m.name) })
            ?? `Open directions to ${R.prettifyMosqueName(m.name)} in Google Maps`);
      }
    }
    if (heroEls.locate) heroEls.locate.hidden = true;
    if (heroEls.refresh) heroEls.refresh.hidden = false;

    const timings = R.timingsFromMosque(m);
    const next = isClosed ? null : R.computeNextJummah(timings);
    renderJummahSpotlight(isClosed ? null : timings);
    if (next) {
      heroEls.clock.hidden = false;
      setHeroNextLabel(next);
      // Pass `timings` (not the static `next`) so the countdown's tick
      // can re-run computeNextPrayer when a prayer time passes — Maghrib
      // becomes "next" after Asr passes, instead of the countdown rolling
      // Asr forward 24h.
      startCountdown(timings);
      // Keep a rolling queue of reminders for the default mosque.
    } else {
      heroEls.clock.hidden = true;
      heroEls.sub.textContent = window.i18n?.t('next.noTimes') ?? 'No timings recorded yet — be the first to submit.';
      stopCountdown();
    }

    // Daily reminders remain usable even if only the Jummah time is missing.
    if (isClosed) window.reminders?.cancel();
    else scheduleDefaultMosqueReminders();
    refreshReminderUi();

    renderAllTimingsDropdown(timings, next);

    // Action row ("Take a pic" / "Enter the time yourself") is offered
    // for any selected masjid. Keeper choice lives in the detail drawer.
    if (heroEls.keeperRow) heroEls.keeperRow.hidden = false;
    if (heroEls.scan) heroEls.scan.hidden = false;
    if (heroEls.enter) heroEls.enter.hidden = false;

    renderQazaSummary(next);
  }

  function renderJummahSpotlight(timings) {
    if (!heroEls.jummahWrap || !heroEls.jummahTimes) return;
    const rows = R.jummahTimesForTimings?.(timings) || [];
    if (!rows.length) {
      heroEls.jummahWrap.hidden = true;
      heroEls.jummahTimes.textContent = '';
      return;
    }
    heroEls.jummahWrap.hidden = false;
    heroEls.jummahTimes.textContent = rows
      .map(row => row.key === 'jummah'
        ? R.fmt12(row.time)
        : `${window.i18n?.t(`prayer.${row.key}`) ?? row.label} ${R.fmt12(row.time)}`)
      .join(' · ');
  }

  // Populate the always-visible Jummah-first times panel under the hero clock.
  // Hidden only when the mosque has no timings at all.
  function renderAllTimingsDropdown(timings, next) {
    if (!heroEls.allWrap || !heroEls.allList) return;
    if (!timings) { heroEls.allWrap.hidden = true; return; }

    // JummaTime keeps Jummah first while preserving the date-aware daily
    // cycle underneath: Friday still removes Dhuhr from the daily rows.
    const order = typeof R.orderedTimingKeysForDate === 'function'
      ? R.orderedTimingKeysForDate(new Date(), timings, { jummahFirst: true })
      : ['jummah', 'fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].filter(k => R.timingForPrayer(timings, k));
    const sunWindows = sunWindowsForMosque(view.defaultMosqueObj);
    const rows = order.map(key => {
      const t = R.timingForPrayer(timings, key);
      if (!t) return null;
      const isNext = next && next.key === key;
      const win = sunWindows?.[key] || (key.startsWith('jummah_') ? sunWindows?.jummah : {}) || {};
      const nameChildren = [window.i18n?.t(`prayer.${key}`) ?? R.PRAYER_LABEL[key]];
      if (isNext) {
        nameChildren.push(R.el('span', { class: 'next-card__all-next-tag' }, window.i18n?.t('next.tag') ?? 'Next'));
      }
      return R.el('li', { class: 'next-card__all-row' + (isNext ? ' is-next' : '') }, [
        R.el('span', { class: 'next-card__all-name' }, nameChildren),
        R.el('span', { class: 'next-card__jamat' }, R.fmt12(t)),
        R.el('span', { class: 'next-card__sun next-card__sun--starts' }, win.start ? R.fmt12(win.start) : '—'),
        R.el('span', { class: 'next-card__sun next-card__sun--ends' }, win.end ? R.fmt12(win.end) : '—'),
      ]);
    }).filter(Boolean);

    if (rows.length === 0) { heroEls.allWrap.hidden = true; return; }

    heroEls.allWrap.hidden = false;
    heroEls.allList.hidden = false;
    if (heroEls.allCount) {
      heroEls.allCount.textContent = `${rows.length} ${window.i18n?.t('next.prayersWord') ?? 'prayers'}`;
    }
    heroEls.allList.innerHTML = '';
    rows.forEach(r => heroEls.allList.appendChild(r));
  }

  function sunWindowsForMosque(mosque) {
    if (!mosque || !window.sun?.prayerTimesForCoords) return null;
    const lat = mosque.coordinates?.lat ?? mosque.latitude;
    const lng = mosque.coordinates?.lng ?? mosque.longitude;
    if (!Number.isFinite(+lat) || !Number.isFinite(+lng)) return null;
    const fiqh = localStorage.getItem(SUN_FIQH_KEY) || DEFAULT_SUN_FIQH;
    const today = window.sun.prayerTimesForCoords(+lat, +lng, fiqh);
    if (!today) return null;
    let nextDay = null;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    try { nextDay = window.sun.prayerTimesForCoords(+lat, +lng, fiqh, tomorrow); } catch {}
    return {
      fajr: { start: today.fajr, end: today.sunrise },
      dhuhr: { start: today.dhuhr, end: today.asr },
      asr: { start: today.asr, end: today.maghrib },
      maghrib: { start: today.maghrib, end: today.isha },
      // Isha lasts until the NEXT day's Fajr. If tomorrow's Fajr can't be
      // computed (e.g. high-latitude polar dates where the angle has no
      // solution), leave the end blank ("—") rather than falling back to
      // *today's* morning Fajr, which would render an end ~16h before start.
      isha: { start: today.isha, end: nextDay?.fajr || null },
      jummah: { start: today.dhuhr, end: today.asr },
    };
  }

  // ─── Qaza namaz ────────────────────────────────────────────────
  // True once the user edits the date during the current open of the drawer;
  // otherwise each open resets it to today (the app may stay open overnight).
  let qazaDateTouched = false;

  function wireQaza() {
    if (!qazaDrawer || !qazaEls.pill) return;
    qazaEls.date.value = localDateInputValue(new Date());
    qazaEls.date.addEventListener('input', () => { qazaDateTouched = true; });
    renderQazaPrayerButtons();
    qazaEls.pill.addEventListener('click', openQaza);
    qazaEls.todayBtn?.addEventListener('click', () => {
      qazaEls.date.value = localDateInputValue(new Date());
      clearQazaPrayerSelection();
    });
    qazaEls.recordBtn?.addEventListener('click', recordSelectedQaza);
    document.querySelectorAll('[data-close-qaza]').forEach(el =>
      el.addEventListener('click', closeQaza)
    );
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && qazaDrawer.getAttribute('aria-hidden') === 'false') closeQaza();
    });
    // Fold in any guest rows left under 'anonymous' when booting already
    // signed in (e.g. recorded as a guest, closed the app before the first
    // post-sign-in sync, reopened with a persisted session).
    migrateAnonymousQazaToOwner();
    renderQazaDrawer();
    refreshQazaFromServer();
  }

  function openQaza() {
    if (location.hash !== '#qaza') pushHash('qaza');
    openQazaInternal();
  }

  function openQazaInternal() {
    if (!qazaDrawer) return;
    if (qazaEls.date && !qazaDateTouched) qazaEls.date.value = localDateInputValue(new Date());
    renderQazaDrawer();
    refreshQazaFromServer();
    qazaDrawer.setAttribute('aria-hidden', 'false');
    qazaEls.pill?.setAttribute('aria-expanded', 'true');
    setTimeout(() => qazaEls.date?.focus(), 120);
  }

  function closeQaza() {
    if (location.hash === '#qaza') pushHash('', true);
    closeQazaInternal();
  }

  function closeQazaInternal() {
    if (!qazaDrawer) return;
    qazaDateTouched = false;
    qazaDrawer.setAttribute('aria-hidden', 'true');
    qazaEls.pill?.setAttribute('aria-expanded', 'false');
  }

  function renderQazaPrayerButtons() {
    if (!qazaEls.prayers) return;
    qazaEls.prayers.innerHTML = '';
    QAZA_PRAYERS.forEach((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qaza-prayer';
      btn.dataset.prayer = key;
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = QAZA_LABELS[key];
      btn.addEventListener('click', () => {
        const selected = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
      qazaEls.prayers.appendChild(btn);
    });
  }

  function clearQazaPrayerSelection() {
    qazaEls.prayers?.querySelectorAll('.qaza-prayer[aria-pressed="true"]').forEach(btn => {
      btn.setAttribute('aria-pressed', 'false');
    });
  }

  async function recordSelectedQaza() {
    const date = qazaEls.date?.value || localDateInputValue(new Date());
    const selected = Array.from(qazaEls.prayers?.querySelectorAll('.qaza-prayer[aria-pressed="true"]') || [])
      .map(btn => btn.dataset.prayer)
      .filter(Boolean);
    if (!selected.length) {
      toast('Select at least one namaz to record as qaza.');
      return;
    }

    const now = new Date().toISOString();
    const records = storage.getQazaRecords(qazaOwnerKey());
    const addedRows = [];
    let added = 0;
    selected.forEach((prayer) => {
      const alreadyOpen = records.some(r => r.date === date && r.prayer === prayer && !r.prayedAt);
      if (alreadyOpen) return;
      const row = {
        id: `${date}:${prayer}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        clientId: `${date}:${prayer}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        date,
        prayer,
        recordedAt: now,
        prayedAt: null,
      };
      records.push(row);
      addedRows.push(row);
      added += 1;
    });

    storage.saveQazaRecords(records, qazaOwnerKey());
    clearQazaPrayerSelection();
    renderQazaDrawer();
    renderQazaSummary();
    toast(added
      ? `Recorded ${added} qaza namaz.`
      : 'Those qaza namaz are already pending.');
    if (addedRows.length) {
      await pushQazaRowsToServer(addedRows);
      refreshQazaFromServer({ syncLocal: false });
    }
  }

  async function markQazaPrayed(id) {
    const records = storage.getQazaRecords(qazaOwnerKey());
    const row = records.find(r => r.id === id);
    if (!row) return;
    const prayedAt = new Date().toISOString();
    row.prayedAt = prayedAt;
    storage.saveQazaRecords(records, qazaOwnerKey());
    renderQazaDrawer();
    renderQazaSummary();
    toast(`${QAZA_LABELS[row.prayer] || 'Namaz'} marked prayed.`);
    if (!isSignedInForServerSync() || !window.api?.markQazaRecordPrayed) return;
    try {
      if (isUuid(row.id)) {
        await api.markQazaRecordPrayed(row.id, prayedAt);
      } else {
        await pushQazaRowsToServer([row]);
      }
      refreshQazaFromServer({ syncLocal: false });
    } catch (err) {
      console.warn('Could not sync qaza prayed state yet', err);
    }
  }

  function openQazaRecords() {
    return storage.getQazaRecords(qazaOwnerKey())
      .filter(r => r && r.date && r.prayer && !r.prayedAt)
      .sort((a, b) => {
        const byDate = String(a.date).localeCompare(String(b.date));
        if (byDate) return byDate;
        return QAZA_PRAYERS.indexOf(a.prayer) - QAZA_PRAYERS.indexOf(b.prayer);
      });
  }

  function normalizeQazaRecord(row) {
    const id = row.id || row.clientId;
    return {
      id,
      clientId: row.clientId || id,
      date: row.date,
      prayer: row.prayer,
      recordedAt: row.recordedAt || new Date().toISOString(),
      prayedAt: row.prayedAt || null,
    };
  }

  function isUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
  }

  async function pushQazaRowsToServer(rows) {
    if (!isSignedInForServerSync() || !window.api?.createQazaRecord) return false;
    const validRows = rows
      .map(normalizeQazaRecord)
      .filter(r => r.date && QAZA_PRAYERS.includes(r.prayer));
    for (const row of validRows) {
      await api.createQazaRecord({
        date: row.date,
        prayer: row.prayer,
        clientId: row.clientId || row.id,
        recordedAt: row.recordedAt,
        prayedAt: row.prayedAt || null,
      });
    }
    return true;
  }

  // Merge qaza rows, de-duplicating by clientId/id and (for still-open rows)
  // by date+prayer — mirroring the "one open row per date+prayer" rule in
  // recordSelectedQaza so a migrated guest row never doubles up an account row.
  function mergeQazaRecords(base, incoming) {
    const out = (base || []).map(normalizeQazaRecord);
    const ids = new Set(out.map(r => r.clientId || r.id));
    const openByDatePrayer = new Set(
      out.filter(r => !r.prayedAt).map(r => `${r.date}:${r.prayer}`)
    );
    for (const raw of incoming || []) {
      const r = normalizeQazaRecord(raw);
      if (!r.date || !QAZA_PRAYERS.includes(r.prayer)) continue;
      if (ids.has(r.clientId || r.id)) continue;
      if (!r.prayedAt && openByDatePrayer.has(`${r.date}:${r.prayer}`)) continue;
      out.push(r);
      ids.add(r.clientId || r.id);
      if (!r.prayedAt) openByDatePrayer.add(`${r.date}:${r.prayer}`);
    }
    return out;
  }

  // When a guest records qaza and then signs in, qazaOwnerKey() flips from
  // 'anonymous' to their email — which would orphan the guest rows under the
  // old key and show an empty drawer. Fold the anonymous bucket into the
  // signed-in owner's local store (deduped) so the subsequent
  // refreshQazaFromServer({ syncLocal: true }) pushes them up to the account.
  // Idempotent: clears the anonymous bucket once merged, so later calls no-op.
  function migrateAnonymousQazaToOwner() {
    const owner = qazaOwnerKey();
    if (!owner || owner === 'anonymous') return false;
    const anon = storage.getQazaRecords('anonymous');
    if (!anon.length) return false;
    const merged = mergeQazaRecords(storage.getQazaRecords(owner), anon);
    storage.saveQazaRecords(merged, owner);
    storage.saveQazaRecords([], 'anonymous');
    return true;
  }

  async function refreshQazaFromServer({ syncLocal = true } = {}) {
    const owner = qazaOwnerKey();
    if (!isSignedInForServerSync() || !window.api?.listQazaRecords) {
      qazaLastServerOwner = null;
      return;
    }
    if (qazaServerSyncInFlight && qazaLastServerOwner === owner) return qazaServerSyncInFlight;
    qazaLastServerOwner = owner;
    qazaServerSyncInFlight = (async () => {
      try {
        const localRows = storage.getQazaRecords(owner).map(normalizeQazaRecord);
        if (syncLocal && localRows.length) {
          await pushQazaRowsToServer(localRows);
        }
        const res = await api.listQazaRecords({ status: 'all' });
        const rows = (res.records || []).map(normalizeQazaRecord);
        storage.saveQazaRecords(rows, owner);
        renderQazaDrawer();
        renderQazaSummary();
      } catch (err) {
        console.warn('Could not refresh qaza records from server', err);
      } finally {
        qazaServerSyncInFlight = null;
      }
    })();
    return qazaServerSyncInFlight;
  }

  function renderQazaDrawer() {
    const rows = openQazaRecords();
    const count = rows.length;
    if (qazaEls.summary) {
      qazaEls.summary.textContent = count
        ? `${count} qaza namaz pending. Mark them prayed as you complete them.`
        : 'No qaza namaz pending. Record missed namaz here when needed.';
    }
    if (qazaEls.nextHint) {
      const hint = qazaReminderText(count);
      qazaEls.nextHint.hidden = !hint;
      qazaEls.nextHint.textContent = hint || '';
    }
    if (!qazaEls.list || !qazaEls.empty) return;
    qazaEls.list.innerHTML = '';
    qazaEls.empty.hidden = rows.length > 0;
    rows.forEach((row) => {
      const li = document.createElement('li');
      li.className = 'qaza-row';
      const recorded = row.recordedAt
        ? `Recorded ${formatShortDate(row.recordedAt)}`
        : 'Recorded in this app';
      li.innerHTML = `
        <span class="qaza-row__text">
          <strong>${escapeHtml(QAZA_LABELS[row.prayer] || row.prayer)}</strong>
          <span>${escapeHtml(formatQazaDate(row.date))} · ${escapeHtml(recorded)}</span>
        </span>
        <button class="btn btn--small" type="button">Mark prayed</button>
      `;
      li.querySelector('button')?.addEventListener('click', () => markQazaPrayed(row.id));
      qazaEls.list.appendChild(li);
    });
  }

  function renderQazaSummary(nextPrayer) {
    const count = openQazaRecords().length;
    if (qazaEls.pillCount) {
      qazaEls.pillCount.hidden = count === 0;
      qazaEls.pillCount.textContent = String(count);
    }
  }

  function qazaReminderText(count, nextPrayer = null) {
    if (!count) return '';
    const next = nextPrayer || nextPrayerForDefaultMosque();
    const suffix = next?.label ? ` · remember one around ${next.label}` : '';
    return `${count} qaza pending${suffix}`;
  }

  function nextPrayerForDefaultMosque() {
    const m = view.defaultMosqueObj;
    const timings = m ? R.timingsFromMosque(m) : null;
    return timings ? R.computeNextPrayer(timings) : null;
  }

  function localDateInputValue(date) {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function formatQazaDate(value) {
    return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  function formatShortDate(value) {
    return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  // Set the hero clock's "next prayer" name + "at <time>" line. Both the
  // prayer name and the "at" prefix are i18n'd (they were English-only and
  // leaked into RTL locales), and the time is wrapped in an LTR-isolated
  // span so Arabic/Urdu/Persian don't bidi-reorder "4:30 am" into "am 4:30".
  function setHeroNextLabel(next) {
    const date = document.getElementById('next-date');
    if (date && next.target) date.textContent = new Date(next.target).toLocaleDateString(
      window.i18n?.current?.() || 'en', { weekday: 'long', day: 'numeric', month: 'short' });
    if (heroEls.prayer) {
      heroEls.prayer.textContent = window.i18n?.t(`prayer.${next.key}`) ?? next.label;
    }
    if (heroEls.at) {
      const prefix = window.i18n?.t('next.at') ?? 'at';
      heroEls.at.textContent = '';
      heroEls.at.append(`${prefix} `);
      const span = document.createElement('span');
      span.className = 'next-card__at-time';
      span.dir = 'ltr';
      span.textContent = R.fmt12(next.time);
      heroEls.at.append(span);
    }
  }

  function renderLocation(el, parts) {
    if (!el) return;
    const visible = (parts || []).filter(Boolean);
    if (!visible.length) {
      el.textContent = '';
      return;
    }
    el.innerHTML = visible
      .map(part => `<span class="loc-part">${escapeHtml(part)}</span>`)
      .join('<span class="loc-sep"> · </span>');
  }

  // ─── Language picker ───────────────────────────────────────────
  function wireLangPicker() {
    const root = document.getElementById('langmenu');
    const trigger = document.getElementById('lang-trigger');
    const currentLabel = document.getElementById('lang-current');
    const pop = document.getElementById('lang-pop');
    const list = document.getElementById('lang-list');
    if (!root || !trigger || !pop || !list || !window.i18n) return;

    const supported = window.i18n.supported();
    const renderOptions = () => {
      const current = window.i18n.current();
      if (currentLabel) currentLabel.textContent = window.i18n.label(current);
      list.innerHTML = '';
      supported.forEach(code => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'langmenu__opt langmenu__option';
        btn.id = `lang-option-${code}`;
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', code === current ? 'true' : 'false');
        btn.dataset.lang = code;
        btn.dir = window.i18n.isRTLCode?.(code) ? 'rtl' : 'ltr';
        btn.innerHTML = `
          <span class="langmenu__native">${escapeHtml(window.i18n.label(code))}</span>
          <span class="langmenu__en langmenu__english">${escapeHtml(window.i18n.labelEn?.(code) ?? code)}</span>
          <span class="langmenu__check" aria-hidden="true">✓</span>
        `;
        list.appendChild(btn);
      });
      trigger.setAttribute('aria-activedescendant', `lang-option-${current}`);
    };

    const options = () => Array.from(list.querySelectorAll('.langmenu__option'));
    const open = () => {
      renderOptions();
      pop.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      positionPop();
      const active = list.querySelector('[aria-selected="true"]') || options()[0];
      setTimeout(() => active?.focus(), 0);
    };
    // In the native shell the topbar mirrors for RTL, so the language
    // trigger sits on the LEFT. Absolute positioning relative to the small
    // trigger then pushes the wide dropdown off toward the right. Anchor it
    // to the left screen edge with fixed positioning, reading the trigger's
    // real bottom so it survives any status-bar / notch height. LTR keeps
    // the CSS-driven absolute placement.
    const positionPop = () => {
      const native = document.body.classList.contains('is-native');
      const rtl = document.documentElement.dir === 'rtl';
      if (native && rtl) {
        const tb = trigger.getBoundingClientRect();
        pop.style.position = 'fixed';
        pop.style.top = `${Math.round(tb.bottom + 8)}px`;
        pop.style.left = '0.7rem';
        pop.style.right = 'auto';
      } else {
        pop.style.position = '';
        pop.style.top = '';
        pop.style.left = '';
        pop.style.right = '';
      }
    };
    const close = () => {
      pop.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    };
    const choose = async (code) => {
      await window.i18n.set(code);
      // Some labels live in JS (next-bell, drawer keeper hint, etc) — re-render.
      // Also need to put the dynamic "N reminders" count back where i18n.apply
      // overwrote it with the static "Remind me" translation.
      renderOptions();
      refreshAuthBtn();
      renderHero();
      renderActivePanel();
      renderQazaSummary();
      if (view.map) {
        const center = view.map.getCenter();
        const zoom = view.map.getZoom();
        populateMap();
        view.map.setView(center, zoom);
        populateMapList();
      }
      refreshReminderUi();
      renderInboxBanner();
      if (view.selected) paintDrawer(view.selected);
      close();
      trigger.focus();
    };
    const moveFocus = (delta) => {
      const opts = options();
      if (!opts.length) return;
      const index = Math.max(0, opts.indexOf(document.activeElement));
      opts[(index + delta + opts.length) % opts.length].focus();
    };

    renderOptions();
    trigger.addEventListener('click', () => {
      if (pop.hidden) open();
      else close();
    });
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('.langmenu__option');
      if (btn) choose(btn.dataset.lang);
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        close();
        trigger.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (pop.hidden) open();
        else moveFocus(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (pop.hidden) open();
        else moveFocus(-1);
      } else if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.classList?.contains('langmenu__option')) {
        e.preventDefault();
        choose(document.activeElement.dataset.lang);
      }
    });
    document.addEventListener('click', (e) => {
      if (!root.contains(e.target)) close();
    });
    // The native RTL menu is pinned with fixed coords computed at open time;
    // a rotate / viewport resize would leave it detached from the trigger, so
    // just close it and let the next open reposition.
    const closeOnViewportChange = () => { if (!pop.hidden) close(); };
    window.addEventListener('resize', closeOnViewportChange);
    window.addEventListener('orientationchange', closeOnViewportChange);
  }

  // ─── Reminders ─────────────────────────────────────────────────
  // ─── Sun-position salah card ───────────────────────────────────
  // Computes Fajr/Sunrise/Dhuhr/Asr/Maghrib/Isha from the user's GPS coords
  // using the selected fiqh's angle conventions. Coords cached in localStorage
  // so subsequent loads don't re-prompt; fiqh choice persists too.
  const SUN_FIQH_KEY = 'jamat.fiqh';
  const SUN_COORDS_KEY = 'jamat.userCoords';
  const DEFAULT_SUN_FIQH = 'hanafi';

  function getStoredCoords() {
    try {
      const raw = localStorage.getItem(SUN_COORDS_KEY);
      const c = raw ? JSON.parse(raw) : null;
      if (c && Number.isFinite(c.lat) && Number.isFinite(c.lng)) return c;
    } catch {}
    return null;
  }

  // Tapping the brand / logo opens the "No ads. Ever." sadqa-jaria pledge —
  // the same message shown in the footer, surfaced where people look first.
  function wirePledgeModal() {
    const brand = document.querySelector('.brand');
    const modal = document.getElementById('pledge-modal');
    if (!brand || !modal) return;
    const close = () => modal.setAttribute('aria-hidden', 'true');
    brand.addEventListener('click', (e) => {
      e.preventDefault();
      modal.setAttribute('aria-hidden', 'false');
    });
    modal.querySelectorAll('[data-close-pledge]').forEach(el => el.addEventListener('click', close));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.getAttribute('aria-hidden') === 'false') close();
    });
  }

  function wireSunCard() {
    const card = document.getElementById('sun-card');
    const sel = document.getElementById('sun-fiqh');
    const locateBtn = document.getElementById('sun-locate');
    if (!card || !sel || !locateBtn) return;
    card.hidden = false;

    // Restore fiqh choice. Keep the visual select and calculation default in
    // sync; otherwise the UI can show Hanafi while calculations use Shafi'i.
    const storedFiqh = localStorage.getItem(SUN_FIQH_KEY);
    if (storedFiqh && [...sel.options].some(o => o.value === storedFiqh)) {
      sel.value = storedFiqh;
    } else {
      sel.value = DEFAULT_SUN_FIQH;
    }
    sel.addEventListener('change', () => {
      localStorage.setItem(SUN_FIQH_KEY, sel.value);
      renderSunTimes();
    });

    locateBtn.addEventListener('click', () => requestSunLocation());

    // Initial render — uses cached coords if available, otherwise prompts the
    // "Use my location" button.
    renderSunTimes();
    // If location permission is ALREADY granted but we don't have coords cached
    // yet, resolve them automatically so the card shows sun-position times
    // immediately. The user already granted location — don't make them tap
    // "Use my location" again (reuse the grant everywhere).
    if (!getStoredCoords()) {
      locationPermissionGranted().then((granted) => {
        if (granted) requestSunLocation({ silent: true });
      });
    }
    // Re-render across language changes (prayer names + fiqh option labels).
    document.addEventListener('i18n:change', renderSunTimes);
  }

  // True when we can read location WITHOUT triggering a fresh prompt: native
  // uses the Capacitor-backed permission snapshot, web uses the Permissions
  // API. Returns false when undetermined so we never auto-prompt a user who
  // hasn't opted in.
  async function locationPermissionGranted() {
    try {
      if (window.takbeerPermissions?.check) {
        const p = await window.takbeerPermissions.check();
        if (p?.location === 'granted') return true;
        if (p?.location === 'denied') return false;
      }
    } catch {}
    try {
      if (navigator.permissions?.query) {
        const st = await navigator.permissions.query({ name: 'geolocation' });
        return st.state === 'granted';
      }
    } catch {}
    return false;
  }

  function requestSunLocation({ silent = false } = {}) {
    if (!navigator.geolocation) {
      if (!silent) toast(window.i18n.t('toast.locateFail'));
      return;
    }
    if (!silent) toast(window.i18n.t('toast.locating'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        localStorage.setItem(SUN_COORDS_KEY, JSON.stringify(coords));
        renderSunTimes();
      },
      () => { if (!silent) toast(window.i18n.t('toast.locateFail')); },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  function renderSunTimes() {
    const list = document.getElementById('sun-list');
    const sub = document.getElementById('sun-loc-sub');
    const locateBtn = document.getElementById('sun-locate');
    if (!list) return;

    const coords = getStoredCoords();
    if (!coords) {
      list.innerHTML = '';
      if (locateBtn) locateBtn.hidden = false;
      if (sub) sub.textContent = window.i18n.t('sun.locHint');
      return;
    }
    if (locateBtn) locateBtn.hidden = true;

    const sel = document.getElementById('sun-fiqh');
    const fiqh = sel?.value || localStorage.getItem(SUN_FIQH_KEY) || DEFAULT_SUN_FIQH;
    const times = window.sun.prayerTimesForCoords(coords.lat, coords.lng, fiqh);
    if (!times) {
      if (sub) sub.textContent = window.i18n.t('sun.locHint');
      return;
    }
    if (sub) sub.textContent = window.i18n.t('sun.coordsHint', {
      lat: coords.lat.toFixed(2), lng: coords.lng.toFixed(2),
    });

    const ROWS = [
      ['fajr',    'prayer.fajr'],
      ['sunrise', 'sun.sunrise'],
      ['dhuhr',   'prayer.dhuhr'],
      ['asr',     'prayer.asr'],
      ['maghrib', 'prayer.maghrib'],
      ['isha',    'prayer.isha'],
    ];
    list.innerHTML = '';
    for (const [key, i18nKey] of ROWS) {
      if (!times[key]) continue;
      list.appendChild(R.el('li', { class: 'sun-card__row' }, [
        R.el('span', { class: 'sun-card__row-name' }, window.i18n.t(i18nKey)),
        R.el('span', { class: 'sun-card__row-time' }, R.fmt12(times[key])),
      ]));
    }
  }

  // ─── Suggestions: inbox banner + suggest-update modal ──────────
  // Banner above the topbar: "N suggestions waiting" with a Review button.
  // Click Review (or the banner row) → opens the inbox modal listing each
  // pending suggestion with from-user, mosque, proposed times, accept/decline.
  // Compose modal (#suggest-modal) is opened from the keeper card in the drawer.
  let suggestState = { pending: [], composeTarget: null, pushStatus: null, pushTopic: null, inboxRequest: null };

  function wireSuggestions() {
    const banner = document.getElementById('inbox-banner');
    const inboxBtn = document.getElementById('inbox-banner-btn');
    const inboxModal = document.getElementById('inbox-modal');
    const suggestModal = document.getElementById('suggest-modal');
    if (!banner || !inboxBtn || !inboxModal || !suggestModal) return;

    inboxBtn.addEventListener('click', () => openInboxModal());
    banner.addEventListener('click', (e) => { if (e.target === banner || e.target.classList.contains('inbox-banner__text')) openInboxModal(); });

    // Wire the suggest-modal send button.
    document.getElementById('suggest-send').addEventListener('click', sendSuggestion);
    document.getElementById('inbox-alerts-enable')?.addEventListener('click', enableInboxAlerts);

    // Modal close buttons (scrim + ×) — both modals share data-close-modal.
    [inboxModal, suggestModal].forEach(m => {
      m.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', () => closeModal(m)));
    });
    // Escape key closes whichever modal is currently open. The drawer has
    // its own Escape handler in wireDrawer; modals were missing this.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      [inboxModal, suggestModal].forEach(m => {
        if (m.getAttribute('aria-hidden') === 'false') closeModal(m);
      });
    });
  }

  function openInboxModal() {
    const m = document.getElementById('inbox-modal');
    renderInbox();
    renderInboxAlerts();
    refreshInboxPushStatus();
    m.setAttribute('aria-hidden', 'false');
    refreshInbox();
  }
  function closeModal(m) { m.setAttribute('aria-hidden', 'true'); }

  function inboxPushTopic() {
    return view.me?.id ? `suggest-to-${view.me.id}` : null;
  }

  async function refreshInboxPushStatus() {
    const topic = inboxPushTopic();
    const push = window.takbeerPush;
    if (!topic || !push?.status) {
      suggestState.pushStatus = null;
      suggestState.pushTopic = topic;
      renderInboxAlerts();
      return null;
    }
    try {
      suggestState.pushTopic = topic;
      suggestState.pushStatus = await push.status(topic);
    } catch {
      suggestState.pushStatus = null;
    }
    renderInboxAlerts();
    return suggestState.pushStatus;
  }

  async function ensureInboxPushSubscription({ prompt = false } = {}) {
    const topic = inboxPushTopic();
    const push = window.takbeerPush;
    if (!topic || !push) {
      suggestState.pushStatus = null;
      renderInboxAlerts();
      return false;
    }
    let ok = false;
    try {
      if (prompt && push.subscribe) {
        ok = await push.subscribe(topic);
      } else if (push.subscribeWhenPermitted) {
        ok = await push.subscribeWhenPermitted(topic);
      }
    } catch {
      ok = false;
    }
    await refreshInboxPushStatus();
    return ok;
  }

  async function enableInboxAlerts() {
    const btn = document.getElementById('inbox-alerts-enable');
    if (!btn) return;
    const prior = suggestState.pushStatus;
    btn.disabled = true;
    try {
      if ((prior?.permission === 'denied' || prior?.channelBlocked) && window.takbeerPermissions?.openAppSettings) {
        const opened = await window.takbeerPermissions.openAppSettings();
        if (!opened) toast(window.i18n.t('inbox.alertsSettingsHint'));
        return;
      }
      const ok = await ensureInboxPushSubscription({ prompt: true });
      if (ok) {
        toast(window.i18n.t('inbox.alertsEnabledToast'));
      } else {
        const next = suggestState.pushStatus;
        if (next?.permission === 'denied') toast(window.i18n.t('inbox.alertsDeniedToast'));
        else toast(window.i18n.t('inbox.alertsQueuedToast'));
      }
    } finally {
      btn.disabled = false;
      renderInboxAlerts();
    }
  }

  function renderInboxAlerts() {
    const box = document.getElementById('inbox-alerts');
    const title = document.getElementById('inbox-alerts-title');
    const body = document.getElementById('inbox-alerts-body');
    const btn = document.getElementById('inbox-alerts-enable');
    if (!box || !title || !body || !btn) return;

    const push = window.takbeerPush;
    const status = suggestState.pushStatus;
    const shouldShow = !!view.me?.id && !!push && (!status || status.supported !== false) && !status?.subscribed;
    if (!shouldShow) {
      box.hidden = true;
      return;
    }

    box.hidden = false;
    const denied = status?.permission === 'denied' || status?.channelBlocked;
    title.textContent = window.i18n.t(denied ? 'inbox.alertsDeniedTitle' : 'inbox.alertsTitle');
    body.textContent = window.i18n.t(denied ? 'inbox.alertsDeniedBody' : 'inbox.alertsBody');
    btn.textContent = window.i18n.t(denied ? 'inbox.alertsSettings' : 'inbox.alertsEnable');
  }

  async function refreshInbox() {
    // Hard gate: signed-out users should never trigger a server call for
    // "my inbox" — defends against server leaks like loadProfile above.
    const email = getEmail();
    const userId = view.me?.id;
    if (!email || !userId) {
      suggestState.pending = [];
      renderInboxBanner();
      renderInbox();
      return;
    }
    const active = suggestState.inboxRequest;
    if (active?.userId === userId && active.email === email) return active.promise;
    const request = { userId, email, promise: null };
    request.promise = (async () => {
      try {
        const res = await api.listSuggestionInbox();
        if (getEmail() !== email || view.me?.id !== userId) return;
        suggestState.pending = res.suggestions || [];
        renderInboxBanner();
        if (document.getElementById('inbox-modal')?.getAttribute('aria-hidden') === 'false') renderInbox();
        refreshInboxPushStatus();
      } catch { /* Keep already-loaded nudges visible during a network failure. */ }
    })();
    suggestState.inboxRequest = request;
    try { await request.promise; } finally {
      if (suggestState.inboxRequest === request) suggestState.inboxRequest = null;
    }
  }

  function renderInboxBanner() {
    const banner = document.getElementById('inbox-banner');
    const text = document.getElementById('inbox-banner-text');
    if (!banner || !text) return;
    const n = suggestState.pending.length;
    if (n === 0) { banner.hidden = true; return; }
    banner.hidden = false;
    text.textContent = window.i18n.t(n === 1 ? 'inbox.bannerOne' : 'inbox.bannerMany', { n });
  }

  function renderInbox() {
    const list = document.getElementById('inbox-list');
    if (!list) return;
    list.innerHTML = '';
    if (suggestState.pending.length === 0) {
      list.appendChild(R.el('li', { class: 'muted' }, window.i18n.t('inbox.empty')));
      return;
    }
    for (const s of suggestState.pending) {
      const t = s.timings || {};
      const cur = s.currentTimings || {};
      // Render an "old → new" diff per prayer so the keeper sees exactly
      // what's being changed. If there's no current value we just show the
      // proposed time. If suggestion matches current, we still show that
      // prayer (unchanged) but greyed — it's part of the proposal.
      const flat = (v) => Array.isArray(v) ? v[0] : v;
      const buildRow = (key, label, oldVal, newVal) => {
        const oldFmt = oldVal != null ? R.fmt12(oldVal) : null;
        const newFmt = newVal != null ? R.fmt12(newVal) : null;
        const changed = oldFmt !== newFmt;
        const children = [
          R.el('span', { class: 'inbox-row__time-name' }, label + ': '),
        ];
        if (oldFmt && changed) {
          children.push(R.el('span', { class: 'inbox-row__time-old' }, oldFmt));
          children.push(R.el('span', { class: 'inbox-row__time-arrow', 'aria-hidden': 'true' }, ' → '));
          children.push(R.el('span', { class: 'inbox-row__time-new' }, newFmt));
        } else if (newFmt) {
          children.push(R.el('span', { class: 'inbox-row__time-new' }, newFmt));
        } else {
          return null;
        }
        return R.el('li', { class: 'inbox-row__time' + (changed ? ' is-changed' : ' is-same') }, children);
      };

      const pick = (obj, key) => {
        if (!obj) return undefined;
        if (key.startsWith('jummah_')) {
          const index = Number(key.slice('jummah_'.length)) - 1;
          return Array.isArray(obj.jummah) ? obj.jummah[index] : obj[key];
        }
        return flat(obj[key]);
      };
      const rows = ['jummah', 'jummah_2', 'jummah_3', 'fajr', 'dhuhr', 'asr', 'isha']
        .map(k => buildRow(k, window.i18n.t('prayer.' + k), pick(cur, k), pick(t, k)))
        .filter(Boolean);
      if (typeof t.maghribOffset === 'number' || typeof cur.maghribOffset === 'number') {
        const oldOff = typeof cur.maghribOffset === 'number'
          ? window.i18n.t('submit.offsetPlus', { n: cur.maghribOffset })
          : null;
        const newOff = typeof t.maghribOffset === 'number'
          ? window.i18n.t('submit.offsetPlus', { n: t.maghribOffset })
          : null;
        const changed = oldOff !== newOff;
        const children = [
          R.el('span', { class: 'inbox-row__time-name' }, window.i18n.t('prayer.maghrib') + ': '),
        ];
        if (oldOff && changed) {
          children.push(R.el('span', { class: 'inbox-row__time-old' }, oldOff));
          children.push(R.el('span', { class: 'inbox-row__time-arrow', 'aria-hidden': 'true' }, ' → '));
          children.push(R.el('span', { class: 'inbox-row__time-new' }, newOff));
        } else {
          children.push(R.el('span', { class: 'inbox-row__time-new' }, newOff || oldOff));
        }
        rows.push(R.el('li', { class: 'inbox-row__time' + (changed ? ' is-changed' : ' is-same') }, children));
      }

      const acceptBtn = R.el('button', {
        class: 'btn btn--primary btn--small',
        onclick: () => actOnSuggestion(s.id, 'accept'),
      }, window.i18n.t('inbox.accept'));
      const declineBtn = R.el('button', {
        class: 'btn btn--ghost btn--small',
        onclick: () => actOnSuggestion(s.id, 'decline'),
      }, window.i18n.t('inbox.decline'));

      list.appendChild(R.el('li', { class: 'inbox-row' }, [
        R.el('p', { class: 'inbox-row__head' }, [
          R.el('strong', {}, R.prettifyPersonName(s.fromUser?.fullName || s.fromUser?.email) || 'Anonymous'),
          ` · ${window.i18n.t('inbox.at')} ${s.mosque?.name || '—'}`,
        ]),
        s.notes ? R.el('p', { class: 'inbox-row__note' }, `“${s.notes}”`) : null,
        R.el('ul', { class: 'inbox-row__times' }, rows),
        R.el('div', { class: 'inbox-row__actions' }, [acceptBtn, declineBtn]),
      ]));
    }
  }

  async function actOnSuggestion(id, action) {
    // Keep the suggestion's data so we can post-process by mosque/keeper
    // even after we strip it from the local pending list.
    const sug = suggestState.pending.find(s => s.id === id);
    try {
      if (action === 'accept') await api.acceptSuggestion(id);
      else await api.declineSuggestion(id);
      suggestState.pending = suggestState.pending.filter(s => s.id !== id);
      renderInboxBanner();
      renderInbox();
      toast(window.i18n?.t?.(action === 'accept' ? 'inbox.acceptedToast' : 'inbox.declinedToast')
        ?? (action === 'accept' ? 'Accepted' : 'Declined'));

      // After accept the keeper's active schedule changed. Refresh every
      // surface that might be showing it: an open drawer for THIS mosque,
      // and the hero card if it's the user's default. The previous code
      // called a phantom `loadKeepersForMosque(...)` that does not exist
      // (silently caught by the surrounding try/catch, surfacing as a
      // misleading "loadKeepersForMosque is not defined" toast).
      if (action === 'accept' && sug) {
        try {
          const fresh = await api.getMosque(sug.mosqueId);
          applyFreshMosque(fresh);
        } catch (err) {
          console.warn('[inbox] refresh after accept failed', err);
        }
      }

      // Auto-close the inbox modal once the queue empties so the keeper
      // isn't left looking at an empty list with a stale modal frame.
      if (suggestState.pending.length === 0) {
        const inboxModal = document.getElementById('inbox-modal');
        if (inboxModal) closeModal(inboxModal);
      }
    } catch (err) {
      toast(err?.message || (action === 'accept' ? 'Accept failed' : 'Decline failed'));
    }
  }

  // Open the compose modal targeting a specific keeper for the current mosque.
  function openSuggestModal(keeper) {
    if (!view.selected) return;
    const m = document.getElementById('suggest-modal');
    suggestState.composeTarget = keeper;
    document.getElementById('suggest-target').textContent = window.i18n.t('suggest.target', {
      name: R.prettifyPersonName(keeper.submitterName) || '—',
    });
    // Prefill from the keeper's current times.
    const eff = keeper.timings || {};
    const pick = (source, name) => {
      if (name.startsWith('jummah_')) {
        const index = Number(name.slice('jummah_'.length)) - 1;
        return Array.isArray(source.jummah) ? source.jummah[index] : source[name];
      }
      return Array.isArray(source[name]) ? source[name][0] : source[name];
    };
    ['jummah', 'jummah_2', 'jummah_3', 'fajr', 'dhuhr', 'asr', 'isha'].forEach(name => {
      const v = pick(eff, name);
      const input = m.querySelector(`input[name="${name}"]`);
      if (input) input.value = v || '';
    });
    const off = m.querySelector('select[name="maghribOffset"]');
    if (off) off.value = Number.isFinite(+eff.maghribOffset) ? String(+eff.maghribOffset) : '3';
    m.querySelector('textarea[name="notes"]').value = '';
    m.setAttribute('aria-hidden', 'false');
  }

  // In-flight guard so a double tap on Send doesn't create two suggestions.
  let sendSuggestionInFlight = false;
  async function sendSuggestion() {
    if (sendSuggestionInFlight) return;
    if (!requireSignIn('signin.why.suggest', () => sendSuggestion())) return;
    const m = document.getElementById('suggest-modal');
    const keeper = suggestState.composeTarget;
    if (!keeper || !view.selected) return;
    const get = (n) => {
      const value = m.querySelector(`[name="${n}"]`)?.value || undefined;
      return value && R.normalizeSubmittedPrayerTime ? R.normalizeSubmittedPrayerTime(n, value) : value;
    };
    const offRaw = get('maghribOffset');
    const timings = {
      fajr: get('fajr'), dhuhr: get('dhuhr'),
      asr: get('asr'), isha: get('isha'),
      jummah: get('jummah'), jummah_2: get('jummah_2'), jummah_3: get('jummah_3'),
      maghribOffset: offRaw != null ? parseInt(offRaw, 10) : undefined,
    };
    if (!Object.values(timings).some(v => v !== undefined && v !== '')) {
      return toast(window.i18n.t('toast.atLeastOne'));
    }
    sendSuggestionInFlight = true;
    try {
      await api.createSuggestion({
        toUserId: keeper.submitterId,
        mosqueId: view.selected.id,
        timings,
        notes: get('notes'),
      });
      closeModal(m);
      try { await refreshOpenDrawer({ silent: true }); } catch {}
      toast(window.i18n.t('suggest.toastSent', { name: R.prettifyPersonName(keeper.submitterName) || '' }));
    } catch (err) {
      toast(window.i18n.t('suggest.toastFail', { err: err.message }));
    } finally {
      sendSuggestionInFlight = false;
    }
  }

  // "Next reminder fires" status line at the top of the reminder panel.
  // Computed from the same scheduling logic the bell click + Save use,
  // so it always reflects what's actually queued. Hidden when nothing
  // upcoming today (panel can show the configuration explainers below
  // without an awkward empty status line on top).
  function updateNextReminderLine() {
    const lineEl = document.getElementById('reminder-next-line');
    if (!lineEl) return;
    const prefs = window.reminders?.getPrefs?.();
    const m = view.defaultMosqueObj;
    // Same rule as scheduleDefaultMosqueReminders: nothing rings otherwise.
    const timings = m && String(m.id) === String(effectiveDefaultMosqueId()) && m.status !== 'closed'
      ? R.timingsFromMosque(m) : null;
    if (!prefs?.enabled || !timings) {
      lineEl.hidden = true;
      lineEl.style.display = 'none';
      lineEl.textContent = '';
      return;
    }
    // Recompute next-fire inline (rather than calling reminders.schedule())
    // so this function has no side effects — schedule() cancels and
    // re-installs timers, which we don't want from a status-render call.
    //
    // Two-day search: when the user opens the panel late at night every
    // remaining prayer for today has already passed; we then look at
    // tomorrow's same schedule. Friday/Jummah swap is applied per the
    // target date's day-of-week so a Friday-night open correctly shows
    // tomorrow's Fajr (Saturday → Dhuhr regular, no Jummah).
    const PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'jummah'];
    const PRETTY = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha', jummah: 'Jummah' };
    const now = new Date();
    let best = null;
    for (const dayOffset of [0, 1]) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, 12);
      const isFri = day.getDay() === 5;
      for (const key of PRAYER_KEYS) {
        if (!prefs.prayerEnabled?.[key]) continue;
        const minutesBefore = prefs.perPrayer?.[key];
        if (typeof minutesBefore !== 'number' || minutesBefore <= 0) continue;
        if (isFri && key === 'dhuhr') continue;
        if (!isFri && key === 'jummah') continue;
        let t = timings[key === 'dhuhr' ? 'zuhr' : key] || timings[key];
        if (Array.isArray(t)) t = t[0];
        if (!t || typeof t !== 'string') continue;
        const [h, mm] = t.split(':').map(Number);
        if (Number.isNaN(h) || Number.isNaN(mm)) continue;
        const target = new Date(day); target.setHours(h, mm, 0, 0);
        const fireAt = target.getTime() - minutesBefore * 60_000;
        if (fireAt <= now.getTime()) continue;
        if (!best || fireAt < best.fireAt) {
          best = { key, time: t, minutesBefore, fireAt, dayOffset };
        }
      }
      if (best) break; // earliest hit found on day 0; only fall through to day 1 when day 0 was empty
    }
    if (!best) {
      lineEl.hidden = true;
      lineEl.style.display = 'none';
      lineEl.textContent = '';
      return;
    }
    const fireDate = new Date(best.fireAt);
    const hh = String(fireDate.getHours()).padStart(2, '0');
    const mm = String(fireDate.getMinutes()).padStart(2, '0');
    const whenLabel = best.dayOffset === 0 ? '' : ' tomorrow';
    // Built from text nodes: best.time comes from the API, so it must
    // never be parsed as HTML.
    const strong = document.createElement('strong');
    strong.textContent = `${PRETTY[best.key]}${whenLabel} at ${R.fmt12(best.time)}`;
    lineEl.replaceChildren(
      document.createTextNode('Next reminder: '),
      strong,
      document.createTextNode(` · rings at ${hh}:${mm} (${best.minutesBefore} min before)`)
    );
    lineEl.removeAttribute('hidden');
    lineEl.hidden = false;
    lineEl.style.display = 'block';
  }

  // Reminders ring only for a chosen default masjid; the hero may be showing
  // a fallback. Returns true (after telling the user) when none is chosen.
  function remindersNeedChosenDefault() {
    if (userPickedDefault()) return false;
    toast(window.i18n?.t('reminders.pickDefaultFirst') ?? 'Choose a default masjid first, then turn reminders on.');
    return true;
  }

  // First-time reminder defaults. The website arms Jummah only (browser
  // reminders ring only while the tab is open). The Android app rings
  // through native notifications even when closed: 10 min before each of
  // the five daily jamats, and Jummah too. Reminders skip Dhuhr on
  // Fridays, so without Jummah the Android default had no Friday midday
  // reminder at all.
  function defaultReminderPlan() {
    if (window.Capacitor?.isNativePlatform?.()) {
      return {
        perPrayer: { fajr: 10, dhuhr: 10, asr: 10, maghrib: 10, isha: 10, jummah: 10 },
        keys: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'jummah'],
      };
    }
    return {
      perPrayer: { fajr: null, dhuhr: null, asr: null, maghrib: null, isha: null, jummah: 10 },
      keys: ['jummah'],
    };
  }

  function wireReminders() {
    const bell = document.getElementById('next-bell');
    const panel = document.getElementById('reminder-panel');
    const flip = document.getElementById('reminder-flip');
    if (!bell || !panel) return;

    bell.addEventListener('click', async () => {
      const isOpening = panel.hidden;
      panel.hidden = !panel.hidden;
      bell.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
      if (!panel.hidden) {
        hydratePrayerInputs();
        updateNextReminderLine();
      }

      // First-time arming: if the user is opening the panel and nothing
      // is configured yet, arm Jummah 10 minutes before iqamah. The
      // bell flips to its golden / pulsing state immediately so the
      // user gets visual feedback that one tap = "reminders are on now".
      // They can fine-tune in the panel that just opened.
      if (isOpening) {
        const prefs = window.reminders.getPrefs();
        const noneArmed = !Object.values(prefs.prayerEnabled || {}).some(Boolean);
        // Only a first-time default: after "Turn all off" nothing is armed
        // either, and that choice must stick.
        if (noneArmed && !window.reminders.hasSavedPrefs() && !remindersNeedChosenDefault()) {
          const ok = await window.reminders.ensurePermission();
          if (ok) {
            const plan = defaultReminderPlan();
            prefs.perPrayer = { ...plan.perPrayer, ...(prefs.perPrayer || {}) };
            // Use existing minutes when present; otherwise fall back to 10.
            for (const k of plan.keys) {
              if (!(prefs.perPrayer[k] > 0)) prefs.perPrayer[k] = 10;
              prefs.prayerEnabled[k] = true;
            }
            prefs.enabled = true;
            window.reminders.savePrefs(prefs);
            scheduleDefaultMosqueReminders();
            hydratePrayerInputs();
            updateNextReminderLine();
            refreshReminderUi();
          }
        }
      }
    });

    flip?.addEventListener('click', async () => {
      const prefs = window.reminders.getPrefs();
      const isOn = prefs.enabled;
      if (isOn) {
        // Turning off: disable but preserve per-prayer values so flip-on restores them
        prefs.enabled = false;
        window.reminders.savePrefs(prefs);
        window.reminders.cancel();
      } else {
        if (remindersNeedChosenDefault()) return;
        // Turning on: needs notification permission. If no per-prayer offsets
        // are set yet, default to 10 min before Jummah.
        const ok = await window.reminders.ensurePermission();
        if (!ok) {
          toast('Browser blocked notifications. Enable them in site settings.');
          return;
        }
        const noneSet = Object.values(prefs.perPrayer || {}).every(v => !v);
        if (noneSet) {
          const plan = defaultReminderPlan();
          prefs.perPrayer = { ...plan.perPrayer };
          // Android shipped without arming prayerEnabled here; the website
          // arms Jummah. Keep each as it was.
          if (!window.Capacitor?.isNativePlatform?.()) prefs.prayerEnabled.jummah = true;
        }
        prefs.enabled = true;
        window.reminders.savePrefs(prefs);
        const scheduled = scheduleDefaultMosqueReminders();
        toast(scheduled.length
          ? `Reminders on — ${scheduled.length} queued for today`
          : 'Reminders on — they activate at the next prayer');
      }
      refreshReminderUi();
    });

    // Shared helper: re-install the schedule for the current default
    // mosque. Called from every per-prayer control so the user doesn't
    // have to also tap Save for a toggle/input change to take effect.
    function rescheduleForDefaultMosque() {
      scheduleDefaultMosqueReminders();
    }

    window.addEventListener('takbeer:exact-alarm-denied', (e) => {
      const msg = 'Android may delay reminders. Turn on Alarms & reminders for JummaTime to make them ring on time.';
      setReminderStatus(msg);
      // Suppress the toast during the first-run onboarding (e.detail.firstRun):
      // the user hasn't armed a reminder yet and we're already opening the
      // Settings page, so a "reminders may be delayed" toast there is noise.
      if (!e?.detail?.firstRun) toast(msg);
    });

    window.addEventListener('takbeer:resumed', () => {
      const prefs = window.reminders?.getPrefs?.();
      if (prefs?.enabled) {
        scheduleDefaultMosqueReminders();
        updateNextReminderLine();
      }
    });

    // Each per-prayer input updates its own minutes on change.
    // setPrayerOffset auto-enables a prayer that was off when a
    // positive value is typed in, so this path needs the same
    // permission gate the toggle does — otherwise the user thinks
    // they've armed the reminder but the OS will silently drop
    // anything we schedule (POST_NOTIFICATIONS not granted) or fail
    // to ring through Doze (SCHEDULE_EXACT_ALARM not granted).
    document.querySelectorAll('[data-prayer-input]').forEach(input => {
      input.addEventListener('change', async () => {
        const prayer = input.dataset.prayerInput;
        const v = parseInt(input.value, 10);
        const minutes = Number.isNaN(v) || v <= 0 ? null : Math.min(120, Math.max(1, v));
        if (minutes != null && String(minutes) !== input.value) input.value = String(minutes);

        if (minutes != null) {
          if (remindersNeedChosenDefault()) {
            hydratePrayerInputs();
            return;
          }
          const prefs = window.reminders.getPrefs();
          if (!prefs.prayerEnabled[prayer]) {
            const ok = await window.reminders.ensurePermission();
            if (!ok) {
              toast(window.i18n?.t('reminders.blocked') ?? 'Notifications are turned off for JummaTime. Allow them in your browser or phone settings to get reminders.', 7000);
              input.value = '';
              return;
            }
          }
        }

        window.reminders.setPrayerOffset(prayer, minutes);
        rescheduleForDefaultMosque();
        hydratePrayerInputs(); // refresh the toggle that just auto-enabled
        refreshReminderUi();
        updateNextReminderLine();
      });
    });

    // Per-prayer on/off toggle. Preserves the minutes value when off.
    // Turning ON without notification permission would persist the
    // enabled flag but the OS would silently drop scheduled alarms —
    // exactly what bit users in the v2.0 Play Store release. Now we
    // mirror the master-flip flow: prompt on enable, then schedule
    // immediately so the change is live without a separate Save tap.
    document.querySelectorAll('[data-prayer-toggle]').forEach(toggle => {
      toggle.addEventListener('click', async () => {
        const prayer = toggle.dataset.prayerToggle;
        const isOn = toggle.getAttribute('aria-checked') === 'true';

        if (!isOn) {
          if (remindersNeedChosenDefault()) return;
          const ok = await window.reminders.ensurePermission();
          if (!ok) {
            toast(window.i18n?.t('reminders.blocked') ?? 'Notifications are turned off for JummaTime. Allow them in your browser or phone settings to get reminders.', 7000);
            return;
          }
        }

        window.reminders.setPrayerEnabled(prayer, !isOn);
        rescheduleForDefaultMosque();
        hydratePrayerInputs();
        refreshReminderUi();
        updateNextReminderLine();
      });
    });

    document.getElementById('reminder-save')?.addEventListener('click', async () => {
      if (remindersNeedChosenDefault()) return;
      const ok = await window.reminders.ensurePermission();
      if (!ok) {
        setReminderStatus('Browser blocked notifications. Enable them in site settings.');
        return;
      }
      const prefs = window.reminders.getPrefs();
      // Make sure enabled flag reflects what's actually set.
      prefs.enabled = Object.keys(prefs.perPrayer || {}).some(k =>
        prefs.prayerEnabled?.[k] && typeof prefs.perPrayer[k] === 'number' && prefs.perPrayer[k] > 0);
      window.reminders.savePrefs(prefs);
      const scheduled = scheduleDefaultMosqueReminders();
      setReminderStatus(scheduled.length
        ? `${scheduled.length} reminder${scheduled.length === 1 ? '' : 's'} queued for the coming days.`
        : 'No future jamat times match your current reminder settings.');
      updateNextReminderLine();
      refreshReminderUi();
      // Collapse the panel after Save so the user knows their settings were saved
      // and can see the rest of the hero card. The bell label updates to reflect.
      setTimeout(() => {
        panel.hidden = true;
        bell.setAttribute('aria-expanded', 'false');
      }, 600);
    });

    let testCountdownTimer = null;
    document.getElementById('reminder-test')?.addEventListener('click', async () => {
      const ok = await window.reminders.ensurePermission();
      // In the Capacitor shell, fire a real LocalNotification through the
      // same channel a scheduled reminder uses — that's the only way to
      // actually test what the user will hear. The Web Audio chime alone
      // doesn't exercise the OS notification path (channel, sound, vibration,
      // heads-up display) and so misses bugs like a silenced channel.
      // In the plain web build there's no native path, so we fall back to
      // the chime + Web Notification we always had.
      if (window.nativeReminders?.fireTest) {
        try { await window.nativeReminders.fireTest(); } catch {}
        // Live countdown — overwrites itself each second so the user
        // sees "3s … 2s … 1s …" tick down to the actual ring instead
        // of staring at a stale "fire in 3 seconds" message.
        if (testCountdownTimer) clearInterval(testCountdownTimer);
        let secsLeft = 3;
        const tick = () => {
          if (secsLeft > 0) {
            setReminderStatus(ok
              ? `Test reminder fires in ${secsLeft}s…`
              : `Test queued (${secsLeft}s) — notification permission denied, you may not hear it.`);
            secsLeft -= 1;
          } else {
            clearInterval(testCountdownTimer);
            testCountdownTimer = null;
            setReminderStatus(ok ? 'Test reminder fired — listen for the ring.' : 'Test attempted; check OS notification permissions.');
          }
        };
        tick();
        testCountdownTimer = setInterval(tick, 1000);
      } else {
        window.reminders.playChime();
        if (ok && 'Notification' in window) {
          new Notification('Test ring', { body: 'This is what a reminder will sound like.', silent: false });
        }
        setReminderStatus(ok ? 'Played the chime.' : 'Played the chime (notification permission denied).');
      }
    });

    document.getElementById('reminder-off')?.addEventListener('click', () => {
      const prefs = window.reminders.getPrefs();
      // Preserve minutes; just flip every per-prayer toggle off + master off.
      for (const k of Object.keys(prefs.prayerEnabled || {})) prefs.prayerEnabled[k] = false;
      prefs.enabled = false;
      window.reminders.savePrefs(prefs);
      window.reminders.cancel();
      hydratePrayerInputs();
      setReminderStatus('All reminders off (minutes preserved — toggle any prayer back on to restore).');
      refreshReminderUi();
    });
  }

  function hydratePrayerInputs() {
    const prefs = window.reminders.getPrefs();
    document.querySelectorAll('[data-prayer-input]').forEach(input => {
      const prayer = input.dataset.prayerInput;
      const v = prefs.perPrayer[prayer];
      input.value = (typeof v === 'number' && v > 0) ? String(v) : '';
    });
    document.querySelectorAll('[data-prayer-toggle]').forEach(toggle => {
      const prayer = toggle.dataset.prayerToggle;
      const on = !!prefs.prayerEnabled[prayer];
      toggle.setAttribute('aria-checked', on ? 'true' : 'false');
      // Dim the row when disabled so the user sees what's off at a glance
      const li = toggle.closest('li');
      if (li) li.setAttribute('data-enabled', on ? 'true' : 'false');
    });
  }

  function setReminderStatus(text) {
    const el = document.getElementById('reminder-status');
    if (el) el.textContent = text || '';
  }

  async function refreshOpenDrawer({ silent = false } = {}) {
    if (!view.selected || drawer.getAttribute('aria-hidden') !== 'false') return null;
    const mosqueId = view.selected.id;
    const fresh = await api.getMosque(mosqueId);
    replaceMosqueEverywhere(fresh);
    loadContributors(mosqueId);
    if (!silent) {
      toast(fresh.fromCache
        ? (window.i18n?.t('next.refreshOffline') ?? "Offline — couldn't reach the server.")
        : (window.i18n?.t('next.refreshOk') ?? 'Times updated.'));
    }
    return fresh;
  }

  // Manual refresh from the masjid card. Bypasses the read-from-list
  // shortcut in hydrateDefaultMosque and goes straight to /mosques/:id
  // so users can pull a just-updated schedule on demand. The api layer
  // already falls back to the localStorage cache when the network
  // fails — we surface that as an "offline" toast so the press still
  // feels acknowledged instead of silently doing nothing.
  function wireRefreshButton() {
    const btn = heroEls.refresh;
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const m = view.defaultMosqueObj;
      if (!m || btn.disabled) return;
      btn.disabled = true;
      btn.classList.add('is-spinning');
      try {
        const fresh = await api.getMosque(m.id);
        view.defaultMosqueObj = fresh;
        // Keep the in-memory list rows in sync so the directory card
        // reflects the same fresh times the hero just got.
        const replaceIn = (arr) => {
          const i = arr.findIndex(x => x.id === fresh.id);
          if (i >= 0) arr[i] = { ...arr[i], ...fresh };
        };
        replaceIn(view.nearby);
        replaceIn(view.favorites);
        renderHero();
        renderActivePanel();
        if (fresh.fromCache) {
          toast(window.i18n?.t('next.refreshOffline') ?? "Offline — couldn't reach the server.");
        } else {
          toast(window.i18n?.t('next.refreshOk') ?? 'Times updated.');
        }
      } catch (err) {
        const tpl = window.i18n?.t('next.refreshFail', { err: err.message });
        toast(tpl && !tpl.includes('{err}') ? tpl : `Couldn't refresh: ${errText(err)}`);
      } finally {
        btn.classList.remove('is-spinning');
        btn.disabled = false;
      }
    });
  }

  // Pull-to-refresh, mobile only. If a drawer is open, refresh that masjid
  // from /mosques/:id so the timing table + keeper list repaint from the
  // latest server state. Otherwise reuse the hero refresh button for the
  // default masjid.
  // Coarse-pointer gate keeps desktop mice / trackpads out (no accidental
  // swipe-down on a laptop touchpad). Browser-native PTR is suppressed
  // via overscroll-behavior in CSS so the page doesn't reload underneath us.
  function wirePullToRefresh() {
    if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return;

    const THRESHOLD = 70;   // px past which the release commits a refresh
    const MAX_PULL  = 120;  // visual cap so the indicator can't run away
    let startY = 0;
    let pulling = false;
    let armed = false;
    let indicator = null;
    let refreshTarget = null;

    function ensureIndicator() {
      if (indicator) return indicator;
      indicator = document.createElement('div');
      indicator.id = 'ptr-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      indicator.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      document.body.appendChild(indicator);
      return indicator;
    }

    function reset() {
      if (!indicator) return;
      indicator.style.transform = '';
      indicator.style.opacity = '';
      indicator.classList.remove('is-armed', 'is-loading');
    }

    function drawerPanelFromPath(path) {
      return path.find(n => n && n.classList && n.classList.contains('drawer__panel')) || null;
    }

    function openDrawerRefreshTarget(path) {
      if (!view.selected || drawer.getAttribute('aria-hidden') !== 'false') return null;
      const panel = drawerPanelFromPath(path);
      if (!panel || panel.scrollTop > 0) return null;
      return { type: 'drawer', panel };
    }

    document.addEventListener('touchstart', (e) => {
      const path = (typeof e.composedPath === 'function' ? e.composedPath() : []) || [];
      refreshTarget = openDrawerRefreshTarget(path);
      if (!refreshTarget) {
        // Only act when the page is scrolled to the very top; otherwise
        // a normal upward swipe (to scroll content) would be hijacked.
        if (window.scrollY > 0) return;
        // No refresh button surfaced (no default mosque) → no point.
        if (!heroEls.refresh || heroEls.refresh.hidden) return;
        refreshTarget = { type: 'hero' };
      }
      // Multi-touch (pinch zoom on the map etc.) is never a pull gesture.
      if (e.touches.length !== 1) { refreshTarget = null; return; }
      // Don't capture taps that begin inside the map — Leaflet handles
      // its own pan gestures and the user isn't trying to refresh.
      if (refreshTarget.type !== 'drawer' && path.some(n => n && n.classList && (n.classList.contains('leaflet-container') || n.id === 'map' || n.id === 'map-overlay'))) {
        refreshTarget = null;
        return;
      }
      startY = e.touches[0].clientY;
      pulling = true;
      armed = false;
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (!pulling) return;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 0) return; // upward / horizontal — ignore
      // If the user has somehow scrolled away from the top mid-gesture,
      // bail out (e.g. they started the gesture, paused, then scrolled).
      if (refreshTarget?.type === 'drawer') {
        if (refreshTarget.panel?.scrollTop > 0) { pulling = false; refreshTarget = null; reset(); return; }
      } else if (window.scrollY > 0) {
        pulling = false; refreshTarget = null; reset(); return;
      }
      const ind = ensureIndicator();
      const drag = Math.min(dy, MAX_PULL);
      // Fade in over the first ~60px and translate down at 1:1 with finger
      // up to MAX_PULL. The CSS resting position is just above the viewport
      // (top: -40px) so we add the drag distance to bring it on-screen.
      ind.style.transform = `translate(-50%, ${drag}px)`;
      ind.style.opacity = String(Math.min(1, drag / 60));
      const nextArmed = drag >= THRESHOLD;
      if (nextArmed !== armed) {
        armed = nextArmed;
        ind.classList.toggle('is-armed', armed);
        // Tactile confirmation when the user crosses the commit threshold —
        // matches native pull-to-refresh feel. navigator.vibrate is available
        // in Capacitor's WebView (VIBRATE permission already declared) and on
        // mobile browsers; no-op on desktop. 15ms is short enough to read as
        // a tap rather than a buzz. Only fire on false→true; not on the
        // way back so a finger jittering at the threshold doesn't strobe.
        if (armed && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(15); } catch {}
        }
      }
    }, { passive: true });

    document.addEventListener('touchend', () => {
      if (!pulling) return;
      pulling = false;
      if (!indicator) return;
      if (armed) {
        // Hold the indicator at its dragged position and switch to the
        // spinner state while the click handler does its work. The
        // refresh button itself emits the toast, so we only need to
        // tear down our own visual after a comfortable beat.
        indicator.classList.add('is-loading');
        indicator.classList.remove('is-armed');
        const done = refreshTarget?.type === 'drawer'
          ? refreshOpenDrawer().catch(err => toast(`Couldn't refresh: ${errText(err)}`))
          : Promise.resolve().then(() => { try { heroEls.refresh && heroEls.refresh.click(); } catch {} });
        done.finally(() => { refreshTarget = null; });
        setTimeout(reset, 1200);
      } else {
        refreshTarget = null;
        reset();
      }
    });

    document.addEventListener('touchcancel', () => {
      pulling = false;
      refreshTarget = null;
      reset();
    });
  }

  // Foreground push handler. native-bridge.js dispatches this CustomEvent
  // when an FCM "schedule_update" notification arrives while the app is
  // open — instead of letting the OS show a notification banner the user
  // has to tap, we silently re-fetch the affected masjid and let the
  // existing render path update the hero / drawer / directory rows.
  // See docs/PUSH_NOTIFICATIONS.md.
  // Permission-revocation banner: native-bridge dispatches a CustomEvent
  // when the user revokes notifications or location via OS settings while
  // the app was backgrounded. Surface a sticky banner with a "Re-enable"
  // button that deep-links to the app's OS settings page so the user
  // doesn't have to hunt through Android's settings UI.
  function wirePermissionRevocationBanner() {
    let banner = document.getElementById('perm-banner');
    // Inject the banner element above the topbar if the markup didn't
    // include one yet — keeps this fix self-contained in app.js.
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'perm-banner';
      banner.className = 'inbox-banner';   // reuse styling
      banner.style.background = 'var(--brass)'; // honour native safe-area via .inbox-banner rule
      banner.setAttribute('role', 'alert');
      banner.hidden = true;
      banner.innerHTML = `
        <span class="inbox-banner__icon" aria-hidden="true">⚠</span>
        <span class="inbox-banner__text" id="perm-banner-text"></span>
        <button class="inbox-banner__btn" id="perm-banner-btn" type="button">Open Settings</button>
        <button class="inbox-banner__btn" id="perm-banner-dismiss" type="button" aria-label="Dismiss"
                style="background:transparent;color:var(--ink);border-color:transparent;font-size:1.1rem">×</button>
      `;
      document.body.insertBefore(banner, document.body.firstChild);
    }
    const text = document.getElementById('perm-banner-text');
    const openBtn = document.getElementById('perm-banner-btn');
    const dismissBtn = document.getElementById('perm-banner-dismiss');

    const phrase = (which) => {
      if (which.includes('notifications') && which.includes('location')) {
        return 'Notifications and location are off — re-enable to keep getting prayer reminders and find masjids near you.';
      }
      if (which.includes('notifications')) {
        return 'Notifications are off — re-enable to keep getting prayer reminders and keeper updates.';
      }
      if (which.includes('location')) {
        return 'Location is off — re-enable to find masjids near you.';
      }
      return 'A permission was turned off — open Settings to re-enable.';
    };

    window.addEventListener('takbeer:permission-revoked', (e) => {
      const which = e?.detail?.which || [];
      if (!which.length) return;
      text.textContent = phrase(which);
      banner.hidden = false;
    });

    openBtn?.addEventListener('click', async () => {
      const ok = await window.takbeerPermissions?.openAppSettings?.();
      if (!ok) {
        toast('Open Android Settings → Apps → JummaTime → Permissions to re-enable.');
      }
      // Don't auto-hide the banner — wait until the user comes back and
      // a fresh resume tick reads the now-granted state, OR they dismiss.
    });
    dismissBtn?.addEventListener('click', async () => {
      banner.hidden = true;
      // Refresh the watcher's baseline so we don't immediately re-show
      // on the next resume tick.
      try { await window.takbeerPermissions?.refresh?.(); } catch {}
    });
  }

  function wirePushUpdates() {
    // Coalesce concurrent pushes for the same masjid. If the keeper fires
    // 5 submissions in quick succession (or FCM dedupes a retry), we'd
    // otherwise issue 5 parallel `getMosque` calls. The Map holds the
    // in-flight promise per mosqueId; the second-through-Nth callers wait
    // on the same promise instead of starting a new fetch.
    const inflight = new Map();
    window.addEventListener('takbeer:schedule-update', async (e) => {
      const mosqueId = e?.detail?.mosqueId;
      if (!mosqueId) return;
      let p = inflight.get(mosqueId);
      if (!p) {
        p = api.getMosque(mosqueId).finally(() => inflight.delete(mosqueId));
        inflight.set(mosqueId, p);
      }
      try {
        const fresh = await p;
        const replaceIn = (arr) => {
          const i = arr.findIndex(x => x.id === fresh.id);
          if (i >= 0) arr[i] = { ...arr[i], ...fresh };
        };
        replaceIn(view.nearby);
        replaceIn(view.favorites);
        if (view.selected?.id === fresh.id) {
          view.selected = fresh;
          paintDrawer(fresh);
        }
        if (view.defaultMosqueObj?.id === fresh.id) {
          view.defaultMosqueObj = fresh;
          renderHero();
        }
        renderActivePanel();
      } catch { /* push arrived but server unreachable; UI catches up next interaction */ }
    });

    // Push is best-effort. Recover missed events while the signed-in app
    // is visible, including web browsers with no native push support.
    const refreshVisibleInbox = async () => {
      if (document.hidden || !getEmail()) return;
      if (!view.me) await loadProfile();
      await refreshInbox();
      if (window.takbeerPush && !suggestState.pushStatus?.subscribed) {
        await ensureInboxPushSubscription({ prompt: false });
      }
    };
    const resumeInbox = () => {
      refreshVisibleInbox();
      ensureInboxPushSubscription({ prompt: false }).catch(() => {});
    };
    window.addEventListener('takbeer:new-suggestion', refreshInbox);
    window.addEventListener('takbeer:resumed', resumeInbox);
    window.addEventListener('online', resumeInbox);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeInbox(); });
    setInterval(refreshVisibleInbox, 30_000);
  }

  function refreshReminderUi() {
    const wrap = document.getElementById('reminder-toggle-wrap');
    const bell = document.getElementById('next-bell');
    const label = document.getElementById('next-bell-label');
    const badge = document.getElementById('next-bell-count');
    const flip = document.getElementById('reminder-flip'); // legacy; may be removed
    if (!wrap || !bell || !label) return;
    // Show the bell only when a default mosque is set with timings.
    const hasTimings = !!view.defaultMosqueObj && !!R.timingsFromMosque(view.defaultMosqueObj);
    wrap.hidden = !hasTimings;
    if (!hasTimings) return;
    const prefs = window.reminders?.getPrefs?.() || { perPrayer: {}, prayerEnabled: {} };
    // A prayer is "active" only if BOTH its per-prayer toggle is on AND its
    // minutes are > 0. Otherwise toggling a prayer off without zeroing the
    // minutes leaves it counted, which is what the user just hit.
    const enabled = prefs.prayerEnabled || {};
    const per = prefs.perPrayer || {};
    const activeCount = Object.keys(per).filter(k => enabled[k] && typeof per[k] === 'number' && per[k] > 0).length;
    // Nothing is scheduled for a fallback masjid, so don't show it as armed.
    const on = !!(prefs.enabled && activeCount > 0) && userPickedDefault();
    bell.setAttribute('aria-pressed', on ? 'true' : 'false');
    flip?.setAttribute('aria-checked', on ? 'true' : 'false');
    // Badge shows the count of armed prayers when the bell is active. Hidden
    // when no prayers are armed (the icon alone reads as "no reminders").
    if (badge) {
      if (on) {
        badge.textContent = String(activeCount);
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }
    // a11y label still describes state; keep it for screen readers.
    const isNative = document.body.classList.contains('is-native');
    label.textContent = on
      ? (isNative
          ? String(activeCount)
          : (window.i18n ? window.i18n.t('next.bellCount', { n: activeCount }) : `${activeCount} reminder${activeCount === 1 ? '' : 's'}`))
      : (window.i18n ? window.i18n.t('next.bell') : 'Remind me');
  }

  // Tick once a second; re-resolve which prayer is "next" each tick so
  // the hero advances Asr → Maghrib → Isha → tomorrow-Fajr automatically
  // as each prayer time passes. The previous version captured a single
  // `next` at start, which made the countdown stuck on the original
  // prayer and roll forward 24h after it passed (so right after Asr it'd
  // show "Asr 23h" instead of "Maghrib 46m"). Recomputing is cheap —
  // computeNextPrayer iterates ≤ 6 prayers.
  function startCountdown(timings) {
    stopCountdown();
    let currentKey = null;
    const tick = () => {
      const next = R.computeNextJummah(timings);
      if (!next) {
        heroEls.clock.hidden = true;
        stopCountdown();
        return;
      }
      const targetKey = `${next.key}:${next.target?.getTime()}`;
      if (targetKey !== currentKey) {
        currentKey = targetKey;
        setHeroNextLabel(next);
      }
      const now = new Date();
      const target = next.target ? new Date(next.target) : new Date();
      if (!next.target) {
        const [hh, mm] = next.time.split(':').map(Number);
        target.setHours(hh, mm, 0, 0);
      }
      let diffSec = Math.floor((target - now) / 1000);
      if (diffSec < 0) diffSec += 24 * 3600;
      document.getElementById('cd-d').textContent = String(Math.floor(diffSec / 86400));
      const dayUnit = new Intl.NumberFormat(window.i18n?.current?.() || 'en', {
        style: 'unit', unit: 'day', unitDisplay: 'short',
      }).formatToParts(1).find(part => part.type === 'unit');
      document.getElementById('cd-day-label').textContent = dayUnit?.value || 'day';
      heroEls.h.textContent = String(Math.floor((diffSec % 86400) / 3600)).padStart(2, '0');
      heroEls.m.textContent = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
      heroEls.s.textContent = String(diffSec % 60).padStart(2, '0');
    };
    tick();
    view.countdownTimer = setInterval(tick, 1000);
  }
  function stopCountdown() {
    if (view.countdownTimer) clearInterval(view.countdownTimer);
    view.countdownTimer = null;
  }

  // ─── Tabs / Directory ───
  function wireTabs() {
    tabs.forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
  }
  function switchTab(key) {
    view.activeTab = key;
    tabs.forEach(t => {
      const active = t.dataset.tab === key;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Object.entries(panels).forEach(([k, p]) => p.classList.toggle('is-hidden', k !== key));
    renderActivePanel();
  }

  // Bumped only where a list is replaced by a new search/locate result.
  // replaceMosqueEverywhere also reassigns these arrays (same entries), so
  // array identity can't tell a stale list from a current one.
  const directoryListGeneration = { nearby: 0, searchResults: 0 };
  // Ids of view.nearby entries appended by a map pan (loadMosquesForCurrentBounds),
  // the only ones the map may prune. Kept outside the mosque objects so the
  // mark never reaches the mosque cache or API payloads.
  const panLoadedNearbyIds = new Set();

  async function hydrateDirectoryTimings(list) {
    const key = list === view.searchResults ? 'searchResults' : (list === view.nearby ? 'nearby' : null);
    if (!key) return;
    const generation = directoryListGeneration[key];
    const isCurrent = () => directoryListGeneration[key] === generation;
    let index = 0;
    const worker = async () => {
      while (index < list.length && isCurrent()) {
        const m = list[index++];
        if (m.timingDetailsLoaded !== false) continue;
        try {
          const fresh = await api.getMosque(m.id);
          if (!isCurrent()) return;
          Object.assign(m, fresh, { distanceKm: m.distanceKm });
          // The live list may hold a copy of this entry made by replaceMosqueEverywhere.
          const live = view[key];
          const i = Array.isArray(live) ? live.findIndex(x => x.id === m.id) : -1;
          if (i >= 0 && live[i] !== m) live[i] = { ...live[i], ...fresh, distanceKm: live[i].distanceKm };
          renderActivePanel();
        } catch { /* Keep the open-details action when a detail request fails. */ }
      }
    };
    // Directory payloads can omit schedules. Resolve with two reads at a time,
    // and abandon queued reads as soon as the user replaces the result list.
    await Promise.all([worker(), worker()]);
  }

  function wireSearch() {
    let timer;
    let revision = 0;
    $('#search').addEventListener('input', (e) => {
      clearTimeout(timer);
      const q = e.target.value.trim().toLowerCase();
      const requestRevision = ++revision;
      view.filter = q;
      view.searchResults = null;
      directoryListGeneration.searchResults++;
      renderActivePanel();
      if (!q || view.activeTab === 'favorites') return;
      timer = setTimeout(async () => {
        try {
          const res = await api.listMosques({ search: q, limit: 20 });
          if (requestRevision !== revision) return;
          view.searchResults = (res.data || []).filter(m => !R.isTestFixture(m));
          directoryListGeneration.searchResults++;
          renderActivePanel();
          hydrateDirectoryTimings(view.searchResults);
        } catch (err) {
          if (requestRevision === revision) toast(`Search failed: ${errText(err)}`);
        }
      }, 250);
    });
  }

  // Set by js/jummatime.js so the visitor's coordinates never appear in the URL.
  const START_LOCATION_KEY = 'jt.startLocation';

  function takeStartLocation(params) {
    let stored = null;
    try {
      const raw = sessionStorage.getItem(START_LOCATION_KEY);
      if (raw) {
        sessionStorage.removeItem(START_LOCATION_KEY);
        stored = JSON.parse(raw);
      }
    } catch (_) { stored = null; }
    const fromUrl = params.has('lat') || params.has('lng');
    if (fromUrl) {
      const clean = new URLSearchParams(params);
      clean.delete('lat');
      clean.delete('lng');
      const qs = clean.toString();
      history.replaceState(history.state, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
    }
    // Coordinates in the link are the explicit request; a leftover stored
    // value from an earlier, abandoned launch must not override them.
    if (params.get('lat')?.trim() && params.get('lng')?.trim()) {
      return { lat: params.get('lat'), lng: params.get('lng') };
    }
    if (stored && String(stored.lat ?? '').trim() && String(stored.lng ?? '').trim()) {
      return { lat: String(stored.lat), lng: String(stored.lng) };
    }
    return null;
  }

  async function applyDiscoveryParams() {
    const params = new URLSearchParams(location.search);
    const query = (params.get('q') || params.get('city') || '').trim().slice(0, 200);
    if (query) {
      $('#search').value = query;
      $('#search').dispatchEvent(new Event('input', { bubbles: true }));
    }
    const start = takeStartLocation(params);
    if (!start) return;
    const lat = Number(start.lat);
    const lng = Number(start.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    try {
      const mosques = await api.getNearbyMosques(lat, lng, 25);
      view.nearby = mosques.filter(m => !R.isTestFixture(m));
      view.nearbySource = 'near';
      view.initialLoadFailed = false;
      directoryListGeneration.nearby++;
      panLoadedNearbyIds.clear();
      renderActivePanel();
      await openMap({ lat, lng });
    } catch (err) {
      toast(`Search failed: ${errText(err)}`);
    }
  }

  function renderActivePanel() {
    const serverSearch = view.activeTab !== 'favorites' && view.searchResults !== null;
    const source = view.activeTab === 'favorites' ? view.favorites : (view.searchResults ?? view.nearby);
    const filtered = view.filter && !serverSearch
      ? source.filter(m =>
          (m.name || '').toLowerCase().includes(view.filter) ||
          (m.city || '').toLowerCase().includes(view.filter) ||
          (m.address || '').toLowerCase().includes(view.filter))
      : source;

    const target = panels[view.activeTab];
    target.innerHTML = '';
    filtered.forEach(m => target.appendChild(makeCard(m)));

    // The first load failed and nothing has replaced it: say so, instead
    // of the generic "Nothing to show here."
    const loadFailed = view.initialLoadFailed === true && !filtered.length
      && view.activeTab !== 'favorites' && view.searchResults === null && !view.filter;
    const loadError = $('#load-error');
    if (loadError) loadError.hidden = !loadFailed;
    $('#empty-state').hidden = filtered.length > 0 || loadFailed;
    // Say which kind of "nothing" this is: a search with no match, a
    // Saved list that needs sign-in, or a Saved list with nothing in it.
    const emptyText = $('#empty-text');
    const searching = !!(view.filter || (view.activeTab !== 'favorites' && view.searchResults !== null));
    const setCopy = (el, key) => {
      el.setAttribute('data-i18n', key);
      const text = window.i18n?.t(key);
      if (text && text !== key) el.textContent = text;
    };
    if (emptyText && !filtered.length) {
      setCopy(emptyText, view.activeTab === 'favorites'
        ? (!getEmail() ? 'dir.emptySavedSignedOut' : (view.filter && view.favorites.length ? 'dir.emptySearch' : 'dir.emptySaved'))
        : (searching ? 'dir.emptySearch' : (view.nearbySource === 'near' ? 'dir.emptyNear' : 'dir.empty')));
    }
    // One line above the list saying what the list is. Without it a
    // first-time visitor sees ten masjids from other cities and cannot
    // tell whether they are meant to be nearby.
    const hint = $('#dir-hint');
    if (hint) {
      const show = view.activeTab === 'nearby' && !searching && filtered.length > 0
        && (view.nearbySource === 'preview' || view.nearbySource === 'near');
      hint.hidden = !show;
      if (show) setCopy(hint, view.nearbySource === 'near' ? 'dir.hintNear' : 'dir.hintPreview');
    }
  }

  function makeCard(m) {
    // List endpoints (browse directory, favorites) don't carry prayer
    // schedules, so a masjid that HAS times can render as "Be the first
    // to submit times". If a hydrated copy exists — the default-mosque
    // object or the on-device mosque cache, both filled by full
    // GET /mosques/:id fetches — merge its timing fields in before
    // rendering. The list entry's own fields (name, distance, counts)
    // still win; only the missing schedule data is borrowed.
    if (!R.timingsFromMosque(m) && !m.effectiveTimings) {
      const hydrated = (view.defaultMosqueObj?.id === m.id ? view.defaultMosqueObj : null)
        || storage.getMosqueCache?.(m.id);
      if (hydrated && (R.timingsFromMosque(hydrated) || hydrated.effectiveTimings)) {
        m = {
          ...hydrated,
          ...m,
          effectiveTimings: hydrated.effectiveTimings,
          defaultJamaatTimings: m.defaultJamaatTimings ?? hydrated.defaultJamaatTimings,
          prayerSchedules: m.prayerSchedules?.length ? m.prayerSchedules : hydrated.prayerSchedules,
          keepers: m.keepers?.length ? m.keepers : hydrated.keepers,
        };
      }
    }
    const isDefault = effectiveDefaultMosqueId() === m.id;
    const card = R.renderCard(m, { isDefault });
    if (isDefault) card.classList.add('is-default');
    card.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-navigate]');
      if (nav && card.contains(nav)) {
        e.stopPropagation();
        e.preventDefault();
        openNavigation(m);
        return;
      }
      // Pill click flow: the "Set as default" button on the card is a
      // real <button> with data-set-default. Intercept here so the click
      // doesn't bubble to the card's openDetail handler — otherwise
      // tapping the pill would set the default AND open the drawer,
      // which feels like the user did two things by mistake.
      const pill = e.target.closest('[data-set-default]');
      if (pill && card.contains(pill)) {
        e.stopPropagation();
        e.preventDefault();
        if (pill.getAttribute('aria-pressed') === 'true') return; // already default
        setDefaultFromCard(m, pill);
        return;
      }
      openDetail(m.id);
    });
    card.addEventListener('keydown', (e) => {
      if (e.target.closest('[data-set-default], [data-navigate]')) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(m.id); }
    });
    return card;
  }

  // Card-level "Set as default" — same server contract as
  // setDefaultFromDrawer, just driven from the list view. Updates the
  // pill state in place, recomputes the hero, and refreshes any other
  // cards in the same list that previously held the default badge so
  // only one card shows "✓ Default" at a time.
  async function setDefaultFromCard(m, pillEl) {
    const id = m.id;
    setLocalDefaultMosqueId(id);
    view.defaultMosqueObj = m;
    if (getEmail()) {
      view.me = { ...(view.me || {}), defaultMosqueId: id };
    }

    // Optimistic UI: clear is-default off other cards, mark this one.
    document.querySelectorAll('.card.is-default').forEach(c => {
      if (c.dataset.id !== id) {
        c.classList.remove('is-default');
        const otherPill = c.querySelector('[data-set-default]');
        if (otherPill) {
          otherPill.classList.remove('is-default');
          otherPill.setAttribute('aria-pressed', 'false');
          otherPill.setAttribute('aria-label', `Set ${otherPill.closest('.card')?.querySelector('.card__name')?.textContent || 'this masjid'} as your default masjid`);
          otherPill.textContent = window.i18n?.t('card.makeDefault') ?? 'Set as default';
        }
      }
    });
    const card = pillEl.closest('.card');
    if (card) card.classList.add('is-default');
    pillEl.classList.add('is-default');
    pillEl.setAttribute('aria-pressed', 'true');
    pillEl.setAttribute('aria-label', `${R.prettifyMosqueName(m.name)} is your default masjid`);
    pillEl.textContent = window.i18n?.t('card.isDefault') ?? '✓ Default';

    renderHero();
    renderActivePanel();
    // Picking a default completes the "find my masjid" journey — take the
    // user straight home so they see the hero card showing their pick,
    // instead of leaving them on the map/list to back out manually.
    goHome();

    if (getEmail()) {
      try {
        const updated = await api.updateMyProfile({ defaultMosqueId: id });
        view.me = { ...(view.me || {}), ...updated, defaultMosqueId: id };
        renderActivePanel();
        toast(`${m.name} is now your default`);
      } catch (err) {
        toast(`${m.name} set locally — server sync failed: ${errText(err)}`);
      }
    } else {
      toast(`${m.name} is now your default on this device`);
    }
  }

  // One-time hint when the browser hands us a coarse (network/IP-level)
  // fix instead of GPS. The usual cause on Android is Chrome itself only
  // holding the "approximate location" OS grant — nothing a website can
  // upgrade programmatically, so tell the user where the switch lives.
  // Web-only: the native app requests precise location via the OS dialog.
  // Delayed so it doesn't fight the "N mosques within…" result toast.
  const STORAGE_COARSE_HINT = 'jamat.coarseLocationHintShown';
  function maybeHintCoarseLocation(accuracyMeters) {
    if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 500) return;
    if (document.body.classList.contains('is-native')) return;
    try {
      if (localStorage.getItem(STORAGE_COARSE_HINT)) return;
      localStorage.setItem(STORAGE_COARSE_HINT, '1');
    } catch { return; }
    const km = Math.max(1, Math.round(accuracyMeters / 1000));
    setTimeout(() => {
      toast(
        `Your location looks approximate (~${km} km), so distances may be off. For exact results, allow "Precise location" for your browser in your phone's app settings.`,
        9000
      );
    }, 4000);
  }

  // ─── Locate ───
  function wireLocate() {
    const handle = async () => {
      // 1) Open the map view immediately. The user clicked "find mosques",
      //    they should see a map. Geolocation is enhancement, not gate.
      await openMap(null);

      // 2) Try to get their location in parallel. If we can't, the map is
      //    still useful — it shows all known mosques.
      if (!navigator.geolocation) {
        return toast(window.i18n?.t('locate.unsupported') ?? 'This browser cannot share your location. Search by city instead.', 6000);
      }

      // 3) Detect insecure-context up front so the toast is honest.
      const insecure = location.protocol !== 'https:'
        && !['localhost', '127.0.0.1'].includes(location.hostname);
      if (insecure) {
        toast('Mobile browsers need HTTPS for location. Showing all masjids.');
      } else {
        toast(window.i18n?.t('toast.locating') ?? 'Locating you…');
      }

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude: lat, longitude: lng } = pos.coords;
          maybeHintCoarseLocation(pos.coords.accuracy);
          try {
            // Progressive radius expansion: try 25km, then 100km if empty.
            // Real users in well-populated areas hit the small radius;
            // testers and remote areas fall through to the wider one.
            let mosques = await api.getNearbyMosques(lat, lng, 25);
            let radiusUsed = 25;
            if (mosques.length === 0) {
              mosques = await api.getNearbyMosques(lat, lng, 100);
              radiusUsed = 100;
            }
            // Drop e2e test fixtures that share the same DB.
            view.nearby = mosques.filter(m => !R.isTestFixture(m));
            view.nearbySource = 'near';
            view.initialLoadFailed = false;
            directoryListGeneration.nearby++;
            panLoadedNearbyIds.clear();
            switchTab('nearby');
            populateMap({ lat, lng });
            populateMapList();
            // NOTE: do NOT call setView here — populateMap already fitBounds
            //       around user + mosques. Forcing setView would undo it.
            const tr = (key, params, fallback) => window.i18n?.t(key, params) ?? fallback;
            if (mosques.length === 0) {
              toast(tr('locate.none', null, 'No masjid is listed within 100 km yet. Tap “Add a masjid” to add yours.'), 7000);
            } else if (mosques.length === 1) {
              toast(tr('locate.foundOne', { km: radiusUsed }, `1 masjid within ${radiusUsed} km`));
            } else {
              toast(tr('locate.foundMany', { n: mosques.length, km: radiusUsed }, `${mosques.length} masjids within ${radiusUsed} km`));
            }
          } catch (err) {
            toast(`Search failed: ${errText(err)}`);
          }
        },
        (err) => {
          // err.code: 1=PERMISSION_DENIED, 2=POSITION_UNAVAILABLE, 3=TIMEOUT
          // Say what to do next, not only what went wrong: the map behind
          // this message still works, and so does searching by city.
          const blocked = window.i18n?.t('locate.blocked') ?? 'Location is turned off for this site. Allow it in your browser settings, or search by city instead.';
          const unavailable = window.i18n?.t('locate.unavailable') ?? "We couldn't find where you are. Try again, or search by city instead.";
          toast(err.code === 1 ? blocked : unavailable, 7000);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    };

    $('#btn-locate').addEventListener('click', handle);
    $('#next-locate')?.addEventListener('click', handle);
    $('#empty-locate')?.addEventListener('click', handle);
  }

  // ─── Map view ───
  function wireMapToggle() {
    // The standalone "Open map" button is gone; map opens via the Locate flow.
    // We still wire the close-button + Escape so the user can dismiss the map.
    $('#map-close').addEventListener('click', closeMap);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mapview.getAttribute('aria-hidden') === 'false') {
        if (view.addMode) exitAddMode();
        else closeMap();
      }
    });
    wireMapAdd();
    // GPS recenter button is added as a Leaflet control inside initMap;
    // no separate HTML element to wire here.
  }

  // ─── Click-to-add-a-mosque flow ───
  function wireMapAdd() {
    const addBtn = $('#map-add');
    const addHint = $('#map-addhint');
    const addForm = $('#map-addform');
    const cancelHint = $('#map-addhint-cancel');
    const cancelForm = $('#map-addform-cancel');
    const centerForm = $('#map-addform-center');
    const captchaRefresh = $('#map-addform-captcha-refresh');

    addBtn?.addEventListener('click', () => {
      if (view.addMode) exitAddMode();
      else enterAddMode();
    });
    cancelHint?.addEventListener('click', exitAddMode);
    cancelForm?.addEventListener('click', exitAddMode);
    centerForm?.addEventListener('click', setPendingPinFromMapCenter);
    captchaRefresh?.addEventListener('click', refreshAddCaptcha);
    // City/country/address auto-fill from the pin (reverse geocoding), but
    // a field the user typed in is theirs — stop auto-filling it.
    addForm?.querySelectorAll('[name="city"], [name="country"], [name="addressLine1"]').forEach(input => {
      input.addEventListener('input', () => { input.dataset.userEdited = 'true'; });
    });
    if (window.L && addForm) {
      L.DomEvent.disableClickPropagation(addForm);
      L.DomEvent.disableScrollPropagation(addForm);
    }
    if (window.L && addHint) L.DomEvent.disableClickPropagation(addHint);

    addForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      syncPendingPinFromMarker();
      if (!view.pendingPin) {
        toast('Place the pin on the map before adding the masjid.');
        $('#addform-help')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        return;
      }
      if (!requireSignIn('signin.why.addMasjid', () => addForm.requestSubmit())) return;
      const submitBtn = addForm.querySelector('button[type="submit"]');
      const fd = new FormData(addForm);
      const captchaAnswer = fd.get('captchaAnswer')?.toString().trim();
      if (!view.addCaptcha?.id || !captchaAnswer) {
        toast('Answer the human check before adding the masjid.');
        addForm.querySelector('[name="captchaAnswer"]')?.focus();
        return;
      }
      const payload = {
        name: fd.get('name')?.toString().trim(),
        city: fd.get('city')?.toString().trim(),
        country: fd.get('country')?.toString().trim(),
        addressLine1: fd.get('addressLine1')?.toString().trim() || undefined,
        latitude: view.pendingPin.lat,
        longitude: view.pendingPin.lng,
        captcha: { id: view.addCaptcha.id, answer: captchaAnswer },
      };
      if (!Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) {
        toast('Drop the pin again; the map did not give a valid location.');
        return;
      }
      try {
        if (submitBtn) submitBtn.disabled = true;
        const placed = { ...view.pendingPin };
        const created = await api.createMosque(payload);
        const createdLatLng = latLngFromMosque(created) || placed;
        // Refresh the visible list with the new mosque included.
        view.nearby = [created, ...view.nearby.filter(m => m.id !== created.id)];
        renderActivePanel();
        exitAddMode();
        addMosqueMarker(created);
        populateMapList();
        if (createdLatLng && view.map) {
          const zoom = Math.max(view.map.getZoom() || 16, 18);
          view.map.setView([createdLatLng.lat, createdLatLng.lng], zoom, { animate: true });
        }
        // Adding a masjid is almost always followed by adding its jamat
        // times — open the new masjid's page with the times form ready
        // instead of leaving the contributor parked on the map.
        toast(`Added ${created.name} — now add its jamat times`);
        await openDetail(created.id);
        openSubmitForm({ scroll: true });
      } catch (err) {
        toast(`Couldn't add masjid: ${errText(err)}`);
        if (/human check|captcha/i.test(err.message || '')) refreshAddCaptcha();
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function enterAddMode() {
    if (!view.map) return toast('Open the map first');
    // The full-screen map can be opened from a hidden state. Refresh
    // Leaflet's cached size before converting taps into lat/lng values.
    view.map.invalidateSize();
    setTimeout(() => view.map?.invalidateSize(), 80);
    setTimeout(() => view.map?.invalidateSize(), 240);
    view.addMode = true;
    mapview.classList.add('is-adding');
    $('#map-add').setAttribute('aria-pressed', 'true');
    $('#map-addhint').hidden = true;
    const form = $('#map-addform');
    form.hidden = false;
    refreshAddCaptcha();
    focusAddModeOnGps();
    updatePendingPinCoords();
    view.map.off('click', onMapClickForAdd);
    view.map.on('click', onMapClickForAdd);
  }

  function exitAddMode() {
    view.addMode = false;
    mapview.classList.remove('is-adding');
    $('#map-add')?.setAttribute('aria-pressed', 'false');
    $('#map-addhint').hidden = true;
    $('#map-addform').hidden = true;
    if (view.pendingMarker) {
      view.map.removeLayer(view.pendingMarker);
      view.pendingMarker = null;
    }
    view.pendingPin = null;
    view.addCaptcha = null;
    view.map?.off('click', onMapClickForAdd);
    const addForm = $('#map-addform');
    addForm.reset?.();
    addForm?.querySelectorAll('[data-user-edited]').forEach(i => { delete i.dataset.userEdited; });
    updatePendingPinCoords();
  }

  async function refreshAddCaptcha() {
    const q = $('#addform-captcha-question');
    const input = $('#map-addform [name="captchaAnswer"]');
    if (q) q.textContent = 'Loading question...';
    if (input) input.value = '';
    view.addCaptcha = null;
    try {
      const challenge = await api.getMosqueCaptcha();
      view.addCaptcha = { id: challenge.id, question: challenge.question };
      if (q) q.textContent = challenge.question || 'Answer the question';
    } catch {
      if (q) q.textContent = 'Could not load. Tap Refresh.';
    }
  }

  function focusAddModeOnGps() {
    if (!view.map) return;
    if (view.lastUserPos) {
      setUserLocationOnMap(view.lastUserPos.lat, view.lastUserPos.lng, 17);
      return;
    }
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!view.addMode || !view.map) return;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserLocationOnMap(lat, lng, 17);
        toast('Map centered on your location. Tap the exact masjid spot.');
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

  function onMapClickForAdd(e) {
    if (!e?.latlng) return;
    setPendingPin(e.latlng.lat, e.latlng.lng);
    // Keep the details form visible while the location status changes.
    $('#map-addhint').hidden = true;
    const form = $('#map-addform');
    form.hidden = false;
    updatePendingPinCoords();
  }

  function setPendingPin(lat, lng) {
    lat = Number(lat);
    lng = Number(lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    view.pendingPin = { lat, lng };

    if (!view.pendingMarker) {
      const icon = makePinIcon('jamat-pin--temp');
      view.pendingMarker = L.marker([lat, lng], {
        icon,
        draggable: true,
        autoPan: true,
        riseOnHover: true,
        zIndexOffset: 1200,
        title: 'New masjid location',
      }).addTo(view.map);
      view.pendingMarker.on('drag dragend', () => {
        const p = view.pendingMarker.getLatLng();
        view.pendingPin = { lat: p.lat, lng: p.lng };
        updatePendingPinCoords();
      });
      // Geocode on dragend only (not during drag) — Nominatim etiquette
      // is ~1 request/second.
      view.pendingMarker.on('dragend', prefillAddressFromPin);
    } else {
      view.pendingMarker.setLatLng([lat, lng]);
    }
    updatePendingPinCoords();
    prefillAddressFromPin();
  }

  // Reverse-geocode the pending pin so the user doesn't have to type the
  // city/country the GPS position already implies. Best-effort: offline or
  // rate-limited lookups silently leave the fields for manual entry, and a
  // field the user already typed in is never overwritten.
  let addGeocodeSeq = 0;
  async function prefillAddressFromPin() {
    const pin = view.pendingPin;
    const form = $('#map-addform');
    if (!pin || !form || !view.addMode) return;
    const seq = ++addGeocodeSeq;
    try {
      const statusEl = $('#addform-location-status');
      if (statusEl) statusEl.textContent = 'Looking up location...';
      const data = await api.reverseGeocode(pin.lat, pin.lng);
      // A newer pin placement superseded this lookup, or the flow closed.
      if (seq !== addGeocodeSeq || !view.addMode) return;
      const setIfUntouched = (name, value) => {
        const input = form.querySelector(`[name="${name}"]`);
        if (!input || !value) return;
        if (input.dataset.userEdited === 'true' && input.value) return;
        input.value = value;
      };
      setIfUntouched('city', data.city || '');
      setIfUntouched('country', data.country || '');
      setIfUntouched('addressLine1', data.addressLine1 || '');
      if (statusEl) {
        statusEl.textContent = (data.city || data.country) ? 'Location details filled' : 'Pin selected';
      }
    } catch { /* offline — manual entry still works */ }
  }

  function setPendingPinFromMapCenter() {
    if (!view.map) return;
    view.map.invalidateSize();
    const center = view.map.getCenter();
    setPendingPin(center.lat, center.lng);
    $('#map-addhint').hidden = true;
  }

  function syncPendingPinFromMarker() {
    if (!view.pendingMarker) return;
    const p = view.pendingMarker.getLatLng();
    if (p) view.pendingPin = { lat: p.lat, lng: p.lng };
  }

  function updatePendingPinCoords() {
    const coordsEl = $('#addform-coords');
    const statusEl = $('#addform-location-status');
    const form = $('#map-addform');
    if (!coordsEl) return;
    if (!view.pendingPin) {
      form?.classList.remove('has-pin');
      if (statusEl) statusEl.textContent = 'No location selected';
      coordsEl.textContent = 'Tap map or use center';
      return;
    }
    form?.classList.add('has-pin');
    if (statusEl) statusEl.textContent = 'Pin selected';
    coordsEl.textContent = `${view.pendingPin.lat.toFixed(6)}, ${view.pendingPin.lng.toFixed(6)}`;
  }

  async function openMap(userPos) {
    if (!location.hash.startsWith('#map') && !location.hash.startsWith('#mosque/')) {
      pushHash('map');
    }
    openMapInternal(userPos);
  }
  function openMapInternal(userPos) {
    mapview.setAttribute('aria-hidden', 'false');
    if (!view.map) initMap(userPos);
    populateMap(userPos);
    populateMapList();
    // Leaflet needs a size invalidate after the container becomes visible
    setTimeout(() => view.map?.invalidateSize(), 320);
  }
  function closeMap() {
    if (location.hash === '#map') {
      // Only step back over an entry we pushed; a direct #map link has none.
      if (history.state?.overlay === 'map') { history.back(); return; }
      history.replaceState({ overlay: '' }, '', location.pathname + location.search);
      closeMapInternal();
      applyHashState(); // also closes a drawer left open
      return;
    }
    closeMapInternal();
  }
  function closeMapInternal() { mapview.setAttribute('aria-hidden', 'true'); }

  function initMap(userPos) {
    const start = userPos || (view.nearby[0]
      ? { lat: view.nearby[0].coordinates?.lat ?? view.nearby[0].latitude,
          lng: view.nearby[0].coordinates?.lng ?? view.nearby[0].longitude }
      : { lat: 33.7295, lng: 73.0372 }); // Faisal Mosque fallback
    view.map = L.map('map', { zoomControl: true, attributionControl: true })
      .setView([start.lat, start.lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(view.map);

    // Auto-load mosques for whatever region the user pans/zooms to.
    // Debounced 1.5s so we don't fire on every panning frame; tracked
    // last-loaded center skips the fetch if the user only nudged.
    let panLoadTimer = null;
    view.map.on('moveend zoomend', () => {
      clearTimeout(panLoadTimer);
      panLoadTimer = setTimeout(loadMosquesForCurrentBounds, 1500);
    });

    // GPS recenter button — added as a Leaflet control so its stacking
    // and position are managed by Leaflet itself. Sits above the zoom
    // controls in the top-left. Tap = re-acquire location and zoom in.
    const GpsControl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const btn = L.DomUtil.create('button', 'leaflet-bar mapview__gps');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Recenter on my location');
        btn.title = 'Recenter on my location';
        btn.innerHTML =
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
            '<circle cx="12" cy="12" r="3" fill="currentColor"/>' +
            '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
            '<path d="M12 1v3M12 20v3M1 12h3M20 12h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
          '</svg>';
        L.DomEvent.disableClickPropagation(btn);
        L.DomEvent.on(btn, 'click', recenterOnGps);
        return btn;
      }
    });
    new GpsControl().addTo(view.map);
  }

  function recenterOnGps() {
    if (!navigator.geolocation || !view.map) return;
    const btn = document.querySelector('.mapview__gps');
    btn?.classList.add('is-locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        btn?.classList.remove('is-locating');
        const lat = pos.coords.latitude, lng = pos.coords.longitude;
        setUserLocationOnMap(lat, lng, 16);
      },
      () => {
        btn?.classList.remove('is-locating');
        toast('Couldn\'t get your location');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

  function setUserLocationOnMap(lat, lng, zoom = 16) {
    if (!view.map || !window.L) return;
    view.lastUserPos = { lat, lng };
    if (view.userMarker) view.map.removeLayer(view.userMarker);
    const userIcon = L.divIcon({
      className: '',
      html: '<div class="jamat-pin jamat-pin--user"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    view.userMarker = L.marker([lat, lng], { icon: userIcon, title: 'You are here' }).addTo(view.map);
    view.map.setView([lat, lng], zoom);
  }

  // Track where we last loaded so a small jiggle doesn't trigger a refetch.
  let lastLoadedCenter = null;

  async function loadMosquesForCurrentBounds() {
    if (!view.map) return;
    const center = view.map.getCenter();

    // Skip if the user hasn't moved more than ~500 m since the last load
    // (under that, the result set will be the same anyway).
    if (lastLoadedCenter && lastLoadedCenter.distanceTo(center) < 500) return;

    // Radius = distance from center to a corner of the visible viewport,
    // clamped: at least 5 km (so a tight zoom still covers the obvious
    // surroundings) and at most 50 km (server caps results at 50 anyway).
    const bounds = view.map.getBounds();
    const radiusMeters = center.distanceTo(bounds.getNorthEast());
    const radiusKm = Math.min(Math.max(radiusMeters / 1000, 5), 50);

    let fetched;
    try {
      fetched = await api.getNearbyMosques(center.lat, center.lng, radiusKm);
    } catch (e) {
      toast(`Couldn't load: ${e?.message || 'network error'}`);
      return;
    }
    lastLoadedCenter = center;

    const existingIds = new Set(view.nearby.map(m => m.id));
    const newOnes = (fetched || [])
      .filter(m => !R.isTestFixture(m))
      .filter(m => !existingIds.has(m.id));

    if (newOnes.length > 0) {
      view.nearby = [...view.nearby, ...newOnes];
      // Masjids pulled in by moving the map can be anywhere, so the list
      // is no longer "near you".
      if (newOnes.length) view.nearbySource = 'map';
      newOnes.forEach(m => panLoadedNearbyIds.add(m.id));
    }
    // Markers are pruned on pan while list entries are not, so (re)add a pin
    // for every listed masjid inside the kept area that has none.
    const keepBounds = view.map.getBounds().pad(0.75);
    const markedIds = new Set(view.mosqueMarkers.map(marker => marker._jamatMosqueId));
    view.nearby.forEach(m => {
      if (markedIds.has(m.id)) return;
      const pos = latLngFromMosque(m);
      if (pos && keepBounds.contains([pos.lat, pos.lng])) addMosqueMarker(m);
    });
    // Bound memory: a long panning session would otherwise accumulate markers
    // (DOM nodes + tooltip/popup listeners). Drop markers that have panned
    // well out of view; the nearby list itself is left as the user saw it.
    pruneNearbyToViewport();
    populateMapList();
    // A passing count; it must not wipe a message the user needs to read
    // (location turned off, nothing found), which shares the same slot.
    if (newOnes.length > 0 && $('#toast').hidden) {
      const tr = (key, params, fallback) => window.i18n?.t(key, params) ?? fallback;
      toast(newOnes.length === 1
        ? tr('map.moreOne', null, '1 more masjid in this area')
        : tr('map.moreMany', { n: newOnes.length }, `${newOnes.length} more masjids in this area`));
    }
  }

  // Remove markers outside an expanded viewport so the map stays bounded
  // while panning. Keeps a generous buffer
  // (no pop-in on small nudges) and always preserves the default/selected
  // masjid wherever they sit. Tooltips/popups/handlers are unbound before the
  // layer is removed so Leaflet doesn't retain them.
  function pruneNearbyToViewport() {
    if (!view.map || !Array.isArray(view.mosqueMarkers)) return;
    const keepBounds = view.map.getBounds().pad(0.75);
    const protectedIds = new Set(
      [effectiveDefaultMosqueId(), view.selected?.id].filter(Boolean)
    );

    const keptMarkers = [];
    for (const marker of view.mosqueMarkers) {
      const inView = keepBounds.contains(marker.getLatLng());
      if (inView || protectedIds.has(marker._jamatMosqueId)) {
        keptMarkers.push(marker);
        continue;
      }
      try {
        marker.unbindTooltip();
        marker.unbindPopup();
        marker.off();
        view.map.removeLayer(marker);
      } catch {}
    }
    view.mosqueMarkers = keptMarkers;

    // Drop list entries a pan added once they are well out of view, so the
    // list stays bounded. Locate, search and initial entries are never dropped.
    if (!panLoadedNearbyIds.size) return;
    view.nearby = view.nearby.filter((m) => {
      if (!panLoadedNearbyIds.has(m.id) || protectedIds.has(m.id)) return true;
      const pos = latLngFromMosque(m);
      if (!pos || keepBounds.contains([pos.lat, pos.lng])) return true;
      panLoadedNearbyIds.delete(m.id);
      return false;
    });
  }

  // Single-mosque marker creation, factored out of populateMap so both
  // the initial render and the pan-to-load path can share it without
  // wiping markers the user is already looking at.
  function addMosqueMarker(m) {
    const pos = latLngFromMosque(m);
    if (!pos) return null;
    const isDefault = effectiveDefaultMosqueId() === m.id;
    const icon = makePinIcon([
      isDefault ? 'jamat-pin--default' : '',
      m.status === 'closed' ? 'jamat-pin--closed' : '',
    ].filter(Boolean).join(' '));
    const marker = L.marker([pos.lat, pos.lng], { icon, title: m.name }).addTo(view.map);
    marker._jamatMosqueId = m.id;

    // Permanent label under the pin: name + next-takbeer time.
    const timings = R.timingsFromMosque(m);
    const next = timings ? R.computeNextJummah(timings) : null;
    const labelLines = [escapeHtml(R.prettifyMosqueName(m.name))];
    if (m.status === 'closed') {
      labelLines.push(`<small>${escapeHtml(window.i18n?.t('card.closed') ?? 'Closed masjid')}</small>`);
    } else if (next) {
      labelLines.push(`<small>${escapeHtml(next.label)} · ${R.fmt12(next.time)}</small>`);
    }
    const tooltip = marker.bindTooltip(labelLines.join('<br/>'), {
      permanent: true,
      direction: 'bottom',
      offset: [0, 4],
      className: 'jamat-pin-label',
      interactive: true,
    });
    tooltip.on('click', () => openDetail(m.id));

    const dist = m.distanceKm != null ? `<div style="margin-top:4px;color:#76716A;font-family:JetBrains Mono,monospace;font-size:0.78rem">${R.fmtDistance(m.distanceKm)}</div>` : '';
    const cleanCity = R.isPlaceholderField(m.city) ? '' : m.city;
    const cleanCountry = R.isPlaceholderField(m.country) ? '' : m.country;
    const addr = [cleanCity, cleanCountry].filter(Boolean).join(', ');
    const cta = window.i18n?.t('map.popupOpen') ?? 'Open details →';
    const navTarget = navigationTarget(m);
    const navigateLabel = window.i18n?.t('nav.navigate') ?? 'Navigate to Masjid';
    marker.bindPopup(
      `<div class="jamat-popup">` +
        `<a href="#" data-open="${escapeHtml(m.id)}" class="jamat-popup-link">` +
          `<b>${escapeHtml(R.prettifyMosqueName(m.name))}</b>` +
          (m.status === 'closed' ? `<div class="jamat-popup-status">${escapeHtml(window.i18n?.t('card.closed') ?? 'Closed masjid')}</div>` : '') +
          (addr ? `<div>${escapeHtml(addr)}</div>` : '') +
          dist +
          `<span class="jamat-popup-cta">${escapeHtml(cta)}</span>` +
        `</a>` +
        (navTarget ? `<button class="jamat-popup-nav" type="button" data-navigate="${escapeHtml(m.id)}">${escapeHtml(navigateLabel)}</button>` : '') +
      `</div>`
    );
    marker.on('popupopen', (e) => {
      const popupEl = e.popup.getElement();
      popupEl.querySelector('[data-open]')?.addEventListener('click', (ev) => {
        ev.preventDefault();
        openDetail(m.id);
      });
      popupEl.querySelector('[data-navigate]')?.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openNavigation(m);
      });
    });
    view.mosqueMarkers.push(marker);
    return marker;
  }

  function makePinIcon(modifier = '') {
    const isDefault = modifier.includes('jamat-pin--default');
    const size = isDefault ? 30 : 26;
    const iconWidth = size + 8;
    const tipY = Math.ceil(size * (0.5 + Math.SQRT1_2));
    const classes = ['jamat-pin', modifier].filter(Boolean).join(' ');
    return L.divIcon({
      className: 'jamat-pin-icon',
      html: `<div class="jamat-pin-wrap"><div class="${classes}"></div></div>`,
      iconSize: [iconWidth, tipY + 2],
      iconAnchor: [Math.round(iconWidth / 2), tipY],
      popupAnchor: [0, -tipY + 7],
      tooltipAnchor: [0, 4],
    });
  }

  function latLngFromMosque(m) {
    const lat = Number(m?.coordinates?.lat ?? m?.latitude);
    const lng = Number(m?.coordinates?.lng ?? m?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  }

  function navigationTarget(m) {
    const pos = latLngFromMosque(m);
    if (!pos) return null;
    const destination = `${pos.lat},${pos.lng}`;
    const webUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
    const fallback = encodeURIComponent(webUrl);
    const intentUrl = `intent://maps.google.com/maps?daddr=${encodeURIComponent(destination)}&directionsmode=driving#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${fallback};end`;
    return { pos, webUrl, intentUrl };
  }

  async function openNavigation(m) {
    const target = navigationTarget(m);
    if (!target) {
      toast(window.i18n?.t('nav.unavailable') ?? 'Location is unavailable for this masjid.');
      return;
    }

    const isNative = window.Capacitor?.isNativePlatform?.();
    const nativeOpenUrl = window.Capacitor?.Plugins?.App?.openUrl;
    if (isNative && nativeOpenUrl) {
      try {
        const res = await nativeOpenUrl({ url: target.intentUrl });
        if (res?.completed) return;
      } catch {}
    }

    // See the share button: 'noopener' would make this return null even on success.
    const opened = window.open(target.webUrl, '_blank');
    if (opened) opened.opener = null;
    else window.location.href = target.webUrl;
  }

  function populateMap(userPos) {
    if (userPos) view.lastUserPos = userPos;

    // Clear old mosque markers
    view.mosqueMarkers.forEach(m => view.map.removeLayer(m));
    view.mosqueMarkers = [];

    // User pin
    if (userPos) {
      const userIcon = L.divIcon({ className: '', html: '<div class="jamat-pin jamat-pin--user"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
      if (view.userMarker) view.map.removeLayer(view.userMarker);
      view.userMarker = L.marker([userPos.lat, userPos.lng], { icon: userIcon, title: 'You are here' }).addTo(view.map);
    }

    // Mosque pins
    const bounds = userPos ? [[userPos.lat, userPos.lng]] : [];
    view.nearby.forEach(m => {
      const pos = latLngFromMosque(m);
      if (!pos) return;
      addMosqueMarker(m);
      bounds.push([pos.lat, pos.lng]);
    });

    // Zoom logic — strictly user-first:
    //  - With GPS: always center on the user at street zoom (16). Don't
    //    fitBounds — in dense cities (Lahore, Cairo, Istanbul) there might
    //    be dozens of mosques within 1km, and fitBounds would zoom out to
    //    fit them all. The user wants to see what's near them right now.
    //    Distant pins stay on the map; pan/zoom-out to see them.
    //  - Without GPS: fit all returned mosques into view (browse mode).
    if (userPos) {
      view.map.setView([userPos.lat, userPos.lng], 16);
    } else if (view.mosqueMarkers.length > 0 && bounds.length > 1) {
      try { view.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 }); } catch {}
    }
  }

  function populateMapList() {
    const list = $('#mapview-list');
    list.innerHTML = '';
    view.nearby.forEach(m => {
      const card = makeCard(m);
      list.appendChild(card);
    });
  }

  // ─── Drawer / detail ───
  function wireDrawer() {
    document.querySelectorAll('[data-close-drawer]').forEach(el =>
      el.addEventListener('click', closeDrawer)
    );
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.getAttribute('aria-hidden') === 'false') closeDrawer();
    });
    drawerEls.favoriteBtn.addEventListener('click', toggleFavoriteFromDrawer);
    drawerEls.navigateBtn?.addEventListener('click', () => openNavigation(view.selected));
    drawerEls.setDefaultBtn.addEventListener('click', setDefaultFromDrawer);
    drawerEls.editBtn?.addEventListener('click', () => {
      if (!view.selected) return;
      drawerEls.submitForm.hidden = true;
      drawerEls.editForm.hidden = !drawerEls.editForm.hidden;
      if (!drawerEls.editForm.hidden) {
        prefillEditForm();
        drawerEls.editForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => drawerEls.editForm.querySelector('input[name="name"]')?.focus(), 240);
      }
    });
    drawerEls.renameBtn?.addEventListener('click', () => drawerEls.editBtn?.click());
    document.getElementById('keeper-credit-switch')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openKeeperScreen();
    });
    document.getElementById('keeper-credit')?.addEventListener('click', () => {
      openKeeperScreen();
    });
    document.getElementById('btn-close-keeper-screen')?.addEventListener('click', closeKeeperScreen);
    drawerEls.staleNudgeBtn?.addEventListener('click', openStaleNudge);
    drawerEls.rateBtn?.addEventListener('click', () => {
      if (!view.selected) return;
      openRatingModal(firstUnratedAmenityKind(view.selected));
    });
    drawerEls.editCancel?.addEventListener('click', () => { drawerEls.editForm.hidden = true; });
    drawerEls.editConfirm?.addEventListener('click', saveMosqueDetails);
    drawerEls.closeBtn?.addEventListener('click', () => setMosqueOpenStatus('closed'));
    drawerEls.reactivateBtn?.addEventListener('click', () => setMosqueOpenStatus('active'));
    drawerEls.submitToggleBtn.addEventListener('click', () => {
      toggleSubmitForm();
    });
    // Same effect, but from the prominent CTA inside the empty-times card.
    document.getElementById('btn-submit-from-empty')?.addEventListener('click', () => {
      openSubmitForm({ scroll: true });
    });
    document.getElementById('btn-submit-jumma-only')?.addEventListener('click', () => {
      openSubmitForm({ scroll: true, focusPrayer: 'jummah' });
    });
    drawerEls.submitCancel.addEventListener('click', () => {
      drawerEls.submitForm.hidden = true;
      clearScanSummary();
    });
    drawerEls.submitConfirm.addEventListener('click', submitTimings);
    // Timetable photo scan: "Take a pic" opens the viewfinder (file-input
    // fallback); "Enter the time yourself" opens the submit form directly.
    heroEls.scan?.addEventListener('click', startTimetableScan);
    heroEls.enter?.addEventListener('click', startManualTimetableEntry);
    heroEls.scanFile?.addEventListener('change', handleTimetableScanFile);
    wirePrayerTimeInputDefaults();
  }

  function wireMasjidRating() {
    if (!ratingEls.modal) return;
    ratingEls.modal.querySelectorAll('[data-close-rating]').forEach(el =>
      el.addEventListener('click', closeRatingModal)
    );
    ratingEls.kind?.addEventListener('change', () => {
      const saved = localAmenityRatings(view.selected)[ratingEls.kind.value] || 0;
      setPendingAmenityRating(saved);
    });
    ratingEls.stars?.querySelectorAll('[data-rating-value]').forEach(btn => {
      btn.addEventListener('click', () => setPendingAmenityRating(Number(btn.dataset.ratingValue) || 0));
    });
    ratingEls.save?.addEventListener('click', saveAmenityRating);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ratingEls.modal.getAttribute('aria-hidden') === 'false') closeRatingModal();
    });
  }

  function wireNudgeSheet() {
    if (!nudgeEls.sheet) return;
    nudgeEls.sheet.querySelectorAll('[data-close-nudge]').forEach(el =>
      el.addEventListener('click', closeNudgeSheet)
    );
    nudgeEls.sendBtn?.addEventListener('click', sendNudge);
    nudgeEls.becomeBtn?.addEventListener('click', () => {
      closeNudgeSheet();
      openSubmitForm({ scroll: true });
    });
    nudgeTimeEls.popup?.querySelectorAll('[data-close-nudge-time]').forEach(el =>
      el.addEventListener('click', closeNudgeTimePopup)
    );
    nudgeTimeEls.applyBtn?.addEventListener('click', applyNudgeTimeEdit);
    nudgeTimeEls.clearBtn?.addEventListener('click', clearNudgeTimeEdit);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && nudgeEls.sheet.getAttribute('aria-hidden') === 'false') closeNudgeSheet();
      if (e.key === 'Escape' && nudgeTimeEls.popup?.getAttribute('aria-hidden') === 'false') closeNudgeTimePopup();
    });
  }

  function nudgeCurrentTimesFor(m, keeper) {
    const source = keeperWithComputedMaghrib(m, keeper).timings || {};
    return {
      fajr: source.fajr || null,
      dhuhr: source.dhuhr || source.zuhr || null,
      asr: source.asr || null,
      maghrib: source.maghrib || null,
      isha: source.isha || null,
      jummah: Array.isArray(source.jummah) ? source.jummah[0] : (source.jummah || null),
    };
  }

  function openNudgeSheet(keeper) {
    if (!nudgeEls.sheet || !view.selected || !keeper) return;
    const keeperName = R.prettifyPersonName(keeper.submitterName) || 'Time keeper';
    nudgeState = {
      keeper,
      currentTimes: nudgeCurrentTimesFor(view.selected, keeper),
      proposed: {},
    };
    if (nudgeEls.avatar) nudgeEls.avatar.textContent = keeperInitials(keeperName);
    if (nudgeEls.keeperName) nudgeEls.keeperName.textContent = keeperName;
    if (nudgeEls.masjidName) nudgeEls.masjidName.textContent = R.prettifyMosqueName(view.selected.name);
    renderNudgeRows();
    nudgeEls.sheet.setAttribute('aria-hidden', 'false');
  }

  function closeNudgeSheet() {
    nudgeEls.sheet?.setAttribute('aria-hidden', 'true');
    closeNudgeTimePopup();
  }

  function renderNudgeRows() {
    if (!nudgeEls.list) return;
    nudgeEls.list.innerHTML = '';
    const rows = [
      ['jummah', 'prayer.jummah', 'Jummah'],
      ['fajr', 'prayer.fajr', 'Fajr'],
      ['dhuhr', 'prayer.dhuhr', 'Dhuhr'],
      ['asr', 'prayer.asr', 'Asr'],
      ['maghrib', 'prayer.maghrib', 'Maghrib'],
      ['isha', 'prayer.isha', 'Isha'],
    ];
    rows.forEach(([key, i18nKey, fallback]) => {
      const current = nudgeState.currentTimes[key] || '';
      const proposed = nudgeState.proposed[key] || '';
      const edited = !!proposed && proposed !== current;
      const btn = R.el('button', {
        class: 'nudge-row' + (edited ? ' is-edited' : ''),
        type: 'button',
        onclick: () => openNudgeTimePopup(key, window.i18n?.t(i18nKey) ?? fallback),
      }, [
        R.el('span', { class: 'nudge-row__name' + (key === 'jummah' ? ' nudge-row__jummah' : '') }, window.i18n?.t(i18nKey) ?? fallback),
        R.el('span', { class: 'nudge-row__times' }, edited
          ? [
              R.el('span', { class: 'nudge-row__cur' }, current ? R.fmt12(current) : '—'),
              R.el('span', { class: 'nudge-row__arrow', 'aria-hidden': 'true' }, '→'),
              R.el('span', { class: 'nudge-row__new' }, R.fmt12(proposed)),
            ]
          : [R.el('span', { class: 'nudge-row__cur' }, current ? R.fmt12(current) : '—')]),
        R.el('span', { class: 'nudge-row__chip', 'aria-hidden': 'true' }, edited ? '✓' : '✎'),
      ]);
      nudgeEls.list.appendChild(R.el('li', {}, btn));
    });
    const count = Object.keys(nudgeState.proposed).length;
    if (nudgeEls.count) nudgeEls.count.textContent = String(count);
    if (nudgeEls.summary) nudgeEls.summary.hidden = count === 0;
  }

  function openNudgeTimePopup(key, label) {
    if (!nudgeTimeEls.popup || !key) return;
    nudgeEditingPrayer = key;
    const current = nudgeState.currentTimes[key] || '';
    const proposed = nudgeState.proposed[key] || '';
    if (nudgeTimeEls.title) nudgeTimeEls.title.textContent = label || key;
    if (nudgeTimeEls.current) nudgeTimeEls.current.textContent = current ? R.fmt12(current) : '—';
    if (nudgeTimeEls.input) nudgeTimeEls.input.value = proposed || current || '';
    nudgeTimeEls.popup.setAttribute('aria-hidden', 'false');
    setTimeout(() => nudgeTimeEls.input?.focus(), 60);
  }

  function closeNudgeTimePopup() {
    if (!nudgeTimeEls.popup) return;
    nudgeTimeEls.popup.setAttribute('aria-hidden', 'true');
    nudgeEditingPrayer = null;
  }

  function applyNudgeTimeEdit() {
    if (!nudgeEditingPrayer || !nudgeTimeEls.input) return;
    const key = nudgeEditingPrayer;
    const value = nudgeTimeEls.input.value;
    const current = nudgeState.currentTimes[key] || '';
    if (!value || value === current) delete nudgeState.proposed[key];
    else nudgeState.proposed[key] = value;
    closeNudgeTimePopup();
    renderNudgeRows();
  }

  function clearNudgeTimeEdit() {
    if (nudgeEditingPrayer) delete nudgeState.proposed[nudgeEditingPrayer];
    closeNudgeTimePopup();
    renderNudgeRows();
  }

  function proposedMaghribOffset(value) {
    if (!view.selected || !value || !window.sun?.sunsetForCoords) return null;
    const lat = view.selected.coordinates?.lat ?? view.selected.latitude;
    const lng = view.selected.coordinates?.lng ?? view.selected.longitude;
    const sunset = window.sun.sunsetForCoords(lat, lng);
    const match = String(value).match(/^(\d{1,2}):(\d{2})$/);
    const parsed = match ? { h: Number(match[1]), min: Number(match[2]) } : null;
    if (!sunset || !parsed) return null;
    const proposed = new Date(sunset);
    proposed.setHours(parsed.h, parsed.min, 0, 0);
    const offset = Math.round((proposed.getTime() - sunset.getTime()) / 60_000);
    return Math.max(0, Math.min(60, offset));
  }

  async function sendNudge() {
    if (!view.selected || !nudgeState.keeper) return;
    if (!requireSignIn('signin.why.nudge', () => sendNudge())) return;
    const proposed = nudgeState.proposed || {};
    const keeper = nudgeState.keeper;
    const timings = Object.keys(proposed).reduce((acc, key) => {
      if (key === 'maghrib') {
        const offset = proposedMaghribOffset(proposed[key]);
        if (offset != null) acc.maghribOffset = offset;
      } else {
        acc[key] = proposed[key];
      }
      return acc;
    }, {});
    nudgeEls.sendBtn.disabled = true;
    try {
      await api.createSuggestion({
        toUserId: keeper.submitterId,
        mosqueId: view.selected.id,
        timings,
        notes: Object.keys(timings).length
          ? 'Timing nudge from stale-times flow.'
          : 'Please refresh these masjid timings when you can.',
      });
      closeNudgeSheet();
      toast(window.i18n?.t('nudge.sentBody', { name: R.prettifyPersonName(keeper.submitterName) || 'The time keeper' }) ?? 'Nudge sent.');
    } catch (err) {
      toast(err?.message || 'Could not send nudge');
    } finally {
      nudgeEls.sendBtn.disabled = false;
    }
  }

  function amenityRatingStorageKey(m) {
    return m?.id ? `${AMENITY_RATING_STORAGE}:${m.id}` : null;
  }

  function localAmenityRatings(m) {
    const key = amenityRatingStorageKey(m);
    if (!key) return {};
    try {
      const rows = JSON.parse(localStorage.getItem(key) || '{}');
      return rows && typeof rows === 'object' ? rows : {};
    } catch {
      return {};
    }
  }

  function saveLocalAmenityRatings(m, rows) {
    const key = amenityRatingStorageKey(m);
    if (!key) return;
    localStorage.setItem(key, JSON.stringify(rows || {}));
  }

  function mergedAmenityRatings(m) {
    const base = m?.amenityRatings || {};
    const mine = localAmenityRatings(m);
    const out = { ...base };
    AMENITY_KINDS.forEach(kind => {
      const own = Number(mine[kind]) || 0;
      if (!own) return;
      const existing = base[kind] || {};
      const count = Number(existing.count) || 0;
      const avg = Number(existing.avg) || 0;
      if (count > 0) {
        out[kind] = {
          ...existing,
          avg: (avg * count + own) / (count + 1),
          count: count + 1,
          myRating: own,
        };
      } else {
        out[kind] = { ...existing, avg: own, count: 1, myRating: own };
      }
    });
    return out;
  }

  function firstUnratedAmenityKind(m) {
    const mine = localAmenityRatings(m);
    return AMENITY_KINDS.find(kind => !mine[kind]) || 'size';
  }

  function openRatingModal(kind = 'size') {
    if (!ratingEls.modal || !view.selected) return;
    const selectedKind = AMENITY_KINDS.includes(kind) ? kind : 'size';
    if (ratingEls.target) ratingEls.target.textContent = R.prettifyMosqueName(view.selected.name);
    if (ratingEls.kind) ratingEls.kind.value = selectedKind;
    setPendingAmenityRating(localAmenityRatings(view.selected)[selectedKind] || 0);
    ratingEls.modal.setAttribute('aria-hidden', 'false');
  }

  function closeRatingModal() {
    ratingEls.modal?.setAttribute('aria-hidden', 'true');
  }

  function setPendingAmenityRating(value) {
    pendingAmenityRating = Math.max(0, Math.min(5, Number(value) || 0));
    ratingEls.stars?.querySelectorAll('[data-rating-value]').forEach(btn => {
      const active = Number(btn.dataset.ratingValue) <= pendingAmenityRating;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', Number(btn.dataset.ratingValue) === pendingAmenityRating ? 'true' : 'false');
    });
  }

  function buildMosqueReviewPayload(rows) {
    const values = AMENITY_KINDS
      .map(kind => Number(rows[kind]) || 0)
      .filter(Boolean);
    const overall = Number(rows.size) || Math.round(values.reduce((sum, n) => sum + n, 0) / Math.max(1, values.length)) || 5;
    const cleanlinessValues = [Number(rows.wudu) || 0, Number(rows.washrooms) || 0].filter(Boolean);
    const payload = { rating: Math.max(1, Math.min(5, overall)) };
    if (cleanlinessValues.length) {
      payload.cleanlinessRating = Math.round(cleanlinessValues.reduce((sum, n) => sum + n, 0) / cleanlinessValues.length);
    }
    if (Number(rows.accessibility)) payload.accessibilityRating = Number(rows.accessibility);
    return payload;
  }

  async function saveAmenityRating() {
    if (!view.selected) return;
    if (!pendingAmenityRating) {
      toast('Choose a rating first.');
      return;
    }
    const kind = ratingEls.kind?.value || 'size';
    const rows = localAmenityRatings(view.selected);
    rows[kind] = pendingAmenityRating;
    saveLocalAmenityRatings(view.selected, rows);
    renderAmenitySection(view.selected);
    closeRatingModal();
    if (isSignedInForServerSync() && window.api?.submitMosqueReview) {
      try {
        await api.submitMosqueReview(view.selected.id, buildMosqueReviewPayload(rows));
        toast(`${AMENITY_LABELS[kind] || 'Masjid detail'} rating published.`);
        return;
      } catch (err) {
        toast(`Saved on this device. Publish failed: ${errText(err)}`);
        return;
      }
    }
    toast(`${AMENITY_LABELS[kind] || 'Masjid detail'} rating saved on this device.`);
  }

  function wirePrayerTimeInputDefaults() {
    const seed = (target) => {
      if (!target?.matches?.('input[type="time"][name]') || target.value) return;
      const defaultValue = R.defaultSubmittedPrayerTime?.(target.name);
      if (defaultValue) target.value = defaultValue;
    };
    document.addEventListener('pointerdown', (e) => seed(e.target), { capture: true });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') seed(e.target);
    }, { capture: true });
  }

  async function openDetail(id) {
    if (!location.hash.startsWith(`#mosque/${id}`)) {
      pushHash(`mosque/${id}`);
    }
    return openDetailInternal(id);
  }

  function effectiveKeeperForMosque(m) {
    if (!m?.keepers?.length) return null;
    return m.keepers.find(k => k.submitterId === m.effectiveKeeperId)
      || m.keepers[0]
      || null;
  }

  function daysSince(value) {
    if (!value) return null;
    const ms = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(ms)) return null;
    return Math.max(0, Math.floor(ms / 86_400_000));
  }

  function keeperInitials(name) {
    return (R.prettifyPersonName(name) || 'TK')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase())
      .join('') || 'TK';
  }

  function keeperStarRating(keeper) {
    const raw = Number(keeper?.rating) || 0;
    const stars = raw <= 5 ? raw : Math.min(5, raw / 4);
    return stars.toFixed(1);
  }

  function keeperWithComputedMaghrib(m, keeper) {
    const timings = { ...(keeper?.timings || {}) };
    if (!timings.maghrib && window.sun?.maghribForMosque) {
      const offset = timings.maghribOffset
        ?? m?.effectiveTimings?.maghribOffset
        ?? m?.defaultJamaatTimings?.maghribOffset
        ?? 0;
      const maghrib = window.sun.maghribForMosque(m, undefined, offset);
      if (maghrib) timings.maghrib = maghrib;
    }
    return { ...keeper, timings };
  }

  function renderAmenitySection(m) {
    if (!drawerEls.amenities) return;
    drawerEls.amenities.innerHTML = '';
    const ratedMosque = { ...m, amenityRatings: mergedAmenityRatings(m) };
    R.renderAmenities(ratedMosque).forEach(li => {
      const open = () => openRatingModal(li.dataset.kind);
      li.addEventListener('click', open);
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
      drawerEls.amenities.appendChild(li);
    });
  }

  function openStaleNudge() {
    if (!view.selected) return;
    const keeper = effectiveKeeperForMosque(view.selected);
    if (keeper) {
      openNudgeSheet(keeper);
    } else {
      openSubmitForm({ scroll: true });
    }
  }

  function paintDrawer(m) {
    m = withKnownDistance(m);
    view.selected = m;
    closeKeeperScreen();
    const isClosed = m.status === 'closed';
    const isDefault = effectiveDefaultMosqueId() === m.id;
    const editable = canEditMosque(m);
    const displayName = R.prettifyMosqueName(m.name);
    drawer.classList.toggle('is-closed', isClosed);
    drawerEls.title.textContent = displayName;
    // Filter out OSM placeholders ("Unknown") in addition to falsy values
    // so the drawer doesn't show "Unknown · Unknown · Pakistan".
    drawerEls.addr.textContent = [m.address, m.city, m.country]
      .filter(v => v && !R.isPlaceholderField(v))
      .join(' · ') || (window.i18n?.t('drawer.distanceUnknown') ?? 'nearby');
    if (drawerEls.status) {
      const unnamedLabel = window.i18n?.t('mosque.unnamed') ?? 'Unnamed masjid';
      const isUnnamed = displayName === unnamedLabel || R.isPlaceholderField(m.name);
      drawerEls.status.textContent = isClosed
        ? 'Closed masjid'
        : isDefault
          ? (window.i18n?.t('drawer.statusDefault') ?? 'Your default')
          : isUnnamed
            ? (window.i18n?.t('drawer.statusCommunity') ?? 'Community masjid')
            : (window.i18n?.t('drawer.statusMasjid') ?? 'Masjid');
    }
    drawerEls.distance.textContent = isClosed
      ? 'Times kept for community review'
      : (m.distanceKm != null ? R.fmtDistance(m.distanceKm) : (window.i18n?.t('drawer.distanceUnknown') ?? 'nearby'));
    if (drawerEls.renameBtn) {
      const unnamedLabel = window.i18n?.t('mosque.unnamed') ?? 'Unnamed masjid';
      drawerEls.renameBtn.hidden = !(editable && (displayName === unnamedLabel || m.canEditNameOnly));
    }
    const navTarget = navigationTarget(m);
    if (drawerEls.navigateBtn) {
      drawerEls.navigateBtn.hidden = !navTarget;
      drawerEls.navigateBtn.disabled = !navTarget;
      if (navTarget) {
        drawerEls.navigateBtn.setAttribute('aria-label',
          window.i18n?.t('nav.navigateTo', { name: R.prettifyMosqueName(m.name) })
            ?? `Open directions to ${R.prettifyMosqueName(m.name)} in Google Maps`);
      }
    }

    drawerEls.times.innerHTML = '';
    // Use the same resolver as the hero so the two surfaces never drift:
    // timingsFromMosque() prefers the effective (preferred/top keeper)
    // schedule, falls back to the master record per-prayer, AND computes
    // Maghrib from the keeper's sunset offset. The drawer previously read
    // effectiveTimings raw, which silently dropped the computed Maghrib row.
    const timings = R.timingsFromMosque(m);
    refreshSubmitCopy(m);
    const timesEmpty = document.getElementById('times-empty');
    const timesTable = drawerEls.times.parentElement;
    const credit = document.getElementById('keeper-credit');
    const creditAvatar = document.getElementById('keeper-credit-avatar');
    const creditName = document.getElementById('keeper-credit-name');
    const creditRating = document.getElementById('keeper-credit-rating');
    const creditHint = document.getElementById('keeper-credit-hint');
    const creditCount = document.getElementById('keeper-credit-count');
    const effectiveKeeper = effectiveKeeperForMosque(m);
    const updatedDays = daysSince(m.effectiveKeeperUpdatedAt || effectiveKeeper?.updatedAt || effectiveKeeper?.submittedAt || effectiveKeeper?.latestSubmittedAt);
    if (timings) {
      R.renderTimingsTable(timings).forEach(row => drawerEls.times.appendChild(row));
      paintDrawerJummah(m, timings, updatedDays);
      timesTable.style.display = '';
      if (timesEmpty) timesEmpty.hidden = true;
      if (drawerEls.timesUpdated) {
        drawerEls.timesUpdated.hidden = updatedDays == null;
        drawerEls.timesUpdated.textContent = updatedDays == null
          ? ''
          : updatedDays === 0
            ? 'updated today'
            : `updated ${updatedDays} days ago`;
      }
      if (m.effectiveKeeperName && credit) {
        credit.hidden = false;
        const keeperName = R.prettifyPersonName(m.effectiveKeeperName);
        creditName.textContent = keeperName;
        if (creditAvatar) creditAvatar.textContent = keeperInitials(keeperName);
        if (creditRating) creditRating.textContent = `★ ${keeperStarRating(effectiveKeeper)}`;
        creditHint.textContent = R.keeperSourceHint(m);
        if (creditCount) {
          const otherCount = Math.max(0, (m.keepers?.length || 0) - 1);
          creditCount.textContent = otherCount ? ` · ${otherCount} other keeper${otherCount === 1 ? '' : 's'}` : '';
        }
      } else if (credit) {
        credit.hidden = true;
      }
      const isStale = updatedDays != null && updatedDays > 30;
      credit?.classList.toggle('is-stale', isStale);
      if (drawerEls.stalePill) {
        const keeperName = m.effectiveKeeperName || effectiveKeeper?.submitterName;
        drawerEls.stalePill.hidden = !(isStale && keeperName);
        if (drawerEls.staleKeeperName) {
          drawerEls.staleKeeperName.textContent = keeperName ? R.prettifyPersonName(keeperName) : 'the keeper';
        }
      }
    } else {
      timesTable.style.display = 'none';
      if (timesEmpty) timesEmpty.hidden = false;
      if (credit) credit.hidden = true;
      credit?.classList.remove('is-stale');
      if (drawerEls.timesUpdated) drawerEls.timesUpdated.hidden = true;
      paintDrawerJummah(m, null, null);
      if (drawerEls.stalePill) drawerEls.stalePill.hidden = true;
    }

    // Keeper list
    const keepers = m.keepers || [];
    const keepersSection = document.getElementById('keepers-section');
    const keepersList = document.getElementById('keepers-list');
    if (keepers.length > 0 && keepersSection && keepersList) {
      keepersSection.hidden = false;
      keepersList.innerHTML = '';
      const topKeeperId = keepers[0].submitterId;
      keepers.forEach(k => {
        const keeperForRender = keeperWithComputedMaghrib(m, k);
        const node = R.renderKeeper(keeperForRender, {
          effectiveKeeperId: m.effectiveKeeperId,
          preferredKeeperId: m.preferredKeeperId,
          topKeeperId,
          currentUserId: view.me?.id,
          onFollow: (keeper) => followKeeper(m.id, keeper.submitterId),
          onVote: (keeper, voteType) => voteOnKeeper(m.id, keeper, voteType),
          onSuggest: (keeper) => openSuggestModal(keeper),
          onSelfUpdate: () => openOwnTimingUpdateForm(),
          onWithdraw: (keeper) => withdrawKeeper(m.id, keeper),
        });
        keepersList.appendChild(node);
      });
    } else if (keepersSection) {
      keepersSection.hidden = true;
    }

    renderAmenitySection(m);

    const isFav = !!m.isFavorite;
    drawerEls.favoriteBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    drawerEls.favoriteBtn.querySelector('span').textContent = isFav ? 'Saved' : 'Save to favorites';

    drawerEls.setDefaultBtn.setAttribute('aria-pressed', isDefault ? 'true' : 'false');
    const defaultLabel = drawerEls.setDefaultBtn.querySelector('span:last-child') || drawerEls.setDefaultBtn;
    defaultLabel.textContent = isDefault
      ? (window.i18n?.t('drawer.defaultActive') ?? '✓ Your default masjid')
      : (window.i18n?.t('drawer.makeDefault') ?? 'Make this my default');

    if (drawerEls.editBtn) drawerEls.editBtn.hidden = !editable;
    if (drawerEls.editBtn) {
      const unnamedLabel = window.i18n?.t('mosque.unnamed') ?? 'Unnamed masjid';
      drawerEls.editBtn.textContent = m.canEditNameOnly
        ? (R.prettifyMosqueName(m.name) === unnamedLabel ? 'Name this masjid' : 'Rename masjid')
        : 'Edit masjid details';
    }
    if (drawerEls.closeBtn) {
      drawerEls.closeBtn.hidden = !m.canClose;
      drawerEls.closeBtn.textContent = window.i18n?.t('drawer.closedForever') ?? 'Report: this masjid has closed permanently';
    }
    if (drawerEls.reactivateBtn) drawerEls.reactivateBtn.hidden = !m.canReactivate;
    if (!editable && drawerEls.editForm) drawerEls.editForm.hidden = true;
  }

  function canEditMosque(m) {
    if (!getEmail() || !m) return false;
    if (m.canEdit === true) return true;
    if (m.canRename === true) return true;
    return !!(view.me?.id && m.addedById && m.addedById === view.me.id);
  }

  function openOwnTimingUpdateForm() {
    if (!drawerEls.submitForm) return;
    closeKeeperScreen();
    openSubmitForm({ scroll: true });
  }

  function openKeeperScreen() {
    const section = document.getElementById('keepers-section');
    const list = document.getElementById('keepers-list');
    if (!section || !list || section.hidden || !list.children.length) return;
    const name = document.getElementById('keepers-screen-masjid');
    if (name) name.textContent = view.selected ? R.prettifyMosqueName(view.selected.name) : '';
    drawer.classList.add('is-keeper-screen');
    drawerEls.submitForm.hidden = true;
    drawerEls.editForm.hidden = true;
    const panel = drawer.querySelector('.drawer__panel');
    if (panel) panel.scrollTop = 0;
  }

  function closeKeeperScreen() {
    drawer.classList.remove('is-keeper-screen');
  }

  function prefillEditForm() {
    if (!view.selected || !drawerEls.editForm) return;
    const form = drawerEls.editForm;
    const nameOnly = !!view.selected.canEditNameOnly;
    const set = (name, value) => {
      const input = form.querySelector(`[name="${name}"]`);
      if (input) input.value = value || '';
    };
    const setDisabled = (name, disabled) => {
      const input = form.querySelector(`[name="${name}"]`);
      if (!input) return;
      input.disabled = disabled;
      input.closest('label')?.classList.toggle('is-disabled', disabled);
    };
    set('name', view.selected.name);
    set('city', view.selected.city);
    set('country', view.selected.country);
    set('addressLine1', view.selected.address || view.selected.addressLine1);
    setDisabled('city', nameOnly);
    setDisabled('country', nameOnly);
    setDisabled('addressLine1', nameOnly);
    if (drawerEls.editHint) {
      drawerEls.editHint.textContent = nameOnly
        ? 'This masjid is unnamed or community-named. You can update only its name here. The first person who gives an unnamed masjid a real name becomes the future name editor; the highest-rated time keeper can also rename it.'
        : 'You can edit the masjid details you added.';
    }
  }

  async function saveMosqueDetails() {
    if (!view.selected || !drawerEls.editForm) return;
    if (!requireSignIn('signin.why.editMasjid', () => saveMosqueDetails())) return;
    if (!canEditMosque(view.selected)) return toast('Only the contributor, first namer, or highest-rated time keeper can edit this masjid name.');

    const form = drawerEls.editForm;
    const get = (name) => form.querySelector(`[name="${name}"]`)?.value?.trim() || '';
    const nameOnly = !!view.selected.canEditNameOnly;
    const payload = nameOnly
      ? { name: get('name') }
      : {
          name: get('name'),
          city: get('city'),
          country: get('country'),
          addressLine1: get('addressLine1') || undefined,
        };
    if (!payload.name || (!nameOnly && (!payload.city || !payload.country))) {
      return toast(nameOnly ? 'Please enter the real masjid name.' : 'Name, city, and country are required.');
    }

    const saveBtn = drawerEls.editConfirm;
    // Merge with this masjid, not whatever view.selected is once the save lands.
    const target = { ...view.selected };
    try {
      if (saveBtn) saveBtn.disabled = true;
      const updated = await api.updateMosque(target.id, payload);
      replaceMosqueEverywhere({ ...target, ...updated });
      drawerEls.editForm.hidden = true;
      toast(`Updated ${updated.name}`);
    } catch (err) {
      toast(`Update failed: ${errText(err)}`);
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async function setMosqueOpenStatus(status) {
    if (!view.selected) return;
    const isClosing = status === 'closed';
    const allowed = isClosing ? view.selected.canClose : view.selected.canReactivate;
    if (!requireSignIn(
      isClosing ? 'signin.why.closeMasjid' : 'signin.why.reopenMasjid',
      () => setMosqueOpenStatus(status)
    )) return;
    if (!allowed) {
      return toast('Only the current highest-rated time keeper can permanently close or reactivate this masjid.');
    }
    if (isClosing) {
      const first = window.prompt(
        `This action says "${R.prettifyMosqueName(view.selected.name)}" has closed forever.\n\nType CLOSED to continue.`
      );
      if (first === null) return;
      if (first.trim() !== 'CLOSED') {
        return toast('Permanent closure cancelled. You must type CLOSED exactly.');
      }
      const second = window.prompt(
        'The masjid will be shown as permanently closed. Are you sure? This is a major step.\n\nType sure to confirm.'
      );
      if (second === null) return;
      if (second.trim() !== 'sure') {
        return toast('Permanent closure cancelled. You must type sure exactly.');
      }
    } else if (!window.confirm('This will show the masjid as open again. Continue?')) {
      return;
    }

    const btn = isClosing ? drawerEls.closeBtn : drawerEls.reactivateBtn;
    // Merge with this masjid, not whatever view.selected is once the request lands.
    const target = { ...view.selected };
    try {
      if (btn) btn.disabled = true;
      const statusResult = await api.setMosqueStatus(target.id, status);
      let updated = statusResult;
      try {
        updated = {
          ...(await api.getMosque(target.id)),
          replacementKeeperName: statusResult.replacementKeeperName,
        };
      } catch {
        // The status change already succeeded; keep the partial response
        // rather than leaving the drawer stale.
      }
      replaceMosqueEverywhere({ ...target, ...updated });
      const replacement = statusResult.replacementKeeperName ? ` ${R.prettifyPersonName(statusResult.replacementKeeperName)} is now the default time keeper.` : '';
      toast(isClosing ? `Masjid marked permanently closed.${replacement} People can still vote/select time keepers.` : 'Masjid reactivated.');
    } catch (err) {
      toast(`Status update failed: ${errText(err)}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Detail payloads carry no distance; keep the one the list already knows.
  function withKnownDistance(m) {
    if (!m || m.distanceKm != null) return m;
    const known = [view.selected, ...view.nearby, ...(view.searchResults || []), ...view.favorites]
      .find(x => x?.id === m.id && x.distanceKm != null);
    return known ? { ...m, distanceKm: known.distanceKm } : m;
  }

  function replaceMosqueEverywhere(fresh) {
    const { fromCache, ...m } = fresh || {};
    const mergeInto = (x) => ({ ...x, ...m, distanceKm: m.distanceKm ?? x.distanceKm });
    const merge = (x) => x.id === m.id ? mergeInto(x) : x;
    view.nearby = view.nearby.map(merge);
    view.favorites = view.favorites.map(merge);
    if (view.searchResults) view.searchResults = view.searchResults.map(merge);
    if (view.selected?.id === m.id) view.selected = mergeInto(view.selected);
    if (view.defaultMosqueObj?.id === m.id) {
      view.defaultMosqueObj = mergeInto(view.defaultMosqueObj);
      renderHero();
    }
    if (!fromCache) {
      try { storage.saveMosqueCache?.(view.selected?.id === m.id ? view.selected : m); } catch {}
    }
    if (view.selected?.id === m.id) paintDrawer(view.selected);
    renderActivePanel();
    populateMapList();
    refreshMosqueMarker(m);
  }

  function refreshMosqueMarker(m) {
    if (!view.map || !Array.isArray(view.mosqueMarkers)) return;
    const keep = [];
    for (const marker of view.mosqueMarkers) {
      if (marker._jamatMosqueId === m.id) {
        try { view.map.removeLayer(marker); } catch {}
      } else {
        keep.push(marker);
      }
    }
    view.mosqueMarkers = keep;
    if (latLngFromMosque(m)) addMosqueMarker(m);
  }

  async function openDetailInternal(id) {
    // Paint the cached version immediately so the drawer never blanks
    // out on slow networks or transient API failures. The fresh fetch
    // below will repaint over it once it lands.
    const cached = storage.getMosqueCache?.(id);
    if (cached) {
      paintDrawer(cached);
      drawerEls.submitForm.hidden = true;
      drawerEls.editForm.hidden = true;
      drawer.setAttribute('aria-hidden', 'false');
    }
    try {
      const m = await api.getMosque(id);
      replaceMosqueEverywhere(m);
      paintDrawer(m);
      if (m.fromCache) {
        toast(window.i18n?.t('next.refreshOffline') ?? "Offline — couldn't reach the server.");
      }
      drawerEls.submitForm.hidden = true;
      drawerEls.editForm.hidden = true;
      drawerEls.contributors.innerHTML = '<li class="muted">Loading…</li>';
      drawer.setAttribute('aria-hidden', 'false');
      loadContributors(id);
    } catch (err) {
      if (cached) {
        // Keep the cached drawer up; just let the user know we're offline.
        toast(`Showing saved data — couldn't refresh: ${errText(err)}`);
        loadContributors(id);
      } else {
        toast(`Couldn't load masjid: ${errText(err)}`);
      }
    }
  }
  function closeDrawer() {
    if (location.hash.startsWith('#mosque/')) {
      // Only step back over an entry we pushed; a direct #mosque/ link has none.
      if (String(history.state?.overlay || '').startsWith('mosque/')) { history.back(); return; }
      history.replaceState({ overlay: '' }, '', location.pathname + location.search);
      closeDrawerInternal();
      // The link also opened the map underneath; reconcile it with the bare URL.
      applyHashState();
      return;
    }
    closeDrawerInternal();
  }
  function closeDrawerInternal() {
    closeKeeperScreen();
    drawer.setAttribute('aria-hidden', 'true');
    view.selected = null;
  }

  async function loadContributors(mosqueId) {
    try {
      const submissions = await api.listSubmissionsForMosque(mosqueId);
      drawerEls.contributors.innerHTML = '';
      if (!submissions.length) {
        drawerEls.contributors.appendChild(R.el('li', { class: 'muted' }, 'No submissions yet.'));
        return;
      }
      submissions.forEach(s => {
        const when = new Date(s.createdAt || s.created_at);
        drawerEls.contributors.appendChild(R.el('li', {}, [
          R.el('span', { class: 'who' }, R.prettifyPersonName(s.submittedBy?.fullName) || 'Anonymous'),
          R.el('span', { class: 'when' }, isNaN(+when) ? '' : when.toLocaleDateString()),
          s.notes ? R.el('span', { class: 'note' }, `“${s.notes}”`) : null,
        ]));
      });
    } catch {
      drawerEls.contributors.innerHTML = '<li class="muted">Couldn\'t load submissions.</li>';
    }
  }

  let favoriteInFlight = false;
  async function toggleFavoriteFromDrawer() {
    if (favoriteInFlight || !view.selected) return;
    // Favorites currently live server-side only — gate them. (Future:
    // refactor to local-first like default mosque + reminders.)
    if (!requireSignIn('signin.why.favorite', () => toggleFavoriteFromDrawer())) return;
    const target = view.selected;
    favoriteInFlight = true;
    try {
      const res = await api.toggleFavorite(target.id);
      const saved = !!res.favorite;
      target.isFavorite = saved;
      if (view.selected?.id === target.id) {
        view.selected.isFavorite = saved;
        drawerEls.favoriteBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
        drawerEls.favoriteBtn.querySelector('span').textContent = saved ? 'Saved' : 'Save to favorites';
      }
      await loadFavorites();
      renderActivePanel();
      toast(saved ? `Saved ${target.name}` : 'Removed from favorites');
    } catch (err) {
      toast(`Favorite failed: ${errText(err)}`);
    } finally {
      favoriteInFlight = false;
    }
  }

  // Adapt the backend's timings shape to the frontend's expected shape.
  // Backend uses `dhuhr`, frontend expects `zuhr` mirror; jummah may be array.
  // In-flight guard: a double tap would otherwise send the same vote twice,
  // and the second request toggles the first one off.
  let voteInFlight = false;
  async function voteOnKeeper(mosqueId, keeper, voteType) {
    if (voteInFlight) return;
    if (!keeper.latestSubmissionId) return toast('No submission to vote on');
    voteInFlight = true;
    try {
      const res = await api.voteSubmission(keeper.latestSubmissionId, voteType);
      // Re-fetch the mosque so keeper ratings + ordering reflect the vote
      await openDetailInternal(mosqueId);
      toast(res.voted
        ? (voteType === 'upvote' ? `Upvoted ${R.prettifyPersonName(keeper.submitterName)}` : `Downvoted ${R.prettifyPersonName(keeper.submitterName)}`)
        : 'Vote removed');
    } catch (err) {
      // Server returns 400 if you try to vote on your own submission; surface that.
      toast(err.status === 400 && /own submission/i.test(err.message)
        ? "Can't vote on your own submission"
        : `Vote failed: ${errText(err)}`);
    } finally {
      voteInFlight = false;
    }
  }

  // In-flight guard so a double-tap on the Follow button doesn't issue
  // two concurrent PUTs (server is idempotent but we still want a single
  // FCM subscribe and a single toast).
  let followInFlight = false;
  async function followKeeper(mosqueId, keeperUserId) {
    if (followInFlight) return;
    if (!view.selected) return;
    if (!requireSignIn('signin.why.followKeeper', () => followKeeper(mosqueId, keeperUserId))) return;
    const wasFollowing = view.selected.preferredKeeperId === keeperUserId;
    const priorKeeperId = view.selected.preferredKeeperId;
    followInFlight = true;
    try {
      const next = wasFollowing ? null : keeperUserId;
      await api.setPreferredKeeper(mosqueId, next);

      // FCM topic management — fire BEFORE the UI re-fetch. If the re-
      // fetch fails (network blip), we still want the device subscribed
      // so the user gets the next push from this keeper. The first
      // subscribe also triggers the Android 13+ POST_NOTIFICATIONS
      // prompt; we only ask at that moment so the value is obvious
      // ("you wanted updates from this keeper") — never on cold launch.
      // No-op in the browser — takbeerPush is only installed by
      // native-bridge.js inside the Capacitor shell.
      // See docs/PUSH_NOTIFICATIONS.md for the topic naming contract.
      const push = window.takbeerPush;
      if (push) {
        // Switching keepers: unsubscribe from the old one's topic at
        // this masjid, otherwise we'd keep receiving updates from the
        // keeper we just stopped following.
        if (priorKeeperId && priorKeeperId !== next) {
          push.unsubscribe(`keeper-${priorKeeperId}-mosque-${mosqueId}`).catch(() => {});
        }
        if (next) {
          push.subscribe(`keeper-${next}-mosque-${mosqueId}`).catch(() => {});
        }
      }

      // Re-fetch so effective timings + keeper highlights are correct.
      // Don't let a re-fetch failure void the toast — the server save
      // already succeeded, that's the user's source of truth.
      try {
        await openDetailInternal(mosqueId);
        if (view.defaultMosqueObj?.id === mosqueId) {
          view.defaultMosqueObj = await api.getMosque(mosqueId);
          renderHero();
        }
      } catch { /* UI catches up on next interaction */ }

      toast(wasFollowing
        ? "Stopped using this time keeper's timings"
        : "Your app now uses this time keeper's timings");
    } catch (err) {
      toast(`Couldn't update: ${errText(err)}`);
    } finally {
      followInFlight = false;
    }
  }

  let withdrawInFlight = false;
  async function withdrawKeeper(mosqueId, keeper) {
    if (withdrawInFlight) return;
    if (!view.selected) return;
    if (!requireSignIn('signin.why.withdrawKeeper', () => withdrawKeeper(mosqueId, keeper))) return;
    const name = R.prettifyPersonName(keeper?.submitterName) || 'this time keeper';
    const message = window.i18n?.t('keeper.withdrawConfirm')
      ?? 'This will remove your timings from this masjid and people will no longer be able to follow you here. Continue?';
    if (!window.confirm(message)) return;
    withdrawInFlight = true;
    try {
      const priorKeeperId = keeper?.submitterId || view.me?.id;
      const result = await api.withdrawAsKeeper(mosqueId);
      window.takbeerPush?.unsubscribe?.(`keeper-${priorKeeperId}-mosque-${mosqueId}`).catch(() => {});
      await openDetailInternal(mosqueId);
      if (view.defaultMosqueObj?.id === mosqueId) {
        view.defaultMosqueObj = await api.getMosque(mosqueId);
        renderHero();
      }
      toast(result?.replacementKeeperName
        ? `You are no longer a time keeper here. The masjid now uses ${R.prettifyPersonName(result.replacementKeeperName)}.`
        : 'You are no longer a time keeper for this masjid.');
    } catch (err) {
      toast(`Could not withdraw ${name}: ${errText(err)}`);
    } finally {
      withdrawInFlight = false;
    }
  }

  async function setDefaultFromDrawer() {
    if (!view.selected) return;
    const id = view.selected.id;
    // Always save locally first — this is the source of truth for
    // signed-out users on this device, and a useful cache for signed-in
    // users while the server round-trip completes.
    setLocalDefaultMosqueId(id);
    if (getEmail()) {
      view.me = { ...(view.me || {}), defaultMosqueId: id };
    }
    drawerEls.setDefaultBtn.setAttribute('aria-pressed', 'true');
    const defaultLabel = drawerEls.setDefaultBtn.querySelector('span:last-child') || drawerEls.setDefaultBtn;
    defaultLabel.textContent = window.i18n?.t('drawer.defaultActive') ?? '✓ Your default masjid';
    if (drawerEls.status) drawerEls.status.textContent = window.i18n?.t('drawer.statusDefault') ?? 'Your default';
    view.defaultMosqueObj = view.selected;
    const mosqueName = view.selected.name;
    renderHero();
    renderActivePanel();
    // Same as setDefaultFromCard: the journey is complete, land the user
    // on the home hero showing their new default. (goHome() clears
    // view.selected, so the name is captured above for the toasts.)
    goHome();

    // Best-effort server sync — only meaningful when signed-in. Failure
    // is fine: the localStorage value remains the working default.
    if (getEmail()) {
      try {
        const updated = await api.updateMyProfile({ defaultMosqueId: id });
        view.me = { ...(view.me || {}), ...updated, defaultMosqueId: id };
        toast(`${mosqueName} is now your default`);
      } catch (err) {
        toast(`${mosqueName} set locally — server sync failed: ${errText(err)}`);
      }
    } else {
      toast(`${mosqueName} is now your default on this device`);
    }
  }

  function selectedHasSubmitTimings() {
    return mosqueHasSubmitTimings(view.selected);
  }

  function mosqueHasSubmitTimings(m) {
    return !!(m && (m.effectiveTimings || m.defaultJamaatTimings || R.timingsFromMosque(m)));
  }

  function refreshSubmitCopy(m = view.selected) {
    const hasTimings = mosqueHasSubmitTimings(m);
    const title = drawerEls.submitForm?.querySelector('.section-title');
    const note = drawerEls.submitForm?.querySelector('.muted');
    if (drawerEls.submitToggleBtn) {
      drawerEls.submitToggleBtn.textContent = window.i18n?.t(hasTimings ? 'drawer.submitUpdate' : 'drawer.submitTimes')
        ?? (hasTimings ? 'Submit a timing update' : 'Submit Jummah or jamat times');
    }
    if (title) {
      title.dataset.i18n = hasTimings ? 'submit.titleUpdate' : 'submit.titleNew';
      title.textContent = window.i18n?.t(title.dataset.i18n)
        ?? (hasTimings ? 'Submit a timing update' : 'Submit Jummah or jamat times');
    }
    if (note) {
      note.dataset.i18n = hasTimings ? 'submit.noteUpdate' : 'submit.noteNew';
      note.textContent = window.i18n?.t(note.dataset.i18n)
        ?? (hasTimings
          ? 'Maghrib follows local sunset - pick the takbeer offset. Other times in 24-hour HH:mm'
          : 'Start with Jummah. Leave unknown daily times blank - travellers are often looking for Jummah times nearby.');
    }
  }

  async function ensureSelectedSubmitTimings() {
    if (!view.selected || selectedHasSubmitTimings()) return;
    try {
      const fresh = await api.getMosque(view.selected.id);
      replaceMosqueEverywhere(fresh);
      paintDrawer(fresh);
    } catch (err) {
      toast(`Couldn't refresh current times: ${errText(err)}`);
    }
  }

  async function openSubmitForm({ scroll = false, focusPrayer = null, requestLocation = true } = {}) {
    if (!view.selected) return;
    drawerEls.editForm.hidden = true;
    drawerEls.submitForm.hidden = false;
    await ensureSelectedSubmitTimings();
    drawerEls.submitForm.hidden = false;
    prefillSubmitForm();
    // A fresh open never carries a previous photo's summary/highlights;
    // applyTimetableScan re-renders them after this when a scan is live.
    clearScanSummary();
    // GPS for every submission path (typed or photo). Do not await — the
    // form must not wait on a fix. Photo scan passes requestLocation:false
    // because shutter already started the same getCurrentPosition call.
    if (requestLocation) attachCaptureToScanState('manual');
    if (scroll) drawerEls.submitForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      const target = focusPrayer
        ? drawerEls.submitForm.querySelector(`[name="${focusPrayer}"]`)
        : drawerEls.submitForm.querySelector('input');
      target?.focus();
      if (focusPrayer && target?.matches?.('input[type="time"]')) {
        const defaultValue = R.defaultSubmittedPrayerTime?.(focusPrayer);
        if (!target.value && defaultValue) target.value = defaultValue;
      }
    }, scroll ? 280 : 0);
  }

  async function toggleSubmitForm() {
    if (!view.selected) return;
    if (!drawerEls.submitForm.hidden) {
      drawerEls.submitForm.hidden = true;
      clearScanSummary();
      return;
    }
    await openSubmitForm();
  }

  // Pre-populate the submit form with the mosque's current times so the
  // user only edits the prayer that changed instead of re-typing all six.
  // Sources, in priority order:
  //   1. effectiveTimings — the active keeper's most recent submission.
  //      For a self-keeper updating their own time, this IS their last
  //      submission, but it only carries the prayers they last touched.
  //      A keeper who only ever updates Isha has fajr/dhuhr/asr empty
  //      here, which is why we fall through to (2).
  //   2. defaultJamaatTimings — the master/active PrayerSchedule for the
  //      mosque. Carries the full set of prayers.
  //   3. blank — only when neither source has the prayer.
  // Backend uses `dhuhr`; some legacy master records use `zuhr`. Handle
  // both on each side.
  function currentSubmitTimes(mosque) {
    const m = mosque || view.selected;
    if (!m) return {};
    const eff = m.effectiveTimings || {};
    const def = m.defaultJamaatTimings || {};
    const rendered = R.timingsFromMosque(m) || {};
    const toTimeInputValue = (v) => {
      const raw = Array.isArray(v) ? v[0] : v;
      if (typeof raw !== 'string') return '';
      const match = raw.match(/^(\d{1,2}):(\d{2})$/);
      if (!match) return '';
      const h = parseInt(match[1], 10);
      const min = parseInt(match[2], 10);
      if (h < 0 || h > 23 || min < 0 || min > 59) return '';
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    };
    const pick = (k) => {
      const alt = k === 'dhuhr' ? 'zuhr' : (k === 'zuhr' ? 'dhuhr' : null);
      const pickDirect = (source) => {
        if (!source) return undefined;
        if (k.startsWith('jummah_')) {
          const index = Number(k.slice('jummah_'.length)) - 1;
          return Array.isArray(source.jummah) ? source.jummah[index] : source[k];
        }
        if (k === 'jummah') {
          return Array.isArray(source.jummah) ? source.jummah[0] : source.jummah;
        }
        return source[k] ?? (alt ? source[alt] : undefined);
      };
      const v = pickDirect(eff) ?? pickDirect(def) ?? pickDirect(rendered);
      return toTimeInputValue(v);
    };
    const out = {};
    ['jummah', 'jummah_2', 'jummah_3', 'fajr', 'dhuhr', 'asr', 'isha'].forEach((name) => { out[name] = pick(name); });
    return out;
  }

  function prefillSubmitForm() {
    if (!view.selected) return;
    const times = currentSubmitTimes(view.selected);
    ['jummah', 'jummah_2', 'jummah_3', 'fajr', 'dhuhr', 'asr', 'isha'].forEach(name => {
      const input = drawerEls.submitForm.querySelector(`[name="${name}"]`);
      if (input) input.value = times[name] || '';
    });
    // Maghrib is sunset + offset — prefill the offset selector, not a HH:MM.
    const offsetSel = drawerEls.submitForm.querySelector('[name="maghribOffset"]');
    if (offsetSel) {
      const m = view.selected;
      const offRaw = (m.effectiveTimings || {}).maghribOffset ?? (m.defaultJamaatTimings || {}).maghribOffset;
      const off = Number.isFinite(+offRaw) ? String(+offRaw) : '3';
      offsetSel.value = offsetSel.querySelector(`option[value="${off}"]`) ? off : '3';
    }
  }

  function applyFreshMosque(fresh) {
    if (!fresh?.id) return;
    if (view.selected?.id === fresh.id) {
      view.selected = fresh;
      paintDrawer(fresh);
    }
    const replaceIn = (arr) => {
      if (!Array.isArray(arr)) return;
      const i = arr.findIndex(x => x.id === fresh.id);
      if (i >= 0) arr[i] = { ...arr[i], ...fresh };
    };
    replaceIn(view.nearby);
    replaceIn(view.favorites);
    if (view.defaultMosqueObj?.id === fresh.id) {
      view.defaultMosqueObj = fresh;
      renderHero();
    }
    renderActivePanel();
  }

  let submitTimingsInFlight = false;
  // Long enough for a cold GPS start outdoors; requestCaptureLocation's own
  // timeout is 8 s, so this never waits on a request that has given up.
  const SUBMIT_LOCATION_WAIT_MS = 8000;

  async function submitTimings() {
    if (!view.selected) return;
    if (submitTimingsInFlight) return;
    if (!requireSignIn('signin.why.submitTimes', () => submitTimings())) return;
    // Captured now: the location wait below can take seconds, and opening
    // another masjid meanwhile must not send these times to it.
    const mosqueId = view.selected.id;
    const form = drawerEls.submitForm;
    const get = (n) => {
      const value = form.querySelector(`[name="${n}"]`)?.value || undefined;
      return value && R.normalizeSubmittedPrayerTime ? R.normalizeSubmittedPrayerTime(n, value) : value;
    };
    const offRaw = get('maghribOffset');
    const timings = {
      fajr: get('fajr'), dhuhr: get('dhuhr'), zuhr: get('dhuhr'),
      asr: get('asr'), isha: get('isha'),
      jummah: get('jummah'), jummah_2: get('jummah_2'), jummah_3: get('jummah_3'),
      maghribOffset: offRaw != null ? parseInt(offRaw, 10) : undefined,
    };
    if (!Object.values(timings).some(v => v !== undefined && v !== '')) {
      return toast(window.i18n?.t('toast.atLeastOne') ?? 'Enter at least one timing');
    }
    submitTimingsInFlight = true;
    const submitBtn = drawerEls.submitConfirm;
    const submitLabel = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (scanState) {
        // The server applies an update straight away only when it arrives
        // with a GPS fix at the masjid, so a fix that is still coming in is
        // worth a short wait. Say so on the button rather than look frozen.
        if (!scanState.captureLocation && scanState.locationPromise && submitBtn) {
          submitBtn.textContent = tScan('submit.locating', null, 'Checking your location…');
        }
        scanState.captureLocation = await waitForCaptureLocation(scanState, SUBMIT_LOCATION_WAIT_MS);
        scanState.locationPromise = null;
        if (submitBtn) submitBtn.textContent = tScan('submit.sending', null, 'Sending…');
      }
      const extras = R.buildScanSubmissionExtras(scanState);
      const notes = get('notes');
      const res = await api.submitTimings({ mosqueId, timings, notes, ...extras });
      toast(submitOutcomeMessage(res), 7000);
      // Leave the form alone if the user has moved on to another masjid.
      if (view.selected?.id === mosqueId) {
        form.hidden = true;
        form.querySelectorAll('input, textarea').forEach(i => { i.value = ''; });
        clearScanSummary();
      }

      // Re-fetch so the new effective timings (when the submitter is the
      // active keeper, the new schedule applies immediately) flow into
      // the drawer, the hero card's Jummah-first times list, and the
      // directory cards. Without this the user only sees their update
      // after they tap Manage, which round-trips on its own.
      const submittedId = mosqueId;
      try {
        const fresh = await api.getMosque(submittedId);
        applyFreshMosque(fresh);
      } catch (err) {
        console.warn('[submitTimings] refresh failed', err);
        toast('Submission saved — pull to refresh if times look stale.');
      }

      loadContributors(submittedId);
    } catch (err) {
      toast(`Submission failed: ${errText(err)}`);
    } finally {
      submitTimingsInFlight = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = submitLabel;
      }
    }
  }

  // Tell the contributor what actually happened to their update. The old
  // single "Submission received" line read the same whether the times
  // changed or were parked for review, which looked like a failed update.
  function submitOutcomeMessage(res) {
    const received = window.i18n?.t('toast.submissionReceived') ?? 'Submission received — thank you';
    if (res?.applied === true) {
      return tScan('scan.applied', null, "Applied to the masjid's times — you were at the masjid. The time keeper has been told.");
    }
    // Not auto-applied on location, but the schedule still changed: the
    // submitter is the time keeper, or theirs was the deciding voice.
    if (Array.isArray(res?.scheduleChanges) && res.scheduleChanges.length) {
      return tScan('submit.updatedNow', null, 'Times updated — everyone now sees your change.');
    }
    const reason = res?.applyReason;
    if (reason === 'too-far') {
      const metres = Number.isFinite(+res.distanceM) ? Math.round(+res.distanceM) : '';
      return `${received} ${tScan('scan.tooFar', { m: metres }, `You were ${metres} m from the masjid, so this goes to the time keeper for review.`)}`;
    }
    if (reason === 'poor-fix') {
      return `${received} ${tScan('submit.poorFix', null, 'Your location was too rough to confirm you are at the masjid, so this goes for review. Turn on precise location and submit there to apply it at once.')}`;
    }
    if (reason === 'no-fix') {
      return `${received} ${tScan('submit.noFix', null, 'We could not get your location, so this goes for review. Allow location and submit at the masjid to apply it at once.')}`;
    }
    return received;
  }

  // ─── Timetable photo scan ("Take a pic") ───
  // Flow: hero button → in-app viewfinder (LED-first burst + optional
  // one-stop-brighter alternate) → on-device 7-segment reader →
  // normalise with sun windows → open the submit form pre-filled.
  // "Enter the time yourself" skips the camera and opens the form.
  // Nothing is submitted without the user tapping Submit.

  const SCAN_MAX_EDGE = 2400;
  const SCAN_CROP_EDGE = 1600;
  const SCAN_RETRY_EDGE = 1920;
  const SCAN_FORM_PRAYERS = ['fajr', 'dhuhr', 'asr', 'isha', 'jummah'];
  const tScan = (key, params, fallback) => window.i18n?.t(key, params) ?? fallback ?? key;

  // Live scan/submit extras for the next Submit. `pendingCapture` holds the
  // in-flight GPS fix (started at shutter/file-pick or when the form opens,
  // never blocks the camera or the form). `scanState` is committed in
  // applyTimetableScan / openSubmitForm and cleared by clearScanSummary so a
  // later typed edit is not labelled as a photo reading.
  let scanState = null;
  let pendingCapture = { captureLocation: null, locationPromise: null, inFlight: false };
  let locationDeniedThisSession = false;

  function requestCaptureLocation() {
    return new Promise((resolve) => {
      if (locationDeniedThisSession) {
        resolve(null);
        return;
      }
      if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
            at: new Date().toISOString(),
          });
        },
        (err) => {
          if (err && (err.code === 1 || err.code === err.PERMISSION_DENIED)) {
            locationDeniedThisSession = true;
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
      );
    });
  }

  function beginCaptureLocation() {
    if (locationDeniedThisSession) {
      pendingCapture = { captureLocation: null, locationPromise: null, inFlight: false };
      return pendingCapture;
    }
    if (pendingCapture.inFlight && pendingCapture.locationPromise) {
      return pendingCapture;
    }
    const pending = { captureLocation: null, locationPromise: null, inFlight: true };
    pending.locationPromise = requestCaptureLocation().then((loc) => {
      pending.captureLocation = loc;
      pending.inFlight = false;
      if (scanState && scanState.locationPromise === pending.locationPromise) {
        scanState.captureLocation = loc;
      }
      return loc;
    });
    pendingCapture = pending;
    return pending;
  }

  function beginPhotoCaptureLocation() {
    return beginCaptureLocation();
  }

  function attachCaptureToScanState(source) {
    const pending = beginCaptureLocation();
    scanState = {
      ...(scanState || {}),
      source: source || (scanState && scanState.source) || 'manual',
      captureLocation: (scanState && scanState.captureLocation) || pending.captureLocation || null,
      locationPromise: pending.locationPromise || (scanState && scanState.locationPromise) || null,
    };
  }

  // If the fix is still in flight when the user taps Submit, wait up to
  // maxMs then send whatever is already on the state (possibly nothing).
  function waitForCaptureLocation(state, maxMs) {
    if (!state) return Promise.resolve(null);
    if (state.captureLocation) return Promise.resolve(state.captureLocation);
    if (!state.locationPromise) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const done = (loc) => {
        if (settled) return;
        settled = true;
        resolve(loc || null);
      };
      const timer = setTimeout(() => done(state.captureLocation || null), maxMs);
      Promise.resolve(state.locationPromise).then(
        (loc) => {
          clearTimeout(timer);
          if (loc) state.captureLocation = loc;
          done(loc || state.captureLocation || null);
        },
        () => {
          clearTimeout(timer);
          done(state.captureLocation || null);
        }
      );
    });
  }

  function setScanButtonsDisabled(disabled) {
    [heroEls.scan, heroEls.enter].forEach((b) => { if (b) b.disabled = disabled; });
  }

  // Entry point for "Take a pic". Prefers the in-app viewfinder
  // (js/timetable-capture.js: LED-first exposure + 10-frame MAX burst so
  // mains flicker cannot leave half-lit digits) and falls back to the
  // hidden file input — the stock camera app — when the camera API is
  // unavailable or the user denies permission.
  // In-flight guard: a second tap gets the same capture promise from
  // timetable-capture.js, so without it one shot would be read and applied twice.
  let timetableScanInFlight = false;
  async function startTimetableScan() {
    if (timetableScanInFlight) return;
    timetableScanInFlight = true;
    try {
      await scanTimetableOnce();
    } finally {
      timetableScanInFlight = false;
    }
  }

  async function scanTimetableOnce() {
    const m = view.defaultMosqueObj;
    if (!m) return;
    if (!requireSignIn('signin.why.scan', () => startTimetableScan())) return;
    // GPS at tap time — do not await; the camera must not wait on it.
    beginPhotoCaptureLocation();
    const capture = window.JAMAT_TIMETABLE_CAPTURE;
    if (capture?.isSupported?.()) {
      try {
        const shot = await capture.open();
        if (!shot) {
          // Keep an in-flight GPS so a follow-up typed submit does not
          // prompt for location a second time this session.
          if (!pendingCapture.inFlight) {
            pendingCapture = { captureLocation: null, locationPromise: null, inFlight: false };
          }
          return; // user cancelled the viewfinder
        }
        await runViewfinderScan(shot);
        return;
      } catch (err) {
        if (err?.code === 'denied') {
          toast(tScan('scan.cameraDenied', null, 'Camera permission is needed to photograph the board. You can still pick a photo from your gallery.'), 6000);
        } else if (err?.code !== 'unavailable') {
          if (!pendingCapture.inFlight) {
            pendingCapture = { captureLocation: null, locationPromise: null, inFlight: false };
          }
          toast(tScan('scan.failed', null, 'Could not read the timetable. Try a closer, straighter photo.'), 5000);
          return;
        }
        // denied / unavailable → fall through to the file input
      }
    }
    openTimetableFileInput();
  }

  // Keyboard path: open this masjid's submit form with no photo and no
  // scan summary. Sign-in gate uses scan.signInEnter so the toast says
  // "enter the times" rather than "scan the timetable".
  async function startManualTimetableEntry() {
    const m = view.defaultMosqueObj;
    if (!m) return;
    if (!requireSignIn('signin.why.enterTimes', () => startManualTimetableEntry())) return;
    await openDetail(m.id);
    await openSubmitForm({ scroll: true });
  }

  function openTimetableFileInput() {
    const input = heroEls.scanFile;
    if (!input) return;
    input.value = '';
    input.click();
  }

  // Decode the photo (honouring EXIF orientation where the browser can)
  // so the long edge is at most SCAN_MAX_EDGE, and return ImageData.
  async function downscaleImageForScan(file) {
    const source = await loadImageForScan(file);
    const srcW = source.naturalWidth || source.width;
    const srcH = source.naturalHeight || source.height;
    if (!srcW || !srcH) throw new Error('Could not read the photo');
    const scale = Math.min(1, SCAN_MAX_EDGE / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, w, h);
    if (typeof source.close === 'function') source.close();
    return ctx.getImageData(0, 0, w, h);
  }

  async function loadImageForScan(file) {
    if (typeof createImageBitmap === 'function') {
      try {
        const probe = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const long = Math.max(probe.width, probe.height);
        if (long <= SCAN_MAX_EDGE) return probe;
        const scale = SCAN_MAX_EDGE / long;
        const resized = await createImageBitmap(probe, {
          resizeWidth: Math.max(1, Math.round(probe.width * scale)),
          resizeHeight: Math.max(1, Math.round(probe.height * scale)),
        });
        if (typeof probe.close === 'function') probe.close();
        return resized;
      } catch { /* fall through to <img> */ }
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open the photo')); };
      img.src = url;
    });
  }

  // File-input path (stock camera app or gallery): decode, then share the
  // reading pipeline with the viewfinder path.
  async function handleTimetableScanFile() {
    const input = heroEls.scanFile;
    const file = input?.files?.[0];
    if (!file || !view.defaultMosqueObj) return;
    beginPhotoCaptureLocation();
    try {
      const imageData = await downscaleImageForScan(file);
      await runTimetableScan(imageData, { source: 'file', name: file.name, bytes: file.size });
    } catch (err) {
      toast(tScan('scan.failed', null, 'Could not read the timetable. Try a closer, straighter photo.'), 5000);
    } finally {
      if (input) input.value = '';
    }
  }

  // Photo reading in the Android app: Google Vision on the backend first,
  // the on-device 7-segment reader as the offline / 503 fallback, and the
  // original photo queued for the private training store. The website
  // reads on the device only and uploads nothing: js/timetable-upload.js
  // does not install JAMAT_TIMETABLE_UPLOAD outside the native shell.
  function nativeScanUploadsEnabled() {
    return !!(window.Capacitor?.isNativePlatform?.() && window.JAMAT_TIMETABLE_UPLOAD);
  }

  // Android app: say, under the scan buttons, that board photos are
  // uploaded. The website never uploads them, so it never shows this.
  function wireNativeScanNotice() {
    if (!nativeScanUploadsEnabled() || document.querySelector('.next-card__scan-privacy')) return;
    const fileInput = document.getElementById('scan-file');
    if (!fileInput?.parentNode) return;
    const note = document.createElement('p');
    note.className = 'next-card__scan-privacy';
    note.dataset.i18n = 'scan.photoUploadNotice';
    note.textContent = window.i18n?.t('scan.photoUploadNotice') ?? 'Photos are privately uploaded to improve time reading.';
    fileInput.parentNode.insertBefore(note, fileInput);
  }

  async function readLocalTimetable(imageData) {
    const reader = window.JAMAT_TIMETABLE_READER;
    if (!reader?.readTimetable) throw new Error('Timetable reader is not loaded');
    let reading = await reader.readTimetable(imageData, { cropLongEdge: SCAN_CROP_EDGE });
    const panelLong = Math.max(reading.panel?.w || 0, reading.panel?.h || 0);
    if ((reading.stats?.medianDigitHeight || 0) < 22 && panelLong > SCAN_CROP_EDGE) {
      reading = await reader.readTimetable(imageData, { cropLongEdge: SCAN_RETRY_EDGE });
    }
    // The engine line in the summary only means something where Vision is
    // the alternative (the Android app).
    if (nativeScanUploadsEnabled()) reading.stats = { ...(reading.stats || {}), engine: 'local' };
    return reading;
  }

  async function readTimetableImage(imageData, opts) {
    if (!nativeScanUploadsEnabled()) return readLocalTimetable(imageData);
    const preferVision = window.api?.preferRemoteTimetableScan
      ? window.api.preferRemoteTimetableScan()
      : (typeof navigator === 'undefined' || navigator.onLine !== false);
    if (preferVision && window.api?.scanTimetableImage && window.JAMAT_TIMETABLE_UPLOAD?.imageDataToBlob) {
      // A photo we cannot encode can still be read on the phone; never let
      // the Vision path's JPEG step abort the whole scan.
      const blob = await window.JAMAT_TIMETABLE_UPLOAD.imageDataToBlob(imageData, 0.9).catch(() => null);
      if (!blob) return readLocalTimetable(imageData);
      try {
        const res = await window.api.scanTimetableImage({
          mosqueId: opts.mosqueId,
          blob,
          clientLocalTime: opts.clientLocalTime,
          captureLocation: opts.captureLocation,
          clientCaptureId: opts.clientCaptureId,
          source: opts.source,
          variant: opts.variant,
        });
        if (res?.capture && opts.clientCaptureId) {
          await window.JAMAT_TIMETABLE_UPLOAD.markStored?.(opts.clientCaptureId);
        }
        const reading = res?.data || res;
        if (reading?.stats) reading.stats.engine = reading.stats.engine || 'vision';
        return reading;
      } catch (err) {
        if (err?.status === 401) throw err;
        if (!window.api.isRemoteScanUnavailable?.(err)) throw err;
      }
    }
    return readLocalTimetable(imageData);
  }

  // Read + normalise only: ImageData → reader (see readTimetableImage) →
  // §5 result. The UI step lives in applyTimetableScan so a viewfinder
  // bracket can decode twice and present once.
  async function readAndNormalize(imageData, m, now, captureMeta) {
    const when = now || new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const clientLocalTime = `${pad2(when.getHours())}:${pad2(when.getMinutes())}:${pad2(when.getSeconds())}`;
    const reading = await readTimetableImage(imageData, {
      mosqueId: m.id,
      clientLocalTime,
      captureLocation: pendingCapture.captureLocation || null,
      clientCaptureId: captureMeta?.clientCaptureId || null,
      source: captureMeta?.source,
      variant: captureMeta?.variant,
    });
    return R.normalizeTimetableScan(reading, {
      windows: sunWindowsForMosque(m),
      clientLocalTime,
      today: when,
      current: currentSubmitTimes(m),
    });
  }

  function scanCaptureSide(result, shotStats) {
    return {
      ...(shotStats || {}),
      clockMatched: !!(result && result.stats && result.stats.clockMatched),
      quality: result ? result.quality : undefined,
    };
  }

  // Android app only (no-op on the website): queue the original photo for
  // the private training store, then record the reader outcome on it.
  function queueTrainingCapture(image, mosqueId, source, variant, captureStats) {
    const uploads = window.JAMAT_TIMETABLE_UPLOAD;
    if (!nativeScanUploadsEnabled() || !uploads?.enqueue || !image) return Promise.resolve(null);
    const capturedAt = new Date().toISOString();
    const locationAtCapture = pendingCapture.captureLocation || null;
    return uploads.enqueue(image, {
      mosqueId,
      source,
      variant,
      selected: false,
      status: 'pending',
      width: image.width,
      height: image.height,
      capturedAt,
      captureLocation: locationAtCapture,
      result: captureStats ? { capture: captureStats } : null,
    }).then((id) => {
      if (!locationAtCapture && pendingCapture.locationPromise) {
        pendingCapture.locationPromise.then((location) => {
          if (location) uploads.update(id, { captureLocation: location }).catch(() => {});
        }).catch(() => {});
      }
      return id;
    }).catch(() => null);
  }

  function finishTrainingCapture(idPromise, result, error, selected, status) {
    const uploads = window.JAMAT_TIMETABLE_UPLOAD;
    if (!nativeScanUploadsEnabled() || !uploads?.update) return;
    idPromise.then((id) => {
      if (!id) return;
      const patch = {
        selected: !!selected,
        status: status || (error ? 'error' : (R.scanHasAnyReading(result) ? 'read' : 'unread')),
        result: uploads.compactResult(result, error),
      };
      if (pendingCapture.captureLocation) patch.captureLocation = pendingCapture.captureLocation;
      uploads.update(id, patch).catch(() => {});
    }).catch(() => {});
  }

  // Viewfinder path: decode the dark composite first; only decode the
  // one-stop-brighter alternate when the dark result is weak
  // (!clockMatched or quality < 0.6). The two are never blended.
  async function runViewfinderScan(shot) {
    const m = view.defaultMosqueObj;
    if (!shot?.image || !m) return;
    setScanButtonsDisabled(true);
    toast(tScan('scan.reading', null, 'Reading the timetable…'), 15000);
    const darkUpload = queueTrainingCapture(shot.image, m.id, 'viewfinder', 'dark', shot.stats);
    const bracketUpload = shot.alternate?.image
      ? queueTrainingCapture(shot.alternate.image, m.id, 'viewfinder', 'bracket', shot.alternate.stats)
      : Promise.resolve(null);
    let dark = null;
    let bracket = null;
    let bracketAttempted = false;
    let capturesFinalized = false;
    try {
      const now = new Date();
      const darkId = await darkUpload;
      const bracketId = await bracketUpload;
      dark = await readAndNormalize(shot.image, m, now, {
        clientCaptureId: darkId,
        source: 'viewfinder',
        variant: 'dark',
      });
      let chosen = dark;
      if (shot.alternate?.image && R.shouldTryBracket(dark)) {
        bracketAttempted = true;
        bracket = await readAndNormalize(shot.alternate.image, m, now, {
          clientCaptureId: bracketId,
          source: 'viewfinder',
          variant: 'bracket',
        });
        chosen = R.chooseScanResult(dark, bracket);
      }
      const winner = chosen === bracket ? 'bracket' : 'dark';
      chosen.stats = {
        ...(chosen.stats || {}),
        capture: {
          chosen: winner,
          dark: scanCaptureSide(dark, shot.stats),
          bracket: bracket
            ? scanCaptureSide(bracket, shot.alternate && shot.alternate.stats)
            : (shot.alternate && shot.alternate.stats ? { ...shot.alternate.stats } : null),
        },
      };
      finishTrainingCapture(darkUpload, dark, null, winner === 'dark');
      finishTrainingCapture(
        bracketUpload,
        bracket,
        null,
        winner === 'bracket',
        bracketAttempted ? undefined : 'unprocessed',
      );
      capturesFinalized = true;
      await applyTimetableScan(m.id, chosen);
    } catch (err) {
      if (!capturesFinalized) {
        finishTrainingCapture(darkUpload, dark, dark ? null : err, !!dark);
        if (bracketAttempted) {
          finishTrainingCapture(bracketUpload, bracket, bracket ? null : err, !!bracket);
        } else {
          finishTrainingCapture(bracketUpload, null, null, false, 'unprocessed');
        }
      }
      if (err?.status === 401) requireSignIn('signin.why.scan', () => startTimetableScan());
      else toast(tScan('scan.failed', null, 'Could not read the timetable. Try a closer, straighter photo.'), 5000);
    } finally {
      setScanButtonsDisabled(false);
    }
  }

  // File-input path: one image, no bracketing. `captureStats` is carried
  // into the result for the summary/debug output only.
  async function runTimetableScan(imageData, captureStats) {
    const m = view.defaultMosqueObj;
    if (!imageData || !m) return;
    setScanButtonsDisabled(true);
    toast(tScan('scan.reading', null, 'Reading the timetable…'), 15000);
    const upload = queueTrainingCapture(imageData, m.id, 'file', 'file', captureStats);
    let result = null;
    try {
      const captureId = await upload;
      result = await readAndNormalize(imageData, m, new Date(), {
        clientCaptureId: captureId,
        source: 'file',
        variant: 'file',
      });
      if (captureStats) result.stats = { ...(result.stats || {}), capture: captureStats };
      finishTrainingCapture(upload, result, null, true);
      await applyTimetableScan(m.id, result);
    } catch (err) {
      if (!result) finishTrainingCapture(upload, null, err, false);
      if (err?.status === 401) requireSignIn('signin.why.scan', () => startTimetableScan());
      else toast(tScan('scan.failed', null, 'Could not read the timetable. Try a closer, straighter photo.'), 5000);
    } finally {
      setScanButtonsDisabled(false);
    }
  }

  // Put the reading in front of the user: open the masjid, open the submit
  // form (which pre-fills the current schedule), then overwrite the prayers
  // the board showed (ok/flag only) and mark them. Maghrib is summary-only.
  async function applyTimetableScan(mosqueId, result) {
    const nothing = !R.scanHasAnyReading(result);
    if (nothing) {
      toast(tScan('scan.nothingRead', null, 'No times could be read from the photo. Try again closer and straight-on.'), 6000);
    }

    await openDetail(mosqueId);
    const pending = pendingCapture;
    // Shutter/file-pick already started GPS — do not prompt again here.
    await openSubmitForm({ scroll: true, requestLocation: false });
    const form = drawerEls.submitForm;
    if (!form) return;
    form.dataset.scanSource = 'photo';
    scanState = {
      source: 'photo',
      captureLocation: pending.captureLocation || (scanState && scanState.captureLocation) || null,
      locationPromise: pending.locationPromise || (scanState && scanState.locationPromise) || null,
      stats: result.stats,
      quality: result.quality,
      confidence: result.confidence,
    };

    const current = {};
    SCAN_FORM_PRAYERS.forEach((k) => { current[k] = form.querySelector(`[name="${k}"]`)?.value || ''; });
    const timings = result?.timings || {};
    const rows = R.scanTimingsDiff(current, timings, result.unread || []);
    const assigned = result?.rows || [];

    SCAN_FORM_PRAYERS.forEach((key) => {
      const input = form.querySelector(`[name="${key}"]`);
      if (!input) return;
      const label = input.closest('label');
      label?.classList.remove('is-scanned', 'is-scanned--flag');
      const a = assigned.find((r) => r.prayer === key);
      if (a && (a.status === 'ok' || a.status === 'flag') && a.time24) {
        input.value = a.time24;
        label?.classList.add(a.status === 'flag' ? 'is-scanned--flag' : 'is-scanned');
      }
    });

    const notes = form.querySelector('[name="notes"]');
    if (notes && !notes.value.trim()) {
      const prefix = tScan('scan.notesPrefix', null, 'Read from a photo of the masjid timetable board');
      notes.value = result.boardClock?.display ? `${prefix} (board clock ${result.boardClock.display})` : prefix;
    }

    renderScanSummary(rows, result);
    if (!nothing) toast(tScan('scan.done', null, 'Photo read. Check the times below, then tap Submit.'), 5000);
  }

  function scanReasonText(row, prayerName) {
    const p = prayerName(row.prayer);
    switch (row.reason) {
      case 'outside-window':
        return tScan('scan.reason.outsideWindow', { prayer: p }, tScan('scan.outsideWindow', { prayer: p }, `not in the ${p} window`));
      case 'jummah-changed':
        return tScan('scan.reason.jummah', null, 'Jummah rarely changes — confirm');
      case 'alt-by-prior':
        return tScan('scan.reason.alt', null, 'two readings possible, showing the plausible one');
      case 'odd-minutes':
        return tScan('scan.reason.oddMinutes', null, 'unusual minute value');
      case 'big-change':
        return tScan('scan.reason.bigChange', { n: row.changeMinutes }, `differs from the current time by ${row.changeMinutes} min`);
      case 'low-digits':
        return tScan('scan.reason.lowDigits', null, 'digits unclear');
      default:
        return '';
    }
  }

  function renderScanSummary(diffRows, result) {
    const wrap = document.getElementById('submit-scan');
    const list = document.getElementById('submit-scan-changes');
    const clockEl = document.getElementById('submit-scan-clock');
    const noteEl = document.getElementById('submit-scan-note');
    const extrasEl = document.getElementById('submit-scan-extras');
    if (!wrap || !list) return;
    const fmt = (t) => (typeof R.fmt12 === 'function' ? R.fmt12(t) : t);
    const prayerName = (key) => tScan(`prayer.${key}`, null, key.charAt(0).toUpperCase() + key.slice(1));

    list.innerHTML = '';
    const assigned = result?.rows;
    if (assigned && assigned.length) {
      assigned.forEach((row) => {
        const li = document.createElement('li');
        li.className = `is-${row.status}`;
        const name = document.createElement('span');
        name.className = 'submit-scan__prayer';
        name.textContent = `${prayerName(row.prayer)}: `;
        li.appendChild(name);
        if (row.status === 'unread') {
          if (row.display) {
            const raw = document.createElement('span');
            raw.className = 'submit-scan__raw';
            raw.textContent = `“${row.display}”`;
            li.appendChild(raw);
            const reasonText = scanReasonText(row, prayerName);
            if (reasonText) {
              li.appendChild(document.createTextNode(` · ${reasonText}`));
            } else if (row.reason === 'missing' || row.reason === 'no-windows') {
              li.appendChild(document.createTextNode(` · ${tScan('scan.unread', null, 'not on board')}`));
            }
          } else {
            li.appendChild(document.createTextNode(tScan('scan.unread', null, 'not on board')));
          }
        } else {
          const to = document.createElement('strong');
          to.textContent = fmt(row.time24);
          li.appendChild(to);
          if (row.status === 'flag') {
            li.appendChild(document.createTextNode(` · ${tScan('scan.check', null, 'check')}`));
            const reasonText = scanReasonText(row, prayerName);
            if (reasonText) li.appendChild(document.createTextNode(` · ${reasonText}`));
          }
        }
        list.appendChild(li);
      });
    } else {
      (diffRows || []).forEach((row) => {
        const li = document.createElement('li');
        li.className = `is-${row.status}`;
        const name = document.createElement('span');
        name.className = 'submit-scan__prayer';
        name.textContent = `${prayerName(row.key)}: `;
        li.appendChild(name);
        if (row.status === 'unread') {
          li.appendChild(document.createTextNode(tScan('scan.unread', null, 'not on board')));
        } else {
          const to = document.createElement('strong');
          to.textContent = fmt(row.to);
          li.appendChild(to);
        }
        list.appendChild(li);
      });
    }

    if (clockEl) {
      const board = result?.boardClock;
      if (board?.time) {
        const drift = R.scanDriftDescriptor(board.driftMinutes);
        const phone = new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const phoneHm = `${pad2(phone.getHours())}:${pad2(phone.getMinutes())}`;
        clockEl.textContent = tScan('scan.boardClock', {
          board: fmt(board.time.slice(0, 5)),
          phone: fmt(phoneHm),
          drift: tScan(drift.key, drift.params),
        }, `Board clock ${board.time}`);
        clockEl.hidden = false;
      } else {
        clockEl.hidden = true;
      }
    }
    if (extrasEl) {
      if (result?.extras?.length) {
        extrasEl.textContent = tScan('scan.ignoredRows', { rows: result.extras.join(', ') }, `Ignored rows: ${result.extras.join(', ')}`);
        extrasEl.hidden = false;
      } else {
        extrasEl.textContent = '';
        extrasEl.hidden = true;
      }
    }
    if (noteEl) {
      const bits = [];
      // Set only in the Android app, where Vision can read the board.
      const engine = result?.stats?.engine;
      if (engine === 'vision') {
        bits.push(tScan('scan.engineVision', null, 'Read by Google Vision'));
      } else if (engine === 'local') {
        bits.push(tScan('scan.engineLocal', null, 'Read on this phone (offline)'));
      }
      if (result?.notes && result.confidence !== 'high') bits.push(result.notes);
      if (result?.stats?.calibration && result.stats.calibration.matched === false) {
        bits.push(tScan('scan.clockUnconfirmed', null, 'Board clock could not be confirmed — check every time'));
      }
      const today = new Date();
      if (today.getDay() === 5) {
        const dhuhr = assigned?.find((r) => r.prayer === 'dhuhr');
        const jummah = assigned?.find((r) => r.prayer === 'jummah');
        if (dhuhr && (dhuhr.status === 'ok' || dhuhr.status === 'flag') && jummah?.status === 'unread') {
          bits.push(tScan('scan.copyToJummah', null, 'Friday board? copy Dhuhr to Jummah'));
        }
      }
      noteEl.textContent = bits.join(' · ');
      noteEl.hidden = !bits.length;
    }
    wrap.hidden = false;
  }

  function clearScanSummary() {
    const wrap = document.getElementById('submit-scan');
    if (wrap) {
      wrap.hidden = true;
      const list = document.getElementById('submit-scan-changes');
      if (list) list.innerHTML = '';
    }
    const extrasEl = document.getElementById('submit-scan-extras');
    if (extrasEl) { extrasEl.textContent = ''; extrasEl.hidden = true; }
    drawerEls.submitForm?.querySelectorAll('label.is-scanned, label.is-scanned--flag').forEach((l) => {
      l.classList.remove('is-scanned', 'is-scanned--flag');
    });
    R.clearScanSourceMarker(drawerEls.submitForm);
    scanState = null;
  }


  // ─── Drawer: Jummah block ───
  // Sessions large at the top of the drawer, freshness under them, then the
  // two follow-on actions. Reuses the same handlers as the drawer's action
  // list (directions → openNavigation, reminder → hero bell panel) so there
  // is one behaviour, not two.
  function paintDrawerJummah(m, timings, updatedDays) {
    const wrap = document.getElementById('drawer-jummah');
    const missing = document.getElementById('drawer-jummah-missing');
    if (!wrap || !missing) return;
    const sessions = timings ? R.jummahTimesForTimings(timings) : [];
    const isClosed = m?.status === 'closed';
    if (isClosed || !m) { wrap.hidden = true; missing.hidden = true; return; }
    if (!sessions.length) {
      wrap.hidden = true;
      missing.hidden = false;
      const add = document.getElementById('drawer-jummah-add');
      if (add) add.onclick = () => openSubmitForm({ scroll: true, focusPrayer: 'jummah' });
      return;
    }
    missing.hidden = true;
    wrap.hidden = false;
    const list = document.getElementById('drawer-jummah-sessions');
    list.innerHTML = '';
    const next = R.computeNextJummah ? R.computeNextJummah(timings) : null;
    sessions.forEach((row, i) => {
      const item = document.createElement('div');
      item.className = 'drawer-jummah__session' + (next && next.key === row.key && sessions.length > 1 ? ' is-next' : '');
      const t = document.createElement('strong');
      t.className = 'drawer-jummah__time';
      t.textContent = R.fmt12(row.time);
      item.appendChild(t);
      if (sessions.length > 1) {
        const l = document.createElement('span');
        l.className = 'drawer-jummah__session-label';
        l.textContent = window.i18n?.t(`prayer.${row.key}`) ?? row.label;
        item.appendChild(l);
      }
      list.appendChild(item);
    });
    const fresh = document.getElementById('drawer-jummah-fresh');
    if (fresh) {
      if (updatedDays == null || updatedDays < 30) { fresh.hidden = true; }
      else {
        fresh.hidden = false;
        fresh.classList.toggle('is-stale', updatedDays >= 90);
        fresh.textContent = updatedDays >= 90
          ? (window.i18n?.t('card.staleDays', { n: updatedDays }) ?? `updated ${updatedDays} days ago · check before you go`)
          : (window.i18n?.t('card.updatedDays', { n: updatedDays }) ?? `updated ${updatedDays} days ago`);
      }
    }
    const dir = document.getElementById('drawer-jummah-directions');
    if (dir) {
      dir.hidden = !R.hasCoordinates(m);
      dir.onclick = () => openNavigation(m);
    }
    const remind = document.getElementById('drawer-jummah-remind');
    if (remind) {
      remind.onclick = () => {
        // Make this masjid the one reminders follow, then open the bell panel.
        if (effectiveDefaultMosqueId() !== m.id) drawerEls.setDefaultBtn?.click();
        closeDrawerInternal();
        setTimeout(() => document.getElementById('next-bell')?.click(), 250);
      };
    }
  }

  // ─── Toast ───
  let toastTimer;
  function toast(msg, durationMs = 3500) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    // A long sentence needs longer than a two-word one to be read.
    const readMs = Math.min(9000, 1500 + String(msg || '').length * 55);
    toastTimer = setTimeout(() => { t.hidden = true; }, Math.max(durationMs, readMs));
  }

  // The part after "Search failed: " and the like, in plain words. A
  // dropped connection used to read "Network error: Failed to fetch".
  // The server's own sentence is kept when it rejected the request for a
  // reason the user can act on.
  function errText(err) {
    const tr = (key, fallback) => window.i18n?.t(key) ?? fallback;
    const status = err?.status;
    const msg = String(err?.message || '');
    if (status === 0 || /network error|failed to fetch|load failed/i.test(msg)) {
      return tr('err.offline', 'check your connection and try again');
    }
    if (status === 401) return tr('err.signedOut', "you've been signed out, please sign in again");
    if (status === 429) return tr('err.tooMany', 'too many tries, please wait a minute');
    if (status >= 500) return tr('err.server', 'something went wrong on our side, please try again in a minute');
    return msg || tr('err.server', 'something went wrong on our side, please try again in a minute');
  }

  function escapeHtml(s = '') {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }

  // Test-only hook (no effect in the browser beyond attaching a namespaced
  // object): exposes the guest→account qaza migration helpers so the unit
  // suite can lock in the behavior. Mirrors components.js's window.JAMAT_RENDER.
  if (typeof window !== 'undefined') {
    window.__takbeerQazaTest = {
      mergeQazaRecords,
      migrateAnonymousQazaToOwner,
      qazaOwnerKey,
      setEmail,
    };
  }
})();
