
/* =====================================================
   KPRICHITO · SERVICE WORKER
   Exclusivo de la tienda pública
   Actualización automática y caché dinámica
   ===================================================== */

const CACHE_NAME = 'kprichito-cache';
const CACHE_PREFIX = 'kprichito-';

const PRECACHE = [
  './',
  './index.html',
  './manifest.json',

  './styles/styles.css',
  './styles/halloween.css',
  './styles/navidad.css',

  './js/products.js',
  './js/juguetes.js',
  './js/regalos.js',
  './js/cumpleanos.js',
  './js/escuela.js',
  './js/offers.js',
  './js/app.js',
  './js/supabase-config.js',

  './icons/icon-192.png',
  './icons/icon-512.png'
];

/* =====================================================
   INSTALACIÓN
   ===================================================== */

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.all(
          PRECACHE.map(async (asset) => {
            try {
              const response = await fetch(
                asset,
                { cache: 'reload' }
              );

              if (response.ok) {
                await cache.put(asset, response);
              }
            } catch (error) {
              console.warn(
                '[Kprichito] No se pudo actualizar:',
                asset
              );
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

/* =====================================================
   ACTIVACIÓN
   ===================================================== */

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) =>
              key.startsWith(CACHE_PREFIX) &&
              key !== CACHE_NAME
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* =====================================================
   UTILIDADES
   ===================================================== */

function esSupabase(url) {
  return (
    url.hostname.endsWith('.supabase.co') ||
    url.hostname.includes('supabase')
  );
}

function esArchivoApp(url, request) {
  return (
    request.mode === 'navigate' ||
    /\.(html|css|js|json)$/i.test(url.pathname) ||
    url.pathname === '/' ||
    url.pathname.endsWith('/')
  );
}

function esAssetEstatico(url) {
  return (
    /\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|otf)$/i.test(
      url.pathname
    ) ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('cdnjs.cloudflare.com')
  );
}

/* =====================================================
   FETCH
   ===================================================== */

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Supabase siempre trabaja en directo.
  if (esSupabase(url)) return;

  // No interceptar otros dominios salvo recursos estáticos.
  if (
    url.origin !== self.location.origin &&
    !esAssetEstatico(url)
  ) {
    return;
  }

  /* =================================================
     1. HTML, CSS, JS Y JSON
     NETWORK-FIRST
     ================================================= */

  if (esArchivoApp(url, request)) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then(async (response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();

            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, copy);
          }

          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);

          if (cached) return cached;

          // Fallback de la tienda.
          const isStore =
            url.pathname.endsWith('/') ||
            url.pathname.endsWith('/index.html');

          if (isStore) {
            const fallback = await caches.match('./index.html');
            if (fallback) return fallback;
          }

          return new Response(
            'No hay conexión. Esta página no está disponible.',
            {
              status: 503,
              headers: {
                'Content-Type': 'text/plain; charset=utf-8'
              }
            }
          );
        })
    );

    return;
  }

  /* =================================================
     2. IMÁGENES Y FUENTES
     STALE-WHILE-REVALIDATE
     ================================================= */

  if (esAssetEstatico(url)) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        const actualizar = fetch(request)
          .then(async (response) => {
            if (response.ok) {
              const copy = response.clone();
              const cache = await caches.open(CACHE_NAME);
              await cache.put(request, copy);
            }

            return response;
          });

        if (cached) {
          event.waitUntil(
            actualizar.catch(() => null)
          );

          return cached;
        }

        return actualizar;
      })
    );

    return;
  }

  /* =================================================
     3. RESTO
     ================================================= */

  event.respondWith(
    caches.match(request)
      .then((cached) => cached || fetch(request))
  );
});
