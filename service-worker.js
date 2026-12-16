
/* =====================================================
   KPRICHITO · SERVICE WORKER
   Exclusivo de la tienda pública.
   Actualización automática y caché independiente.
   ===================================================== */

const CACHE_NAME = 'kprichito-cache';

/*
  IMPORTANTE:
  Solo se eliminan cachés antiguas de la tienda.
  Las cachés de Kprichito Admin se conservan.
*/
const CACHE_OLD_PREFIXES = [
  'kprichito-cache-v',
  'kprichito-store-'
];

/* Archivos principales de la tienda. */
const PRECACHE = [
  './',
  './index.html',
  './manifest.json',

  './styles/styles.css',
  './styles/navidad.css',

  './js/supabase-config.js',
  './js/products.js',
  './js/offers.js',
  './js/catalogo.js',
  './js/app.js',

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
              const response = await fetch(asset, {
                cache: 'reload'
              });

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
      .then((keys) => {
        const cachesToDelete = keys.filter((key) => {
          const esCacheAntiguaTienda =
            CACHE_OLD_PREFIXES.some(prefix =>
              key.startsWith(prefix)
            );

          return esCacheAntiguaTienda &&
                 key !== CACHE_NAME;
        });

        return Promise.all(
          cachesToDelete.map(key => {
            console.log(
              '[Kprichito] Eliminando caché antigua:',
              key
            );

            return caches.delete(key);
          })
        );
      })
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

  // Supabase siempre trabaja directamente.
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
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }

          return response;
        })
        .catch(async () => {
          // Buscar exclusivamente en la caché de la tienda.
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(request);

          if (cached) return cached;

          const isStore =
            url.pathname.endsWith('/') ||
            url.pathname.endsWith('/index.html');

          if (isStore) {
            const fallback = await cache.match('./index.html');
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
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);

        const actualizar = fetch(request)
          .then(async (response) => {
            if (response.ok) {
              await cache.put(request, response.clone());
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
      })()
    );

    return;
  }

  /* =================================================
     3. RESTO
     ================================================= */

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);

      return cached || fetch(request);
    })()
  );
});
