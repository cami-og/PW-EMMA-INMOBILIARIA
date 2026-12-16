// ============================================================
// PANEL DE ADMINISTRACIÓN — login, galería en Cloudinary y Firestore REST API
// ============================================================
const auth = firebase.auth();

//datos de cloudinary
const CLOUDINARY_CLOUD_NAME = 'k7i2j46i';
const CLOUDINARY_UPLOAD_PRESET = 'emma_unsigned';
const MAX_FOTOS = 15;

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIRESTORE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/propiedades`;

// ---------- Helpers ----------
function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, s => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[s]));
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

function formatPrecio(precio, operacion) {
  const n = Number(precio) || 0;
  const formateado = '$' + n.toLocaleString('es-MX') + ' MXN';
  return operacion === 'renta' ? formateado + '/mes' : formateado;
}

// Compatible con propiedades nuevas (array `imagenes`) y anteriores (`imagenUrl`)
function obtenerImagenesPropiedad(p) {
  if (Array.isArray(p?.imagenes) && p.imagenes.length > 0) {
    return p.imagenes.filter(Boolean);
  }
  return p?.imagenUrl ? [p.imagenUrl] : [];
}

// Convierte valores JS (incluidos arrays) al formato de Firestore REST API
function toFirestoreValue(val) {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    const values = val.map(item => toFirestoreValue(item));
    return { arrayValue: values.length ? { values } : {} };
  }
  if (typeof val === 'number') {
    return { doubleValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [key, val] of Object.entries(obj)) {
    fields[key] = toFirestoreValue(val);
  }
  return fields;
}

// Comprime cada imagen en el navegador (~150 KB JPEG) antes de subirla
function comprimirImagenABlob(file, maxDim = 1280, calidad = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round(height * (maxDim / width));
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round(width * (maxDim / height));
          height = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error('No se pudo comprimir una imagen.')),
          'image/jpeg',
          calidad
        );
      };
      img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

// Sube un Blob comprimido a Cloudinary y devuelve la URL pública
async function subirACloudinary(blob) {
  if (CLOUDINARY_CLOUD_NAME === 'TU_CLOUD_NAME' || CLOUDINARY_UPLOAD_PRESET === 'TU_UPLOAD_PRESET') {
    throw new Error('Falta configurar CLOUDINARY_CLOUD_NAME y CLOUDINARY_UPLOAD_PRESET en js/admin.js.');
  }

  const formData = new FormData();
  formData.append('file', blob, 'propiedad.jpg');
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
  formData.append('folder', 'emma-inmobiliaria');

  const resp = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
    method: 'POST',
    body: formData
  });

  const json = await resp.json();
  if (!resp.ok) {
    throw new Error(json?.error?.message || 'Cloudinary rechazó la subida de una imagen.');
  }
  return json.secure_url;
}

// Escribe o actualiza en Firestore vía HTTP estándar
async function guardarEnFirestoreREST(data, id = '') {
  const user = auth.currentUser;
  if (!user) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
  const token = await user.getIdToken();

  const fields = toFirestoreFields(data);
  let url = FIRESTORE_URL;
  let method = 'POST';

  if (id) {
    const mask = Object.keys(fields)
      .map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
      .join('&');
    url = `${FIRESTORE_URL}/${encodeURIComponent(id)}?${mask}`;
    method = 'PATCH';
  }

  const resp = await fetch(url, {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields })
  });

  if (!resp.ok) {
    const errJson = await resp.json().catch(() => ({}));
    if (resp.status === 403) {
      throw new Error('Sin permisos en Firestore. Revisa las reglas de seguridad.');
    }
    throw new Error(errJson?.error?.message || `Error HTTP ${resp.status} al guardar en Firestore.`);
  }
  return resp.json();
}

async function eliminarEnFirestoreREST(id) {
  const user = auth.currentUser;
  if (!user) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
  const token = await user.getIdToken();

  const resp = await fetch(`${FIRESTORE_URL}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (!resp.ok) {
    const errJson = await resp.json().catch(() => ({}));
    throw new Error(errJson?.error?.message || `Error HTTP ${resp.status} al eliminar.`);
  }
}

// ---------- Referencias del DOM ----------
const loginScreen = document.getElementById('login-screen');
const adminPanel = document.getElementById('admin-panel');
const loginForm = document.getElementById('login-form');
const loginMsg = document.getElementById('login-msg');
const btnLogout = document.getElementById('btn-logout');

