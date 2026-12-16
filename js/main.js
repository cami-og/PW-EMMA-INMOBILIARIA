const navToggle = document.getElementById("navToggle");
const navMenu = document.getElementById("navMenu");
navToggle?.addEventListener("click", () => document.body.classList.toggle("nav-open"));
navMenu?.querySelectorAll("a").forEach(a => a.addEventListener("click", () => document.body.classList.remove("nav-open")));

// Smooth scroll para enlaces internos (#...)
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener("click", function (e) {
    const target = document.querySelector(this.getAttribute("href"));
    if (!target) return;
    e.preventDefault();
    const yOffset = -70;
    const y = target.getBoundingClientRect().top + window.pageYOffset + yOffset;
    window.scrollTo({ top: y, behavior: "smooth" });
  });
});

// ============================================================
// CATÁLOGO DE PROPIEDADES (Firestore)
// ============================================================
const TELEFONO_WHATSAPP = '529515470557';

const filtroTipo = document.getElementById('filtro-tipo');
const filtroOp = document.getElementById('filtro-operacion');
const filtroBuscar = document.getElementById('filtro-buscar');
const btnFiltrar = document.getElementById('btn-filtrar');
const contadorResultados = document.getElementById('contador-resultados');
const contenedorCards = document.getElementById('cards');

const propiedadesCache = {};

const PLACEHOLDER_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240">' +
  '<rect width="100%" height="100%" fill="#eee"/>' +
  '<text x="50%" y="50%" font-family="sans-serif" font-size="16" fill="#999" text-anchor="middle" dy=".3em">Sin foto disponible</text>' +
  '</svg>'
);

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

function obtenerImagenesPropiedad(p) {
  if (Array.isArray(p?.imagenes) && p.imagenes.length > 0) {
    return p.imagenes.filter(Boolean);
  }
  return p?.imagenUrl ? [p.imagenUrl] : [];
}

function crearUrlWhatsApp(p) {
  const esRenta = p.operacion === 'renta';
  const precioTexto = formatPrecio(p.precio, p.operacion);
  const ubicacionTexto = [p.colonia, p.ciudad].filter(Boolean).join(', ');
  const mensajeWa = [
    `Hola Emma, me interesa esta propiedad que vi en tu página:`,
    `• *${p.titulo || 'Propiedad'}*`,
    `• Operación: ${esRenta ? 'Renta' : 'Venta'}`,
    ubicacionTexto ? `• Ubicación: ${ubicacionTexto}` : '',
    `• Precio: ${precioTexto}`
  ].filter(Boolean).join('\n');

  return `https://wa.me/${TELEFONO_WHATSAPP}?text=${encodeURIComponent(mensajeWa)}`;
}

function crearTarjeta(id, p) {
  const esRenta = p.operacion === 'renta';
  const imgs = obtenerImagenesPropiedad(p);
  const portada = imgs[0] || PLACEHOLDER_IMG;

  const article = document.createElement('article');
  article.className = 'card';
  article.dataset.tipo = p.tipo || '';
  article.dataset.operacion = p.operacion || '';
  article.dataset.id = id;
  article.dataset.tags = [p.titulo, p.colonia, p.ciudad, p.tipo, p.resumen]
    .filter(Boolean).join(' ').toLowerCase();

  const precioTexto = formatPrecio(p.precio, p.operacion);
  const urlWa = crearUrlWhatsApp(p);

  article.innerHTML = `
    <div style="position:relative">
      <span class="label"${esRenta ? ' style="background:#2f7a67"' : ''}>${esRenta ? 'En renta' : 'En venta'}</span>
      ${imgs.length > 1 ? `<span class="photo-count">📷 ${imgs.length}</span>` : ''}
      <img src="${escapeHtml(portada)}" alt="${escapeHtml(p.titulo || 'Propiedad')}" loading="lazy" />
    </div>
    <div class="pad npadding">
      <h3 style="margin:.25rem 0">${escapeHtml(p.titulo || '')}</h3>
      <div class="price">${precioTexto}</div>
      <p>${escapeHtml(p.resumen || '')}</p>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        ${p.colonia ? `<span class="tag">${escapeHtml(p.colonia)}</span>` : ''}
        ${p.ciudad ? `<span class="tag">${escapeHtml(p.ciudad)}</span>` : ''}
        ${p.tipo ? `<span class="tag">${escapeHtml(capitalize(p.tipo))}</span>` : ''}
      </div>
      <div style="margin-top:.75rem;display:flex;gap:.5rem;flex-wrap:wrap">
        <a class="btn" href="${urlWa}" target="_blank" rel="noopener" style="background:#128C7E;border-color:#128C7E;color:#fff">💬 WhatsApp</a>
        <button class="btn secondary" type="button" data-ficha="${id}">📄 Ficha técnica</button>
        <a class="btn secondary" href="index.html#formulario" data-interesa="${id}">📩 Me interesa</a>
      </div>
    </div>
  `;
  return article;
}

