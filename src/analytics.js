(function () {
  'use strict';

  // Configuration
  const ENDPOINT = 'https://api.pinfox.io/track';
  const HEARTBEAT_INTERVAL = 30000; // 30 seconds

  /**
   * Identity Management
   */
  function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function getVisitorId() {
    let id = localStorage.getItem('pinfox_visitor_id');
    if (!id) {
      id = generateUUID();
      localStorage.setItem('pinfox_visitor_id', id);
    }
    return id;
  }

  function getSessionId() {
    let id = sessionStorage.getItem('pinfox_session_id');
    if (!id) {
      id = generateUUID();
      sessionStorage.setItem('pinfox_session_id', id);
    }
    return id;
  }

  function getBaseDomain(host) {
    const parts = host.split('.');
    if (parts.length >= 2) {
      const isMultiPartTLD = parts.length > 2 && ['co', 'com', 'org', 'net', 'edu', 'gov'].includes(parts[parts.length - 2]);
      return parts.slice(isMultiPartTLD ? -3 : -2).join('.');
    }
    return host;
  }

  function getUtmParams() {
    const params = new URLSearchParams(window.location.search);
    const utms = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(key => {
      const value = params.get(key);
      if (value) utms[key] = value;
    });
    return utms;
  }

  function getSourceInfo() {
    const referrer = document.referrer;
    const host = window.location.host;
    const baseDomain = getBaseDomain(host);
    const params = new URLSearchParams(window.location.search);

    let sessionSource = sessionStorage.getItem('pinfox_source');
    let originalSource = localStorage.getItem('pinfox_original_source');

    const PLATFORMS = [
      // Search Engines
      { name: 'Google', patterns: [/google\./i, /googlesyndication\.com/i], clid: 'gclid' },
      { name: 'Bing', patterns: [/bing\.com/i], clid: 'msclkid' },
      { name: 'DuckDuckGo', patterns: [/duckduckgo\.com/i], clid: null },
      { name: 'Yahoo', patterns: [/yahoo\.com/i, /search\.yahoo/i], clid: null },
      { name: 'Baidu', patterns: [/baidu\.com/i], clid: null },
      { name: 'Yandex', patterns: [/yandex\./i], clid: null },

      // Social Media
      { name: 'TikTok', patterns: [/tiktok\.com/i, /musically/i, /com\.zhiliaoapp\.musically/i], clid: 'ttclid' },
      { name: 'Facebook', patterns: [/facebook\.com/i, /fb\.com/i, /fb\.me/i, /m\.facebook/i, /l\.facebook/i], clid: 'fbclid' },
      { name: 'Instagram', patterns: [/instagram\.com/i, /ig\.me/i, /com\.instagram\.android/i, /l\.instagram/i], clid: null },
      { name: 'Twitter', patterns: [/twitter\.com/i, /x\.com/i, /t\.co/i, /com\.twitter\.android/i], clid: null },
      { name: 'LinkedIn', patterns: [/linkedin\.com/i, /lnkd\.in/i, /com\.linkedin\.android/i], clid: null },
      { name: 'Pinterest', patterns: [/pinterest\.com/i, /pin\.it/i], clid: null },
      { name: 'Reddit', patterns: [/reddit\.com/i, /com\.reddit\.frontpage/i], clid: null },
      { name: 'YouTube', patterns: [/youtube\.com/i, /youtu\.be/i], clid: null },
      { name: 'Snapchat', patterns: [/snapchat\.com/i, /com\.snapchat\.android/i], clid: 'scid' },
      { name: 'Threads', patterns: [/threads\.net/i], clid: null },

      // Messaging Apps
      { name: 'WhatsApp', patterns: [/whatsapp\.com/i, /wa\.me/i, /com\.whatsapp/i], clid: null },
      { name: 'Telegram', patterns: [/t\.me/i, /telegram\.org/i, /org\.telegram\.messenger/i], clid: null },
      { name: 'Slack', patterns: [/slack\.com/i], clid: null },
      { name: 'Discord', patterns: [/discord\.com/i, /discord\.gg/i], clid: null },

      // Community / Backlinks
      { name: 'IndieHackers', patterns: [/indiehackers\.com/i], clid: null },
      { name: 'ProductHunt', patterns: [/producthunt\.com/i], clid: null },
      { name: 'HackerNews', patterns: [/news\.ycombinator\.com/i], clid: null }
    ];

    // 1. Check for Click IDs first (Highest priority)
    for (const p of PLATFORMS) {
      if (p.clid && params.has(p.clid)) {
        sessionSource = p.name;
        break;
      }
    }

    // 2. Check for UTMs
    const utms = getUtmParams();
    if (!sessionSource && utms.utm_source) {
      sessionSource = utms.utm_source;
    }

    // 3. Referrer Analysis
    if (!sessionSource && referrer) {
      for (const p of PLATFORMS) {
        if (p.patterns.some(regex => regex.test(referrer))) {
          sessionSource = p.name;
          break;
        }
      }

      if (!sessionSource) {
        try {
          const isApp = referrer.startsWith('android-app://');
          if (isApp) {
            sessionSource = referrer.replace('android-app://', '').split('/')[0];
          } else {
            const refUrl = new URL(referrer);
            const refBase = getBaseDomain(refUrl.host);
            if (refBase !== baseDomain) {
              // For regular websites, keep host + path (clean) to see specific backlinks
              sessionSource = refUrl.host + (refUrl.pathname === '/' || refUrl.pathname === '' ? '' : refUrl.pathname);
            }
          }
        } catch (e) {
          sessionSource = referrer;
        }
      }
    }

    sessionSource = sessionSource || 'Direct';
    sessionStorage.setItem('pinfox_source', sessionSource);

    if (!originalSource || originalSource === 'Direct') {
      localStorage.setItem('pinfox_original_source', sessionSource);
    }

    return { source: sessionSource, utms, original: originalSource || sessionSource };
  }

  /**
   * Helper to detect bot traffic based on client-side heuristics
   */
  function isBot() {
    const ua = navigator.userAgent.toLowerCase();
    const botPatterns = ['bot', 'spider', 'crawler', 'lighthouse', 'inspect', 'headless', 'googlebot', 'bingbot', 'yandexbot', 'slurp', 'facebookexternalhit', 'ahrefs', 'semrush', 'dotbot', 'mj12bot'];
    if (botPatterns.some(p => ua.indexOf(p) !== -1)) return true;
    if (navigator.webdriver) return true;
    if (!navigator.languages || navigator.languages.length === 0) return true;
    if (window.chrome && !window.chrome.runtime) return true;
    return false;
  }

  let humanVerified = false;
  function verifyHuman() {
    if (humanVerified) return;
    humanVerified = true;
    track('human_verified');
    ['mousemove', 'touchstart', 'keydown', 'scroll'].forEach(e => window.removeEventListener(e, verifyHuman));
  }

  function setupHumanDetection() {
    ['mousemove', 'touchstart', 'keydown', 'scroll'].forEach(e => window.addEventListener(e, verifyHuman, { once: true }));
  }

  function getDeviceType() {
    const ua = navigator.userAgent;
    if (navigator.userAgentData && navigator.userAgentData.mobile !== undefined) {
      return navigator.userAgentData.mobile ? 'mobile' : 'desktop';
    }
    const isTouch = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0));
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    if (isMobile) {
      return (isTouch && window.innerWidth > 768) ? 'tablet' : 'mobile';
    }
    return isTouch ? 'tablet' : 'desktop';
  }

  function getSiteId() {
    const script = document.currentScript || document.querySelector('script[data-site-id]');
    return script ? script.getAttribute('data-site-id') : null;
  }

  /**
   * Core tracking function
   */
  async function track(event = 'pageview', metadata = {}) {
    try {
      const siteId = getSiteId();
      if (!siteId) return;

      const sourceInfo = getSourceInfo();
      const payload = {
        id: siteId,
        event: event,
        visitor_id: getVisitorId(),
        session_id: getSessionId(),
        url: window.location.href,
        path: window.location.pathname,
        host: window.location.host,
        referrer: document.referrer || "",
        source: sourceInfo.source,
        utms: sourceInfo.utms,
        user_agent: navigator.userAgent,
        screen_width: window.innerWidth,
        device_type: getDeviceType(),
        is_bot_client: isBot(),
        metadata: metadata
      };

      if (typeof navigator.sendBeacon === 'function' && (event === 'heartbeat' || event === 'pagehide')) {
        navigator.sendBeacon(ENDPOINT, JSON.stringify(payload));
        return;
      }

      await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (e) { }
  }

  function handleGlobalClick(e) {
    const target = e.target.closest('button, a, [data-pinfox-event]');
    if (!target) return;
    const eventName = target.getAttribute('data-pinfox-event') || 'click';
    const metadata = {
      tag: target.tagName.toLowerCase(),
      text: (target.innerText || '').trim().substring(0, 100),
      href: target.getAttribute('href')
    };
    track(eventName, metadata);
  }

  // Init
  track('pageview');
  setupHumanDetection();

  setInterval(() => {
    if (document.visibilityState === 'visible') track('heartbeat');
  }, HEARTBEAT_INTERVAL);

  window.addEventListener('click', handleGlobalClick);

  let lastUrl = window.location.href;
  new MutationObserver(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      track('pageview');
      setupHumanDetection();
    }
  }).observe(document, { subtree: true, childList: true });

})();
