// Service worker de Notes: permite instalar la app y abrirla sin señal.
// La página se pide primero a la red (así siempre llega la última versión) y, si no hay señal, se usa la copia guardada.
// Íconos, estilos y fuentes se sirven desde la copia guardada. Los pedidos a la API nunca se guardan.
const CACHE = 'notes-v10';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const EXTRA = ['https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css'];

self.addEventListener('install', e => {
  // Los íconos de Tabler se intentan guardar, pero si fallan la app se instala igual.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).then(() => Promise.all(EXTRA.map(u => c.add(u).catch(() => {})))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== SHARE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Compartir desde otra app (menú Compartir de Android): llega un POST con texto y archivos.
// Se guardan un momento en la caché "notes-share" y se abre la app, que crea la nota con ellos.
const SHARE = 'notes-share';
async function recibirCompartido(req) {
  const fd = await req.formData(), c = await caches.open(SHARE);
  for (const k of await c.keys()) await c.delete(k);
  const meta = { title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || '', files: [] };
  let i = 0;
  for (const f of fd.getAll('archivos')) {
    if (!f || typeof f === 'string' || !f.size) continue;
    const key = './_compartido/' + (i++);
    await c.put(key, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }));
    meta.files.push({ key, name: f.name || ('archivo_' + i), type: f.type || '' });
  }
  await c.put('./_compartido/meta', new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  return Response.redirect('./?compartido=1', 303);
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (url.origin === location.origin && url.pathname.includes('/beta/')) return; // la versión de prueba no pasa por la caché
  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/compartir')) {
    e.respondWith(recibirCompartido(req).catch(() => Response.redirect('./?compartido=error', 303)));
    return;
  }
  if (req.method !== 'GET' || url.hostname.endsWith('google.com') || url.hostname.endsWith('googleusercontent.com')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put('index.html', c)); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok && (url.origin === location.origin || url.hostname === 'cdn.jsdelivr.net')) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
    return r;
  })));
});
