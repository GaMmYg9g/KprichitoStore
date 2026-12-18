
/* =====================================================
   KPRICHITO · OFERTAS CON SOPORTE OFFLINE
   -----------------------------------------------------
   - Carga ofertas desde Supabase.
   - Guarda una copia local en IndexedDB.
   - Recupera las ofertas sin Internet.
   - Actualiza las ofertas al recuperar conexión.
   ===================================================== */

// Lista global utilizada por app.js.
var OFERTAS = [];

// Evitar canales Realtime duplicados.
var canalOfertas = null;

// Evitar cargas simultáneas.
let cargandoOfertas = false;

/* =====================================================
   NORMALIZAR OFERTA
   ===================================================== */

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

/* =====================================================
   CARGAR OFERTAS
   ===================================================== */

async function cargarOfertasDesdeSupabase() {
  if (cargandoOfertas) return false;

  cargandoOfertas = true;

  try {
    if (!navigator.onLine) {
      throw new Error('Sin conexión a Internet.');
    }

    if (typeof supabaseClient === 'undefined') {
      throw new Error('Supabase no está disponible.');
    }

    const { data, error } = await supabaseClient
      .from('offers')
      .select('id, data, position')
      .order('position', { ascending: true });

    if (error) throw error;

    // Preparar antes de sustituir los datos actuales.
    const nuevasOfertas = (data || []).map(normalizarOferta);

    OFERTAS = nuevasOfertas;

    // Guardar copia local.
    if (window.KPRICHITO_OFFLINE) {
      await window.KPRICHITO_OFFLINE.guardarOfertas(
        nuevasOfertas
      );

      const imagenes =
        window.KPRICHITO_OFFLINE.obtenerImagenesCatalogo(
          {},
          nuevasOfertas
        );

      // No bloquear la actualización de la tienda.
      window.KPRICHITO_OFFLINE.guardarImagenes(imagenes);
    }

    console.log(
      `[Kprichito] ${OFERTAS.length} ofertas cargadas desde Supabase.`
    );

    actualizarVistaOfertas();

    return true;

  } catch (error) {
    console.warn(
      '[Kprichito] No se pudieron actualizar las ofertas:',
      error
    );

    // Intentar recuperar la copia guardada.
    try {
      const copia =
        await window.KPRICHITO_OFFLINE?.leerOfertas();

      if (Array.isArray(copia)) {
        OFERTAS = copia;

        console.log(
          '[Kprichito] Ofertas recuperadas del almacenamiento local.'
        );

        actualizarVistaOfertas();

        return true;
      }

    } catch (errorLocal) {
      console.error(
        '[Kprichito] Error recuperando ofertas locales:',
        errorLocal
      );
    }

    // Si no hay copia local, no borrar una lista anterior.
    return false;

  } finally {
    cargandoOfertas = false;
  }
}

/* =====================================================
   ACTUALIZAR VISTA
   ===================================================== */

function actualizarVistaOfertas() {
  if (typeof estado === 'undefined') return;

  const buscador = document.querySelector('#searchInput');
  const consulta = buscador?.value?.trim() || '';

  if (consulta && typeof aplicarBusqueda === 'function') {
    aplicarBusqueda(consulta);
    return;
  }

  if (
    estado.seccion === 'ofertas' &&
    typeof renderOfertas === 'function'
  ) {
    renderOfertas();
  }
}

/* =====================================================
   ACTUALIZACIONES EN TIEMPO REAL
   ===================================================== */

function activarActualizacionOfertas() {
  if (canalOfertas) return;

  if (
    typeof supabaseClient === 'undefined' ||
    !navigator.onLine
  ) {
    return;
  }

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
    .subscribe(status => {
      console.log(
        '[Kprichito] Estado del canal de ofertas:',
        status
      );
    });
}

/* =====================================================
   INICIALIZACIÓN
   ===================================================== */

// Esta promesa permite que el catálogo espere también
// a que las ofertas terminen de cargar.
window.ofertasListo = cargarOfertasDesdeSupabase();

// Escuchar cambios realizados desde el administrador.
activarActualizacionOfertas();

/* =====================================================
   RECUPERAR CONEXIÓN
   ===================================================== */

window.addEventListener('online', async () => {
  console.log('[Kprichito] Actualizando ofertas al recuperar Internet.');

  activarActualizacionOfertas();

  await cargarOfertasDesdeSupabase();
});
