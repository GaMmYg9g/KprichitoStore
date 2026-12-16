
/* =========================================================
   KPRICHITO · PANEL DE ADMINISTRACIÓN
   Productos, ofertas y categorías conectados con Supabase.
   ========================================================= */

(() => {
  'use strict';

  const BUCKET = 'product-images';
  const URL_ADMIN = 'https://gammyg9g.github.io/KprichitoStore/admin.html';
  const $ = selector => document.querySelector(selector);

  const state = {
    productos: [],
    categorias: [],
    categoriaActiva: '',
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
    if (crypto.randomUUID) return crypto.randomUUID();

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
      : (state.editandoId ? 'Guardar cambios' : 'Crear producto');
  }

  function etiquetaCategoria(value) {
    return state.categorias.find(c => c.slug === value)?.name ||
      value ||
      'Sin categoría';
  }

  function generarSlug(nombre) {
    return String(nombre || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function iconoCategoria(slug) {
    const categoria = state.categorias.find(c => c.slug === slug);
    const nombre = (categoria?.name || slug || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const iconos = {
      juguetes: '🧸',
      regalos: '🎁',
      cumpleanos: '🎂',
      escuela: '🎒',
      ofertas: '🏷️',
      categorias: '⚙️'
    };

    return iconos[slug] || iconos[nombre] || '📦';
  }

  function actualizarIndicadoresCategoria(modo = 'crear', categoriaSlug = '') {
    const slug = categoriaSlug || state.categoriaActiva;
    const nombre = etiquetaCategoria(slug);
    const emoji = iconoCategoria(slug);

    const categoryTitle = $('#categoryTitle');
    const categoryDescription = $('#categoryDescription');
    const formTitle = $('#formTitle');

    if (categoryTitle) categoryTitle.textContent = `${emoji} ${nombre}`;

    if (categoryDescription) {
      categoryDescription.textContent =
        `Administra los productos de la categoría ${nombre}.`;
    }

    if (formTitle) {
      formTitle.textContent = modo === 'editar'
        ? `Editar producto · ${emoji} ${nombre}`
        : `Crear producto · ${emoji} ${nombre}`;
    }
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

    await cargarCategorias();
    prepararGestorCategorias();
    configurarCategorias();
    await cargarProductos();

    configurarOfertas();
    await cargarOfertas();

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
    state.categorias = [];
    offerState.items = [];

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
      const { error } = await supabaseClient.auth.resetPasswordForEmail(
        email,
        { redirectTo: URL_ADMIN }
      );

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
      mostrarMensaje('Las contraseñas no coinciden.', 'error');
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Actualizando…';
    }

    try {
      const { error } = await supabaseClient.auth.updateUser({ password });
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
     CATEGORÍAS
     ========================================================= */

  async function cargarCategorias() {
    const { data, error } = await supabaseClient
      .from('categories')
      .select('id, name, slug, is_active, position, created_at')
      .order('position', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw error;

    state.categorias = data || [];

    if (
      !state.categoriaActiva ||
      !state.categorias.some(c =>
        c.slug === state.categoriaActiva && c.is_active
      )
    ) {
      state.categoriaActiva =
        state.categorias.find(c => c.is_active)?.slug || '';
    }

    configurarCategorias();
    renderCategoriasAdmin();
  }

  function configurarCategorias() {
    const activas = state.categorias.filter(c => c.is_active);
    const select = $('#productCategory');
    const filter = $('#filterCategory');

    if (select) {
      const valorAnterior = select.value;

      select.innerHTML = activas.map(c => `
        <option value="${escapar(c.slug)}">${escapar(c.name)}</option>
      `).join('');

      if (activas.some(c => c.slug === valorAnterior)) {
        select.value = valorAnterior;
      } else if (state.categoriaActiva) {
        select.value = state.categoriaActiva;
      }
    }

    if (filter) {
      const valorAnterior = filter.value;

      filter.innerHTML =
        '<option value="">Todas las secciones</option>' +
        activas.map(c => `
          <option value="${escapar(c.slug)}">${escapar(c.name)}</option>
        `).join('');

      if (activas.some(c => c.slug === valorAnterior)) {
        filter.value = valorAnterior;
      } else if (state.categoriaActiva) {
        filter.value = state.categoriaActiva;
      }
    }

    renderNavegacionCategorias();

    actualizarIndicadoresCategoria(
      state.editandoId ? 'editar' : 'crear'
    );
  }

  /* =========================================================
     NAVEGACIÓN DINÁMICA
     ========================================================= */

  function renderNavegacionCategorias() {
    const nav = document.querySelector('.admin-navigation');
    if (!nav) return;

    const activas = state.categorias.filter(c => c.is_active);

    nav.innerHTML = `
      ${activas.map(c => `
        <button
          type="button"
          class="admin-tab ${c.slug === state.categoriaActiva ? 'active' : ''}"
          data-dynamic-category="${escapar(c.slug)}">
          <span class="tab-icon">${iconoCategoria(c.slug)}</span>
          <span>${escapar(c.name)}</span>
        </button>
      `).join('')}

      <button type="button" class="admin-tab" data-dynamic-offers>
        <span class="tab-icon">🏷️</span>
        <span>Ofertas</span>
      </button>

      <button type="button" class="admin-tab" data-dynamic-categories>
        <span class="tab-icon">⚙️</span>
        <span>Categorías</span>
      </button>
    `;

    nav.querySelectorAll('[data-dynamic-category]').forEach(btn => {
      btn.addEventListener('click', () => {
        abrirSeccionAdmin(btn.dataset.dynamicCategory);
      });
    });

    nav.querySelector('[data-dynamic-offers]')
      ?.addEventListener('click', abrirSeccionOfertas);

    nav.querySelector('[data-dynamic-categories]')
      ?.addEventListener('click', abrirSeccionGestorCategorias);
  }

  function marcarPestanaActiva(tipo, valor = '') {
    const nav = document.querySelector('.admin-navigation');
    if (!nav) return;

    nav.querySelectorAll('.admin-tab').forEach(btn => {
      btn.classList.remove('active');
    });

    let selector = '';

    if (tipo === 'categoria') {
      selector = `[data-dynamic-category="${CSS.escape(valor)}"]`;
    } else if (tipo === 'ofertas') {
      selector = '[data-dynamic-offers]';
    } else {
      selector = '[data-dynamic-categories]';
    }

    nav.querySelector(selector)?.classList.add('active');
  }

  /* Devuelve todo el espacio de productos, no solo el formulario. */
  function obtenerContenedorProductos() {
    return (
      $('#productsWorkspace') ||
      $('#productsSection') ||
      $('#adminProductsSection') ||
      $('#productsPanel') ||
      $('#productSection') ||
      $('#productForm')?.parentElement
    );
  }

  function obtenerContenedorOfertas() {
    return (
      $('#offersAdminSection') ||
      $('#offersSection') ||
      $('#adminOffersSection') ||
      $('#offersPanel') ||
      $('#ofertasAdmin')
    );
  }

  /* =========================================================
     CAMBIO DE SECCIONES
     ========================================================= */

  function abrirSeccionAdmin(slug) {
    const categoria = state.categorias.find(
      c => c.slug === slug && c.is_active
    );

    if (!categoria) return;

    state.categoriaActiva = slug;

    const products = obtenerContenedorProductos();
    const offers = obtenerContenedorOfertas();
    const manager = $('#categoriesManager');

    if (products) products.hidden = false;
    if (offers) offers.hidden = true;
    if (manager) manager.hidden = true;

    const filter = $('#filterCategory');
    if (filter) filter.value = slug;

    const selectorProducto = $('#productCategory');
    if (selectorProducto) selectorProducto.value = slug;

    actualizarIndicadoresCategoria(
      state.editandoId ? 'editar' : 'crear',
      slug
    );

    marcarPestanaActiva('categoria', slug);
    renderProductos();
  }

  function abrirSeccionOfertas() {
    const products = obtenerContenedorProductos();
    const manager = $('#categoriesManager');
    const offers = obtenerContenedorOfertas();

    if (products) products.hidden = true;
    if (manager) manager.hidden = true;

    if (offers) {
      offers.hidden = false;

      offers.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    } else {
      console.error(
        '[Kprichito Admin] No se encontró offersAdminSection en el HTML.'
      );

      mostrarMensaje(
        'No se encontró el contenedor de ofertas en admin.html.',
        'error'
      );
    }

    marcarPestanaActiva('ofertas');
  }

  function abrirSeccionGestorCategorias() {
    const offers = obtenerContenedorOfertas();
    const products = obtenerContenedorProductos();
    const manager = $('#categoriesManager');

    if (offers) offers.hidden = true;
    if (products) products.hidden = true;

    if (manager) {
      manager.hidden = false;

      manager.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }

    renderCategoriasAdmin();
    marcarPestanaActiva('categorias');
  }

  /* =========================================================
     GESTOR DE CATEGORÍAS
     ========================================================= */

  function prepararGestorCategorias() {
    if ($('#categoriesManager')) return;

    const nav = document.querySelector('.admin-navigation');
    const host = nav?.parentElement || $('#adminPanel');
    if (!host) return;

    const manager = document.createElement('section');
    manager.id = 'categoriesManager';
    manager.hidden = true;
    manager.className = 'admin-section';

    manager.innerHTML = `
      <div class="panel admin-category-manager">
        <h2>Administrar categorías</h2>

        <p class="admin-muted">
          Crea nuevas secciones, cambia sus nombres o desactiva
          las que ya no necesites.
        </p>

        <form id="categoryForm">
          <input type="hidden" id="categoryEditId">

          <label for="categoryName">Nombre de la categoría</label>
          <input
            id="categoryName"
            type="text"
            maxlength="50"
            placeholder="Ej. Decoración"
            required>

          <div class="admin-category-form-actions">
            <button type="submit" id="saveCategoryBtn">
              Crear categoría
            </button>

            <button
              type="button"
              id="cancelCategoryEditBtn"
              hidden>
              Cancelar
            </button>
          </div>
        </form>

        <h3>Categorías existentes</h3>

        <div id="categoriesList">
          <p class="admin-muted">Cargando categorías…</p>
        </div>
      </div>
    `;

    nav.insertAdjacentElement('afterend', manager);

    $('#categoryForm')?.addEventListener('submit', guardarCategoria);
    $('#cancelCategoryEditBtn')?.addEventListener(
      'click',
      limpiarFormularioCategoria
    );

    renderCategoriasAdmin();
  }

  function renderCategoriasAdmin() {
    const list = $('#categoriesList');
    if (!list) return;

    if (!state.categorias.length) {
      list.innerHTML =
        '<p class="admin-muted">Todavía no hay categorías.</p>';
      return;
    }

    list.innerHTML = state.categorias.map(c => `
      <article class="admin-product admin-category-item">
        <div class="admin-product-info">
          <strong>${iconoCategoria(c.slug)} ${escapar(c.name)}</strong>
          <span>Identificador: ${escapar(c.slug)}</span>
          <span class="${c.is_active ? 'status-in' : 'status-out'}">
            ${c.is_active ? 'Activa' : 'Desactivada'}
          </span>
        </div>

        <div class="admin-product-actions">
          <button type="button" data-category-edit="${escapar(c.id)}">
            Renombrar
          </button>

          <button type="button" data-category-toggle="${escapar(c.id)}">
            ${c.is_active ? 'Desactivar' : 'Activar'}
          </button>

          <button
            type="button"
            class="danger"
            data-category-delete="${escapar(c.id)}">
            Eliminar
          </button>
        </div>
      </article>
    `).join('');

    list.querySelectorAll('[data-category-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        editarCategoria(btn.dataset.categoryEdit);
      });
    });

    list.querySelectorAll('[data-category-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        cambiarEstadoCategoria(btn.dataset.categoryToggle);
      });
    });

    list.querySelectorAll('[data-category-delete]').forEach(btn => {
      btn.addEventListener('click', () => {
        eliminarCategoria(btn.dataset.categoryDelete);
      });
    });
  }

  function limpiarFormularioCategoria() {
    $('#categoryForm')?.reset();

    const id = $('#categoryEditId');
    if (id) id.value = '';

    const save = $('#saveCategoryBtn');
    if (save) save.textContent = 'Crear categoría';

    const cancel = $('#cancelCategoryEditBtn');
    if (cancel) cancel.hidden = true;
  }

  function editarCategoria(id) {
    const categoria = state.categorias.find(c => c.id === id);
    if (!categoria) return;

    $('#categoryEditId').value = categoria.id;
    $('#categoryName').value = categoria.name;

    const save = $('#saveCategoryBtn');
    if (save) save.textContent = 'Guardar cambios';

    const cancel = $('#cancelCategoryEditBtn');
    if (cancel) cancel.hidden = false;

    $('#categoryName')?.focus();
  }

  async function guardarCategoria(event) {
    event.preventDefault();
    ocultarMensaje();

    const nombre = $('#categoryName')?.value.trim();
    const editId = $('#categoryEditId')?.value || '';

    if (!nombre) {
      mostrarMensaje('Escribe el nombre de la categoría.', 'error');
      return;
    }

    const slug = generarSlug(nombre);

    if (!slug) {
      mostrarMensaje(
        'El nombre no genera un identificador válido.',
        'error'
      );
      return;
    }

    const duplicada = state.categorias.find(c =>
      c.name.trim().toLowerCase() === nombre.toLowerCase() &&
      c.id !== editId
    );

    if (duplicada) {
      mostrarMensaje(
        'Ya existe una categoría con ese nombre.',
        'error'
      );
      return;
    }

    const btn = $('#saveCategoryBtn');

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Guardando…';
    }

    try {
      if (editId) {
        const { error } = await supabaseClient
          .from('categories')
          .update({ name: nombre })
          .eq('id', editId);

        if (error) throw error;

        mostrarMensaje(
          'Categoría renombrada correctamente.',
          'success'
        );

      } else {
        const posicion = state.categorias.reduce(
          (max, c) => Math.max(max, Number(c.position) || 0),
          0
        ) + 1;

        const { error } = await supabaseClient
          .from('categories')
          .insert({
            name: nombre,
            slug,
            is_active: true,
            position: posicion
          });

        if (error) throw error;

        mostrarMensaje(
          'Categoría creada correctamente.',
          'success'
        );
      }

      limpiarFormularioCategoria();
      await cargarCategorias();
      renderCategoriasAdmin();

    } catch (error) {
      console.error(
        '[Kprichito Admin] Error guardando categoría:',
        error
      );

      mostrarMensaje(
        error.message || 'No se pudo guardar la categoría.',
        'error'
      );

    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = editId
          ? 'Guardar cambios'
          : 'Crear categoría';
      }
    }
  }

  async function cambiarEstadoCategoria(id) {
    const categoria = state.categorias.find(c => c.id === id);
    if (!categoria) return;

    const nuevoEstado = !categoria.is_active;

    if (!nuevoEstado) {
      const tieneProductos = state.productos.some(
        p => p.category === categoria.slug
      );

      const mensaje = tieneProductos
        ? `La categoría "${categoria.name}" tiene productos asociados. Se ocultará de las secciones activas, pero no se eliminarán sus productos. ¿Continuar?`
        : `¿Desactivar la categoría "${categoria.name}"?`;

      if (!confirm(mensaje)) return;

    } else if (!confirm(`¿Activar la categoría "${categoria.name}"?`)) {
      return;
    }

    try {
      const { error } = await supabaseClient
        .from('categories')
        .update({ is_active: nuevoEstado })
        .eq('id', id);

      if (error) throw error;

      if (!nuevoEstado && state.categoriaActiva === categoria.slug) {
        state.categoriaActiva = '';
      }

      await cargarCategorias();

      mostrarMensaje(
        nuevoEstado
          ? 'Categoría activada correctamente.'
          : 'Categoría desactivada correctamente.',
        'success'
      );

    } catch (error) {
      console.error(
        '[Kprichito Admin] Error cambiando categoría:',
        error
      );

      mostrarMensaje(
        error.message || 'No se pudo cambiar el estado.',
        'error'
      );
    }
  }

  async function eliminarCategoria(id) {
    const categoria = state.categorias.find(c => c.id === id);
    if (!categoria) return;

    const botones = document.querySelectorAll(
      `[data-category-delete="${CSS.escape(id)}"]`
    );

    try {
      botones.forEach(btn => {
        btn.disabled = true;
        btn.textContent = 'Comprobando…';
      });

      const { data, error } = await supabaseClient
        .from('products')
        .select('id')
        .eq('category', categoria.slug)
        .limit(1);

      if (error) throw error;

      if (data?.length) {
        mostrarMensaje(
          `No se puede eliminar "${categoria.name}" porque tiene productos asociados. Cambia esos productos a otra categoría o elimínalos primero.`,
          'error'
        );
        return;
      }

      if (!window.confirm(
        `¿Eliminar definitivamente la categoría "${categoria.name}"?\n\nEsta acción no se puede deshacer.`
      )) return;

      botones.forEach(btn => {
        btn.textContent = 'Eliminando…';
      });

      const { error: errorEliminar } = await supabaseClient
        .from('categories')
        .delete()
        .eq('id', id);

      if (errorEliminar) throw errorEliminar;

      if (state.categoriaActiva === categoria.slug) {
        state.categoriaActiva = '';
      }

      if ($('#categoryEditId')?.value === id) {
        limpiarFormularioCategoria();
      }

      await cargarCategorias();
      await cargarProductos();

      mostrarMensaje(
        `Categoría "${categoria.name}" eliminada correctamente.`,
        'success'
      );

    } catch (error) {
      console.error(
        '[Kprichito Admin] Error eliminando categoría:',
        error
      );

      mostrarMensaje(
        error.message || 'No se pudo eliminar la categoría.',
        'error'
      );

    } finally {
      renderCategoriasAdmin();
    }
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
      precioUSD: row.price_usd == null ? '' : Number(row.price_usd),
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

    const filtro = ($('#filterCategory')?.value || '').toLowerCase();
    const busqueda = ($('#filterProducts')?.value || '')
      .trim()
      .toLowerCase();

    const encontrados = state.productos.filter(p => {
      const coincideCategoria = !filtro || p.category === filtro;
      const texto = `${p.nombre || ''} ${p.descripcion || ''}`.toLowerCase();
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
          onerror="this.style.visibility='hidden'">

        <div class="admin-product-info">
          <strong>${escapar(p.nombre || 'Producto sin nombre')}</strong>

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
          <button type="button" data-edit="${escapar(p.id)}">Editar</button>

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
      btn.addEventListener('click', () => editarProducto(btn.dataset.edit));
    });

    list.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', () => cambiarEstado(btn.dataset.toggle));
    });

    list.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => eliminarProducto(btn.dataset.delete));
    });
  }

  /* =========================================================
     PRODUCTOS: FORMULARIO
     ========================================================= */

  function limpiarFormulario() {
    const selector = $('#productCategory');

    const categoriaConservar =
      state.categoriaActiva ||
      selector?.value ||
      state.categorias.find(c => c.is_active)?.slug ||
      '';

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

    const btn = $('#saveProductBtn');
    if (btn) btn.textContent = 'Crear producto';

    const cancel = $('#cancelEditBtn');
    if (cancel) cancel.hidden = true;

    const imageInput = $('#productImage');
    if (imageInput) imageInput.value = '';

    if (
      selector &&
      categoriaConservar &&
      [...selector.options].some(option => option.value === categoriaConservar)
    ) {
      selector.value = categoriaConservar;
    }

    actualizarIndicadoresCategoria('crear');
    ocultarMensaje();
  }

  function editarProducto(id) {
    const p = state.productos.find(item => item.id === id);
    if (!p) return;

    state.editandoId = p.id;
    state.imagenActual = p.imagen || '';
    state.archivoImagen = null;

    const categoria = state.categorias.find(c => c.slug === p.category);

    if (categoria) {
      state.categoriaActiva = p.category;

      const filter = $('#filterCategory');
      if (filter) filter.value = p.category;

      marcarPestanaActiva('categoria', p.category);
    }

    $('#productId').value = p.id;
    $('#productName').value = p.nombre || '';
    $('#productCategory').value = p.category || '';
    $('#productPrice').value = p.precioCUP;
    $('#productDescription').value = p.descripcion || '';
    $('#productNew').checked = p.nuevo;

    $('#productStatus').value = p.agotado ? 'agotado' : 'disponible';

    const precioUSD = $('#productPriceUSD');
    if (precioUSD) {
      precioUSD.value = p.precioUSD === '' ? '' : p.precioUSD;
    }

    const preview = $('#imagePreview');

    if (preview && p.imagen) {
      preview.src = p.imagen;
      preview.hidden = false;
    }

    const imageInput = $('#productImage');
    if (imageInput) imageInput.value = '';

    actualizarIndicadoresCategoria('editar', p.category);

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
     FOTOGRAFÍAS DE PRODUCTOS
     ========================================================= */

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

  function configurarSelectorImagen() {
    const input = $('#productImage');
    if (!input || input.dataset.bound === '1') return;

    input.dataset.bound = '1';

    input.addEventListener('change', () => {
      const file = input.files?.[0] || null;
      state.archivoImagen = file;

      if (!file) return;

      if (!file.type.startsWith('image/')) {
        mostrarMensaje('El archivo seleccionado no es una imagen.', 'error');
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

    const precioUSDTexto = $('#productPriceUSD')?.value.trim() || '';
    const precioUSD = precioUSDTexto === '' ? null : Number(precioUSDTexto);

    if (
      !nombre ||
      !category ||
      !Number.isFinite(precio) ||
      precio < 0
    ) {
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
        throw new Error('Selecciona una fotografía para el producto.');
      }

      const payload = {
        id,
        name: nombre,
        description: $('#productDescription')?.value.trim() || '',
        category,
        price_cup: precio,
        price_usd: precioUSD,
        image_url: imagen,
        is_new: Boolean($('#productNew')?.checked),
        is_sold_out: $('#productStatus')?.value === 'agotado',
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
     CAMBIAR DISPONIBILIDAD DE PRODUCTOS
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
      `¿Seguro que deseas eliminar "${producto.nombre}"?\n\nEsta acción no se puede deshacer.`
    );

    if (!confirmar) return;

    const botones = document.querySelectorAll(
      `[data-delete="${CSS.escape(id)}"]`
    );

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

      state.productos = state.productos.filter(item => item.id !== id);
      renderProductos();

      mostrarMensaje(
        `Producto "${producto.nombre}" eliminado correctamente.`,
        'success'
      );

      if (state.editandoId === id) limpiarFormulario();

    } catch (error) {
      console.error(
        '[Kprichito Admin] Error eliminando producto:',
        error
      );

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
     OFERTAS: ADMINISTRACIÓN
     ========================================================= */

  const offerState = {
    items: [],
    editingId: null,
    caraFile: null,
    barataFile: null,
    caraImage: '',
    barataImage: ''
  };

  function offerEl(...ids) {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) return el;
    }
    return null;
  }

  function offerValue(...ids) {
    return offerEl(...ids)?.value ?? '';
  }

  function offerChecked(...ids) {
    return Boolean(offerEl(...ids)?.checked);
  }

  function offerSetValue(value, ...ids) {
    const el = offerEl(...ids);
    if (el) el.value = value ?? '';
  }

  function offerSetChecked(value, ...ids) {
    const el = offerEl(...ids);
    if (el) el.checked = Boolean(value);
  }

  function siguientePosicionOferta() {
    return offerState.items.reduce(
      (max, item) => Math.max(max, Number(item.position) || 0),
      0
    ) + 1;
  }

  function prepararInterfazOfertas() {
    let form = offerEl('offerForm', 'offersForm', 'formOferta');
    let list = offerEl('offersList', 'offerList', 'ofertasList');

    /*
      El HTML actual ya contiene offerForm y offersList.
      Este bloque de respaldo solo se utiliza si faltan.
    */
    if (!form) {
      const host = obtenerContenedorOfertas();

      if (!host) {
        console.warn(
          '[Kprichito Admin] No se encontró el contenedor HTML de ofertas.'
        );
        return false;
      }

      host.insertAdjacentHTML('beforeend', `
        <div class="admin-offers-tools">
          <h2>Administrar ofertas</h2>

          <button type="button" id="newOfferBtn">
            ＋ Crear pareja de ofertas
          </button>

          <div id="offerFormSection" hidden>
            <form id="offerForm">
              <input id="offerPairId" type="hidden">

              <label>Posición</label>
              <input
                id="offerPosition"
                type="number"
                min="1"
                step="1"
                required>

              <fieldset>
                <legend>Oferta cara</legend>
                <label>Precio CUP</label>
                <input id="offerCaraPrice" type="number" min="0" required>
                <label>Fotografía</label>
                <input id="offerCaraImage" type="file" accept="image/*">
                <img id="offerCaraPreview" hidden alt="Vista previa">
                <label>
                  <input id="offerCaraNew" type="checkbox">
                  Marcar como nueva
                </label>
                <label>Estado</label>
                <select id="offerCaraStatus">
                  <option value="disponible">Disponible</option>
                  <option value="agotado">Agotado</option>
                </select>
              </fieldset>

              <fieldset>
                <legend>Oferta barata</legend>
                <label>Precio CUP</label>
                <input id="offerBarataPrice" type="number" min="0" required>
                <label>Fotografía</label>
                <input id="offerBarataImage" type="file" accept="image/*">
                <img id="offerBarataPreview" hidden alt="Vista previa">
                <label>
                  <input id="offerBarataNew" type="checkbox">
                  Marcar como nueva
                </label>
                <label>Estado</label>
                <select id="offerBarataStatus">
                  <option value="disponible">Disponible</option>
                  <option value="agotado">Agotado</option>
                </select>
              </fieldset>

              <button id="saveOfferBtn" type="submit">Guardar oferta</button>
              <button id="cancelOfferEditBtn" type="button" hidden>Cancelar</button>
            </form>
          </div>

          <div id="offersList"></div>
        </div>
      `);

      form = offerEl('offerForm');
      list = offerEl('offersList');
    }

    if (!list && form) {
      list = document.createElement('div');
      list.id = 'offersList';
      form.parentElement.appendChild(list);
    }

    return Boolean(form && list);
  }

  function validarArchivoOferta(file) {
    if (!file) return true;

    if (!file.type.startsWith('image/')) {
      mostrarMensaje('Selecciona un archivo de imagen válido.', 'error');
      return false;
    }

    if (file.size > 8 * 1024 * 1024) {
      mostrarMensaje('La imagen de la oferta supera 8 MB.', 'error');
      return false;
    }

    return true;
  }

  function configurarImagenOferta(tipo) {
    const esCara = tipo === 'cara';

    const input = esCara
      ? offerEl('offerCaraImage', 'caraImage', 'imagenCara')
      : offerEl('offerBarataImage', 'barataImage', 'imagenBarata');

    const preview = esCara
      ? offerEl('offerCaraPreview', 'caraPreview')
      : offerEl('offerBarataPreview', 'barataPreview');

    if (!input || input.dataset.bound === '1') return;

    input.dataset.bound = '1';

    input.addEventListener('change', () => {
      const file = input.files?.[0] || null;

      if (!validarArchivoOferta(file)) {
        input.value = '';
        return;
      }

      if (esCara) {
        offerState.caraFile = file;
      } else {
        offerState.barataFile = file;
      }

      if (file && preview) {
        preview.src = URL.createObjectURL(file);
        preview.hidden = false;
      }
    });
  }

  async function subirImagenOferta(file, pairId, lado) {
    if (!file) return '';

    const extension = (file.name.split('.').pop() || 'jpg')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'jpg';

    const path = `offers/${pairId}/${lado}-${Date.now()}.${extension}`;

    const { error } = await supabaseClient.storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || 'image/jpeg'
      });

    if (error) throw error;

    return supabaseClient.storage
      .from(BUCKET)
      .getPublicUrl(path).data.publicUrl;
  }

  function limpiarFormularioOferta() {
    const form = offerEl('offerForm', 'offersForm', 'formOferta');
    form?.reset();

    offerState.editingId = null;
    offerState.caraFile = null;
    offerState.barataFile = null;
    offerState.caraImage = '';
    offerState.barataImage = '';

    offerSetValue('', 'offerPairId', 'offerId', 'pairId');
    offerSetValue(siguientePosicionOferta(), 'offerPosition');

    const caraPreview = offerEl('offerCaraPreview', 'caraPreview');
    const barataPreview = offerEl('offerBarataPreview', 'barataPreview');

    if (caraPreview) {
      caraPreview.src = '';
      caraPreview.hidden = true;
    }

    if (barataPreview) {
      barataPreview.src = '';
      barataPreview.hidden = true;
    }

    const caraInput = offerEl('offerCaraImage', 'caraImage', 'imagenCara');
    const barataInput = offerEl('offerBarataImage', 'barataImage', 'imagenBarata');

    if (caraInput) caraInput.value = '';
    if (barataInput) barataInput.value = '';

    const save = offerEl('saveOfferBtn', 'saveOffer', 'guardarOferta');
    if (save) save.textContent = 'Crear pareja';

    const cancel = offerEl(
      'cancelOfferEditBtn',
      'cancelOfferEdit',
      'cancelarOferta'
    );

    if (cancel) cancel.hidden = true;

    const title = $('#offerFormTitle');
    if (title) title.textContent = 'Crear pareja de ofertas';
  }

  async function cargarOfertas() {
    const list = offerEl('offersList', 'offerList', 'ofertasList');

    if (list) {
      list.innerHTML =
        '<p class="admin-muted">Cargando ofertas…</p>';
    }

    const { data, error } = await supabaseClient
      .from('offers')
      .select('id, data, position, updated_at')
      .order('position', { ascending: true });

    if (error) throw error;

    offerState.items = (data || []).map(row => {
      const pair = row.data && typeof row.data === 'object'
        ? row.data
        : {};

      return {
        ...pair,
        id: row.id || pair.id,
        position: row.position
      };
    });

    renderOfertasAdmin();
  }

  function renderOfertasAdmin() {
    const list = offerEl('offersList', 'offerList', 'ofertasList');
    if (!list) return;

    if (!offerState.items.length) {
      list.innerHTML =
        '<p class="admin-muted">Todavía no hay ofertas guardadas.</p>';
      return;
    }

    list.innerHTML = offerState.items.map(pair => {
      const c = pair.cara || {};
      const b = pair.barata || {};

      return `
        <article class="admin-product" style="margin:12px 0">
          <div class="admin-product-info">
            <strong>${escapar(pair.id || 'Oferta')}</strong>

            <span>Posición: ${Number(pair.position) || 0}</span>

            <span>
              Cara: $${Number(c.precio || 0).toLocaleString('es')} CUP
              · ${c.agotada ? 'Agotada' : 'Disponible'}
            </span>

            <span>
              Barata: $${Number(b.precio || 0).toLocaleString('es')} CUP
              · ${b.agotada ? 'Agotada' : 'Disponible'}
            </span>
          </div>

          <div class="admin-product-actions">
            <button type="button" data-offer-edit="${escapar(pair.id)}">
              Editar
            </button>

            <button
              type="button"
              class="danger"
              data-offer-delete="${escapar(pair.id)}">
              Eliminar
            </button>
          </div>
        </article>
      `;
    }).join('');

    list.querySelectorAll('[data-offer-edit]').forEach(btn => {
      btn.addEventListener('click', () => editarOferta(btn.dataset.offerEdit));
    });

    list.querySelectorAll('[data-offer-delete]').forEach(btn => {
      btn.addEventListener('click', () => eliminarOferta(btn.dataset.offerDelete));
    });
  }

  function editarOferta(id) {
    const pair = offerState.items.find(item => item.id === id);
    if (!pair) return;

    const c = pair.cara || {};
    const b = pair.barata || {};

    offerState.editingId = pair.id;
    offerState.caraImage = c.imagen || '';
    offerState.barataImage = b.imagen || '';
    offerState.caraFile = null;
    offerState.barataFile = null;

    offerSetValue(pair.id, 'offerPairId', 'offerId', 'pairId');
    offerSetValue(pair.position ?? 1, 'offerPosition');

    offerSetValue(c.precio, 'offerCaraPrice', 'caraPrice', 'precioCara');
    offerSetValue(b.precio, 'offerBarataPrice', 'barataPrice', 'precioBarata');

    offerSetChecked(c.nueva, 'offerCaraNew', 'caraNew');
    offerSetChecked(b.nueva, 'offerBarataNew', 'barataNew');

    offerSetValue(
      c.agotada ? 'agotado' : 'disponible',
      'offerCaraStatus',
      'caraStatus'
    );

    offerSetValue(
      b.agotada ? 'agotado' : 'disponible',
      'offerBarataStatus',
      'barataStatus'
    );

    const cp = offerEl('offerCaraPreview', 'caraPreview');
    const bp = offerEl('offerBarataPreview', 'barataPreview');

    if (cp) {
      cp.src = c.imagen || '';
      cp.hidden = !c.imagen;
    }

    if (bp) {
      bp.src = b.imagen || '';
      bp.hidden = !b.imagen;
    }

    const caraInput = offerEl('offerCaraImage', 'caraImage', 'imagenCara');
    const barataInput = offerEl('offerBarataImage', 'barataImage', 'imagenBarata');

    if (caraInput) caraInput.value = '';
    if (barataInput) barataInput.value = '';

    const section = $('#offerFormSection');
    if (section) section.hidden = false;

    const title = $('#offerFormTitle');
    if (title) title.textContent = 'Editar pareja de ofertas';

    const save = offerEl('saveOfferBtn', 'saveOffer', 'guardarOferta');
    if (save) save.textContent = 'Guardar cambios';

    const cancel = offerEl(
      'cancelOfferEditBtn',
      'cancelOfferEdit',
      'cancelarOferta'
    );

    if (cancel) cancel.hidden = false;

    offerEl('offerForm', 'offersForm', 'formOferta')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  async function guardarOferta(event) {
    event.preventDefault();
    ocultarMensaje();

    const caraPrecio = Number(
      offerValue('offerCaraPrice', 'caraPrice', 'precioCara')
    );

    const barataPrecio = Number(
      offerValue('offerBarataPrice', 'barataPrice', 'precioBarata')
    );

    if (
      !Number.isFinite(caraPrecio) ||
      caraPrecio < 0 ||
      !Number.isFinite(barataPrecio) ||
      barataPrecio < 0
    ) {
      mostrarMensaje(
        'Introduce precios válidos para las dos ofertas.',
        'error'
      );
      return;
    }

    const positionInput = offerValue('offerPosition');
    const position = positionInput === ''
      ? siguientePosicionOferta()
      : Number(positionInput);

    if (!Number.isInteger(position) || position < 1) {
      mostrarMensaje(
        'Introduce una posición válida (un número entero mayor que cero).',
        'error'
      );
      return;
    }

    const id = offerState.editingId || `par-${Date.now()}`;

    const save = offerEl('saveOfferBtn', 'saveOffer', 'guardarOferta');

    if (save) {
      save.disabled = true;
      save.textContent = 'Guardando…';
    }

    try {
      let caraImagen = offerState.caraImage;
      let barataImagen = offerState.barataImage;

      if (offerState.caraFile) {
        caraImagen = await subirImagenOferta(
          offerState.caraFile,
          id,
          'cara'
        );
      }

      if (offerState.barataFile) {
        barataImagen = await subirImagenOferta(
          offerState.barataFile,
          id,
          'barata'
        );
      }

      if (!caraImagen || !barataImagen) {
        throw new Error(
          'Debes seleccionar las dos fotografías de la oferta.'
        );
      }

      const anterior = offerState.items.find(item => item.id === id);

      const payload = {
        id,
        cara: {
          id: anterior?.cara?.id || `of-${Date.now()}-c`,
          precio: caraPrecio,
          imagen: caraImagen,
          nueva: offerChecked('offerCaraNew', 'caraNew'),
          agotada:
            offerValue('offerCaraStatus', 'caraStatus') === 'agotado'
        },
        barata: {
          id: anterior?.barata?.id || `of-${Date.now()}-b`,
          precio: barataPrecio,
          imagen: barataImagen,
          nueva: offerChecked('offerBarataNew', 'barataNew'),
          agotada:
            offerValue('offerBarataStatus', 'barataStatus') === 'agotado'
        }
      };

      const { error } = await supabaseClient
        .from('offers')
        .upsert({
          id,
          data: payload,
          position,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'id'
        });

      if (error) throw error;

      const estabaEditando = Boolean(anterior);

      limpiarFormularioOferta();

      const section = $('#offerFormSection');
      if (section) section.hidden = true;

      mostrarMensaje(
        estabaEditando
          ? 'Oferta actualizada correctamente.'
          : 'Oferta creada correctamente.',
        'success'
      );

      await cargarOfertas();

    } catch (error) {
      console.error(
        '[Kprichito Admin] Error guardando oferta:',
        error
      );

      mostrarMensaje(
        error.message || 'No se pudo guardar la oferta.',
        'error'
      );

    } finally {
      if (save) {
        save.disabled = false;
        save.textContent = offerState.editingId
          ? 'Guardar cambios'
          : 'Crear pareja';
      }
    }
  }

  async function eliminarOferta(id) {
    const pair = offerState.items.find(item => item.id === id);

    if (
      !pair ||
      !confirm(
        `¿Eliminar el par de ofertas ${id}? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }

    try {
      const { error } = await supabaseClient
        .from('offers')
        .delete()
        .eq('id', id);

      if (error) throw error;

      offerState.items = offerState.items.filter(item => item.id !== id);
      renderOfertasAdmin();

      if (offerState.editingId === id) {
        limpiarFormularioOferta();

        const section = $('#offerFormSection');
        if (section) section.hidden = true;
      }

      mostrarMensaje('Oferta eliminada correctamente.', 'success');

    } catch (error) {
      console.error(
        '[Kprichito Admin] Error eliminando oferta:',
        error
      );

      mostrarMensaje(
        error.message || 'No se pudo eliminar la oferta.',
        'error'
      );
    }
  }

  function configurarOfertas() {
    if (!prepararInterfazOfertas()) return;

    const form = offerEl('offerForm', 'offersForm', 'formOferta');

    if (form && form.dataset.bound !== '1') {
      form.dataset.bound = '1';
      form.addEventListener('submit', guardarOferta);
    }

    const cancel = offerEl(
      'cancelOfferEditBtn',
      'cancelOfferEdit',
      'cancelarOferta'
    );

    if (cancel && cancel.dataset.bound !== '1') {
      cancel.dataset.bound = '1';

      cancel.addEventListener('click', () => {
        limpiarFormularioOferta();

        const section = $('#offerFormSection');
        if (section) section.hidden = true;
      });
    }

    /*
      Botón del HTML: abre el formulario de creación.
    */
    const newOfferBtn = $('#newOfferBtn');

    if (newOfferBtn && newOfferBtn.dataset.bound !== '1') {
      newOfferBtn.dataset.bound = '1';

      newOfferBtn.addEventListener('click', () => {
        limpiarFormularioOferta();

        const section = $('#offerFormSection');

        if (section) {
          section.hidden = false;

          section.scrollIntoView({
            behavior: 'smooth',
            block: 'start'
          });
        }

        const title = $('#offerFormTitle');
        if (title) title.textContent = 'Crear pareja de ofertas';
      });
    }

    configurarImagenOferta('cara');
    configurarImagenOferta('barata');
  }

  /* =========================================================
     RECUPERACIÓN Y EVENTOS DE AUTENTICACIÓN
     ========================================================= */

  function configurarRecuperacion() {
    const forgot = $('#forgotPasswordBtn');

    if (forgot && forgot.dataset.bound !== '1') {
      forgot.dataset.bound = '1';
      forgot.addEventListener('click', solicitarRecuperacion);
    }

    const resetForm = $('#resetPasswordForm');

    if (resetForm && resetForm.dataset.bound !== '1') {
      resetForm.dataset.bound = '1';
      resetForm.addEventListener('submit', guardarNuevaPassword);
    }

    const cancelReset = $('#cancelResetPasswordBtn');

    if (cancelReset && cancelReset.dataset.bound !== '1') {
      cancelReset.dataset.bound = '1';
      cancelReset.addEventListener('click', cancelarRecuperacion);
    }
  }

  function escucharAutenticacion() {
    supabaseClient.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') {
        mostrarFormularioRecuperacion();
        return;
      }

      if (
        event === 'SIGNED_OUT' &&
        !state.recuperacionActiva
      ) {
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

      const loginForm = $('#loginForm');

      if (loginForm && loginForm.dataset.bound !== '1') {
        loginForm.dataset.bound = '1';
        loginForm.addEventListener('submit', iniciarSesion);
      }

      const logoutBtn = $('#logoutBtn');

      if (logoutBtn && logoutBtn.dataset.bound !== '1') {
        logoutBtn.dataset.bound = '1';
        logoutBtn.addEventListener('click', cerrarSesion);
      }

      const productForm = $('#productForm');

      if (productForm && productForm.dataset.bound !== '1') {
        productForm.dataset.bound = '1';
        productForm.addEventListener('submit', guardarProducto);
      }

      const cancelEdit = $('#cancelEditBtn');

      if (cancelEdit && cancelEdit.dataset.bound !== '1') {
        cancelEdit.dataset.bound = '1';
        cancelEdit.addEventListener('click', limpiarFormulario);
      }

      const newProductBtn = $('#newProductBtn');

      if (newProductBtn && newProductBtn.dataset.bound !== '1') {
        newProductBtn.dataset.bound = '1';

        newProductBtn.addEventListener('click', () => {
          limpiarFormulario();

          $('#productForm')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start'
          });
        });
      }

      const filter = $('#filterCategory');

      if (filter && filter.dataset.bound !== '1') {
        filter.dataset.bound = '1';

        filter.addEventListener('change', () => {
          state.categoriaActiva = filter.value;

          const selectorProducto = $('#productCategory');

          if (selectorProducto && filter.value) {
            selectorProducto.value = filter.value;
          }

          actualizarIndicadoresCategoria('crear');
          marcarPestanaActiva('categoria', filter.value);
          renderProductos();
        });
      }

      const search = $('#filterProducts');

      if (search && search.dataset.bound !== '1') {
        search.dataset.bound = '1';
        search.addEventListener('input', renderProductos);
      }

      configurarSelectorImagen();
      configurarOfertas();
      configurarRecuperacion();
      escucharAutenticacion();

      const hash = new URLSearchParams(
        window.location.hash.replace(/^#/, '')
      );

      const searchParams = new URLSearchParams(window.location.search);

      const enlaceRecuperacion =
        hash.get('type') === 'recovery' ||
        searchParams.has('code');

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
