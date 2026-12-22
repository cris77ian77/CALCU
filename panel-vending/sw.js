// Service worker de la app del panel vending (vending.polair.com.ar).
// - Hace que el panel se pueda instalar en el celular como app.
// - Muestra las notificaciones que manda el servicio polair-avisos (Web Push, claves VAPID propias).
// No guarda el panel en caché: los datos son en vivo y cada versión nueva llega al recargar.
const VERSION = 'sw-3.31.0';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', ev => ev.waitUntil(self.clients.claim()));

self.addEventListener('push', ev => {
  let d = {};
  try { d = ev.data ? ev.data.json() : {}; } catch { d = { cuerpo: ev.data ? ev.data.text() : '' }; }
  const titulo = d.titulo || 'Vending Polair';
  ev.waitUntil(self.registration.showNotification(titulo, {
    body: d.cuerpo || '',
    icon: new URL('iconos/cubo-192.png', self.registration.scope).href,
    badge: new URL('iconos/insignia-cubo-96.png', self.registration.scope).href,
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || self.registration.scope },
    lang: 'es-AR',
  }));
});

self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const url = new URL(ev.notification.data?.url || self.registration.scope, self.registration.scope).href;
  ev.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of abiertas) if (c.url.startsWith(self.location.origin)) { await c.focus(); if ('navigate' in c) c.navigate(url).catch(() => {}); return; }
    await self.clients.openWindow(url);
  })());
});

// Si el navegador renueva la suscripción, se avisa a las pestañas abiertas para que la vuelvan a guardar.
self.addEventListener('pushsubscriptionchange', ev => {
  ev.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ tipo: 'push-renovar', version: VERSION }))));
});
