
/* =====================================================
   KPRICHITO · SISTEMA DE ALMACENAMIENTO OFFLINE
   -----------------------------------------------------
   Guarda localmente:
   - Categorías
   - Productos
   - Ofertas
   - Imágenes descargadas

   No modifica Supabase ni Kprichito Admin.
   ===================================================== */

(() => {
  'use strict';

  const DB_NAME = 'kprichito-offline';
  const DB_VERSION = 1;
  const STORE_NAME = 'datos';

  const IMAGE_CACHE = 'kprichito-store-images-v1';

  let dbPromise = null;

  /* ---------- Abrir IndexedDB ---------- */

  function abrirDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB no está disponible.'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, {
            keyPath: 'id'
          });
        }
      };

      request.onsuccess = () => resolve(request.result);

      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };

      request.onblocked = () => {
        console.warn('[Kprichito Offline] Base de datos bloqueada.');
      };
    });

    return dbPromise;
  }

  /* ---------- Guardar un registro ---------- */

  async function guardarRegistro(id, datos) {
    try {
      const db = await abrirDB();

      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');

        tx.objectStore(STORE_NAME).put({
          id,
          datos,
          actualizado: Date.now()
        });

        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });

    } catch (error) {
      console.warn(
        '[Kprichito Offline] No se pudieron guardar los datos:',
        error
      );

      return false;
    }
  }

  /* ---------- Leer un registro ---------- */

  async function leerRegistro(id) {
    try {
      const db = await abrirDB();

      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).get(id);

        request.onsuccess = () => {
          resolve(request.result || null);
        };

        request.onerror = () => reject(request.error);
      });

    } catch (error) {
      console.warn(
        '[Kprichito Offline] No se pudieron leer los datos:',
        error
      );

      return null;
    }
  }

  /* ---------- Catálogo ---------- */

  async function guardarCatalogo(categorias, productos) {
    return guardarRegistro('catalogo', {
      categorias: Array.isArray(categorias) ? categorias : [],
      productos: productos && typeof productos === 'object'
        ? productos
        : {}
    });
  }

  async function leerCatalogo() {
    const registro = await leerRegistro('catalogo');
    return registro?.datos || null;
  }

  /* ---------- Ofertas ---------- */

  async function guardarOfertas(ofertas) {
    return guardarRegistro(
      'ofertas',
      Array.isArray(ofertas) ? ofertas : []
    );
  }

  async function leerOfertas() {
    const registro = await leerRegistro('ofertas');
    return registro?.datos || null;
  }

  /* ---------- Guardar imágenes ---------- */

  async function guardarImagenes(urls) {
    if (!('caches' in window)) return 0;

    const unicas = [...new Set(
      (urls || []).filter(url =>
        typeof url === 'string' &&
        /^https?:\/\//i.test(url)
      )
    )];

    let guardadas = 0;

    try {
      const cache = await caches.open(IMAGE_CACHE);

      for (const url of unicas) {
        try {
          const existente = await cache.match(url);

          if (existente) {
            guardadas++;
            continue;
          }

          const respuesta = await fetch(url, {
            mode: 'cors'
          });

          if (!respuesta.ok) continue;

          await cache.put(url, respuesta.clone());
          guardadas++;

        } catch (error) {
          // Una imagen inaccesible no debe detener el catálogo.
          console.warn(
            '[Kprichito Offline] Imagen no guardada:',
            url
          );
        }
      }

    } catch (error) {
      console.warn(
        '[Kprichito Offline] Error guardando imágenes:',
        error
      );
    }

    return guardadas;
  }

  /* ---------- Recopilar imágenes ---------- */

  function obtenerImagenesCatalogo(productos, ofertas) {
    const urls = [];

    Object.values(productos || {}).forEach(lista => {
      if (!Array.isArray(lista)) return;

      lista.forEach(producto => {
        if (producto.imagen) urls.push(producto.imagen);
      });
    });

    (ofertas || []).forEach(par => {
      if (par.cara?.imagen) urls.push(par.cara.imagen);
      if (par.barata?.imagen) urls.push(par.barata.imagen);
    });

    return [...new Set(urls)];
  }

  /* ---------- Guardar catálogo e imágenes ---------- */

  async function guardarTodo(categorias, productos, ofertas) {
    const catalogoGuardado = await guardarCatalogo(
      categorias,
      productos
    );

    const ofertasGuardadas = await guardarOfertas(ofertas);

    const imagenes = obtenerImagenesCatalogo(
      productos,
      ofertas
    );

    const imagenesGuardadas = await guardarImagenes(imagenes);

    console.log('[Kprichito Offline] Sincronización local:', {
      catalogo: catalogoGuardado,
      ofertas: ofertasGuardadas,
      imagenes: imagenesGuardadas
    });

    return catalogoGuardado && ofertasGuardadas;
  }

  /* ---------- Estado de conexión ---------- */

  function estaSinConexion() {
    return !navigator.onLine;
  }

  /* ---------- API pública ---------- */

  window.KPRICHITO_OFFLINE = {
    guardarCatalogo,
    leerCatalogo,
    guardarOfertas,
    leerOfertas,
    guardarImagenes,
    obtenerImagenesCatalogo,
    guardarTodo,
    estaSinConexion
  };

  console.log('[Kprichito Offline] Sistema preparado.');
})();
