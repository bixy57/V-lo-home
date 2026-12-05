// Service worker minimal : reçoit les fichiers GPX (ou liens) partagés vers l'appli depuis Android.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'POST' || !u.pathname.endsWith('/share-target')) return;
  e.respondWith((async () => {
    const form = await e.request.formData();
    const c = await caches.open('share');
    const file = form.get('gpx');
    if (file && typeof file !== 'string') {
      await c.put('shared.gpx', new Response(file, { headers: { 'X-Name': encodeURIComponent(file.name || 'Parcours') } }));
    }
    const text = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v).join(' ');
    if (text) await c.put('shared.txt', new Response(text));
    return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
  })());
});
