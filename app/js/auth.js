// ========================================
// Takbeer Time — Auth Layer
// ========================================
// Two execution targets, one API:
//
//   1. Browser:  Firebase JS SDK (loaded from CDN via dynamic import)
//                drives signInWithPopup. Active only when
//                window.JAMAT_CONFIG.firebase is filled in.
//
//   2. Capacitor (native shell): @capacitor-firebase/authentication's
//                signInWithGoogle uses the native Google Sign-In SDK
//                via google-services.json. No web Firebase config
//                required; no popup; OAuth redirect issues that plague
//                the JS SDK inside a WebView don't apply.
//
// Both paths produce the same shape — `signInWithGoogle()` resolves to
// `{ user: { getIdToken() } }` so the caller (js/app.js → handleGoogleSignIn)
// doesn't need to branch.

const auth = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/';
  let firebaseAuth = null;
  let currentUser = null;
  let initPromise = null;
  // Filled by init(): everything the Google click needs, so the popup can
  // open in the same task as the tap. Browsers (Safari and Firefox first)
  // block a popup that opens after an awaited network import.
  let sdk = null;
  const listeners = new Set();

  function isNative() {
    return !!(
      typeof window !== 'undefined' &&
      window.Capacitor &&
      window.Capacitor.isNativePlatform &&
      window.Capacitor.isNativePlatform()
    );
  }

  function getNativePlugin() {
    return window.Capacitor?.Plugins?.FirebaseAuthentication || null;
  }

  function isNativeFirebaseEnabled() {
    return window.JAMAT_CONFIG?.nativeFirebaseEnabled !== false;
  }

  function isWebFirebaseConfigured() {
    const cfg = window.JAMAT_CONFIG?.firebase;
    return !!(cfg && cfg.apiKey && cfg.projectId);
  }

  // Configured = either native plugin available OR web Firebase config
  // present. The login modal uses this to decide whether to render the
  // Google button (it stays hidden when no Google flow can run).
  function isConfigured() {
    if (isNative()) return isNativeFirebaseEnabled() && !!getNativePlugin();
    return isWebFirebaseConfigured();
  }

  // Memoised: concurrent callers share one load. A failed load (offline,
  // CDN blocked) clears the memo so the next attempt can retry.
  function init() {
    // No-op on native — the plugin manages its own auth state.
    if (isNative() || !isWebFirebaseConfigured()) return Promise.resolve();
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const [appMod, authMod] = await Promise.all([
        import(SDK + 'firebase-app.js'),
        import(SDK + 'firebase-auth.js'),
      ]);
      const app = appMod.initializeApp(window.JAMAT_CONFIG.firebase);
      firebaseAuth = authMod.getAuth(app);
      sdk = authMod;
      authMod.onAuthStateChanged(firebaseAuth, (user) => {
        currentUser = user;
        listeners.forEach((fn) => fn(user));
      });
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
    return initPromise;
  }

  function isReady() {
    return isNative() ? !!getNativePlugin() : !!(sdk && firebaseAuth);
  }

  function googleProvider() {
    const provider = new sdk.GoogleAuthProvider();
    // Always show the account chooser. Without it Google silently reuses
    // the last account, so someone who signed out cannot switch accounts.
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }

  async function signInWithGoogle() {
    if (isNative()) {
      if (!isNativeFirebaseEnabled()) {
        throw new Error('Google sign-in is not configured for this Android build yet');
      }
      const plugin = getNativePlugin();
      if (!plugin) {
        throw new Error(
          'FirebaseAuthentication plugin missing — install @capacitor-firebase/authentication and run `npx cap sync`'
        );
      }
      // Native path. signInWithGoogle:
      //   - opens the OS Google account picker
      //   - on success, signs into Firebase Auth
      //   - returns { user, credential, ... } with the Firebase user info
      let result;
      try {
        result = await plugin.signInWithGoogle();
      } catch (err) {
        if (
          window.Capacitor?.getPlatform?.() !== 'android' ||
          !/no credentials available|nocredential/i.test(err?.message || err?.code || '')
        ) {
          throw err;
        }
        result = await plugin.signInWithGoogle({ useCredentialManager: false });
      }
      // Firebase ID token is fetched separately. The credential.idToken
      // returned from the plugin is the *Google* OAuth ID token; our
      // backend's firebase-admin.verifyIdToken expects the Firebase one.
      // Falling back to credential.idToken would send a token the backend
      // always rejects, so a missing Firebase token is reported as such.
      const tokenRes = await plugin.getIdToken({ forceRefresh: false });
      const idToken = tokenRes?.token || null;
      if (!idToken) {
        const err = new Error('Google sign-in did not return a session token');
        err.code = 'auth/no-id-token';
        throw err;
      }
      currentUser = result?.user || null;
      // Mirror the user object onto the same shape the web popup returns
      // so callers don't branch on platform.
      return {
        user: {
          uid: result?.user?.uid || null,
          email: result?.user?.email || null,
          displayName: result?.user?.displayName || null,
          getIdToken: async () => idToken,
        },
        credential: result?.credential || null,
      };
    }

    if (!isWebFirebaseConfigured()) throw new Error('Firebase is not configured');
    // Normal case: init() finished at page load, so nothing is awaited
    // before the popup opens. Only a cold or previously failed load waits.
    if (!isReady()) await init();
    return sdk.signInWithPopup(firebaseAuth, googleProvider());
  }

  async function signOut() {
    if (isNative()) {
      if (!isNativeFirebaseEnabled()) {
        currentUser = null;
        listeners.forEach((fn) => fn(null));
        return;
      }
      const plugin = getNativePlugin();
      if (plugin) {
        try { await plugin.signOut(); } catch { /* best-effort */ }
      }
      currentUser = null;
      listeners.forEach((fn) => fn(null));
      return;
    }
    // A sign-out racing the initial load must still clear the restored
    // Firebase session, so wait for the load instead of skipping it.
    if (!firebaseAuth && initPromise) await initPromise.catch(() => {});
    if (!firebaseAuth) return;
    await sdk.signOut(firebaseAuth);
  }

  async function getIdToken() {
    if (isNative()) {
      if (!isNativeFirebaseEnabled()) return null;
      const plugin = getNativePlugin();
      if (!plugin) return null;
      try {
        const { token } = await plugin.getIdToken();
        return token || null;
      } catch {
        return null;
      }
    }
    if (!firebaseAuth || !currentUser) return null;
    return currentUser.getIdToken();
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    init,
    signInWithGoogle,
    signOut,
    getIdToken,
    onChange,
    isConfigured,
    isReady,
    isNative,
    get user() { return currentUser; },
  };
})();

// Expose globally so non-module scripts (api.js, app.js) can access it.
window.auth = auth;

// Kick off initialization (no-op if Firebase isn't configured / on native).
// A failed load is retried on the next init()/sign-in call, so it must not
// surface as an unhandled rejection here.
auth.init().catch(() => {});
