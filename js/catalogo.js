
/* =====================================================
   KPRICHITO · CATÁLOGO DINÁMICO CON MODO OFFLINE
   -----------------------------------------------------
   - Descarga categorías y productos desde Supabase.
   - Guarda una copia local en IndexedDB.
   - Permite consultar el catálogo sin Internet.
   - Recupera automáticamente los datos guardados.
   - Sincroniza al recuperar conexión.
   - Conserva los datos anteriores si falla Supabase.
   ===================================================== */

/* ---------- Normalizar categorías ---------- */

function normalizarCategoria(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]/g, '');
}

/* ---------- Variables globales ---------- */

window.KPRICHITO_CATEGORIAS = [];

const ICONOS_CATEGORIAS = {
  juguetes: 'fa-shapes',
  regalos: 'fa-gift',
  cumpleanos: 'fa-birthday-cake',
  escuela: 'fa-school'
};

let cargandoCatalogo = false;
let canalProductos = null;
let canalCategorias = null;

/* =====================================================
   INICIALIZACIÓN
   ===================================================== */

// Esperar catálogo y ofertas antes de iniciar la tienda.
const catalogoListo = (async () => {
  const resultado = await cargarCatalogoDesdeSupabase();

  if (window.ofertasListo) {
    await window.ofertasListo;
  }

  return resultado;
})();

/* =====================================================
   CARGAR CATÁLOGO DESDE SUPABASE
   ===================================================== */

async function cargarCatalogoDesdeSupabase() {
  if (cargandoCatalogo) return false;

  cargandoCatalogo = true;

  try {
    if (!navigator.onLine) {
      throw new Error('Sin conexión a Internet.');
    }

    if (typeof supabaseClient === 'undefined') {
      throw new Error('Supabase no está disponible.');
    }

    /* ---------- Consultar categorías ---------- */

    const {
      data: categorias,
      error: errorCategorias
    } = await supabaseClient
      .from('categories')
      .select('id, name, slug, is_active, position')
      .eq('is_active', true)
      .order('position', { ascending: true })
      .order('name', { ascending: true });

    if (errorCategorias) throw errorCategorias;

    /* ---------- Consultar productos ---------- */

    const {
      data: productos,
      error: errorProductos
    } = await supabaseClient
      .from('products')
      .select(`
        id,
        name,
        description,
        category,
        price_cup,
        price_usd,
        image_url,
        is_new,
        is_sold_out,
        created_at
      `)
      .order('created_at', { ascending: false });

    if (errorProductos) throw errorProductos;

    /* ---------- Preparar catálogo nuevo ---------- */

    const nuevasCategorias = categorias || [];
    const nuevosProductos = {};

    nuevasCategorias.forEach(categoria => {
      nuevosProductos[categoria.slug] = [];
    });

    (productos || []).forEach(fila => {
      const categoria = fila.category;

      if (
        !Object.prototype.hasOwnProperty.call(
          nuevosProductos,
          categoria
        )
      ) {
        return;
      }

      nuevosProductos[categoria].push({
        id: fila.id,
        nombre: fila.name || 'Producto sin nombre',
        descripcion: fila.description || '',
        categoria,
        precioCUP: Number(fila.price_cup || 0),
        precioUSD: Number(fila.price_usd || 0),
        imagen: fila.image_url || '',
        nuevo: Boolean(fila.is_new),
        agotado: Boolean(fila.is_sold_out)
      });
    });

    /* ---------- Aplicar catálogo ---------- */

    aplicarCatalogo(
      nuevasCategorias,
      nuevosProductos
    );

    /* ---------- Guardar catálogo local ---------- */

    if (window.KPRICHITO_OFFLINE) {
      await window.KPRICHITO_OFFLINE.guardarCatalogo(
        nuevasCategorias,
        nuevosProductos
      );

      // Guardar también las imágenes de los productos.
      const imagenes =
        window.KPRICHITO_OFFLINE.obtenerImagenesCatalogo(
          nuevosProductos,
          []
        );

      // No bloquear la apertura del catálogo.
      window.KPRICHITO_OFFLINE.guardarImagenes(imagenes);
    }

    console.log(
      `[Kprichito] ${productos?.length || 0} productos recibidos desde Supabase.`
    );

    return true;

  } catch (error) {
    console.warn(
      '[Kprichito] Error actualizando catálogo:',
      error
    );

    /* ---------- Recuperar catálogo local ---------- */

    try {
      const copia =
        await window.KPRICHITO_OFFLINE?.leerCatalogo();

      if (
        copia &&
        Array.isArray(copia.categorias) &&
        copia.productos
      ) {
        aplicarCatalogo(
          copia.categorias,
          copia.productos
        );

        console.log(
          '[Kprichito] Catálogo cargado desde el almacenamiento local.'
        );

        return true;
      }

    } catch (errorLocal) {
      console.error(
        '[Kprichito] Error leyendo catálogo local:',
        errorLocal
      );
    }

    /* ---------- Sin datos locales ---------- */

    const grid = document.querySelector('#grid-productos');

    if (grid) {
      grid.innerHTML = `
        <p style="grid-column:1/-1;text-align:center;padding:30px;">
          No se pudo cargar el catálogo.
          Conéctate a Internet para descargarlo por primera vez.
        </p>
      `;
    }

    return false;

  } finally {
    cargandoCatalogo = false;
  }
}

