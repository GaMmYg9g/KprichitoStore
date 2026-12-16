
/* =====================================================
   KPRICHITO · Service Worker
   -----------------------------------------------------
   Compatible con:
     · Tienda pública: index.html
     · Administración: admin.html

   Estrategias:
     · HTML, CSS, JS, JSON → NETWORK-FIRST
     · Imágenes, fuentes, CDN → CACHE-FIRST
     · Supabase → nunca se almacena en caché
     · Limpieza automática de cachés antiguas
   ===================================================== */

const CACHE_NAME = 'kprichito-cache-v5';
const CACHE_PREFIX = 'kprichito-';

/* =====================================================
   ARCHIVOS BÁSICOS
   ===================================================== */

const PRECACHE = [
  './',
  './index.html',
  './admin.html',

  './manifest.json',
  './admin-manifest.json',

  './styles/styles.css',
  './styles/halloween.css',
  './styles/navidad.css',
  './styles/admin.css',

  './js/products.js',
  './js/juguetes.js',
  './js/regalos.js',
  './js/cumpleanos.js',
  './js/escuela.js',
  './js/offers.js',
  './js/app.js',
  './js/supabase-config.js',
  './js/admin.js',

  './icons/icon-192.png',
  './icons/icon-512.png',

  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css'
];

/* =====================================================
   INSTALACIÓN
   ===================================================== */

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        /*
          Cargamos los archivos individualmente.
          Si uno falla, no impide almacenar los demás.
        */
        await Promise.all(
          PRECACHE.map(async (asset) => {
            try {
              await cache.add(asset);
            } catch (error) {
              console.warn(
                '[Kprichito SW] No se pudo precargar:',
                asset,
                error
              );
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

/* =====================================================
   ACTIVACIÓN Y LIMPIEZA
   ===================================================== */

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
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

  /*
    No interceptar:
      · Supabase
      · Otras solicitudes externas no destinadas
        a recursos estáticos.
  */
  if (esSupabase(url)) return;

  /* =================================================
     1. ARCHIVOS DE LA APLICACIÓN
     NETWORK-FIRST
     ================================================= */

  if (esArchivoApp(url, request)) {

    event.respondWith(
      fetch(request)
        .then((response) => {

          if (
            response &&
            response.status === 200 &&
            response.type === 'basic'
          ) {
            const copy = response.clone();

            caches.open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch((error) => {
                console.warn(
                  '[Kprichito SW] Error guardando página:',
                  error
                );
              });
          }

          return response;
        })
        .catch(async () => {

          const cached = await caches.match(request);

          if (cached) return cached;

          /*
            IMPORTANTE:
            No devolver index.html como alternativa
            universal para todas las rutas.

            Así admin.html nunca se confunde
            con la tienda pública.
          */

          const isAdmin =
            url.pathname.endsWith('/admin.html');

          if (isAdmin) {
            const adminCached = await caches.match(
              './admin.html'
            );

            if (adminCached) return adminCached;
          }

          const isStore =
            url.pathname.endsWith('/') ||
            url.pathname.endsWith('/index.html');

          if (isStore) {
            const storeCached = await caches.match(
              './index.html'
            );

            if (storeCached) return storeCached;
          }

          return new Response(
            'No hay conexión y esta página no está disponible sin conexión.',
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
     2. IMÁGENES, FUENTES Y RECURSOS ESTÁTICOS
     CACHE-FIRST
     ================================================= */

  if (esAssetEstatico(url)) {

    event.respondWith(
      caches.match(request)
        .then((cached) => {

          if (cached) return cached;

          return fetch(request)
            .then((response) => {

              if (
                response &&
                response.status === 200
              ) {
                const copy = response.clone();

                caches.open(CACHE_NAME)
                  .then((cache) =>
                    cache.put(request, copy)
                  )
                  .catch((error) => {
                    console.warn(
                      '[Kprichito SW] Error guardando recurso:',
                      error
                    );
                  });
              }

              return response;
            });
        })
    );

    return;
  }

  /* =================================================
     3. RESTO DE SOLICITUDES
     ================================================= */

  event.respondWith(
    caches.match(request)
      .then((cached) => cached || fetch(request))
  );
});
