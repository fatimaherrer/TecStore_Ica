/* =========================================================
   TecStore Ica — Lógica de la aplicación
   Módulos: Productos · Ventas · Historial · Reportes · Persistencia
   ========================================================= */
'use strict';

/* ---------- 1. Constantes y estado de la aplicación ---------- */

// Claves usadas en LocalStorage
const CLAVES = {
  productos: 'tecstore_productos',
  ventas: 'tecstore_ventas',
  contadores: 'tecstore_contadores'
};

// Datos de demostración: solo se cargan la PRIMERA vez (si no existe la clave de productos)
const PRODUCTOS_DEMO = [
  { nombre: 'Laptop', precio: 2500, stock: 5 },
  { nombre: 'Teclado', precio: 80, stock: 10 },
  { nombre: 'Mouse', precio: 40, stock: 15 }
];

let productos = [];                         // [{ id, nombre, precio, stock }]
let ventas = [];                            // [{ id, fecha, detalle[], total, estado }]
let contadores = { producto: 0, venta: 0 }; // para generar IDs únicos correlativos
let detalleVenta = [];                      // venta en preparación: [{ productoId, cantidad }] (NO toca el stock)
let idProductoEnEdicion = null;             // null = modo registro; con valor = modo edición
const STOCK_MINIMO = 3;                     // con esta cantidad o menos, el producto está "por agotarse"

const formatoSoles = new Intl.NumberFormat('es-PE', {
  style: 'currency', currency: 'PEN', minimumFractionDigits: 2, maximumFractionDigits: 2
});
const formatoFechaHora = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short' });
const formatoFechaLarga = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full' });

/* ---------- 2. Utilidades ---------- */

const $ = (id) => document.getElementById(id);

/** Formatea un importe en soles con dos decimales (RNF-01). */
function soles(monto) {
  return formatoSoles.format(monto);
}

/** Redondea a 2 decimales para evitar errores de coma flotante (ej. 0.1 + 0.2). */
function redondear2(numero) {
  return Math.round((numero + Number.EPSILON) * 100) / 100;
}