const propForm = document.getElementById('prop-form');
const propId = document.getElementById('prop-id');
const fTitulo = document.getElementById('f-titulo');
const fPrecio = document.getElementById('f-precio');
const fOperacion = document.getElementById('f-operacion');
const fTipo = document.getElementById('f-tipo');
const fColonia = document.getElementById('f-colonia');
const fCiudad = document.getElementById('f-ciudad');
const fM2c = document.getElementById('f-m2c');
const fM2t = document.getElementById('f-m2t');
const fMapa = document.getElementById('f-mapa');
const fResumen = document.getElementById('f-resumen');
const fFicha = document.getElementById('f-ficha');
const fImagen = document.getElementById('f-imagen');
const formTitle = document.getElementById('form-title');
const btnGuardar = document.getElementById('btn-guardar');
const btnCancelar = document.getElementById('btn-cancelar');
const formMsg = document.getElementById('form-msg');
const listEl = document.getElementById('prop-list');

let galeriaPreview = document.getElementById('galeria-preview');
if (!galeriaPreview && fImagen) {
  galeriaPreview = document.createElement('div');
  galeriaPreview.id = 'galeria-preview';
  galeriaPreview.className = 'galeria-admin';
  fImagen.insertAdjacentElement('afterend', galeriaPreview);
}

const propiedadesCache = {};
// Lista de items en edición/creación: { tipo: 'url'|'nuevo', url, blob }
let galeriaItems = [];

// ---------- Login / logout ----------
loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  loginMsg.className = 'msg';
  loginMsg.textContent = 'Ingresando…';
  auth.signInWithEmailAndPassword(email, password)
    .catch(() => {
      loginMsg.className = 'msg error';
      loginMsg.textContent = 'Correo o contraseña incorrectos.';
    });
});

btnLogout.addEventListener('click', () => auth.signOut());

auth.onAuthStateChanged(user => {
  loginScreen.style.display = user ? 'none' : 'block';
  adminPanel.style.display = user ? 'block' : 'none';
  if (user) {
    loginMsg.textContent = '';
    document.getElementById('login-password').value = '';
  }
});

// ---------- Gestión de galería (hasta 15 fotos) ----------
function renderGaleriaPreview() {
  if (!galeriaPreview) return;
  galeriaPreview.innerHTML = '';

  galeriaItems.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'galeria-thumb' + (idx === 0 ? ' is-portada' : '');
    card.innerHTML = `
      <img src="${escapeHtml(item.url)}" alt="Foto ${idx + 1}" />
      ${idx === 0
        ? '<span class="badge-portada">★ Portada</span>'
        : `<button type="button" class="btn-portada" data-portada="${idx}" title="Poner como portada">Portada</button>`}
      <button type="button" class="btn-quitar-foto" data-quitar="${idx}" title="Quitar foto">✖</button>
    `;
    galeriaPreview.appendChild(card);
  });
}

galeriaPreview?.addEventListener('click', (e) => {
  const btnQuitar = e.target.closest('[data-quitar]');
  if (btnQuitar) {
    const idx = Number(btnQuitar.dataset.quitar);
    const eliminado = galeriaItems[idx];
    if (eliminado?.tipo === 'nuevo' && eliminado.url.startsWith('blob:')) {
      URL.revokeObjectURL(eliminado.url);
    }
    galeriaItems.splice(idx, 1);
    renderGaleriaPreview();
    return;
  }

  const btnPortada = e.target.closest('[data-portada]');
  if (btnPortada) {
    const idx = Number(btnPortada.dataset.portada);
    const [seleccionada] = galeriaItems.splice(idx, 1);
    if (seleccionada) {
      galeriaItems.unshift(seleccionada);
      renderGaleriaPreview();
    }
  }
});

fImagen.addEventListener('change', async () => {
  const files = Array.from(fImagen.files || []);
  if (!files.length) return;

  const disponibles = MAX_FOTOS - galeriaItems.length;
  if (disponibles <= 0) {
    formMsg.className = 'msg error';
    formMsg.textContent = `Ya alcanzaste el máximo de ${MAX_FOTOS} fotos por propiedad.`;
    fImagen.value = '';
    return;
  }

  const aProcesar = files.slice(0, disponibles);
  if (files.length > disponibles) {
    formMsg.className = 'msg';
    formMsg.textContent = `Solo se agregaron ${disponibles} foto(s) para no pasar el límite de ${MAX_FOTOS}.`;
  } else {
    formMsg.className = 'msg';
    formMsg.textContent = `Procesando ${aProcesar.length} foto(s)…`;
  }

  try {
    for (const file of aProcesar) {
      const blob = await comprimirImagenABlob(file);
      galeriaItems.push({
        tipo: 'nuevo',
        url: URL.createObjectURL(blob),
        blob
      });
    }
    renderGaleriaPreview();
    if (files.length <= disponibles) formMsg.textContent = '';
  } catch (err) {
    formMsg.className = 'msg error';
    formMsg.textContent = err.message;
  } finally {
    fImagen.value = '';
  }
});