function renderPropiedades(snapshot) {
  if (!contenedorCards) return;
  contenedorCards.innerHTML = '';
  if (snapshot.empty) {
    contenedorCards.innerHTML = '<p>Aún no hay propiedades publicadas. Vuelve pronto.</p>';
    if (contadorResultados) contadorResultados.textContent = '';
    return;
  }
  snapshot.forEach(doc => {
    const p = doc.data();
    propiedadesCache[doc.id] = p;
    contenedorCards.appendChild(crearTarjeta(doc.id, p));
  });
  if (contadorResultados) {
    contadorResultados.textContent = `Mostrando ${snapshot.size} propiedad(es).`;
  }
}

if (contenedorCards) {
  const esCatalogoCompleto = contenedorCards.dataset.modo === 'completo';
  let consulta = db.collection('propiedades').orderBy('fechaCreacion', 'desc');
  if (!esCatalogoCompleto) {
    consulta = consulta.limit(8);
  }

  consulta.get()
    .then(renderPropiedades)
    .catch(err => {
      console.error('Error cargando propiedades:', err);
      contenedorCards.innerHTML = '<p>No se pudieron cargar las propiedades. Intenta más tarde.</p>';
    });
}

// Filtros (activos en catalogo.html)
function aplicarFiltros() {
  if (!filtroTipo || !filtroOp || !filtroBuscar) return;
  const t = filtroTipo.value.trim();
  const o = filtroOp.value.trim();
  const q = filtroBuscar.value.trim().toLowerCase();
  let visibles = 0;

  document.querySelectorAll('#cards article.card').forEach(c => {
    const okT = !t || c.dataset.tipo === t;
    const okO = !o || c.dataset.operacion === o;
    const okQ = !q || (c.dataset.tags || '').includes(q);
    const mostrar = okT && okO && okQ;
    c.style.display = mostrar ? 'block' : 'none';
    if (mostrar) visibles++;
  });

  if (contadorResultados) {
    contadorResultados.textContent = `Mostrando ${visibles} propiedad(es).`;
  }
}
btnFiltrar?.addEventListener('click', aplicarFiltros);
filtroTipo?.addEventListener('change', aplicarFiltros);
filtroOp?.addEventListener('change', aplicarFiltros);
filtroBuscar?.addEventListener('input', aplicarFiltros);

// Modal de ficha técnica con galería de fotos
const modal = document.getElementById('modal');
const modalContent = document.getElementById('modal-content');
let galeriaModalFotos = [];
let galeriaModalIndice = 0;

function actualizarFotoModal(nuevoIndice) {
  if (!galeriaModalFotos.length) return;
  const total = galeriaModalFotos.length;
  galeriaModalIndice = ((nuevoIndice % total) + total) % total;

  const imgPrincipal = document.getElementById('modal-foto-activa');
  const contadorEl = document.getElementById('modal-foto-contador');
  if (imgPrincipal) imgPrincipal.src = galeriaModalFotos[galeriaModalIndice];
  if (contadorEl) contadorEl.textContent = `${galeriaModalIndice + 1} / ${total}`;

  document.querySelectorAll('#modal-thumbs button').forEach((btn, idx) => {
    btn.classList.toggle('active', idx === galeriaModalIndice);
  });
}

function abrirFicha(id) {
  const p = propiedadesCache[id];
  if (!p) {
    modalContent.innerHTML = '<p>No hay información disponible.</p>';
    modal.showModal();
    return;
  }

  galeriaModalFotos = obtenerImagenesPropiedad(p);
  galeriaModalIndice = 0;

  let galeriaHtml = '';
  if (galeriaModalFotos.length > 0) {
    const flechasHtml = galeriaModalFotos.length > 1
      ? `<button type="button" class="modal-nav prev" data-nav="-1" aria-label="Foto anterior">‹</button>
         <button type="button" class="modal-nav next" data-nav="1" aria-label="Foto siguiente">›</button>
         <span id="modal-foto-contador" class="modal-counter">1 / ${galeriaModalFotos.length}</span>`
      : '';

    const thumbsHtml = galeriaModalFotos.length > 1
      ? `<div id="modal-thumbs" class="modal-thumbs">
          ${galeriaModalFotos.map((url, idx) => `
            <button type="button" class="${idx === 0 ? 'active' : ''}" data-thumb="${idx}">
              <img src="${escapeHtml(url)}" alt="Miniatura ${idx + 1}" loading="lazy" />
            </button>
          `).join('')}
        </div>`
      : '';

    galeriaHtml = `
      <div class="modal-galeria">
        <div class="modal-visor">
          <img id="modal-foto-activa" src="${escapeHtml(galeriaModalFotos[0])}" alt="${escapeHtml(p.titulo || 'Propiedad')}" />
          ${flechasHtml}
        </div>
        ${thumbsHtml}
      </div>
    `;
  }

  const detallesSuperficie = [
    p.m2Construccion ? `<li>Construcción: ${escapeHtml(p.m2Construccion)} m²</li>` : '',
    p.m2Terreno ? `<li>Terreno: ${escapeHtml(p.m2Terreno)} m²</li>` : ''
  ].filter(Boolean).join('');

  const items = (p.fichaTecnica || '')
    .split('\n').map(l => l.trim()).filter(Boolean)
    .map(l => `<li>${escapeHtml(l)}</li>`).join('');

  const urlWa = crearUrlWhatsApp(p);

  modalContent.innerHTML = `
    <h3>${escapeHtml(p.titulo || '')}</h3>
    <div class="price" style="margin-bottom:.75rem">${formatPrecio(p.precio, p.operacion)}</div>
    ${galeriaHtml}
    <ul>${detallesSuperficie}${items}</ul>
    ${p.mapaUrl ? `<p>Ubicación aproximada: <a href="${escapeHtml(p.mapaUrl)}" target="_blank" rel="noopener">Ver en el mapa</a></p>` : ''}
    <div style="margin-top:1rem;display:flex;gap:.5rem;flex-wrap:wrap">
      <a class="btn" href="${urlWa}" target="_blank" rel="noopener" style="background:#128C7E;border-color:#128C7E;color:#fff">💬 Consultar por WhatsApp</a>
    </div>
  `;
  modal.showModal();
}

