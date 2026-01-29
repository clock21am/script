(function () {
  'use strict';

  // Configuration
  const ENDPOINT = 'https://api.pinfox.io/track';

  /**
   * Helper to detect bot traffic based on client-side heuristics
   */
  function isBot() {
    const ua = navigator.userAgent.toLowerCase();
    const botPatterns = [
      'bot', 'spider', 'crawler', 'lighthouse', 'inspect', 'headless',
      'googlebot', 'bingbot', 'yandexbot', 'slurp', 'facebookexternalhit'
    ];

    // 1. Check User Agent for common bot strings
    if (botPatterns.some(pattern => ua.indexOf(pattern) !== -1)) return true;

    // 2. Check for automation flags
    if (navigator.webdriver) return true;

    // 3. Headless browser detection (common patterns)
    if (!navigator.languages || navigator.languages.length === 0) return true;

    // 4. Check for window.chrome but missing standard properties (headless chrome)
    if (window.chrome && !window.chrome.runtime) return true;

    return false;
  }

  /**
   * Helper to detect device type without relying solely on screen width
   */
  function getDeviceType() {
    const ua = navigator.userAgent;

    // 1. Check for modern Client Hints API (Chromium)
    if (navigator.userAgentData && navigator.userAgentData.mobile !== undefined) {
      return navigator.userAgentData.mobile ? 'mobile' : 'desktop';
    }

    // 2. Check for touch capabilities (highly accurate for mobile/tablet)
    const isTouch = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0));

    // 3. Regex check for common mobile/tablet strings
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

    if (isMobile) {
      // Crude check for Tablet
      return (isTouch && window.innerWidth > 768) ? 'tablet' : 'mobile';
    }

    return isTouch ? 'tablet' : 'desktop';
  }

  /**
   * Identifies the current script tag and returns the site ID
   */
  function getSiteId() {
    const currentScript = document.currentScript ||
      document.querySelector('script[data-site-id]') ||
      document.querySelector('script[src*="analytics.js"]');

    return currentScript ? currentScript.getAttribute('data-site-id') : null;
  }

  /**
   * Core tracking function
   */
  async function track(event = 'pageview', metadata = {}) {
    try {
      const siteId = getSiteId();

      if (!siteId) {
        console.warn('Pinfox: data-site-id attribute is missing.');
        return;
      }

      const payload = {
        id: siteId || "",
        event: event,
        url: window.location.href,
        path: window.location.pathname,
        host: window.location.host,
        referrer: document.referrer || "",
        user_agent: navigator.userAgent,
        screen_width: window.innerWidth,
        device_type: getDeviceType(),
        is_bot: isBot(),
        metadata: metadata
      };

      console.log(`Pinfox: Tracking ${event}`, payload);

      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      console.log(`Pinfox: ${event} verified.`, data);

      if (event === 'pageview' && data && data.count !== undefined) {
        window.dispatchEvent(
          new CustomEvent('pinfox:count_update', {
            detail: { count: data.count }
          })
        );
      }

    } catch (error) {
      console.error(`Pinfox: ${event} tracking failed.`, error);
    }
  }

  /**
   * Global click listener for buttons and links
   */
  function handleGlobalClick(e) {
    const target = e.target.closest('button, a, [data-pinfox-event]');
    if (!target) return;

    const eventName = target.getAttribute('data-pinfox-event') || 'click';
    const metadata = {
      tag: target.tagName.toLowerCase(),
      text: (target.innerText || target.value || '').trim().substring(0, 100),
      id: target.id || null,
      class: target.className || null
    };

    if (target.tagName === 'A') {
      metadata.href = target.getAttribute('href');
    }

    track(eventName, metadata);
  }

  // Set up listeners
  if (document.readyState === 'complete') {
    track('pageview');
  } else {
    window.addEventListener('load', () => track('pageview'));
  }

  window.addEventListener('click', handleGlobalClick);

  // Support for SPA navigation
  let lastUrl = window.location.href;
  new MutationObserver(() => {
    const url = window.location.href;
    if (url !== lastUrl) {
      lastUrl = url;
      track('pageview');
    }
  }).observe(document, { subtree: true, childList: true });

})();