/** Devuelve "AAAA-MM-DD" según la hora local, para comparar días. */
function claveDia(fecha) {
  const d = new Date(fecha);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function esHoy(fechaISO) {
  return claveDia(fechaISO) === claveDia(new Date());
}

/** Quita tildes y pasa a minúsculas para buscar sin importar acentos ni mayúsculas. */
function normalizar(texto) {
  return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Escribe la cantidad con la palabra en singular o plural: 1 venta, 2 ventas. */
function plural(cantidad, singular, plural) {
  return `${cantidad} ${cantidad === 1 ? singular : plural}`;
}

function buscarProducto(id) {
  return productos.find((p) => p.id === id);
}

/** Genera un ID único correlativo: P-001, V-0001… El contador nunca retrocede. */
function nuevoId(tipo) {
  contadores[tipo] += 1;
  return tipo === 'producto'
    ? 'P-' + String(contadores.producto).padStart(3, '0')
    : 'V-' + String(contadores.venta).padStart(4, '0');
}

/**
 * Crea un elemento usando textContent (RNF-06):
 * el texto ingresado por el usuario se muestra como dato y nunca se interpreta como HTML.
 */
function crear(etiqueta, texto, clase) {
  const elemento = document.createElement(etiqueta);
  if (texto !== undefined && texto !== null) elemento.textContent = String(texto);
  if (clase) elemento.className = clase;
  return elemento;
}

/** Celda de tabla con data-label (se usa como título en la vista móvil). */
function celda(texto, etiqueta, clase) {
  const td = crear('td', texto, clase);
  td.dataset.label = etiqueta;
  return td;
}

function boton(texto, clase, accion, id) {
  const b = crear('button', texto, 'btn btn-peq ' + clase);
  b.type = 'button';
  b.dataset.accion = accion;
  b.dataset.id = id;
  return b;
}

// Configuración visual de la ventana emergente según el tipo de mensaje
const TIPOS_MENSAJE = {
  exito:       { icono: '✓', titulo: 'Operación exitosa' },
  error:       { icono: '✕', titulo: 'No se pudo completar' },
  advertencia: { icono: '!', titulo: '¿Estás seguro?' },
  info:        { icono: 'i', titulo: 'Información' }
};
let elementoConFocoPrevio = null;
let resolverModal = null; // función que entrega la respuesta (true/false) de la ventana abierta

/**
 * Abre la ventana emergente. Devuelve una Promesa que se resuelve con
 * true (botón principal) o false (Cancelar, Escape o clic fuera).
 */
function abrirModal({ texto, tipo = 'info', titulo, textoAceptar = 'Entendido', mostrarCancelar = false, peligro = false }) {
  if (resolverModal) cerrarMensaje(false); // si había otra ventana pendiente, se cancela

  const config = TIPOS_MENSAJE[tipo] || TIPOS_MENSAJE.info;
  $('modalIcono').textContent = config.icono;
  $('modalIcono').className = 'modal-icono ' + tipo;
  $('modalTitulo').textContent = titulo || config.titulo;
  $('modalTexto').textContent = texto; // textContent: el texto se muestra como dato, no como HTML

  const btnAceptar = $('btnModalEntendido');
  btnAceptar.textContent = textoAceptar;
  btnAceptar.className = peligro ? 'btn-modal btn-modal-peligro' : 'btn-modal';
  btnAceptar.onclick = () => cerrarMensaje(true);
  $('btnModalCancelar').hidden = !mostrarCancelar;
  $('btnModalCancelar').onclick = () => cerrarMensaje(false);

  elementoConFocoPrevio = document.activeElement;
  $('modalMensaje').hidden = false;
  (mostrarCancelar ? $('btnModalCancelar') : btnAceptar).focus(); // en confirmaciones, el foco va a "Cancelar"

  return new Promise((resolver) => { resolverModal = resolver; });
}

/** Muestra un mensaje de éxito o error con el botón "Entendido". */
function mostrarMensaje(texto, tipo = 'exito') {
  return abrirModal({ texto, tipo });
}

/** Reemplaza a confirm(): pregunta con botones "Sí" y "Cancelar". Se usa con await. */
function confirmar(texto, textoAceptar = 'Sí, continuar', peligro = true) {
  return abrirModal({ texto, tipo: 'advertencia', textoAceptar, mostrarCancelar: true, peligro });
}

/** Cierra la ventana emergente, devuelve el foco y entrega la respuesta. */
function cerrarMensaje(respuesta = false) {
  $('modalMensaje').hidden = true;
  if (elementoConFocoPrevio && document.contains(elementoConFocoPrevio)) elementoConFocoPrevio.focus();
  if (resolverModal) {
    const resolver = resolverModal;
    resolverModal = null;
    resolver(respuesta);
  }
}

/* ---------- 3. Persistencia con LocalStorage (RF-10) ---------- */

/** Lee una clave y la convierte con JSON.parse; si falta o está dañada, devuelve el valor por defecto. */
function leerJSON(clave, valorPorDefecto) {
  try {
    const texto = localStorage.getItem(clave);
    return texto === null ? valorPorDefecto : JSON.parse(texto);
  } catch (error) {
    console.warn('No se pudo leer la clave ' + clave + ' de LocalStorage:', error);
    return valorPorDefecto;
  }
}

/** Guarda productos, ventas y contadores con JSON.stringify. */
function guardarDatos() {
  try {
    localStorage.setItem(CLAVES.productos, JSON.stringify(productos));
    localStorage.setItem(CLAVES.ventas, JSON.stringify(ventas));
    localStorage.setItem(CLAVES.contadores, JSON.stringify(contadores));
    return true;
  } catch (error) {
    console.error('Error al guardar en LocalStorage:', error);
    mostrarMensaje('No se pudo guardar la información en el navegador.', 'error');
    return false;
  }
}

/** Si los contadores se perdieron, los recalcula a partir de los IDs existentes para no repetir IDs. */
function sincronizarContadores() {
  const maximo = (lista) => lista.reduce((max, item) => {
    const n = parseInt(String(item.id).split('-')[1], 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  contadores.producto = Math.max(Number(contadores.producto) || 0, maximo(productos));
  contadores.venta = Math.max(Number(contadores.venta) || 0, maximo(ventas));
}

/** Restaura los datos al cargar la página. Los datos demo solo se crean si nunca hubo datos. */
function cargarDatos() {
  let existenDatos = false;
  try {
    existenDatos = localStorage.getItem(CLAVES.productos) !== null;
  } catch (error) {
    console.warn('LocalStorage no disponible:', error);
  }

  const productosGuardados = leerJSON(CLAVES.productos, []);
  const ventasGuardadas = leerJSON(CLAVES.ventas, []);
  const contadoresGuardados = leerJSON(CLAVES.contadores, { producto: 0, venta: 0 });

  productos = Array.isArray(productosGuardados) ? productosGuardados : [];
  ventas = Array.isArray(ventasGuardadas) ? ventasGuardadas : [];
  contadores = contadoresGuardados && typeof contadoresGuardados === 'object'
    ? contadoresGuardados : { producto: 0, venta: 0 };
  sincronizarContadores();

  if (!existenDatos) {
    crearDatosDemo();
    guardarDatos();
  }
}

/** Deja solo los productos de demostración (sin ventas) con IDs desde P-001. */
function crearDatosDemo() {
  productos = [];
  ventas = [];
  contadores = { producto: 0, venta: 0 };
  PRODUCTOS_DEMO.forEach((p) => productos.push({ id: nuevoId('producto'), ...p }));
}

/* ---------- 3.1 Respaldo: exportar, importar y restablecer ---------- */

/** Descarga productos, ventas y contadores en un archivo .json (JSON.stringify). */
function exportarDatos() {
  const respaldo = {
    aplicacion: 'TecStore Ica',
    version: 1,
    exportado: new Date().toISOString(),
    productos,
    ventas,
    contadores
  };
  const texto = JSON.stringify(respaldo, null, 2); // con sangría para que sea legible
  const archivo = new Blob([texto], { type: 'application/json' });
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = `tecstore_respaldo_${claveDia(new Date())}.json`;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(enlace.href);
  mostrarMensaje(`Respaldo descargado: ${plural(productos.length, 'producto', 'productos')} y ${plural(ventas.length, 'venta', 'ventas')}.`);
}

/** Revisa que un respaldo tenga la estructura correcta antes de usarlo. Devuelve una lista de errores. */
function validarRespaldo(datos) {
  const errores = [];
  if (!datos || typeof datos !== 'object' || !Array.isArray(datos.productos) || !Array.isArray(datos.ventas)) {
    return ['El archivo no es un respaldo de TecStore Ica.'];
  }
  const ids = new Set();
  datos.productos.forEach((p, i) => {
    const valido = p && typeof p.id === 'string' && typeof p.nombre === 'string' && p.nombre.trim() !== ''
      && Number.isFinite(p.precio) && p.precio > 0 && Number.isInteger(p.stock) && p.stock >= 0;
    if (!valido) errores.push(`Producto n.° ${i + 1} con datos inválidos.`);
    else if (ids.has(p.id)) errores.push(`ID de producto repetido: ${p.id}.`);
    else ids.add(p.id);
  });
  datos.ventas.forEach((v, i) => {
    const valida = v && typeof v.id === 'string' && !Number.isNaN(new Date(v.fecha).getTime())
      && Array.isArray(v.detalle) && v.detalle.length > 0 && Number.isFinite(v.total)
      && (v.estado === 'vigente' || v.estado === 'anulada')
      && v.detalle.every((l) => l && typeof l.nombre === 'string' && Number.isInteger(l.cantidad) && l.cantidad > 0
        && Number.isFinite(l.precioUnitario) && Number.isFinite(l.subtotal));
    if (!valida) errores.push(`Venta n.° ${i + 1} con datos inválidos.`);
  });
  return errores.slice(0, 5); // se muestran como máximo 5 errores
}

/** Lee el archivo elegido (JSON.parse), lo valida y, si se confirma, reemplaza los datos actuales. */
async function importarDatos(evento) {
  const archivo = evento.target.files[0];
  evento.target.value = ''; // permite volver a elegir el mismo archivo
  if (!archivo) return;

  let datos;
  try {
    datos = JSON.parse(await archivo.text());
  } catch (error) {
    mostrarMensaje('El archivo no tiene un formato JSON válido.', 'error');
    return;
  }

  const errores = validarRespaldo(datos);
  if (errores.length > 0) {
    mostrarMensaje('Respaldo rechazado. No se modificó nada.\n' + errores.join('\n'), 'error');
    return;
  }

  const acepta = await confirmar(
    `El respaldo tiene ${plural(datos.productos.length, 'producto', 'productos')} y ${plural(datos.ventas.length, 'venta', 'ventas')}. Reemplazará los datos actuales.`,
    'Sí, importar'
  );
  if (!acepta) return;

  productos = datos.productos;
  ventas = datos.ventas;
  contadores = datos.contadores && typeof datos.contadores === 'object' ? datos.contadores : { producto: 0, venta: 0 };
  sincronizarContadores(); // evita repetir IDs aunque el respaldo no traiga contadores
  detalleVenta = [];
  cancelarEdicion();
  guardarDatos();
  renderizarTodo();
  mostrarMensaje(`Respaldo importado: ${plural(productos.length, 'producto', 'productos')} y ${plural(ventas.length, 'venta', 'ventas')}.`);
}

/** Borra productos y ventas y vuelve a cargar los datos de demostración. */
async function restablecerDatos() {
  const acepta = await confirmar(
    'Se borrarán todos los productos y ventas, y se cargarán Laptop, Teclado y Mouse. Te sugerimos exportar un respaldo antes.',
    'Sí, restablecer'
  );
  if (!acepta) return;

  crearDatosDemo();
  detalleVenta = [];
  cancelarEdicion();
  guardarDatos();
  renderizarTodo();
  mostrarMensaje('Datos de demostración restablecidos.');
}

/* ---------- 4. Productos (RF-01 a RF-04) ---------- */

/** Lee y valida el formulario de productos (RNF-05). Devuelve errores y datos limpios. */
function leerFormularioProducto() {
  const nombre = $('nombreProducto').value.trim().replace(/\s+/g, ' ');
  const precioTexto = $('precioProducto').value.trim();
  const stockTexto = $('stockProducto').value.trim();
  const errores = [];

  if (nombre === '') {
    errores.push('El nombre no puede estar vacío.');
  } else if (productos.some((p) => p.id !== idProductoEnEdicion && p.nombre.toLowerCase() === nombre.toLowerCase())) {
    errores.push('Ya existe un producto con ese nombre.');
  }

  const precio = redondear2(Number(precioTexto));
  if (precioTexto === '' || !Number.isFinite(precio) || precio <= 0) {
    errores.push('El precio debe ser un número mayor que S/\u00a00.00.');
  }

  const stock = Number(stockTexto);
  if (stockTexto === '' || !Number.isInteger(stock) || stock < 0) {
    errores.push('El stock debe ser un número entero igual o mayor que 0.');
  }

  return { errores, datos: { nombre, precio, stock } };
}

/** Registra un producto nuevo o guarda los cambios del producto en edición. */
function guardarProducto(evento) {
  evento.preventDefault();
  const { errores, datos } = leerFormularioProducto();

  // Operación rechazada: no se modifica nada
  if (errores.length > 0) {
    mostrarMensaje(errores.join('\n'), 'error');
    return;
  }

  if (idProductoEnEdicion) {
    // RF-03: se conserva el ID; las ventas guardan su propio precio, así que el historial no cambia
    const producto = buscarProducto(idProductoEnEdicion);
    if (!producto) {
      mostrarMensaje('El producto que intentabas editar ya no existe.', 'error');
      cancelarEdicion();
      return;
    }
    producto.nombre = datos.nombre;
    producto.precio = datos.precio;
    producto.stock = datos.stock;
    mostrarMensaje(`Producto "${datos.nombre}" actualizado correctamente.`);
  } else {
    productos.push({ id: nuevoId('producto'), ...datos });
    mostrarMensaje(`Producto "${datos.nombre}" registrado correctamente.`);
  }

  guardarDatos();
  cancelarEdicion();
  renderizarTodo();
}

/** Carga los datos de un producto en el formulario para editarlo. */
function iniciarEdicion(id) {
  const producto = buscarProducto(id);
  if (!producto) return;
  idProductoEnEdicion = id;
  $('nombreProducto').value = producto.nombre;
  $('precioProducto').value = producto.precio.toFixed(2);
  $('stockProducto').value = producto.stock;
  $('tituloFormProducto').textContent = `Editar producto ${producto.id}`;
  $('btnGuardarProducto').textContent = 'Guardar cambios';
  $('btnCancelarEdicion').hidden = false;
  $('formProducto').scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('nombreProducto').focus();
}

function cancelarEdicion() {
  idProductoEnEdicion = null;
  $('formProducto').reset();
  $('tituloFormProducto').textContent = 'Registrar producto';
  $('btnGuardarProducto').textContent = 'Registrar producto';
  $('btnCancelarEdicion').hidden = true;
}

/** RF-04: elimina con confirmación, salvo que el producto esté en una venta vigente. */
async function eliminarProducto(id) {
  const producto = buscarProducto(id);
  if (!producto) return;

  const estaEnVentaVigente = ventas.some(
    (v) => v.estado === 'vigente' && v.detalle.some((linea) => linea.productoId === id)
  );
  if (estaEnVentaVigente) {
    mostrarMensaje(`No se puede eliminar "${producto.nombre}": está incluido en ventas vigentes.`, 'error');
    return;
  }

  const acepta = await confirmar(`Se eliminará el producto "${producto.nombre}". Esta acción no se puede deshacer.`, 'Sí, eliminar');
  if (!acepta || !buscarProducto(id)) return;

  productos = productos.filter((p) => p.id !== id);
  detalleVenta = detalleVenta.filter((linea) => linea.productoId !== id); // se retira de la venta en preparación
  if (idProductoEnEdicion === id) cancelarEdicion();

  guardarDatos();
  renderizarTodo();
  mostrarMensaje(`Producto "${producto.nombre}" eliminado.`);
}

/** RF-02: dibuja la tabla de inventario, aplicando el texto del buscador. */
function renderizarProductos() {
  const cuerpo = $('tablaProductos');
  cuerpo.replaceChildren();

  const filtro = normalizar($('buscadorProductos').value);
  const lista = productos.filter((p) => normalizar(p.nombre).includes(filtro) || normalizar(p.id).includes(filtro));

  lista.forEach((p) => {
    const fila = document.createElement('tr');

    // Stock con alerta visual: "Agotado" (0) o "Por agotarse" (≤ STOCK_MINIMO)
    const tdStock = celda(null, 'Stock', p.stock <= STOCK_MINIMO ? 'num stock-bajo' : 'num');
    tdStock.append(document.createTextNode(p.stock));
    if (p.stock === 0) tdStock.append(crear('span', 'Agotado', 'etiqueta etiqueta-agotado'));
    else if (p.stock <= STOCK_MINIMO) tdStock.append(crear('span', 'Por agotarse', 'etiqueta etiqueta-bajo'));

    fila.append(
      celda(p.id, 'ID'),
      celda(p.nombre, 'Nombre'),
      celda(soles(p.precio), 'Precio', 'num'),
      tdStock
    );
    const tdAcciones = celda(null, 'Acciones');
    const contenedor = crear('div', null, 'acciones-celda');
    contenedor.append(
      boton('Editar', 'btn-editar', 'editar', p.id),
      boton('Eliminar', 'btn-peligro', 'eliminar', p.id)
    );
    tdAcciones.append(contenedor);
    fila.append(tdAcciones);
    cuerpo.append(fila);
  });

  const sinResultados = $('sinProductos');
  sinResultados.hidden = lista.length > 0;
  sinResultados.textContent = productos.length === 0
    ? 'No hay productos registrados.'
    : `No hay productos que coincidan con "${$('buscadorProductos').value.trim()}".`;
}

/* ---------- 5. Ventas (RF-05, RF-06) ---------- */

/** Llena el selector de productos manteniendo la selección actual. */
function renderizarSelectorProductos() {
  const selector = $('selectProducto');
  const seleccionPrevia = selector.value;
  selector.replaceChildren();

  const opcionInicial = crear('option', productos.length ? '— Seleccione un producto —' : 'No hay productos registrados');
  opcionInicial.value = '';
  selector.append(opcionInicial);

  productos.forEach((p) => {
    const opcion = crear('option', `${p.nombre} — ${soles(p.precio)} (stock: ${p.stock})`);
    opcion.value = p.id;
    opcion.disabled = p.stock === 0;
    selector.append(opcion);
  });

  if (buscarProducto(seleccionPrevia)) selector.value = seleccionPrevia;
}

/** Agrega una línea al detalle. Solo valida; NO descuenta stock. */
function agregarAlDetalle(evento) {
  evento.preventDefault();
  const producto = buscarProducto($('selectProducto').value);
  const cantidadTexto = $('cantidadVenta').value.trim();
  const cantidad = Number(cantidadTexto);

  if (!producto) {
    mostrarMensaje('Seleccione un producto.', 'error');
    return;
  }
  if (cantidadTexto === '' || !Number.isInteger(cantidad) || cantidad <= 0) {
    mostrarMensaje('La cantidad debe ser un número entero positivo.', 'error');
    return;
  }

  // Se valida el stock considerando lo que ya está en el detalle (stock acumulado)
  const lineaExistente = detalleVenta.find((l) => l.productoId === producto.id);
  const cantidadAcumulada = (lineaExistente ? lineaExistente.cantidad : 0) + cantidad;
  if (cantidadAcumulada > producto.stock) {
    mostrarMensaje(
      `Stock insuficiente para "${producto.nombre}": disponible ${producto.stock}, solicitado en total ${cantidadAcumulada}.`,
      'error'
    );
    return;
  }

  if (lineaExistente) lineaExistente.cantidad = cantidadAcumulada;
  else detalleVenta.push({ productoId: producto.id, cantidad });

  $('cantidadVenta').value = 1;
  renderizarDetalle();
  mostrarMensaje(`Se agregó ${cantidad} × "${producto.nombre}" al detalle.`);
}

function quitarDelDetalle(productoId) {
  detalleVenta = detalleVenta.filter((l) => l.productoId !== productoId);
  renderizarDetalle();
}

async function vaciarDetalle() {
  if (detalleVenta.length === 0) return;
  if (!(await confirmar('Se quitarán todos los productos del detalle de la venta.', 'Sí, vaciar'))) return;
  detalleVenta = [];
  renderizarDetalle();
}

/** Dibuja el detalle de la venta en preparación con subtotales y total. */
function renderizarDetalle() {
  const cuerpo = $('tablaDetalle');
  cuerpo.replaceChildren();
  let total = 0;

  detalleVenta.forEach((linea) => {
    const producto = buscarProducto(linea.productoId);
    if (!producto) return;
    const subtotal = redondear2(producto.precio * linea.cantidad);
    total = redondear2(total + subtotal);

    const fila = document.createElement('tr');
    fila.append(
      celda(producto.nombre, 'Producto'),
      celda(soles(producto.precio), 'Precio unit.', 'num'),
      celda(linea.cantidad, 'Cantidad', 'num'),
      celda(soles(subtotal), 'Subtotal', 'num')
    );
    const tdAccion = celda(null, 'Acción');
    tdAccion.append(boton('Quitar', 'btn-peligro', 'quitar', producto.id));
    fila.append(tdAccion);
    cuerpo.append(fila);
  });

  $('totalVenta').textContent = soles(total);
  $('sinDetalle').hidden = detalleVenta.length > 0;
  $('btnConfirmarVenta').disabled = detalleVenta.length === 0;
}

/**
 * RF-06: confirma la venta.
 * 1) Rechaza ventas vacías. 2) Revalida el stock actual de cada producto.
 * 3) Solo si todo es válido, registra la venta y descuenta el stock UNA sola vez.
 */
function confirmarVenta() {
  if (detalleVenta.length === 0) {
    mostrarMensaje('No se puede confirmar una venta vacía.', 'error');
    return;
  }

  // Revalidación (el stock pudo cambiar al editar productos)
  const errores = [];
  detalleVenta.forEach((linea) => {
    const producto = buscarProducto(linea.productoId);
    if (!producto) errores.push('Un producto del detalle ya no existe.');
    else if (linea.cantidad > producto.stock) {
      errores.push(`Stock insuficiente para "${producto.nombre}" (disponible ${producto.stock}, solicitado ${linea.cantidad}).`);
    }
  });
  if (errores.length > 0) {
    mostrarMensaje('Venta rechazada.\n' + errores.join('\n'), 'error');
    return; // no se modifica inventario ni historial
  }

  // Se copian nombre y precio al momento de la venta (RF-07: el historial no cambia si el precio cambia luego)
  const detalle = detalleVenta.map((linea) => {
    const producto = buscarProducto(linea.productoId);
    return {
      productoId: producto.id,
      nombre: producto.nombre,
      precioUnitario: producto.precio,
      cantidad: linea.cantidad,
      subtotal: redondear2(producto.precio * linea.cantidad)
    };
  });
  const total = redondear2(detalle.reduce((suma, l) => suma + l.subtotal, 0));

  const venta = {
    id: nuevoId('venta'),
    fecha: new Date().toISOString(),
    detalle,
    total,
    estado: 'vigente'
  };

  // Descuento de stock: una sola vez, al confirmar
  detalle.forEach((l) => { buscarProducto(l.productoId).stock -= l.cantidad; });

  ventas.push(venta);
  detalleVenta = [];
  guardarDatos();
  renderizarTodo();
  mostrarMensaje(`Venta ${venta.id} registrada por ${soles(venta.total)}.`);
}

/* ---------- 6. Historial (RF-07, RF-08) ---------- */

function renderizarHistorial() {
  const cuerpo = $('tablaHistorial');
  const filtro = $('filtroEstado').value;
  cuerpo.replaceChildren();

  const lista = ventas
    .filter((v) => filtro === 'todas' || v.estado === filtro)
    .slice()
    .reverse(); // las más recientes primero

  lista.forEach((v) => {
    const fila = document.createElement('tr');
    if (v.estado === 'anulada') fila.className = 'anulada';

    const tdProductos = celda(null, 'Productos');
    const ul = crear('ul', null, 'lista-items');
    v.detalle.forEach((l) => {
      ul.append(crear('li', `${l.nombre} × ${l.cantidad} (${soles(l.precioUnitario)})`));
    });
    tdProductos.append(ul);

    const tdEstado = celda(null, 'Estado');
    tdEstado.append(crear('span', v.estado === 'vigente' ? 'Vigente' : 'Anulada', 'estado estado-' + v.estado));

    const tdAccion = celda(null, 'Acción');
    const acciones = crear('div', null, 'acciones-celda');
    acciones.append(boton('Ver', 'btn-secundario', 'ver', v.id));
    if (v.estado === 'vigente') acciones.append(boton('Anular', 'btn-peligro', 'anular', v.id));
    tdAccion.append(acciones);

    fila.append(
      celda(formatoFechaHora.format(new Date(v.fecha)), 'Fecha'),
      celda(v.id, 'ID'),
      tdProductos,
      celda(soles(v.total), 'Total', 'num total'),
      tdEstado,
      tdAccion
    );
    cuerpo.append(fila);
  });

  $('sinHistorial').hidden = lista.length > 0;
}

/** RF-08: anula una venta vigente, restituye el stock y evita doble anulación. */
async function anularVenta(id) {
  const venta = ventas.find((v) => v.id === id);
  if (!venta) {
    mostrarMensaje('La venta no existe.', 'error');
    return;
  }
  if (venta.estado === 'anulada') {
    mostrarMensaje(`La venta ${venta.id} ya fue anulada.`, 'error');
    return;
  }
  const acepta = await confirmar(`Se anulará la venta ${venta.id} por ${soles(venta.total)} y se devolverá el stock al inventario.`, 'Sí, anular');
  if (!acepta || venta.estado === 'anulada') return; // revalida por si cambió mientras se confirmaba

  venta.detalle.forEach((l) => {
    const producto = buscarProducto(l.productoId);
    if (producto) producto.stock += l.cantidad;
  });
  venta.estado = 'anulada';
  venta.fechaAnulacion = new Date().toISOString();

  guardarDatos();
  renderizarTodo();
  mostrarMensaje(`Venta ${venta.id} anulada. Stock restituido.`);
}

/** Muestra la boleta (detalle completo) de una venta del historial. */
function verBoleta(id) {
  const venta = ventas.find((v) => v.id === id);
  if (!venta) {
    mostrarMensaje('La venta no existe.', 'error');
    return;
  }
  $('boletaId').textContent = venta.id;
  $('boletaFecha').textContent = formatoFechaHora.format(new Date(venta.fecha));
  $('boletaEstado').textContent = venta.estado === 'vigente' ? 'Vigente' : 'ANULADA';
  $('boletaEstado').className = venta.estado === 'vigente' ? '' : 'texto-anulada';

  const cuerpo = $('boletaDetalle');
  cuerpo.replaceChildren();
  venta.detalle.forEach((l) => {
    const fila = document.createElement('tr');
    fila.append(
      crear('td', l.nombre),
      crear('td', l.cantidad, 'num'),
      crear('td', soles(l.precioUnitario), 'num'),
      crear('td', soles(l.subtotal), 'num')
    );
    cuerpo.append(fila);
  });
  $('boletaTotal').textContent = soles(venta.total);

  elementoConFocoPrevio = document.activeElement;
  document.body.classList.add('boleta-abierta'); // al imprimir solo se ve la boleta
  $('modalBoleta').hidden = false;
  $('btnCerrarBoleta').focus();
}

function cerrarBoleta() {
  $('modalBoleta').hidden = true;
  document.body.classList.remove('boleta-abierta');
  if (elementoConFocoPrevio && document.contains(elementoConFocoPrevio)) elementoConFocoPrevio.focus();
}

/* ---------- 7. Reportes (RF-09) ---------- */

function renderizarReportes() {
  const ventasHoy = ventas.filter((v) => v.estado === 'vigente' && esHoy(v.fecha));

  const importe = redondear2(ventasHoy.reduce((suma, v) => suma + v.total, 0));

  // Unidades vendidas por producto (agrupadas por ID)
  const unidadesPorProducto = {};
  ventasHoy.forEach((v) => v.detalle.forEach((l) => {
    if (!unidadesPorProducto[l.productoId]) unidadesPorProducto[l.productoId] = { nombre: l.nombre, unidades: 0 };
    unidadesPorProducto[l.productoId].unidades += l.cantidad;
  }));
  const resumen = Object.values(unidadesPorProducto);
  const unidadesTotales = resumen.reduce((s, r) => s + r.unidades, 0);
  const maximo = resumen.reduce((m, r) => Math.max(m, r.unidades), 0);
  const lideres = resumen.filter((r) => r.unidades === maximo && maximo > 0); // en empate se muestran todos

  $('fechaReporte').textContent = '· ' + formatoFechaLarga.format(new Date());

  // Alerta de inventario: productos con stock ≤ STOCK_MINIMO (de menor a mayor)
  const porAgotarse = productos.filter((p) => p.stock <= STOCK_MINIMO).sort((a, b) => a.stock - b.stock);
  $('repStockBajo').textContent = porAgotarse.length;
  const lista = $('listaStockBajo');
  lista.replaceChildren();
  porAgotarse.forEach((p) => {
    const item = crear('li', null, p.stock === 0 ? 'agotado' : '');
    const textoStock = p.stock === 0 ? 'Agotado' : plural(p.stock, 'unidad', 'unidades');
    item.append(crear('span', p.nombre), crear('strong', textoStock));
    lista.append(item);
  });
  $('sinStockBajo').hidden = porAgotarse.length > 0;
  $('repImporte').textContent = soles(importe);
  $('repCantidad').textContent = ventasHoy.length;
  $('repUnidades').textContent = unidadesTotales;
  $('repTop').textContent = lideres.length
    ? `${lideres.map((r) => r.nombre).join(', ')} (${plural(maximo, 'unidad', 'unidades')})`
    : 'Sin ventas hoy';
}

/* ---------- 8. Navegación y arranque ---------- */

function renderizarTodo() {
  renderizarProductos();
  renderizarSelectorProductos();
  renderizarDetalle();
  renderizarHistorial();
  renderizarReportes();
}

function mostrarSeccion(nombre) {
  document.querySelectorAll('.seccion').forEach((s) => { s.hidden = s.id !== nombre; });
  document.querySelectorAll('.nav-btn').forEach((b) => {
    const activo = b.dataset.seccion === nombre;
    b.classList.toggle('activo', activo);
    if (activo) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (nombre === 'reportes') renderizarReportes(); // indicadores siempre al día
}

function registrarEventos() {
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.addEventListener('click', () => mostrarSeccion(b.dataset.seccion));
  });

  $('formProducto').addEventListener('submit', guardarProducto);
  $('btnCancelarEdicion').addEventListener('click', cancelarEdicion);
  $('formDetalle').addEventListener('submit', agregarAlDetalle);
  $('btnConfirmarVenta').addEventListener('click', confirmarVenta);
  $('btnVaciarDetalle').addEventListener('click', vaciarDetalle);
  $('filtroEstado').addEventListener('change', renderizarHistorial);

  // Ventana emergente: cerrar con el botón, con la tecla Escape o al hacer clic fuera
  // (los botones de la ventana se conectan en abrirModal)
  $('modalMensaje').addEventListener('click', (e) => { if (e.target.id === 'modalMensaje') cerrarMensaje(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('modalMensaje').hidden) cerrarMensaje(false);
    else if (!$('modalBoleta').hidden) cerrarBoleta();
  });

  // Buscador de productos: filtra mientras se escribe
  $('buscadorProductos').addEventListener('input', renderizarProductos);

  // Boleta: imprimir, cerrar o clic fuera
  $('btnImprimirBoleta').addEventListener('click', () => window.print());
  $('btnCerrarBoleta').addEventListener('click', cerrarBoleta);
  $('modalBoleta').addEventListener('click', (e) => { if (e.target.id === 'modalBoleta') cerrarBoleta(); });

  // Respaldo de datos
  $('btnExportar').addEventListener('click', exportarDatos);
  $('btnImportar').addEventListener('click', () => $('archivoImportar').click());
  $('archivoImportar').addEventListener('change', importarDatos);
  $('btnRestablecer').addEventListener('click', restablecerDatos);

  // Delegación de eventos para los botones generados en las tablas
  $('tablaProductos').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-accion]');
    if (!b) return;
    if (b.dataset.accion === 'editar') iniciarEdicion(b.dataset.id);
    if (b.dataset.accion === 'eliminar') eliminarProducto(b.dataset.id);
  });
  $('tablaDetalle').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-accion="quitar"]');
    if (b) quitarDelDetalle(b.dataset.id);
  });
  $('tablaHistorial').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-accion]');
    if (!b) return;
    if (b.dataset.accion === 'ver') verBoleta(b.dataset.id);
    if (b.dataset.accion === 'anular') anularVenta(b.dataset.id);
  });

  // Si los datos cambian en otra pestaña del mismo navegador, se sincronizan
  window.addEventListener('storage', (e) => {
    if (Object.values(CLAVES).includes(e.key)) {
      cargarDatos();
      renderizarTodo();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  cargarDatos();
  registrarEventos();
  renderizarTodo();
});