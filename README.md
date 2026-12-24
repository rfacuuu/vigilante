# Vigilante

App de caja y turno para un local. Se instala en el celular y funciona sin internet.

## Qué trae

- **Caja**: abrir con el efectivo del arranque, cargar ventas y egresos, efectivo esperado y cierre con arqueo contando billetes por denominación.
- **Calculadora**: teclado grande para cuentas sueltas (+ − × ÷) y para armar la venta. Cada monto se puede etiquetar con el producto en dos toques. Cobrar en efectivo o transferencia y el vuelto con los billetes justos.
- **Productos**: nombre, precio y foto. Se tocan desde la calculadora y se suman solos.
- **Turno**: faltantes, checklist con horarios y notas de traspaso.

## Cómo se guarda

Los datos quedan en el teléfono (localStorage e IndexedDB), sin servidor y sin cuentas. En el menú de la app hay copiar y restaurar backup.

## Cómo se publica

Es estático: `index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js` e íconos. Se sirve desde GitHub Pages y el service worker cachea el shell para que abra sin red.

## Correr local

```
python3 -m http.server 8080
```

Después abrir http://localhost:8080/. El service worker necesita HTTPS o localhost.
