
/* =====================================================
   KPRICHITO · CATÁLOGO DINÁMICO DESDE SUPABASE
   Categorías, productos y actualización en tiempo real.
   ===================================================== */

function normalizarCategoria(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]/g, '');
}

window.KPRICHITO_CATEGORIAS = [];

const ICONOS_CATEGORIAS = {
  juguetes: 'fa-shapes',
  regalos: 'fa-gift',
  cumpleanos: 'fa-birthday-cake',
  escuela: 'fa-school'
};

const catalogoListo = cargarCatalogoDesdeSupabase();

async function cargarCatalogoDesdeSupabase() {
  try {
    const { data: categorias, error: errorCategorias } =
      await supabaseClient
        .from('categories')
        .select('id, name, slug, is_active, position')
        .eq('is_active', true)
        .order('position', { ascending: true })
        .order('name', { ascending: true });

    if (errorCategorias) throw errorCategorias;

    window.KPRICHITO_CATEGORIAS = categorias || [];

    const nav = document.querySelector('.sub-nav');

    if (nav) {
      nav.innerHTML = window.KPRICHITO_CATEGORIAS.map(c => {
        const icono = ICONOS_CATEGORIAS[c.slug] || 'fa-tags';

        return `
          <button
            type="button"
            class="sub-btn"
            data-cat="${c.slug}"
          >
            <i class="fas ${icono}"></i>
            <span>${escaparTextoCatalogo(c.name)}</span>
          </button>
        `;
      }).join('');

      configurarBotonesCategorias(nav);
    }

    // Crear un contenedor para cada categoría activa.
    Object.keys(PRODUCTOS).forEach(slug => {
      delete PRODUCTOS[slug];
    });

    window.KPRICHITO_CATEGORIAS.forEach(c => {
      PRODUCTOS[c.slug] = [];
    });

    const { data: productos, error: errorProductos } =
      await supabaseClient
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

    (productos || []).forEach(fila => {
      const categoria = fila.category;

      if (!Object.prototype.hasOwnProperty.call(PRODUCTOS, categoria)) {
        return;
      }

      PRODUCTOS[categoria].push({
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

    console.log(
      `[Kprichito] ${productos?.length || 0} productos recibidos.`
    );

    return true;

  } catch (error) {
    console.error('[Kprichito] Error cargando catálogo:', error);

    const grid = document.querySelector('#grid-productos');

    if (grid) {
      grid.innerHTML = `
        <p style="grid-column:1/-1;text-align:center;padding:30px;">
          No se pudo cargar el catálogo. Comprueba tu conexión.
        </p>
      `;
    }

    return false;
  }
}

function escaparTextoCatalogo(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

function configurarBotonesCategorias(nav) {
  if (nav.dataset.catalogoBound === '1') return;

  nav.dataset.catalogoBound = '1';

  nav.addEventListener('click', event => {
    const boton = event.target.closest('.sub-btn[data-cat]');

    if (!boton || !nav.contains(boton)) return;

    cambiarCategoria(boton.dataset.cat);
  });
}

// Actualización cuando cambian los productos.
supabaseClient
  .channel('kprichito-catalogo-productos')
  .on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'products'
    },
    async () => {
      await cargarCatalogoDesdeSupabase();
      actualizarVistaCatalogo();
    }
  )
  .subscribe();

// Actualización cuando se crean, renombran, activan,
// desactivan o eliminan categorías.
supabaseClient
  .channel('kprichito-catalogo-categorias')
  .on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'categories'
    },
    async () => {
      await cargarCatalogoDesdeSupabase();
      actualizarVistaCatalogo();
    }
  )
  .subscribe();

function actualizarVistaCatalogo() {
  if (typeof estado === 'undefined') return;

  const categorias = window.KPRICHITO_CATEGORIAS || [];

  if (
    !categorias.some(c => c.slug === estado.categoria)
  ) {
    estado.categoria = categorias[0]?.slug || '';
    localStorage.setItem('kp_categoria', estado.categoria);
  }

  const buscador = document.querySelector('#searchInput');
  const consulta = buscador?.value?.trim() || '';

  if (consulta && typeof aplicarBusqueda === 'function') {
    aplicarBusqueda(consulta);
  } else if (estado.seccion === 'ofertas') {
    renderOfertas();
  } else if (estado.categoria) {
    renderProductos(estado.categoria);
  }
}
