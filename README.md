# Vigilante

App de caja y turno para un local. Se instala en el celular y funciona sin internet.

## Qué trae

- **Caja**: apertura, ventas y egresos (efectivo o transferencia), efectivo esperado y cierre con arqueo contando billetes por denominación, con la diferencia contra lo contado.
- **Compra**: calculadora de compra con lista de precios, total e historial.
- **Productos**: nombre, precio y foto, alta rápida y búsqueda. Tocar un producto suma su precio al total.
- **Vuelto**: cuánto dar de cambio y con qué billetes.
- **Turno**: faltantes, checklist editable con horarios y notas de traspaso.

## Cómo se guarda

Los datos quedan en el teléfono (localStorage y IndexedDB), sin servidor y sin cuentas. En el menú de la app hay copiar y restaurar respaldo.

## Cómo se publica

Es estático: `index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js` e íconos. Se sirve desde GitHub Pages y el service worker cachea el shell para que abra sin red.

## Correr local

```
python3 -m http.server 8080
```

Después abrir http://localhost:8080/. El service worker necesita HTTPS o localhost.
