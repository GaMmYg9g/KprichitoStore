/* =====================================================
   KPRICHITO · Cargador del catálogo desde Supabase
   ===================================================== */

const catalogoListo = cargarCatalogoDesdeSupabase();

async function cargarCatalogoDesdeSupabase() {
  try {
    const [productosResp, ofertasResp] = await Promise.all([
      supabaseClient
        .from('products')
        .select('id, category, data, position')
        .order('position', { ascending: true }),

      supabaseClient
        .from('offers')
        .select('id, data, position')
        .order('position', { ascending: true })
    ]);

    if (productosResp.error) throw productosResp.error;
    if (ofertasResp.error) throw ofertasResp.error;

    // Limpiar los contenedores antiguos.
    Object.keys(PRODUCTOS).forEach(categoria => {
      PRODUCTOS[categoria].splice(0);
    });

    // Organizar los productos por categoría.
    productosResp.data.forEach(fila => {
      const categoria = String(fila.category || '').toLowerCase();
      if (!PRODUCTOS[categoria]) return;

      PRODUCTOS[categoria].push({
        ...fila.data,
        id: fila.id,
        categoria,
        agotado: Boolean(fila.data?.agotado)
      });
    });

    // Convertir las ofertas guardadas en pares para
    // conservar la presentación actual.
    const ofertas = ofertasResp.data.map(fila => ({
      ...fila.data,
      id: fila.id,
      agotada: Boolean(
        fila.data?.agotada ?? fila.data?.agotado ?? false
      )
    }));

    const pares = [];

    for (let i = 0; i < ofertas.length; i += 2) {
      pares.push({
        id: `par-${i + 1}`,
        cara: ofertas[i],
        barata: ofertas[i + 1] || ofertas[i]
      });
    }

    OFERTAS.splice(0, OFERTAS.length, ...pares);

    console.log('[Kprichito] Catálogo cargado desde Supabase.');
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

// Actualizar el catálogo cuando haya cambios en Supabase.
const canalCatalogo = supabaseClient
  .channel('kprichito-catalogo')
  .on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'products' },
    async () => {
      await cargarCatalogoDesdeSupabase();
      actualizarVistaCatalogo();
    }
  )
  .on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'offers' },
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