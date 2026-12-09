# Evidencia de prompts — TecStore Ica

Participante:   Fatima Avalos Herrera · Impulsa TI / Vibe Coding Lab · Módulo 1 · Examen final · 06/12/2026

## Prompt 1 — Generación (estructura base)

> Actúa como desarrollador web senior. Necesito un prototipo para "TecStore Ica", una tienda de tecnología.
> Solo HTML, CSS y JavaScript puro, sin frameworks ni backend; los datos van en LocalStorage con JSON.stringify/JSON.parse.
> Separa el código en index.html, css/styles.css y js/app.js.
> Secciones con navegación: Productos, Ventas, Historial y Reportes (una sola página).
> - Productos: registrar (nombre, precio en soles, stock), ID único, tabla con editar y eliminar.
> - Ventas: elegir producto y cantidad, agregar a un detalle con precio, cantidad, subtotal y total; quitar líneas; confirmar.
> - Historial: fecha, ID, productos, cantidades, total y botón para anular.
> - Reportes: importe y número de ventas vigentes del día y producto más vendido por unidades.
> Usa nombres descriptivos en español y comenta las funciones importantes.

## Prompt 2 — Mejora (reglas de negocio y validaciones)

> Mejora el código anterior con estas reglas:
> 1. El stock NO se descuenta al agregar al detalle; solo al confirmar, una sola vez. Al confirmar, vuelve a validar el stock acumulado por producto.
> 2. Cada venta debe guardar una copia del nombre y precio unitario, para que editar el precio no altere el historial.
> 3. No permitir eliminar productos que estén en ventas vigentes; pedir confirmación antes de eliminar.
> 4. Anular: pedir confirmación, devolver el stock, marcar la venta como "anulada" e impedir anularla dos veces. Los reportes excluyen anuladas.
> 5. Rechazar nombre vacío, precio ≤ 0, stock negativo o decimal y cantidades no enteras. Si se rechaza, no se modifica nada.
> 6. Mostrar importes con Intl.NumberFormat en soles (S/ 0.00).
> 7. Cargar Laptop, Teclado y Mouse como datos demo solo si LocalStorage está vacío.

## Prompt 3 — Seguridad y diseño adaptable

> Revisa el código: los textos que escribe el usuario no deben interpretarse como HTML (evita innerHTML con datos; usa textContent).
> Haz la interfaz adaptable a 375 px: en móvil, convierte las tablas en tarjetas apiladas usando data-label, sin scroll horizontal.
> Agrega mensajes de éxito y error visibles.

## Prompt 4 — Depuración

> Si el JSON de LocalStorage está dañado, la app falla al cargar. Agrega try/catch al leer y guardar.
> Además, si se pierde el contador de IDs, se pueden repetir IDs: recalcula el contador a partir del ID más alto existente.

## Verificación realizada (pruebas de aceptación)

| Prueba | Resultado obtenido |
|---|---|
| Registrar producto válido | Aparece en la tabla y se conserva al recargar ✔ |
| Precio negativo / nombre vacío | Rechazado con mensaje claro ✔ |
| Vender 2 teclados + 1 mouse | Total S/ 200.00; stock teclado 8, mouse 14 ✔ |
| Intentar vender 9 teclados | Rechazado; stock e historial sin cambios ✔ |
| Recargar la página | Se mantienen productos, ventas y reportes ✔ |
| Anular la venta de S/ 200.00 | Stock vuelve a 10 y 15; reporte en S/ 0.00 ✔ |
| Extra: nombre con `<img onerror>` | Se muestra como texto, no se ejecuta ✔ |
