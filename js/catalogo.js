
/* =====================================================
   KPRICHITO · Cargador del catálogo desde Supabase
   ===================================================== */

// Normaliza categorías: "Cumpleaños" → "cumpleanos"
function normalizarCategoria(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9_-]/g, '');
}

const catalogoListo = cargarCatalogoDesdeSupabase();

async function cargarCatalogoDesdeSupabase() {
  try {
    const { data, error } = await supabaseClient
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

    if (error) throw error;

    // Vaciar las categorías antes de cargar los productos actuales.
    Object.keys(PRODUCTOS).forEach(categoria => {
      PRODUCTOS[categoria].splice(0);
    });

    // Incorporar los productos de Supabase.
    (data || []).forEach(fila => {
      const categoria = normalizarCategoria(fila.category);

      if (!PRODUCTOS[categoria]) {
        console.warn(
          '[Kprichito] Categoría no reconocida:',
          fila.category
        );
        return;
      }

      PRODUCTOS[categoria].push({
        id: fila.id,
        nombre: fila.name || 'Producto sin nombre',
        descripcion: fila.description || '',
        categoria: categoria,
        precioCUP: Number(fila.price_cup || 0),
        precioUSD: Number(fila.price_usd || 0),
        imagen: fila.image_url || '',
        nuevo: Boolean(fila.is_new),
        agotado: Boolean(fila.is_sold_out)
      });
    });

    console.log(
      `[Kprichito] ${data?.length || 0} productos recibidos desde Supabase.`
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

// Actualización automática cuando cambien los productos.
const canalCatalogo = supabaseClient
  .channel('kprichito-catalogo')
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

function actualizarVistaCatalogo() {
  if (typeof estado === 'undefined') return;

  const buscador = document.querySelector('#searchInput');
  const consulta = buscador?.value?.trim() || '';

  if (consulta && typeof aplicarBusqueda === 'function') {
    aplicarBusqueda(consulta);
  } else if (estado.seccion === 'ofertas') {
    renderOfertas();
  } else {
    renderProductos(estado.categoria);
  }
}
