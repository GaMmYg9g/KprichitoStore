/* =========================================================
   KPRICHITO · Administración + sincronización Supabase
   El control real de permisos está en RLS (supabase/schema.sql).
   ========================================================= */
(() => {
  'use strict';
  const CATS = ['juguetes','regalos','cumpleanos','escuela'];
  const $ = (s, root=document) => root.querySelector(s);
  let db = null, adminUser = null, channel = null;
  let products = [], offers = [];
  let currentTab = 'productos';
  let busy = false;

  const configured = () => {
    const c = window.KPRICHITO_SUPABASE || {};
    return window.supabase?.createClient && c.url && c.anonKey &&
      !c.url.includes('TU-PROYECTO') && !c.anonKey.includes('TU_ANON');
  };
  const safe = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notify = msg => { if (typeof mostrarToast === 'function') mostrarToast(msg, 3200); else alert(msg); };
  const refreshView = () => {
    if (typeof renderProductos === 'function') renderProductos(estado.categoria);
    if (typeof renderOfertas === 'function') renderOfertas();
    if (typeof aplicarBusqueda === 'function') { const q = $('#searchInput')?.value?.trim(); if (q) aplicarBusqueda(q); }
  };
  const flattenOffers = list => list.flatMap(pair => [
    {...pair.cara, grupoId: pair.id, tipo: 'cara'},
    {...pair.barata, grupoId: pair.id, tipo: 'barata'}
  ]);
  const groupOffers = rows => {
    const map = new Map();
    rows.forEach(row => {
      const d = row.data || {}; const group = row.grupo_id || d.grupoId || row.id;
      if (!map.has(group)) map.set(group, {id:group, cara:null, barata:null});
      const type = row.tipo || d.tipo || 'cara';
      map.get(group)[type] = {...d, id:row.id};
    });
    return [...map.values()].filter(x => x.cara || x.barata).map(x => ({
      id:x.id,
      cara:x.cara || {id:x.id+'-cara',precio:0,imagen:'',nueva:false,agotada:true},
      barata:x.barata || {id:x.id+'-barata',precio:0,imagen:'',nueva:false,agotada:true}
    }));
  };
  function replaceCatalog(rows) {
    CATS.forEach(cat => { PRODUCTOS[cat].splice(0, PRODUCTOS[cat].length); });
    rows.forEach(row => {
      const d = row.data || {}; const cat = row.categoria || d._adminCategoria || d.seccion;
      if (CATS.includes(cat)) PRODUCTOS[cat].push({...d, id:row.id});
    });
    products = rows;
    refreshView();
  }
  async function loadCatalog() {
    const [pr, of] = await Promise.all([
      db.from('productos').select('id,categoria,data').order('id'),
      db.from('ofertas').select('id,grupo_id,tipo,data').order('grupo_id').order('tipo')
    ]);
    if (pr.error) throw pr.error;
    if (of.error) throw of.error;
    // Una base vacía conserva el catálogo local hasta que el propietario lo importe.
    if (pr.data.length) replaceCatalog(pr.data);
    else products = [];
    if (of.data.length) { offers = of.data; OFERTAS.splice(0, OFERTAS.length, ...groupOffers(of.data)); }
    else offers = [];
    refreshView();
  }
  function subscribeRealtime() {
    if (channel) db.removeChannel(channel);
    channel = db.channel('kprichito-catalogo-live')
      .on('postgres_changes',{event:'*',schema:'public',table:'productos'},()=>loadCatalog().catch(console.error))
      .on('postgres_changes',{event:'*',schema:'public',table:'ofertas'},()=>loadCatalog().catch(console.error))
      .subscribe();
  }
  function injectPanel() {
    if ($('#kpAdminPanel')) return;
    const el = document.createElement('section'); el.id='kpAdminPanel'; el.className='kp-admin-overlay hidden';
    el.innerHTML = `<div class="kp-admin-box" role="dialog" aria-modal="true" aria-labelledby="kpAdminTitle">
      <header class="kp-admin-head"><div><small>KPRICHITO</small><h2 id="kpAdminTitle">Administración de tienda</h2></div><button type="button" id="kpAdminClose" aria-label="Cerrar">×</button></header>
      <div id="kpAdminContent"><div class="kp-admin-login"><p>Acceso exclusivo del propietario.</p><label>Correo electrónico<input id="kpAdminEmail" type="email" autocomplete="username" placeholder="tu correo"></label><label>Contraseña<input id="kpAdminPass" type="password" autocomplete="current-password" placeholder="Contraseña"></label><button id="kpAdminLogin" class="kp-primary">Iniciar sesión</button><p class="kp-help">La cuenta debe estar creada en Supabase y autorizada como administrador.</p><p id="kpAdminStatus" role="status"></p></div></div>
    </div>`;
    document.body.appendChild(el);
    $('#kpAdminClose').addEventListener('click',closePanel);
    el.addEventListener('click',e=>{if(e.target===el)closePanel();});
    $('#kpAdminLogin').addEventListener('click',login);
    $('#kpAdminPass').addEventListener('keydown',e=>{if(e.key==='Enter')login();});
  }
  function openPanel(){injectPanel();$('#kpAdminPanel').classList.remove('hidden'); if(!configured()) status('Completa primero js/supabase-config.js con los datos de tu proyecto.');}
  function closePanel(){ $('#kpAdminPanel')?.classList.add('hidden'); }
  function status(msg){const n=$('#kpAdminStatus');if(n)n.textContent=msg;}
  async function login(){
    if(!configured()){status('Falta configurar la URL y la clave pública de Supabase.');return;}
    const email=$('#kpAdminEmail').value.trim(), password=$('#kpAdminPass').value;
    if(!email||!password){status('Escribe correo y contraseña.');return;}
    const b=$('#kpAdminLogin');b.disabled=true;b.textContent='Comprobando…';
    try{
      const {data,error}=await db.auth.signInWithPassword({email,password}); if(error)throw error;
      const {data:row,error:checkError}=await db.from('store_admins').select('user_id').eq('user_id',data.user.id).maybeSingle();
      if(checkError)throw checkError;
      if(!row){await db.auth.signOut();throw new Error('Esta cuenta no está autorizada como administradora.');}
      adminUser=data.user; await loadCatalog(); subscribeRealtime(); renderDashboard();
    }catch(e){status(e.message||'No se pudo iniciar sesión.');}
    finally{b.disabled=false;b.textContent='Iniciar sesión';}
  }
  function renderDashboard(){
    $('#kpAdminContent').innerHTML=`<div class="kp-admin-toolbar"><span>Sesión: ${safe(adminUser.email)}</span><button id="kpAdminLogout" class="kp-light">Cerrar sesión</button></div>
      <div class="kp-admin-tabs"><button data-tab="productos" class="${currentTab==='productos'?'active':''}">Productos</button><button data-tab="ofertas" class="${currentTab==='ofertas'?'active':''}">Ofertas</button></div>
      <div id="kpAdminWork"></div>`;
    $('#kpAdminLogout').addEventListener('click',logout);
    $('#kpAdminContent').querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{currentTab=b.dataset.tab;renderDashboard();}));
    renderWork();
  }
  function renderWork(){
    const host=$('#kpAdminWork'); if(!host)return;
    if(currentTab==='productos'){
      const all=CATS.flatMap(cat=>(PRODUCTOS[cat]||[]).map(p=>({...p,_adminCategoria:cat})));
      host.innerHTML=`<div class="kp-admin-actions"><button class="kp-primary" id="kpNewProduct">＋ Nuevo producto</button><button class="kp-light" id="kpSeed">Importar catálogo inicial</button></div>
      <p class="kp-help">${all.length} productos cargados. Los cambios se reflejan en las tiendas abiertas.</p>
      <div class="kp-admin-list">${all.map(p=>`<article><div><b>${safe(p.nombre)}</b><small>${safe(p._adminCategoria)} · $${safe(p.precioCUP)} CUP ${p.agotado?'· AGOTADO':''}</small></div><button data-edit-product="${safe(p.id)}">Editar</button><button data-del-product="${safe(p.id)}" class="kp-danger">Borrar</button></article>`).join('')||'<p>No hay productos en la base de datos todavía. Puedes importar el catálogo original.</p>'}</div><div id="kpEditor"></div>`;
      $('#kpNewProduct').onclick=()=>productForm(); $('#kpSeed').onclick=seedCatalog;
      host.querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>{const id=b.dataset.editProduct;const cat=CATS.find(c=>PRODUCTOS[c].some(p=>p.id===id));productForm({...PRODUCTOS[cat].find(p=>p.id===id),_adminCategoria:cat});});
      host.querySelectorAll('[data-del-product]').forEach(b=>b.onclick=()=>deleteProduct(b.dataset.delProduct));
    } else {
      const list=flattenOffers(OFERTAS);
      host.innerHTML=`<div class="kp-admin-actions"><button class="kp-primary" id="kpNewOffer">＋ Nueva oferta</button></div><p class="kp-help">Gestiona cada tarjeta de oferta. Usa el mismo ID de grupo para mostrar dos tarjetas juntas.</p><div class="kp-admin-list">${list.map(o=>`<article><div><b>${safe(o.id)} · ${safe(o.tipo)}</b><small>${safe(o.grupoId)} · $${safe(o.precio)} USD ${o.agotada?'· AGOTADA':''}</small></div><button data-edit-offer="${safe(o.id)}">Editar</button><button data-del-offer="${safe(o.id)}" class="kp-danger">Borrar</button></article>`).join('')||'<p>No hay ofertas en la base de datos. Agrega la primera.</p>'}</div><div id="kpEditor"></div>`;
      $('#kpNewOffer').onclick=()=>offerForm();
      host.querySelectorAll('[data-edit-offer]').forEach(b=>b.onclick=()=>{const o=list.find(x=>x.id===b.dataset.editOffer);offerForm(o);});
      host.querySelectorAll('[data-del-offer]').forEach(b=>b.onclick=()=>deleteOffer(b.dataset.delOffer));
    }
  }
  function productForm(p={}){
    const host=$('#kpEditor');host.innerHTML=`<form class="kp-editor" id="kpProductForm"><h3>${p.id?'Editar producto':'Nuevo producto'}</h3>
      <label>Nombre<input name="nombre" required maxlength="120" value="${safe(p.nombre||'')}"></label>
      <div class="kp-form-grid"><label>Categoría<select name="categoria">${CATS.map(c=>`<option value="${c}" ${(p._adminCategoria||'juguetes')===c?'selected':''}>${c}</option>`).join('')}</select></label><label>Precio (CUP)<input name="precioCUP" type="number" min="0" step="1" required value="${safe(p.precioCUP??0)}"></label></div>
      <label>Imagen (ruta del proyecto o URL)<input name="imagen" required placeholder="img/regalos/imagen.jpg" value="${safe(p.imagen||'')}"></label>
      <label>Grupo / producto madre (opcional)<input name="productoMadre" value="${safe(p.productoMadre||'')}"></label>
      <div class="kp-checks"><label><input name="nuevo" type="checkbox" ${p.nuevo?'checked':''}> Nuevo</label><label><input name="agotado" type="checkbox" ${p.agotado?'checked':''}> Agotado</label></div>
      <label>Rebaja JSON opcional<input name="rebaja" placeholder='{"tipo":"porcentaje","valor":10}' value="${safe(p.rebaja?JSON.stringify(p.rebaja):'')}"></label>
      <div class="kp-admin-actions"><button class="kp-primary" type="submit">Guardar</button><button class="kp-light" type="button" id="kpCancelEdit">Cancelar</button></div><p id="kpEditorStatus" role="status"></p></form>`;
    $('#kpCancelEdit').onclick=()=>host.innerHTML='';
    $('#kpProductForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);let rebaja=null;try{if(f.get('rebaja'))rebaja=JSON.parse(f.get('rebaja'));}catch{ $('#kpEditorStatus').textContent='El JSON de rebaja no es válido.';return;}
      const cat=f.get('categoria');const id=p.id||('kp-'+crypto.randomUUID());const data={id,nombre:f.get('nombre').trim(),categoria:cat,precioCUP:Number(f.get('precioCUP')),imagen:f.get('imagen').trim(),nuevo:f.has('nuevo'),agotado:f.has('agotado')};if(f.get('productoMadre').trim())data.productoMadre=f.get('productoMadre').trim();if(rebaja)data.rebaja=rebaja;
      await saveProduct(id,cat,data);
    };
  }
  async function saveProduct(id,cat,data){try{const {error}=await db.from('productos').upsert({id,categoria:cat,data},{onConflict:'id'});if(error)throw error;await loadCatalog();notify('Producto guardado y sincronizado.');renderDashboard();}catch(e){notify('Error al guardar: '+e.message);}}
  async function deleteProduct(id){if(!confirm('¿Borrar este producto de la tienda?'))return;try{const {error}=await db.from('productos').delete().eq('id',id);if(error)throw error;await loadCatalog();notify('Producto eliminado.');renderDashboard();}catch(e){notify('Error: '+e.message);}}
  async function seedCatalog(){if(!confirm('Se copiará el catálogo que viene en los archivos originales a Supabase. Si ya existen productos con el mismo ID, se actualizarán. ¿Continuar?'))return;try{const rows=CATS.flatMap(cat=>PRODUCTOS[cat].map(p=>({id:p.id,categoria:cat,data:p})));const {error}=await db.from('productos').upsert(rows,{onConflict:'id'});if(error)throw error;const off=flattenOffers(OFERTAS).map(o=>({id:o.id,grupo_id:o.grupoId,tipo:o.tipo,data:{id:o.id,precio:o.precio,imagen:o.imagen,nueva:!!o.nueva,agotada:!!o.agotada}}));if(off.length){const {error:oe}=await db.from('ofertas').upsert(off,{onConflict:'id'});if(oe)throw oe;}await loadCatalog();notify('Catálogo y ofertas importados.');renderDashboard();}catch(e){notify('No se pudo importar: '+e.message);}}
  function offerForm(o={}){const host=$('#kpEditor');host.innerHTML=`<form class="kp-editor" id="kpOfferForm"><h3>${o.id?'Editar oferta':'Nueva oferta'}</h3><div class="kp-form-grid"><label>ID de oferta<input name="id" required value="${safe(o.id||('of-'+crypto.randomUUID().slice(0,8)))}"></label><label>ID de grupo<input name="grupoId" required value="${safe(o.grupoId||'par-'+crypto.randomUUID().slice(0,6))}"></label></div><div class="kp-form-grid"><label>Tipo<select name="tipo"><option value="cara" ${o.tipo==='cara'?'selected':''}>Cara</option><option value="barata" ${o.tipo==='barata'?'selected':''}>Barata</option></select></label><label>Precio (USD)<input name="precio" type="number" min="0" step="0.01" required value="${safe(o.precio??0)}"></label></div><label>Imagen (ruta o URL)<input name="imagen" required value="${safe(o.imagen||'')}"></label><div class="kp-checks"><label><input name="nueva" type="checkbox" ${o.nueva?'checked':''}> Nueva</label><label><input name="agotada" type="checkbox" ${o.agotada?'checked':''}> Agotada</label></div><div class="kp-admin-actions"><button class="kp-primary">Guardar oferta</button><button class="kp-light" type="button" id="kpCancelEdit">Cancelar</button></div></form>`;
    $('#kpCancelEdit').onclick=()=>host.innerHTML='';$('#kpOfferForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const id=f.get('id').trim();const grupo_id=f.get('grupoId').trim();const tipo=f.get('tipo');const data={id,precio:Number(f.get('precio')),imagen:f.get('imagen').trim(),nueva:f.has('nueva'),agotada:f.has('agotada')};try{const {error}=await db.from('ofertas').upsert({id,grupo_id,tipo,data},{onConflict:'id'});if(error)throw error;await loadCatalog();notify('Oferta guardada.');renderDashboard();}catch(err){notify('Error: '+err.message);}};
  }
  async function deleteOffer(id){if(!confirm('¿Borrar esta oferta?'))return;try{const {error}=await db.from('ofertas').delete().eq('id',id);if(error)throw error;await loadCatalog();renderDashboard();notify('Oferta eliminada.');}catch(e){notify('Error: '+e.message);}}
  async function logout(){if(channel)await db.removeChannel(channel);await db.auth.signOut();adminUser=null;$('#kpAdminContent').innerHTML=`<div class="kp-admin-login"><p>Sesión cerrada.</p><label>Correo electrónico<input id="kpAdminEmail" type="email"></label><label>Contraseña<input id="kpAdminPass" type="password"></label><button id="kpAdminLogin" class="kp-primary">Iniciar sesión</button><p id="kpAdminStatus" role="status"></p></div>`;$('#kpAdminLogin').onclick=login;}
  function init(){
    injectPanel();$('#adminOpenBtn')?.addEventListener('click',openPanel);
    if(configured()) db=window.supabase.createClient(window.KPRICHITO_SUPABASE.url,window.KPRICHITO_SUPABASE.anonKey);
    // La tienda sigue funcionando con los datos originales si Supabase aún no se configura.
    if(db){
      // El catálogo público se descarga también para visitantes sin iniciar sesión.
      loadCatalog().then(subscribeRealtime).catch(err=>{
        console.warn('[Kprichito] No se pudo conectar con Supabase; se mantiene el catálogo local.', err);
      });
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
