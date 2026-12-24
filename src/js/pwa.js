/* Mobile shell: offline + updates (service worker), the Hebrew install prompt for Android and iPhone,
   and back-button behaviour. Runs after js/app.js and does not depend on its internals, so the app's
   own code can be replaced without touching this file.

   Three places this page runs:
     browser tab       -> offer to install, cache for offline
     installed PWA     -> standalone window, silent updates
     Capacitor (store) -> files are bundled in the app, so no service worker and no install prompt */
(() => {
  'use strict';
  const d = document, root = d.documentElement, $ = (id) => d.getElementById(id);
  const mq = (q) => { try { return matchMedia(q).matches; } catch (e) { return false; } };
  const cap = window.Capacitor;
  const isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  const isStandalone = isNative || mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)') || mq('(display-mode: minimal-ui)') || navigator.standalone === true;
  const ua = navigator.userAgent || '';
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  const inAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat|LinkedInApp/i.test(ua);
  const embedded = window.top !== window;                  // shown inside another page's frame
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  root.classList.toggle('standalone', isStandalone);
  root.classList.toggle('native', isNative);

  /* ---------- toast ---------- */
  let toastEl, toastTimer;
  const hideToast = () => { if (toastEl) toastEl.classList.remove('on'); };
  function toast(text, action, onAction, ms) {
    if (!toastEl) {
      toastEl = d.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      d.body.appendChild(toastEl);
    }
    toastEl.textContent = '';
    const s = d.createElement('span');
    s.textContent = text;
    toastEl.appendChild(s);
    if (action) {
      const b = d.createElement('button');
      b.textContent = action;
      b.onclick = () => { hideToast(); onAction(); };
      toastEl.appendChild(b);
    }
    requestAnimationFrame(() => toastEl.classList.add('on'));
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(hideToast, ms);
  }

  /* ---------- sheets and the back button ----------
     An open sheet (the app's own #sh, or the install instructions) gets a history entry, so the
     Android back button / back gesture closes the sheet instead of leaving the screen. */
  const sheets = [];
  let pushed = false;
  const anyOpen = () => sheets.some((s) => s.classList.contains('on'));
  const closeAll = () => sheets.forEach((s) => s.classList.remove('on'));
  const syncSheets = () => {
    const open = anyOpen();
    root.classList.toggle('sheet-open', open);
    if (embedded) return;
    if (open && !pushed) {
      try { history.pushState({ sheet: 1 }, ''); pushed = true; } catch (e) { /* ignore */ }
    } else if (!open && pushed) {
      pushed = false;
      if (history.state && history.state.sheet) history.back();
    }
  };
  const watcher = new MutationObserver(syncSheets);
  const watchSheet = (el) => { sheets.push(el); watcher.observe(el, { attributes: true, attributeFilter: ['class'] }); };
  if ($('sh')) watchSheet($('sh'));
  if (!embedded) {
    try { if (history.state && history.state.sheet) history.replaceState(null, ''); } catch (e) { /* ignore */ }
    addEventListener('popstate', () => { if (pushed) { pushed = false; closeAll(); } });
  }

  let sheetEl;
  const closeSheet = () => { if (sheetEl) sheetEl.classList.remove('on'); };
  function openSheet(html) {
    if (!sheetEl) {
      sheetEl = d.createElement('div');
      sheetEl.className = 'sh';
      sheetEl.id = 'psh';
      sheetEl.innerHTML = '<div class="sp" role="dialog" aria-modal="true"></div>';
      d.body.appendChild(sheetEl);
      sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
      addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
      watchSheet(sheetEl);
    }
    const sp = sheetEl.firstChild;
    sp.innerHTML = '<button class="x" aria-label="סגירה">×</button>' + html;
    sp.querySelector('.x').onclick = closeSheet;
    sp.scrollTop = 0;
    sheetEl.classList.add('on');
    return sp;
  }

  /* ---------- install prompt ---------- */
  const DISMISS_KEY = 'nr-inst', DISMISS_DAYS = 30;
  const dismissedRecently = () => { const t = +store.get(DISMISS_KEY); return t > 0 && Date.now() - t < DISMISS_DAYS * 864e5; };
  const box = $('inst'), foot = $('foot');
  let deferred = null;                                      // Chromium's saved install prompt (Android, desktop)
  const hasPromptApi = 'onbeforeinstallprompt' in window;
  const canInstall = () => !isStandalone && !embedded && (!!deferred || isIOS || isAndroid);

  const svg = (body, fill) => `<svg viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const I_SHARE = svg('<path d="M12 15V3M8 6.5 12 3l4 3.5M8 10H6.5A2.5 2.5 0 0 0 4 12.5V18.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V12.5A2.5 2.5 0 0 0 17.5 10H16"/>');
  const I_ADD = svg('<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M12 8.5v7M8.5 12h7"/>');
  const I_MENU = svg('<circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/>', true);
  const I_OPEN = svg('<path d="M14 4h6v6M20 4l-9 9M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>');
  const step = (title, sub, icon) => `<li><div><b>${title}</b><span>${sub}</span></div><span class="ic">${icon}</span></li>`;
  const gotIt = '<button class="pbtn alt" data-close>הבנתי</button>';

  function showSteps(html) {
    const sp = openSheet(html);
    sp.querySelectorAll('[data-close]').forEach((b) => { b.onclick = closeSheet; });
    return sp;
  }
  function iosSteps() {
    showSteps(`<h3>התקנה באייפון</h3><p class="psub">שני צעדים, בלי חנות האפליקציות:</p><ol class="steps">${
      step('לחצו על כפתור השיתוף', 'בסרגל של הדפדפן. לא רואים אותו? לחצו קודם על ⋯', I_SHARE)}${
      step('בחרו ״הוסף למסך הבית״', 'גללו מעט למטה ברשימה, ואז אשרו ב״הוסף״', I_ADD)}</ol>${gotIt}`);
  }
  function androidSteps() {
    showSteps(`<h3>התקנה באנדרואיד</h3><p class="psub">שני צעדים, בלי חנות האפליקציות:</p><ol class="steps">${
      step('פתחו את תפריט הדפדפן', 'שלוש הנקודות בפינת המסך', I_MENU)}${
      step('בחרו ״הוספה למסך הבית״', 'בחלק מהדפדפנים: ״התקנת האפליקציה״', I_ADD)}</ol>${gotIt}`);
  }
  function inAppSteps() {
    const sp = showSteps(`<h3>פתחו בדפדפן כדי להתקין</h3><p class="psub">הדפדפן הפנימי של האפליקציה הזאת לא מאפשר התקנה. פתחו את הקישור ב־${isIOS ? 'Safari' : 'Chrome'}:</p><ol class="steps">${
      step('פתחו את התפריט', 'שלוש הנקודות או כפתור השיתוף בפינת המסך', I_MENU)}${
      step(isIOS ? 'בחרו ״פתח ב־Safari״' : 'בחרו ״פתיחה ב־Chrome״', 'ושם לחצו שוב על ״התקנה״', I_OPEN)}</ol><button class="pbtn" id="pcopy">העתקת הקישור</button>`);
    sp.querySelector('#pcopy').onclick = async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(location.href.split('#')[0]); b.textContent = 'הקישור הועתק'; } catch (err) { b.textContent = location.href.split('#')[0]; }
    };
  }

  function hideCard(remember) {
    if (box) box.hidden = true;
    if (remember) store.set(DISMISS_KEY, String(Date.now()));
  }
  async function install() {
    if (deferred) {                                         // Android / desktop Chrome: the real install dialog
      const ev = deferred;
      deferred = null;
      let choice = null;
      try { ev.prompt(); choice = await ev.userChoice; } catch (e) { /* prompt can only be used once */ }
      hideCard(!(choice && choice.outcome === 'accepted'));
      renderFoot();
      return;
    }
    if (inAppBrowser) inAppSteps();
    else if (isIOS) iosSteps();
    else if (isAndroid) androidSteps();
  }
  function showCard() {
    if (!box || !canInstall() || dismissedRecently()) return;
    box.innerHTML = '<img class="ii" src="icons/icon-192.png" alt="" width="46" height="46">'
      + '<div><b>התקינו את האפליקציה</b><span class="t">פתיחה מהירה ממסך הבית, גם בלי אינטרנט</span></div>'
      + '<button class="go" id="instgo">התקנה</button><button class="x2" id="instx" aria-label="סגירה">×</button>';
    box.hidden = false;
    $('instgo').onclick = install;
    $('instx').onclick = () => hideCard(true);
  }
  /* footer: a quiet, always-available install link (for people who closed the card) + the build version */
  function renderFoot() {
    if (!foot) return;
    const build = root.dataset.build || '';
    const ver = build && build.indexOf('__') !== 0 ? `<span>גרסה <bdi dir="ltr">${build}</bdi></span>` : '';
    foot.innerHTML = (canInstall() ? '<button id="footinst">התקנת האפליקציה במסך הבית</button>' : '') + ver;
    foot.hidden = !foot.innerHTML;
    const b = $('footinst');
    if (b) b.onclick = install;
  }

  if (!isStandalone && !embedded) {
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; showCard(); renderFoot(); });
    addEventListener('appinstalled', () => { deferred = null; hideCard(false); if (foot) { const b = $('footinst'); if (b) b.remove(); } });
    if (isIOS) showCard();                                  // iOS has no install event: always explain the two steps
    else if (isAndroid && (!hasPromptApi || inAppBrowser)) showCard();   // Firefox and in-app browsers: manual steps
  }
  renderFoot();

  /* ---------- offline notice ---------- */
  const offlineNotice = () => toast('אין חיבור לאינטרנט · מוצגים הנתונים האחרונים שנשמרו', null, null, 5000);
  addEventListener('offline', offlineNotice);
  if (navigator.onLine === false) setTimeout(offlineNotice, 900);

  /* ---------- service worker: offline cache + updates ---------- */
  if (!isNative && !embedded && 'serviceWorker' in navigator && window.isSecureContext) {
    const sw = navigator.serviceWorker;
    const hadController = !!sw.controller;                  // false on the very first visit
    const startedAt = Date.now();
    let touched = false, reloading = false;
    addEventListener('pointerdown', () => { touched = true; }, { once: true, passive: true, capture: true });
    const reload = () => { if (!reloading) { reloading = true; location.reload(); } };
    sw.addEventListener('controllerchange', () => {
      if (!hadController) return;                           // first install, nothing newer to show
      // A new version just took over. Refresh quietly if the user is not in the middle of something.
      if (d.visibilityState === 'hidden' || (!touched && Date.now() - startedAt < 10000)) reload();
      else toast('יש עדכון חדש לאפליקציה', 'רענון', reload);
    });
    addEventListener('load', () => {
      sw.register('sw.js').then((reg) => {
        const check = () => { reg.update().catch(() => {}); };
        d.addEventListener('visibilitychange', () => { if (d.visibilityState === 'visible') check(); });
        setInterval(check, 30 * 60 * 1000);
      }).catch(() => { /* offline support is a bonus; the app works without it */ });
    });
  }

  /* ---------- Capacitor (Google Play / App Store build) ---------- */
  if (isNative) {
    const s = d.createElement('script');
    s.src = 'js/capacitor.js';                              // Capacitor's runtime, copied in by the build
    s.onload = () => {
      try {
        const core = window.capacitorExports;
        if (!core || cap.getPlatform() !== 'android') return;
        const App = core.registerPlugin('App');
        // Android back: close an open sheet, else return to the home tab, else leave the app.
        App.addListener('backButton', () => {
          if (anyOpen()) { closeAll(); return; }
          const view = (location.hash || '#home').slice(1);
          if (view !== 'home') { location.hash = 'home'; return; }
          (App.minimizeApp ? App.minimizeApp() : App.exitApp()).catch(() => {});
        });
      } catch (e) { /* back button keeps its default behaviour */ }
    };
    d.head.appendChild(s);
  }
})();
