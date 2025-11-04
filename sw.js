// Service Worker to block PPT/PPTX downloads from pages under this origin
// Note: This only affects requests initiated by controlled pages; it doesn’t affect external downloaders reading raw HTML.

self.addEventListener('install', (event) => {
  // Activate immediately
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Take control of uncontrolled clients
  event.waitUntil(self.clients.claim());
});

function isPptPath(url) {
  try {
    const u = typeof url === 'string' ? new URL(url) : new URL(url.url);
    const path = (u.pathname || '').toLowerCase();
    return path.endsWith('.ppt') || path.endsWith('.pptx');
  } catch (e) {
    const s = String(url || '').toLowerCase();
    return s.includes('.pptx') || s.includes('.ppt');
  }
}

self.addEventListener('fetch', (event) => {
  const requestUrl = event.request.url;
  const isPpt = isPptPath(requestUrl);

  if (isPpt) {
    // Block PPT fetches from controlled pages to avoid auto downloads
    event.respondWith(
      new Response('PPT download blocked by service worker', {
        status: 403,
        statusText: 'Blocked PPT',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      })
    );
    return;
  }

  // Default passthrough
  event.respondWith(fetch(event.request));
});