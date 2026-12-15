
/* =====================================================
   KPRICHITO · OFERTAS DESDE SUPABASE
   ===================================================== */

// Lista global utilizada por app.js.
var OFERTAS = [];

// Evita que se creen varios canales Realtime.
var canalOfertas = null;

/* ---------- Normalizar una oferta ---------- */

function normalizarOferta(fila) {
  const datos = fila?.data || {};

  function normalizarArticulo(item) {
    item = item || {};

    return {
      id: item.id || '',
      precio: Number(item.precio || 0),
      imagen: item.imagen || '',
      nueva: Boolean(item.nueva),
      agotada: Boolean(item.agotada)
    };
  }

  return {
    id: datos.id || fila.id,
    cara: normalizarArticulo(datos.cara),
    barata: normalizarArticulo(datos.barata),
    position: Number(fila.position || 0)
  };
}

/* ---------- Cargar ofertas ---------- */

async function cargarOfertasDesdeSupabase() {
  try {
    const { data, error } = await supabaseClient
      .from('offers')
      .select('id, data, position')
      .order('position', { ascending: true });

    if (error) throw error;

    OFERTAS = (data || []).map(normalizarOferta);

    console.log(
      `[Kprichito] ${OFERTAS.length} parejas de ofertas cargadas desde Supabase.`
    );

    actualizarVistaOfertas();

    return true;

  } catch (error) {
    console.error(
      '[Kprichito] Error cargando ofertas:',
      error
    );

    return false;
  }
}

/* ---------- Actualizar la vista ---------- */

function actualizarVistaOfertas() {
  // La aplicación puede no haber terminado de cargar.
  if (typeof estado === 'undefined') return;

  const buscador = document.querySelector('#searchInput');
  const consulta = buscador?.value?.trim() || '';

  if (consulta && typeof aplicarBusqueda === 'function') {
    aplicarBusqueda(consulta);
    return;
  }

  if (estado.seccion === 'ofertas') {
    if (typeof renderOfertas === 'function') {
      renderOfertas();
    }
  }
}

/* ---------- Actualizaciones en tiempo real ---------- */

function activarActualizacionOfertas() {
  if (canalOfertas) return;

  canalOfertas = supabaseClient
    .channel('kprichito-ofertas')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'offers'
      },
      async () => {
        console.log(
          '[Kprichito] Cambios detectados en las ofertas.'
        );

        await cargarOfertasDesdeSupabase();
      }
    )
    .subscribe((status) => {
      console.log(
        '[Kprichito] Estado del canal de ofertas:',
        status
      );
    });
}

/* ---------- Inicio ---------- */

// Cargar las ofertas al abrir la tienda.
cargarOfertasDesdeSupabase();

// Escuchar cambios realizados desde el panel de administración.
activarActualizacionOfertas();