modalContent?.addEventListener('click', (e) => {
  const btnNav = e.target.closest('[data-nav]');
  if (btnNav) {
    actualizarFotoModal(galeriaModalIndice + Number(btnNav.dataset.nav));
    return;
  }
  const btnThumb = e.target.closest('[data-thumb]');
  if (btnThumb) {
    actualizarFotoModal(Number(btnThumb.dataset.thumb));
  }
});

function cerrarModal() { modal?.close(); }
window.abrirFicha = abrirFicha;
window.cerrarModal = cerrarModal;

// Prellenar propiedad en el formulario de contacto
function prellenar(nombre) {
  const input = document.getElementById('propiedad');
  const formSec = document.getElementById('formulario');
  if (input && formSec) {
    input.value = nombre;
    formSec.scrollIntoView({ behavior: 'smooth' });
  }
}
window.prellenar = prellenar;

const paramsUrl = new URLSearchParams(window.location.search);
const propiedadDesdeCatalogo = paramsUrl.get('propiedad');
if (propiedadDesdeCatalogo) {
  window.addEventListener('DOMContentLoaded', () => prellenar(propiedadDesdeCatalogo));
}

// Clics en tarjetas ("Ficha técnica" y "Me interesa")
contenedorCards?.addEventListener('click', (e) => {
  const btnFicha = e.target.closest('[data-ficha]');
  if (btnFicha) {
    abrirFicha(btnFicha.dataset.ficha);
    return;
  }

  const btnInteresa = e.target.closest('[data-interesa]');
  if (btnInteresa) {
    e.preventDefault();
    const p = propiedadesCache[btnInteresa.dataset.interesa];
    const titulo = p ? p.titulo : '';
    if (document.getElementById('propiedad')) {
      prellenar(titulo);
    } else {
      window.location.href = `index.html?propiedad=${encodeURIComponent(titulo)}#formulario`;
    }
  }
});

// Inicializar Slick Carousel (solo en index.html)
if (typeof $ !== 'undefined' && $.fn && $.fn.slick && $('.carousel').length) {
  $(function () {
    const $carrusel = $('.carousel');
    if (!$carrusel.hasClass('slick-initialized')) {
      $carrusel.slick({
        centerMode: true,
        centerPadding: '60px',
        prevArrow: "<img src='img/atras.png' class='prev' alt='Anterior'>",
        nextArrow: "<img src='img/atras.png' class='next' alt='Siguiente'>",
        slidesToShow: 3,
        responsive: [
          { breakpoint: 1024, settings: { arrows: true, centerMode: false, slidesToShow: 2 } },
          { breakpoint: 768, settings: { arrows: false, centerMode: false, slidesToShow: 1 } },
          { breakpoint: 480, settings: { arrows: false, centerMode: false, slidesToShow: 1 } }
        ]
      });
    }
    setTimeout(() => $carrusel.slick('setPosition'), 200);
  });
}

// EmailJS (solo en index.html)
const form = document.getElementById("service_7eivika");
const estado = document.getElementById("estado");
if (form && typeof emailjs !== 'undefined') {
  emailjs.init("wEMk-HCEZO7-5uuCM");
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    estado.textContent = "Enviando...";
    emailjs.sendForm("service_7eivika", "template_n5he81t", this)
      .then(() => {
        estado.textContent = "✅ ¡Mensaje enviado con éxito!";
        form.reset();
      })
      .catch((err) => {
        console.error("Error:", err);
        estado.textContent = "❌ Ocurrió un error. Intenta de nuevo.";
      });
  });
}
