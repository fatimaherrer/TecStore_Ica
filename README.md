# TecStore Ica — Prototipo web

Aplicación para administrar productos, registrar ventas, consultar el historial y ver los indicadores del día.
Funciona solo en el navegador: HTML + CSS + JavaScript + LocalStorage, sin servidor.

## Cómo ejecutar
Abrir `index.html` en Chrome, Edge o Firefox (doble clic o con Live Server en VS Code).

## Estructura
```
TecStore_Ica/
├── index.html      → estructura y 4 secciones
├── css/styles.css  → estilos y diseño adaptable (móvil 375 px)
├── js/app.js       → lógica, validaciones y persistencia
├── PROMPTS.md      → evidencia de los prompts usados
└── README.md
```

## Modelo de datos (LocalStorage)
- `tecstore_productos` → `[{ id, nombre, precio, stock }]`
- `tecstore_ventas` → `[{ id, fecha, detalle: [{ productoId, nombre, precioUnitario, cantidad, subtotal }], total, estado }]`
- `tecstore_contadores` → `{ producto, venta }` (IDs correlativos P-001, V-0001)

## Guion de sustentación (3–5 min)
1. **Demo:** registrar un producto → vender 2 teclados y 1 mouse (S/ 200.00) → intentar vender 9 teclados (rechazado) → recargar → anular la venta → ver reportes.
2. **Regla de negocio:** el stock no se toca al armar el detalle; en `confirmarVenta()` se revalida el stock y, solo si todo es válido, se descuenta una sola vez. Cada venta copia nombre y precio, así editar un producto no cambia el historial.
3. **Persistencia:** después de cada operación, `guardarDatos()` convierte los arreglos con `JSON.stringify()` y los guarda con `localStorage.setItem()`. Al abrir la página, `cargarDatos()` los lee con `getItem()` y `JSON.parse()`. Los datos demo solo se crean si no existe la clave de productos, por eso nunca se sobrescriben.
4. **Seguridad:** todo texto del usuario se pinta con `textContent`, nunca con `innerHTML`.
