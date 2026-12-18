
/* =====================================================
   KPRICHITO STORE · SERVICE WORKER OFFLINE
   ===================================================== */

const CACHE_NAME = 'kprichito-cache-v2';
const IMAGE_CACHE_NAME = 'kprichito-store-images-v1';

// Archivos esenciales de la tienda.
const PRECACHE = [
  './',
  './index.html',
  './manifest.json',

  './styles/styles.css',
  './styles/navidad.css',

  './js/supabase-config.js',
  './js/products.js',
  './js/offline.js',
  './js/offers.js',
  './js/catalogo.js',
  './js/app.js',

  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Solo se permiten imágenes del bucket público
// de productos de Kprichito.
const SUPABASE_HOST = 'oblcntydmbrwxoytxtcd.supabase.co';

const PRODUCT_IMAGES_PATH =
  '/storage/v1/object/public/product-images/';

/* =====================================================
   INSTALACIÓN
   ===================================================== */

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    for (const archivo of PRECACHE) {
      try {
        const respuesta = await fetch(archivo, {
          cache: 'reload'
        });

        if (respuesta.ok) {
          await cache.put(archivo, respuesta);
        }
      } catch (error) {
        console.warn(
          '[Kprichito SW] No se pudo precargar:',
          archivo
        );
      }
    }

    await self.skipWaiting();
  })());
});

/* =====================================================
   ACTIVACIÓN
   ===================================================== */

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const nombres = await caches.keys();

    for (const nombre of nombres) {
      // Solo eliminar versiones antiguas de la tienda.
      // Nunca tocar cachés de Kprichito Admin.
      const esCacheAntiguaTienda =
        nombre.startsWith('kprichito-cache-') &&
        nombre !== CACHE_NAME;

      if (esCacheAntiguaTienda) {
        await caches.delete(nombre);
      }
    }

    await self.clients.claim();
  })());
});

/* =====================================================
   IDENTIFICAR IMÁGENES DE PRODUCTOS
   ===================================================== */

function esImagenProducto(request) {
  if (request.method !== 'GET') return false;

  if (
    request.destination !== 'image' &&
    !(request.headers.get('accept') || '').includes('image')
  ) {
    return false;
  }

  try {
    const url = new URL(request.url);

    return (
      url.hostname === SUPABASE_HOST &&
      url.pathname.startsWith(PRODUCT_IMAGES_PATH)
    );
  } catch {
    return false;
  }
}

/* =====================================================
   IMÁGENES: CACHE FIRST + ACTUALIZACIÓN
   ===================================================== */

async function responderImagen(request) {
  const cache = await caches.open(IMAGE_CACHE_NAME);

  const guardada = await cache.match(request);

  if (guardada) {
    // Devolver inmediatamente la imagen guardada.
    // Actualizar en segundo plano cuando haya Internet.
    if (self.navigator?.onLine !== false) {
      fetch(request)
        .then(async respuesta => {
          if (respuesta.ok) {
            await cache.put(request, respuesta.clone());
          }
        })
        .catch(() => {});
    }

    return guardada;
  }

  try {
    const respuesta = await fetch(request);

    if (respuesta.ok) {
      await cache.put(request, respuesta.clone());
    }

    return respuesta;

  } catch (error) {
    // No hay copia de esta imagen y tampoco Internet.
    return new Response('', {
      status: 504,
      statusText: 'Imagen no disponible sin conexión'
    });
  }
}

/* =====================================================
   ARCHIVOS DE LA APLICACIÓN
   ===================================================== */

async function responderArchivo(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const respuesta = await fetch(request);

    if (respuesta.ok) {
      await cache.put(request, respuesta.clone());
    }

    return respuesta;

  } catch (error) {
    const guardada = await cache.match(request);

    if (guardada) return guardada;

    // Intentar servir la página principal.
    if (request.mode === 'navigate') {
      const inicio = await cache.match('./index.html');

      if (inicio) return inicio;
    }

    return new Response('Sin conexión a Internet.', {
      status: 503,
      statusText: 'Offline',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8'
      }
    });
  }
}

/* =====================================================
   INTERCEPTAR PETICIONES
   ===================================================== */

self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Las imágenes de productos sí se guardan.
  if (esImagenProducto(request)) {
    event.respondWith(responderImagen(request));
    return;
  }

  // No interceptar el resto de Supabase.
  if (url.hostname === SUPABASE_HOST) {
    return;
  }

  // No interceptar servicios externos.
  if (url.origin !== self.location.origin) {
    return;
  }

  // Archivos de la propia tienda.
  event.respondWith(responderArchivo(request));
});