// ---------- Guardar (crear o actualizar) ----------
propForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  btnGuardar.disabled = true;
  formMsg.className = 'msg';

  try {
    const nuevasCount = galeriaItems.filter(i => i.tipo === 'nuevo').length;
    let subidas = 0;
    const urlsFinales = [];

    for (const item of galeriaItems) {
      if (item.tipo === 'url') {
        urlsFinales.push(item.url);
      } else {
        subidas++;
        formMsg.textContent = `Subiendo foto ${subidas} de ${nuevasCount}…`;
        const urlCloudinary = await subirACloudinary(item.blob);
        urlsFinales.push(urlCloudinary);
      }
    }

    const data = {
      titulo: fTitulo.value.trim(),
      precio: Number(fPrecio.value) || 0,
      operacion: fOperacion.value,
      tipo: fTipo.value,
      colonia: fColonia.value.trim(),
      ciudad: fCiudad.value.trim() || 'Oaxaca de Juárez',
      m2Construccion: fM2c.value ? Number(fM2c.value) : null,
      m2Terreno: fM2t.value ? Number(fM2t.value) : null,
      mapaUrl: fMapa.value.trim(),
      resumen: fResumen.value.trim(),
      fichaTecnica: fFicha.value,
      imagenes: urlsFinales,
      imagenUrl: urlsFinales[0] || ''
    };

    formMsg.textContent = 'Guardando propiedad…';
    const id = propId.value;
    if (!id) {
      data.fechaCreacion = new Date();
    }

    await guardarEnFirestoreREST(data, id);

    formMsg.className = 'msg success';
    formMsg.textContent = '✅ Propiedad guardada correctamente.';
    resetForm();
  } catch (err) {
    console.error('Error al guardar propiedad:', err);
    formMsg.className = 'msg error';
    formMsg.textContent = '❌ ' + (err.message || 'Ocurrió un error al guardar.');
  } finally {
    btnGuardar.disabled = false;
  }
});

function resetForm() {
  galeriaItems.forEach(item => {
    if (item.tipo === 'nuevo' && item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
    }
  });
  galeriaItems = [];
  renderGaleriaPreview();

  propForm.reset();
  propId.value = '';
  fCiudad.value = 'Oaxaca de Juárez';
  formTitle.textContent = 'Agregar propiedad';
  btnGuardar.textContent = 'Guardar propiedad';
  btnCancelar.style.display = 'none';
}

btnCancelar.addEventListener('click', resetForm);

// ---------- Lista de propiedades (tiempo real) ----------
db.collection('propiedades').orderBy('fechaCreacion', 'desc').onSnapshot(snapshot => {
  if (snapshot.empty) {
    listEl.innerHTML = '<p>Aún no has agregado propiedades.</p>';
    return;
  }
  listEl.innerHTML = '';
  snapshot.forEach(doc => {
    const p = doc.data();
    propiedadesCache[doc.id] = p;
    const imgs = obtenerImagenesPropiedad(p);
    const item = document.createElement('div');
    item.className = 'prop-item card';
    item.innerHTML = `
      <img src="${escapeHtml(imgs[0] || '')}" alt="" />
      <div class="info">
        <h4>${escapeHtml(p.titulo || '(sin título)')}</h4>
        <small>${p.operacion === 'renta' ? 'Renta' : 'Venta'} · ${escapeHtml(capitalize(p.tipo || ''))} · ${formatPrecio(p.precio, p.operacion)} · 📷 ${imgs.length} foto(s)</small>
      </div>
      <div class="acciones">
        <button class="btn small" type="button" data-editar="${doc.id}">✏️ Editar</button>
        <button class="btn small danger" type="button" data-eliminar="${doc.id}">🗑️ Eliminar</button>
      </div>
    `;
    listEl.appendChild(item);
  });
}, err => {
  console.error('Error cargando propiedades:', err);
  listEl.innerHTML = '<p>No se pudieron cargar las propiedades (' + escapeHtml(err.code || err.message) + ').</p>';
});

listEl.addEventListener('click', (e) => {
  const btnEd = e.target.closest('[data-editar]');
  if (btnEd) { cargarParaEditar(btnEd.dataset.editar); return; }
  const btnEl = e.target.closest('[data-eliminar]');
  if (btnEl) { eliminarPropiedad(btnEl.dataset.eliminar); }
});

