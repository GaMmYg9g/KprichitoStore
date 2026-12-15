
/* =========================================================
   KPRICHITO · PANEL DE ADMINISTRACIÓN
   Compatible con la tabla products de Supabase.
   Productos: crear, editar, eliminar, cambiar estado
   y subir imágenes.
   Recuperación de contraseña.
   ========================================================= */

(() => {
  'use strict';

  const BUCKET = 'product-images';
  const URL_ADMIN =
    'https://gammyg9g.github.io/KprichitoStore/admin.html';

  const CATEGORIAS = [
    { value: 'juguetes', label: 'Juguetes' },
    { value: 'regalos', label: 'Regalos' },
    { value: 'cumpleanos', label: 'Cumpleaños' },
    { value: 'escuela', label: 'Escuela' }
  ];

  const $ = selector => document.querySelector(selector);

  const state = {
    productos: [],
    editandoId: null,
    imagenActual: '',
    archivoImagen: null,
    recuperacionActiva: false
  };

  /* =========================================================
     UTILIDADES
     ========================================================= */

  function mostrarMensaje(texto, tipo = 'info') {
    const el = $('#adminMessage');

    if (!el) {
      alert(texto);
      return;
    }

    el.textContent = texto;
    el.className = `admin-message ${tipo}`;
    el.hidden = false;
  }

  function ocultarMensaje() {
    const el = $('#adminMessage');
    if (el) el.hidden = true;
  }

  function escapar(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[c]);
  }

  function generarUUID() {
    if (crypto.randomUUID) {
      return crypto.randomUUID();
    }

    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
      /[xy]/g,
      c => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      }
    );
  }

  function validarCliente() {
    if (!window.supabaseClient) {
      throw new Error(
        'No se encontró supabaseClient. Revisa js/supabase-config.js.'
      );
    }
  }

  function setBusy(busy, texto) {
    const btn = $('#saveProductBtn');
    if (!btn) return;

    btn.disabled = busy;
    btn.textContent = busy
      ? (texto || 'Guardando…')
      : (state.editandoId
        ? 'Guardar cambios'
        : 'Crear producto');
  }

  function etiquetaCategoria(value) {
    return CATEGORIAS.find(c => c.value === value)?.label ||
      value ||
      'Sin categoría';
  }

  /* =========================================================
     LOGIN Y ADMINISTRADORES
     ========================================================= */

  function mostrarLogin() {
    const login = $('#adminLogin');
    const panel = $('#adminPanel');

    if (login) login.hidden = false;
    if (panel) panel.hidden = true;

    const loginSection = $('#loginSection');
    const resetSection = $('#resetPasswordSection');

    if (loginSection) loginSection.hidden = false;
    if (resetSection) resetSection.hidden = true;
  }

  function mostrarPanel(email) {
    const login = $('#adminLogin');
    const panel = $('#adminPanel');

    if (login) login.hidden = true;
    if (panel) panel.hidden = false;

    const emailEl = $('#adminEmail');
    if (emailEl) emailEl.textContent = email;
  }

  function mostrarFormularioRecuperacion() {
    state.recuperacionActiva = true;

    const login = $('#adminLogin');
    const panel = $('#adminPanel');
    const loginSection = $('#loginSection');
    const resetSection = $('#resetPasswordSection');

    if (login) login.hidden = false;
    if (panel) panel.hidden = true;
    if (loginSection) loginSection.hidden = true;
    if (resetSection) resetSection.hidden = false;

    ocultarMensaje();
  }

  function volverAlLogin() {
    state.recuperacionActiva = false;

    const resetSection = $('#resetPasswordSection');
    const loginSection = $('#loginSection');

    if (resetSection) resetSection.hidden = true;
    if (loginSection) loginSection.hidden = false;

    mostrarLogin();
  }

  async function comprobarAdmin() {
    validarCliente();

    const { data: authData, error: authError } =
      await supabaseClient.auth.getSession();

    if (authError) throw authError;

    const user = authData?.session?.user;

    if (!user) {
      mostrarLogin();
      return false;
    }

    const { data, error } = await supabaseClient
      .from('store_admins')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      await supabaseClient.auth.signOut();

      mostrarMensaje(
        'Esta cuenta no tiene permisos de administrador.',
        'error'
      );

      mostrarLogin();
      return false;
    }

    mostrarPanel(user.email || 'Administrador');
    await cargarProductos();

    return true;
  }

  async function iniciarSesion(event) {
    event.preventDefault();
    ocultarMensaje();

    const email = $('#loginEmail')?.value.trim();
    const password = $('#loginPassword')?.value;
    const btn = $('#loginBtn');

    if (!email || !password) {
      mostrarMensaje(
        'Escribe tu correo y contraseña.',
        'error'
      );
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Entrando…';
    }

    try {
      const { error } =
        await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      await comprobarAdmin();

    } catch (error) {
      mostrarMensaje(
        error.message || 'No se pudo iniciar sesión.',
        'error'
      );
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Iniciar sesión';
      }
    }
  }

  async function cerrarSesion() {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      mostrarMensaje(error.message, 'error');
      return;
    }

    state.productos = [];
    mostrarLogin();
    mostrarMensaje('Sesión cerrada.', 'success');
  }

  /* =========================================================
     RECUPERACIÓN DE CONTRASEÑA
     ========================================================= */

  async function solicitarRecuperacion() {
    ocultarMensaje();

    const email = $('#loginEmail')?.value.trim();
    const btn = $('#forgotPasswordBtn');

    if (!email) {
      mostrarMensaje(
        'Escribe tu correo en el campo de inicio de sesión.',
        'error'
      );
      $('#loginEmail')?.focus();
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Enviando…';
    }

    try {
      const { error } =
        await supabaseClient.auth.resetPasswordForEmail(email, {
          redirectTo: URL_ADMIN
        });

      if (error) throw error;

      mostrarMensaje(
        'Si el correo está registrado, recibirás un enlace de recuperación. Revisa también la carpeta de spam.',
        'success'
      );

    } catch (error) {
      mostrarMensaje(
        error.message || 'No se pudo enviar el correo.',
        'error'
      );
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '¿Olvidaste tu contraseña?';
      }
    }
  }

  async function guardarNuevaPassword(event) {
    event.preventDefault();
    ocultarMensaje();

    const password = $('#newPassword')?.value || '';
    const confirmacion =
      $('#confirmNewPassword')?.value || '';

    const btn = $('#saveNewPasswordBtn');

    if (password.length < 6) {
      mostrarMensaje(
        'La contraseña debe tener al menos 6 caracteres.',
        'error'
      );
      return;
    }

    if (password !== confirmacion) {
      mostrarMensaje(
        'Las contraseñas no coinciden.',
        'error'
      );
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Actualizando…';
    }

    try {
      const { error } = await supabaseClient.auth.updateUser({
        password
      });

      if (error) throw error;

      $('#newPassword').value = '';
      $('#confirmNewPassword').value = '';

      const { error: logoutError } =
        await supabaseClient.auth.signOut();

      if (logoutError) throw logoutError;

      volverAlLogin();

      mostrarMensaje(
        'Contraseña actualizada correctamente. Ya puedes iniciar sesión.',
        'success'
      );

    } catch (error) {
      mostrarMensaje(
        error.message || 'No se pudo actualizar la contraseña.',
        'error'
      );
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Guardar nueva contraseña';
      }
    }
  }

  async function cancelarRecuperacion() {
    try {
      await supabaseClient.auth.signOut();
    } catch (error) {
      console.error('[Kprichito Admin]', error);
    }

    $('#newPassword').value = '';
    $('#confirmNewPassword').value = '';

    volverAlLogin();
    ocultarMensaje();
  }

  /* =========================================================
     PRODUCTOS: LECTURA
     ========================================================= */

  async function cargarProductos() {
    const list = $('#productsList');

    if (list) {
      list.innerHTML =
        '<p class="admin-muted">Cargando productos…</p>';
    }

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
        created_at,
        updated_at
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;

    state.productos = (data || []).map(row => ({
      id: row.id,
      nombre: row.name,
      descripcion: row.description || '',
      category: row.category,
      precioCUP: Number(row.price_cup || 0),
      precioUSD: row.price_usd == null
        ? ''
        : Number(row.price_usd),
      imagen: row.image_url || '',
      nuevo: Boolean(row.is_new),
      agotado: Boolean(row.is_sold_out),
      created_at: row.created_at,
      updated_at: row.updated_at
    }));

    renderProductos();
  }

  function renderProductos() {
    const list = $('#productsList');
    if (!list) return;

    const filtro =
      ($('#filterCategory')?.value || '').toLowerCase();

    const busqueda =
      ($('#filterProducts')?.value || '')
        .trim()
        .toLowerCase();

    const encontrados = state.productos.filter(p => {
      const coincideCategoria =
        !filtro || p.category === filtro;

      const texto =
        `${p.nombre || ''} ${p.descripcion || ''}`
          .toLowerCase();

      return coincideCategoria && texto.includes(busqueda);
    });

    if (!encontrados.length) {
      list.innerHTML =
        '<p class="admin-muted">No hay productos que coincidan.</p>';
      return;
    }

    list.innerHTML = encontrados.map(p => `
      <article class="admin-product">
        <img
          src="${escapar(p.imagen)}"
          alt=""
          onerror="this.style.visibility='hidden'"
        >

        <div class="admin-product-info">
          <strong>
            ${escapar(p.nombre || 'Producto sin nombre')}
          </strong>

          <span>
            ${escapar(etiquetaCategoria(p.category))}
            · $${p.precioCUP.toLocaleString('es')} CUP
          </span>

          ${p.precioUSD !== ''
            ? `<span>$${Number(p.precioUSD).toLocaleString('es')} USD</span>`
            : ''
          }

          <span class="${p.agotado ? 'status-out' : 'status-in'}">
            ${p.agotado ? 'Agotado' : 'Disponible'}
          </span>

          ${p.nuevo ? '<span>Nuevo</span>' : ''}
        </div>

        <div class="admin-product-actions">
          <button type="button" data-edit="${escapar(p.id)}">
            Editar
          </button>

          <button type="button" data-toggle="${escapar(p.id)}">
            ${p.agotado ? 'Marcar disponible' : 'Marcar agotado'}
          </button>

          <button
            type="button"
            class="danger"
            data-delete="${escapar(p.id)}">
            Eliminar
          </button>
        </div>
      </article>
    `).join('');

    list.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        editarProducto(btn.dataset.edit);
      });
    });

    list.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        cambiarEstado(btn.dataset.toggle);
      });
    });

    list.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => {
        eliminarProducto(btn.dataset.delete);
      });
    });
  }

  /* =========================================================
     PRODUCTOS: FORMULARIO
     ========================================================= */

  function limpiarFormulario() {
    $('#productForm')?.reset();

    state.editandoId = null;
    state.imagenActual = '';
    state.archivoImagen = null;

    const idInput = $('#productId');
    if (idInput) idInput.value = '';

    const preview = $('#imagePreview');

    if (preview) {
      preview.src = '';
      preview.hidden = true;
    }

    const status = $('#productStatus');
    if (status) status.value = 'disponible';

    const title = $('#formTitle');
    if (title) title.textContent = 'Crear producto';

    const btn = $('#saveProductBtn');
    if (btn) btn.textContent = 'Crear producto';

    const cancel = $('#cancelEditBtn');
    if (cancel) cancel.hidden = true;

    ocultarMensaje();
  }

  function editarProducto(id) {
    const p = state.productos.find(item => item.id === id);
    if (!p) return;

    state.editandoId = p.id;
    state.imagenActual = p.imagen || '';
    state.archivoImagen = null;

    $('#productId').value = p.id;
    $('#productName').value = p.nombre || '';
    $('#productCategory').value = p.category || 'juguetes';
    $('#productPrice').value = p.precioCUP;

    $('#productDescription').value = p.descripcion || '';
    $('#productNew').checked = p.nuevo;

    $('#productStatus').value =
      p.agotado ? 'agotado' : 'disponible';

    const precioUSD = $('#productPriceUSD');
    if (precioUSD) {
      precioUSD.value = p.precioUSD === '' ? '' : p.precioUSD;
    }

    const preview = $('#imagePreview');

    if (preview && p.imagen) {
      preview.src = p.imagen;
      preview.hidden = false;
    }

    const title = $('#formTitle');
    if (title) title.textContent = 'Editar producto';

    const btn = $('#saveProductBtn');
    if (btn) btn.textContent = 'Guardar cambios';

    const cancel = $('#cancelEditBtn');
    if (cancel) cancel.hidden = false;

    ocultarMensaje();

    $('#productForm')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  /* =========================================================
     FOTOGRAFÍAS
     ========================================================= */

  async function subirImagen(file, productId) {
    const extension =
      (file.name.split('.').pop() || 'jpg')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    const path =
      `${productId}/${Date.now()}.${extension}`;

    const { error } = await supabaseClient.storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || 'image/jpeg'
      });

    if (error) throw error;

    const { data } = supabaseClient.storage
      .from(BUCKET)
      .getPublicUrl(path);

    return data.publicUrl;
  }

  function configurarSelectorImagen() {
    const input = $('#productImage');
    if (!input) return;

    input.addEventListener('change', () => {
      const file = input.files?.[0] || null;

      state.archivoImagen = file;

      if (!file) return;

      if (!file.type.startsWith('image/')) {
        mostrarMensaje(
          'El archivo seleccionado no es una imagen.',
          'error'
        );

        input.value = '';
        state.archivoImagen = null;
        return;
      }

      if (file.size > 8 * 1024 * 1024) {
        mostrarMensaje(
          'La imagen supera 8 MB. Selecciona una más pequeña.',
          'error'
        );

        input.value = '';
        state.archivoImagen = null;
        return;
      }

      const preview = $('#imagePreview');

      if (preview) {
        preview.src = URL.createObjectURL(file);
        preview.hidden = false;
      }
    });
  }

  /* =========================================================
     PRODUCTOS: GUARDAR
     ========================================================= */

  async function guardarProducto(event) {
    event.preventDefault();
    ocultarMensaje();

    const nombre = $('#productName')?.value.trim();
    const category = $('#productCategory')?.value;
    const precio = Number($('#productPrice')?.value);

    const precioUSDInput = $('#productPriceUSD');
    const precioUSDTexto = precioUSDInput?.value.trim() || '';

    const precioUSD = precioUSDTexto === ''
      ? null
      : Number(precioUSDTexto);

    if (!nombre || !category ||
        !Number.isFinite(precio) || precio < 0) {
      mostrarMensaje(
        'Completa el nombre, la sección y un precio CUP válido.',
        'error'
      );
      return;
    }

    if (
      precioUSD !== null &&
      (!Number.isFinite(precioUSD) || precioUSD < 0)
    ) {
      mostrarMensaje('El precio USD no es válido.', 'error');
      return;
    }

    const id = state.editandoId || generarUUID();

    setBusy(true, 'Guardando…');

    try {
      let imagen = state.imagenActual;

      if (state.archivoImagen) {
        imagen = await subirImagen(state.archivoImagen, id);
      }

      if (!imagen) {
        throw new Error(
          'Selecciona una fotografía para el producto.'
        );
      }

      const payload = {
        id,
        name: nombre,
        description:
          $('#productDescription')?.value.trim() || '',
        category,
        price_cup: precio,
        price_usd: precioUSD,
        image_url: imagen,
        is_new: Boolean($('#productNew')?.checked),
        is_sold_out:
          $('#productStatus')?.value === 'agotado',
        updated_at: new Date().toISOString()
      };

      const { error } = await supabaseClient
        .from('products')
        .upsert(payload, { onConflict: 'id' });

      if (error) throw error;

      const estabaEditando = Boolean(state.editandoId);

      limpiarFormulario();

      mostrarMensaje(
        estabaEditando
          ? 'Producto actualizado correctamente.'
          : 'Producto creado correctamente.',
        'success'
      );

      await cargarProductos();

    } catch (error) {
      console.error('[Kprichito Admin]', error);

      mostrarMensaje(
        error.message || 'No se pudo guardar el producto.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  /* =========================================================
     CAMBIAR DISPONIBILIDAD
     ========================================================= */

  async function cambiarEstado(id) {
    const p = state.productos.find(item => item.id === id);
    if (!p) return;

    const nuevoEstado = !p.agotado;

    const { error } = await supabaseClient
      .from('products')
      .update({
        is_sold_out: nuevoEstado,
        updated_at: new Date().toISOString()
      })
      .eq('id', id);

    if (error) {
      mostrarMensaje(
        error.message || 'No se pudo cambiar el estado.',
        'error'
      );
      return;
    }

    mostrarMensaje(
      nuevoEstado
        ? 'Producto marcado como agotado.'
        : 'Producto disponible nuevamente.',
      'success'
    );

    await cargarProductos();
  }

  /* =========================================================
     ELIMINAR PRODUCTOS
     ========================================================= */

  async function eliminarProducto(id) {
    const producto = state.productos.find(item => item.id === id);
    if (!producto) return;

    const confirmar = window.confirm(
      `¿Seguro que deseas eliminar "${producto.nombre}"?\n\n` +
      'Esta acción no se puede deshacer.'
    );

    if (!confirmar) return;

    const botones = Array.from(
      document.querySelectorAll('[data-delete]')
    ).filter(btn => btn.dataset.delete === id);

    botones.forEach(btn => {
      btn.disabled = true;
      btn.textContent = 'Eliminando…';
    });

    try {
      const { error } = await supabaseClient
        .from('products')
        .delete()
        .eq('id', id);

      if (error) throw error;

      state.productos = state.productos.filter(
        item => item.id !== id
      );

      renderProductos();

      mostrarMensaje(
        `Producto "${producto.nombre}" eliminado correctamente.`,
        'success'
      );

      if (state.editandoId === id) {
        limpiarFormulario();
      }

    } catch (error) {
      console.error('[Kprichito Admin] Error eliminando producto:', error);

      mostrarMensaje(
        error.message || 'No se pudo eliminar el producto.',
        'error'
      );

      try {
        await cargarProductos();
      } catch (reloadError) {
        console.error(
          '[Kprichito Admin] Error recargando productos:',
          reloadError
        );
      }
    }
  }

  /* =========================================================
     CATEGORÍAS Y FILTROS
     ========================================================= */

  function configurarCategorias() {
    const select = $('#productCategory');
    const filter = $('#filterCategory');

    if (select) {
      select.innerHTML = CATEGORIAS.map(c =>
        `<option value="${c.value}">${c.label}</option>`
      ).join('');
    }

    if (filter) {
      filter.innerHTML =
        '<option value="">Todas las secciones</option>' +
        CATEGORIAS.map(c =>
          `<option value="${c.value}">${c.label}</option>`
        ).join('');
    }
  }

  /* =========================================================
     RECUPERACIÓN Y EVENTOS DE AUTENTICACIÓN
     ========================================================= */

  function configurarRecuperacion() {
    $('#forgotPasswordBtn')?.addEventListener(
      'click',
      solicitarRecuperacion
    );

    $('#resetPasswordForm')?.addEventListener(
      'submit',
      guardarNuevaPassword
    );

    $('#cancelResetPasswordBtn')?.addEventListener(
      'click',
      cancelarRecuperacion
    );
  }

  function escucharAutenticacion() {
    supabaseClient.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') {
        mostrarFormularioRecuperacion();
        return;
      }

      if (event === 'SIGNED_OUT' &&
          !state.recuperacionActiva) {
        mostrarLogin();
      }
    });
  }

  /* =========================================================
     INICIALIZACIÓN
     ========================================================= */

  function iniciar() {
    try {
      validarCliente();
      configurarCategorias();

      $('#loginForm')?.addEventListener(
        'submit',
        iniciarSesion
      );

      $('#logoutBtn')?.addEventListener(
        'click',
        cerrarSesion
      );

      $('#productForm')?.addEventListener(
        'submit',
        guardarProducto
      );

      $('#cancelEditBtn')?.addEventListener(
        'click',
        limpiarFormulario
      );

      $('#newProductBtn')?.addEventListener('click', () => {
        limpiarFormulario();

        $('#productForm')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      });

      $('#filterCategory')?.addEventListener(
        'change',
        renderProductos
      );

      $('#filterProducts')?.addEventListener(
        'input',
        renderProductos
      );

      configurarSelectorImagen();
      configurarRecuperacion();
      escucharAutenticacion();

      const hash = new URLSearchParams(
        window.location.hash.replace(/^#/, '')
      );

      const search = new URLSearchParams(
        window.location.search
      );

      const enlaceRecuperacion =
        hash.get('type') === 'recovery' ||
        search.has('code');

      if (enlaceRecuperacion) {
        mostrarFormularioRecuperacion();
      } else {
        comprobarAdmin().catch(error => {
          console.error('[Kprichito Admin]', error);

          mostrarMensaje(
            error.message || 'No se pudo comprobar la sesión.',
            'error'
          );

          mostrarLogin();
        });
      }

    } catch (error) {
      console.error('[Kprichito Admin]', error);

      mostrarMensaje(
        error.message || 'Error inicializando el panel.',
        'error'
      );
    }
  }

  document.addEventListener('DOMContentLoaded', iniciar);

})();
