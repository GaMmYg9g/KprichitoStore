
/* =========================================================
   KPRICHITO · PANEL DE ADMINISTRACIÓN
   Productos: crear, editar, cambiar estado y subir imágenes.
   Recuperación de contraseña dentro de admin.html.
   Requiere: supabase-config.js cargado antes que este archivo.
   ========================================================= */

(() => {
  'use strict';

  const BUCKET = 'product-images';
  const URL_ADMIN = 'https://gammyg9g.github.io/KprichitoStore/admin.html';

  const CATEGORIAS = [
    { value: 'juguetes', label: 'Juguetes' },
    { value: 'regalos', label: 'Regalos' },
    { value: 'cumpleanos', label: 'Cumpleaños' },
    { value: 'escuela', label: 'Escuela' }
  ];

  const $ = (selector) => document.querySelector(selector);

  const state = {
    productos: [],
    editandoId: null,
    imagenActual: '',
    archivoImagen: null,
    recuperacionActiva: false
  };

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

  function setBusy(busy, texto) {
    const btn = $('#saveProductBtn');
    if (!btn) return;

    btn.disabled = busy;
    btn.textContent = busy
      ? (texto || 'Guardando…')
      : (state.editandoId ? 'Guardar cambios' : 'Crear producto');
  }

  function escapar(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[c]);
  }

  function slug(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 36) || 'producto';
  }

  function generarId(nombre) {
    const sufijo = (crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10));

    return `${slug(nombre)}-${sufijo}`;
  }

  function validarCliente() {
    if (!window.supabaseClient) {
      throw new Error(
        'No se encontró supabaseClient. Revisa js/supabase-config.js.'
      );
    }
  }

  /* =========================================================
     LOGIN Y SESIÓN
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

    const loginSection = $('#loginSection');
    const resetSection = $('#resetPasswordSection');
    const panel = $('#adminPanel');
    const login = $('#adminLogin');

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
      mostrarMensaje('Escribe tu correo y contraseña.', 'error');
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Entrando…';
    }

    try {
      const { error } = await supabaseClient.auth.signInWithPassword({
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
    state.recuperacionActiva = false;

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
        'Escribe tu correo electrónico en el campo de inicio de sesión.',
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
      const { error } = await supabaseClient.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: URL_ADMIN
        }
      );

      if (error) throw error;

      mostrarMensaje(
        'Si el correo está registrado, recibirás un enlace para cambiar tu contraseña. Revisa también la carpeta de spam.',
        'success'
      );

    } catch (error) {
      mostrarMensaje(
        error.message || 'No se pudo enviar el correo de recuperación.',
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
    const confirmacion = $('#confirmNewPassword')?.value || '';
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

      state.recuperacionActiva = false;

      const { error: logoutError } =
        await supabaseClient.auth.signOut();

      if (logoutError) throw logoutError;

      volverAlLogin();

      mostrarMensaje(
        '¡Contraseña actualizada correctamente! Ya puedes iniciar sesión con tu nueva contraseña.',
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
    state.recuperacionActiva = false;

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
     PRODUCTOS
     ========================================================= */

  async function cargarProductos() {
    const list = $('#productsList');

    if (list) {
      list.innerHTML =
        '<p class="admin-muted">Cargando productos…</p>';
    }

    const { data, error } = await supabaseClient
      .from('products')
      .select('id, category, data, position, updated_at')
      .order('position', { ascending: true })
      .order('updated_at', { ascending: false });

    if (error) throw error;

    state.productos = (data || []).map(row => ({
      id: row.id,
      category: row.category,
      position: row.position || 0,
      ...(row.data || {}),
      agotado: Boolean(row.data?.agotado)
    }));

    renderProductos();
  }

  function renderProductos() {
    const list = $('#productsList');
    if (!list) return;

    const filtro = ($('#filterCategory')?.value || '').toLowerCase();
    const busqueda = ($('#filterProducts')?.value || '')
      .trim()
      .toLowerCase();

    const encontrados = state.productos.filter(p => {
      const coincideCategoria = !filtro || p.category === filtro;
      const texto =
        `${p.nombre || ''} ${p.descripcion || ''}`.toLowerCase();

      return coincideCategoria && texto.includes(busqueda);
    });

    if (!encontrados.length) {
      list.innerHTML =
        '<p class="admin-muted">No hay productos que coincidan.</p>';
      return;
    }

    list.innerHTML = encontrados.map(p => `
      <article class="admin-product">
        <img src="${escapar(p.imagen || '')}" alt=""
          onerror="this.style.visibility='hidden'">

        <div class="admin-product-info">
          <strong>${escapar(p.nombre || 'Producto sin nombre')}</strong>

          <span>
            ${escapar(etiquetaCategoria(p.category))} ·
            $${Number(p.precioCUP || 0).toLocaleString('es')}
          </span>

          <span class="${p.agotado ? 'status-out' : 'status-in'}">
            ${p.agotado ? 'Agotado' : 'Disponible'}
          </span>
        </div>

        <div class="admin-product-actions">
          <button type="button" data-edit="${escapar(p.id)}">
            Editar
          </button>

          <button type="button" data-toggle="${escapar(p.id)}">
            ${p.agotado ? 'Marcar disponible' : 'Marcar agotado'}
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
  }

  function etiquetaCategoria(value) {
    return CATEGORIAS.find(c => c.value === value)?.label ||
      value ||
      'Sin categoría';
  }

  function limpiarFormulario() {
    const form = $('#productForm');
    if (form) form.reset();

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
    $('#productSubcategory').value = p.categoria || '';
    $('#productGroup').value = p.productoMadre || '';
    $('#productPrice').value = Number(p.precioCUP || 0);
    $('#productDescription').value = p.descripcion || '';
    $('#productNew').checked = Boolean(p.nuevo);
    $('#productStatus').value =
      p.agotado ? 'agotado' : 'disponible';

    const preview = $('#imagePreview');

    if (preview && p.imagen) {
      preview.src = p.imagen;
      preview.hidden = false;
    }

    $('#formTitle').textContent = 'Editar producto';
    $('#saveProductBtn').textContent = 'Guardar cambios';
    $('#cancelEditBtn').hidden = false;

    ocultarMensaje();

    $('#productForm')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  async function subirImagen(file, productId) {
    const extension = (file.name.split('.').pop() || 'jpg')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    const path = `${productId}/${Date.now()}.${extension}`;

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

  async function guardarProducto(event) {
    event.preventDefault();
    ocultarMensaje();

    const nombre = $('#productName').value.trim();
    const category = $('#productCategory').value;
    const precio = Number($('#productPrice').value);

    if (!nombre || !category ||
        !Number.isFinite(precio) || precio < 0) {
      mostrarMensaje(
        'Completa el nombre, la sección y un precio válido.',
        'error'
      );
      return;
    }

    const id = state.editandoId || generarId(nombre);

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

      const producto = {
        nombre,
        categoria:
          $('#productSubcategory').value.trim() || category,
        productoMadre: $('#productGroup').value.trim() || '',
        precioCUP: precio,
        imagen,
        descripcion: $('#productDescription').value.trim(),
        nuevo: $('#productNew').checked,
        agotado: $('#productStatus').value === 'agotado'
      };

      const payload = {
        id,
        category,
        data: producto,
        updated_at: new Date().toISOString()
      };

      const { error } = await supabaseClient
        .from('products')
        .upsert(payload, { onConflict: 'id' });

      if (error) throw error;

      mostrarMensaje(
        state.editandoId
          ? 'Producto actualizado correctamente.'
          : 'Producto creado correctamente.',
        'success'
      );

      limpiarFormulario();
      await cargarProductos();

    } catch (error) {
      mostrarMensaje(
        error.message || 'No se pudo guardar el producto.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  async function cambiarEstado(id) {
    const p = state.productos.find(item => item.id === id);
    if (!p) return;

    const nuevoEstado = !p.agotado;

    const { error } = await supabaseClient
      .from('products')
      .update({
        data: {
          ...extraerDatos(p),
          agotado: nuevoEstado
        },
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

  function extraerDatos(p) {
    return {
      nombre: p.nombre,
      categoria: p.categoria,
      productoMadre: p.productoMadre || '',
      precioCUP: Number(p.precioCUP || 0),
      imagen: p.imagen || '',
      descripcion: p.descripcion || '',
      nuevo: Boolean(p.nuevo),
      agotado: Boolean(p.agotado)
    };
  }

  /* =========================================================
     IMÁGENES
     ========================================================= */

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
     CATEGORÍAS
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
     INICIALIZACIÓN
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
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        mostrarFormularioRecuperacion();
        return;
      }

      if (event === 'SIGNED_OUT' && !state.recuperacionActiva) {
        mostrarLogin();
      }
    });
  }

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

      // Escuchar primero los eventos de Supabase.
      escucharAutenticacion();

      // Evitar abrir el panel normal mientras se procesa
      // un enlace de recuperación de contraseña.
      const hash = new URLSearchParams(
        window.location.hash.replace(/^#/, '')
      );

      const search = new URLSearchParams(
        window.location.search
      );

      const enlaceRecuperacion =
        hash.get('type') === 'recovery' ||
        search.has('code');

      if (!enlaceRecuperacion) {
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