/* =====================================================
   APLICAR CATÁLOGO
   ===================================================== */

function aplicarCatalogo(categorias, productos) {
  window.KPRICHITO_CATEGORIAS = categorias || [];

  // Limpiar el objeto sin sustituir su referencia global.
  Object.keys(PRODUCTOS).forEach(slug => {
    delete PRODUCTOS[slug];
  });

  Object.entries(productos || {}).forEach(([slug, lista]) => {
    PRODUCTOS[slug] = Array.isArray(lista) ? lista : [];
  });

  crearBotonesCategorias();

  actualizarVistaCatalogo();
}

/* =====================================================
   CREAR BOTONES DE CATEGORÍAS
   ===================================================== */

function crearBotonesCategorias() {
  const nav = document.querySelector('.sub-nav');

  if (!nav) return;

  nav.innerHTML = window.KPRICHITO_CATEGORIAS.map(categoria => {
    const icono =
      ICONOS_CATEGORIAS[categoria.slug] || 'fa-tags';

    return `
      <button
        type="button"
        class="sub-btn"
        data-cat="${escaparTextoCatalogo(categoria.slug)}"
      >
        <i class="fas ${icono}"></i>
        <span>${escaparTextoCatalogo(categoria.name)}</span>
      </button>
    `;
  }).join('');

  configurarBotonesCategorias(nav);
}

/* =====================================================
   ESCAPAR TEXTO
   ===================================================== */

function escaparTextoCatalogo(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, caracter => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[caracter]);
}

/* =====================================================
   BOTONES DE CATEGORÍAS
   ===================================================== */

function configurarBotonesCategorias(nav) {
  if (nav.dataset.catalogoBound === '1') return;

  nav.dataset.catalogoBound = '1';

  nav.addEventListener('click', event => {
    const boton = event.target.closest('.sub-btn[data-cat]');

    if (!boton || !nav.contains(boton)) return;

    cambiarCategoria(boton.dataset.cat);
  });
}

/* =====================================================
   ACTUALIZAR VISTA DEL CATÁLOGO
   ===================================================== */

function actualizarVistaCatalogo() {
  if (typeof estado === 'undefined') return;

  const categorias = window.KPRICHITO_CATEGORIAS || [];

  if (
    !categorias.some(categoria =>
      categoria.slug === estado.categoria
    )
  ) {
    estado.categoria = categorias[0]?.slug || '';

    localStorage.setItem(
      'kp_categoria',
      estado.categoria
    );
  }

  const buscador = document.querySelector('#searchInput');
  const consulta = buscador?.value?.trim() || '';

  if (consulta && typeof aplicarBusqueda === 'function') {
    aplicarBusqueda(consulta);

  } else if (estado.seccion === 'ofertas') {
    if (typeof renderOfertas === 'function') {
      renderOfertas();
    }

  } else if (estado.categoria) {
    renderProductos(estado.categoria);
  }
}

/* =====================================================
   CANALES DE ACTUALIZACIÓN EN TIEMPO REAL
   ===================================================== */

function activarCanalesCatalogo() {
  if (
    typeof supabaseClient === 'undefined' ||
    !navigator.onLine
  ) {
    return;
  }

  if (!canalProductos) {
    canalProductos = supabaseClient
      .channel('kprichito-catalogo-productos')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'products'
        },
        async () => {
          console.log(
            '[Kprichito] Cambios detectados en productos.'
          );

          await cargarCatalogoDesdeSupabase();
        }
      )
      .subscribe();
  }

  if (!canalCategorias) {
    canalCategorias = supabaseClient
      .channel('kprichito-catalogo-categorias')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'categories'
        },
        async () => {
          console.log(
            '[Kprichito] Cambios detectados en categorías.'
          );

          await cargarCatalogoDesdeSupabase();
        }
      )
      .subscribe();
  }
}

/* =====================================================
   RECUPERAR INTERNET
   ===================================================== */

window.addEventListener('online', async () => {
  console.log(
    '[Kprichito] Conexión recuperada. Sincronizando catálogo.'
  );

  activarCanalesCatalogo();

  await cargarCatalogoDesdeSupabase();
});

/* =====================================================
   INICIAR CANALES
   ===================================================== */

activarCanalesCatalogo();
