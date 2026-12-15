
// ============================================================
// PANEL DE ADMINISTRACIÓN — login, Cloudinary y Firestore REST API
// ============================================================
const auth = firebase.auth();

//datos de cloudinary
const CLOUDINARY_CLOUD_NAME = 'k7i2j46i';
const CLOUDINARY_UPLOAD_PRESET = 'emma_unsigned';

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

// Convierte un objeto JS al formato de campos de Firestore REST API
function toFirestoreFields(obj) {
  const fields = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined) {
      fields[key] = { nullValue: null };
    } else if (val instanceof Date) {
      fields[key] = { timestampValue: val.toISOString() };
    } else if (typeof val === 'number') {
      fields[key] = { doubleValue: val };
    } else if (typeof val === 'boolean') {
      fields[key] = { booleanValue: val };
    } else {
      fields[key] = { stringValue: String(val) };
    }
  }
  return fields;
}

// Comprime la imagen en el navegador y devuelve un Blob ligero (JPEG)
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
          (blob) => blob ? resolve(blob) : reject(new Error('No se pudo comprimir la imagen.')),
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

// Sube el Blob comprimido a Cloudinary y devuelve la URL pública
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
    throw new Error(json?.error?.message || 'Cloudinary rechazó la subida de la imagen.');
  }
  return json.secure_url;
}

// Escribe, actualiza o borra en Firestore vía HTTP estándar (evita bloqueos de Write/channel)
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
const imgPreview = document.getElementById('img-preview');
const formTitle = document.getElementById('form-title');
const btnGuardar = document.getElementById('btn-guardar');
const btnCancelar = document.getElementById('btn-cancelar');
const formMsg = document.getElementById('form-msg');
const listEl = document.getElementById('prop-list');

const propiedadesCache = {};
let imagenComprimidaBlob = null;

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

// ---------- Vista previa de imagen ----------
fImagen.addEventListener('change', async () => {
  const file = fImagen.files[0];
  imagenComprimidaBlob = null;
  if (!file) {
    imgPreview.style.display = 'none';
    return;
  }

  try {
    const blob = await comprimirImagenABlob(file);
    imagenComprimidaBlob = blob;
    imgPreview.src = URL.createObjectURL(blob);
    imgPreview.style.display = 'block';
    formMsg.textContent = '';
  } catch (err) {
    imgPreview.style.display = 'none';
    formMsg.className = 'msg error';
    formMsg.textContent = err.message;
  }
});

// ---------- Guardar (crear o actualizar) ----------
propForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  btnGuardar.disabled = true;
  formMsg.className = 'msg';

  try {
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
    };

    if (fImagen.files[0]) {
      formMsg.textContent = 'Subiendo foto…';
      const blob = imagenComprimidaBlob || await comprimirImagenABlob(fImagen.files[0]);
      data.imagenUrl = await subirACloudinary(blob);
    }

    formMsg.textContent = 'Guardando propiedad…';
    const id = propId.value;
    if (!id) {
      if (!data.imagenUrl) data.imagenUrl = '';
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
  propForm.reset();
  propId.value = '';
  fCiudad.value = 'Oaxaca de Juárez';
  imagenComprimidaBlob = null;
  imgPreview.style.display = 'none';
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
    const item = document.createElement('div');
    item.className = 'prop-item card';
    item.innerHTML = `
      <img src="${escapeHtml(p.imagenUrl || '')}" alt="" />
      <div class="info">
        <h4>${escapeHtml(p.titulo || '(sin título)')}</h4>
        <small>${p.operacion === 'renta' ? 'Renta' : 'Venta'} · ${escapeHtml(capitalize(p.tipo || ''))} · ${formatPrecio(p.precio, p.operacion)}</small>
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
  fImagen.value = '';
  imagenComprimidaBlob = null;
  if (p.imagenUrl) {
    imgPreview.src = p.imagenUrl;
    imgPreview.style.display = 'block';
  } else {
    imgPreview.style.display = 'none';
  }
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
    'brand',
    'custom_label_0',
    'custom_label_1',
    'custom_label_2'
  ];

  // Construye la URL pública de catalogo.html automáticamente
  const urlCatalogo = window.location.protocol.startsWith('http')
    ? new URL('catalogo.html', window.location.href).href
    : 'https://cami-og.github.io/PW-EMMA-INMOBILIARIA/catalogo.html';

  let sinImagen = 0;
  const filas = [encabezados.join(',')];

  for (const [id, p] of entradas) {
    if (!p.imagenUrl) sinImagen++;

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
      p.imagenUrl || '',
      'Emma Inmobiliaria',
      p.operacion === 'renta' ? 'Renta' : 'Venta',
      capitalize(p.tipo || ''),
      ubicacion
    ].map(escaparCeldaCSV);

    filas.push(fila.join(','));
  }

  // \uFEFF asegura que Excel y Meta lean correctamente acentos y la letra ñ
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