function cargarParaEditar(id) {
  const p = propiedadesCache[id];
  if (!p) return;

  resetForm();
  propId.value = id;
  fTitulo.value = p.titulo || '';
  fPrecio.value = p.precio || '';
  fOperacion.value = p.operacion || 'venta';
  fTipo.value = p.tipo || 'casa';
  fColonia.value = p.colonia || '';
  fCiudad.value = p.ciudad || 'Oaxaca de Juárez';
  fM2c.value = p.m2Construccion ?? '';
  fM2t.value = p.m2Terreno ?? '';
  fMapa.value = p.mapaUrl || '';
  fResumen.value = p.resumen || '';
  fFicha.value = p.fichaTecnica || '';

  const imgs = obtenerImagenesPropiedad(p);
  galeriaItems = imgs.map(url => ({ tipo: 'url', url }));
  renderGaleriaPreview();

  formTitle.textContent = 'Editar propiedad';
  btnGuardar.textContent = 'Actualizar propiedad';
  btnCancelar.style.display = 'inline-flex';
  formMsg.textContent = '';
  propForm.scrollIntoView({ behavior: 'smooth' });
}

async function eliminarPropiedad(id) {
  if (!confirm('¿Seguro que quieres eliminar esta propiedad? Esta acción no se puede deshacer.')) return;
  try {
    await eliminarEnFirestoreREST(id);
  } catch (err) {
    console.error('Error al eliminar:', err);
    alert('No se pudo eliminar: ' + (err.message || 'Intenta de nuevo.'));
  }
}

// ---------- Exportar catálogo a CSV compatible con Meta / WhatsApp Business ----------
function escaparCeldaCSV(valor) {
  const texto = String(valor ?? '').replace(/\r?\n/g, ' ').trim();
  return `"${texto.replace(/"/g, '""')}"`;
}

function exportarCatalogoMetaCSV() {
  const entradas = Object.entries(propiedadesCache);
  if (!entradas.length) {
    alert('No hay propiedades cargadas para exportar.');
    return;
  }

  const encabezados = [
    'id',
    'title',
    'description',
    'availability',
    'condition',
    'price',
    'link',
    'image_link',
    'additional_image_link',
    'brand',
    'custom_label_0',
    'custom_label_1',
    'custom_label_2'
  ];

  const urlCatalogo = window.location.protocol.startsWith('http')
    ? new URL('catalogo.html', window.location.href).href
    : 'https://cami-og.github.io/PW-EMMA-INMOBILIARIA/catalogo.html';

  let sinImagen = 0;
  const filas = [encabezados.join(',')];

  for (const [id, p] of entradas) {
    const imgs = obtenerImagenesPropiedad(p);
    if (!imgs.length) sinImagen++;

    const ubicacion = [p.colonia, p.ciudad].filter(Boolean).join(', ');
    const medidas = [
      p.m2Construccion ? `${p.m2Construccion} m² construcción` : '',
      p.m2Terreno ? `${p.m2Terreno} m² terreno` : ''
    ].filter(Boolean).join(' · ');

    const descripcion = [
      p.resumen,
      ubicacion ? `Ubicación: ${ubicacion}.` : '',
      medidas ? `Superficie: ${medidas}.` : '',
      p.fichaTecnica
    ].filter(Boolean).join(' ') || 'Propiedad disponible en Oaxaca con asesoría de Emma Inmobiliaria.';

    const precioNumero = (Number(p.precio) || 0).toFixed(2);

    const fila = [
      id,
      (p.titulo || 'Propiedad en Oaxaca').slice(0, 200),
      descripcion.slice(0, 9000),
      'in stock',
      'new',
      `${precioNumero} MXN`,
      urlCatalogo,
      imgs[0] || '',
      imgs.slice(1).join(','),
      'Emma Inmobiliaria',
      p.operacion === 'renta' ? 'Renta' : 'Venta',
      capitalize(p.tipo || ''),
      ubicacion
    ].map(escaparCeldaCSV);

    filas.push(fila.join(','));
  }

  const csvContenido = '\uFEFF' + filas.join('\r\n');
  const blob = new Blob([csvContenido], { type: 'text/csv;charset=utf-8;' });
  const enlace = document.createElement('a');
  const fecha = new Date().toISOString().slice(0, 10);

  enlace.href = URL.createObjectURL(blob);
  enlace.download = `catalogo-emma-meta-${fecha}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(enlace.href);

  if (sinImagen > 0) {
    alert(`Se descargó el CSV con ${entradas.length} propiedad(es). Nota: ${sinImagen} propiedad(es) no tienen foto; Meta exige imagen para publicarlas en WhatsApp.`);
  }
}

document.getElementById('btn-exportar-csv')?.addEventListener('click', exportarCatalogoMetaCSV);
