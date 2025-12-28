(function () {
  'use strict';

  // Configuration
  const ENDPOINT = 'https://api.pinfox.io/track';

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
   * Main tracking function
   * Captures ID, URL, Referrer, and device metadata for deep analytics
   */
  async function trackPageView() {
    try {
      // 1. Identify the current script tag
      const currentScript = document.currentScript ||
        document.querySelector('script[data-site-id]') ||
        document.querySelector('script[src*="analytics.js"]');

      const siteId = currentScript ? currentScript.getAttribute('data-site-id') : null;

      if (!siteId) {
        console.warn('Pinfox: data-site-id attribute is missing.');
        return;
      }

      // 2. Prepare the data payload
      const payload = {
        id: parseInt(siteId, 10) || 0,
        url: window.location.href,
        path: window.location.pathname,
        host: window.location.host,
        referrer: document.referrer || "",
        user_agent: navigator.userAgent,
        screen_width: window.innerWidth,
        device_type: getDeviceType() // Added robust device detection
      };

      console.log('Pinfox: Tracking detailed metrics', payload);

      // 3. Dispatch the request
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
      console.log('Pinfox: Tracking verified.', data);

      // 4. Update the UI if a count is returned
      if (data && data.count !== undefined) {
        window.dispatchEvent(
          new CustomEvent('pinfox:count_update', {
            detail: { count: data.count }
          })
        );
      }

    } catch (error) {
      console.error('Pinfox: Tracking failed.', error);
    }
  }

  // Initial track on load
  if (document.readyState === 'complete') {
    trackPageView();
  } else {
    window.addEventListener('load', trackPageView);
  }

  // Support for SPA navigation
  let lastUrl = window.location.href;
  new MutationObserver(() => {
    const url = window.location.href;
    if (url !== lastUrl) {
      lastUrl = url;
      trackPageView();
    }
  }).observe(document, { subtree: true, childList: true });

})();
