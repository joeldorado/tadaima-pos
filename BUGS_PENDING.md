# Bugs Pendientes — Tadaima POS

> Lista corta de bugs reportados que aún no se han arreglado. Cada uno con
> fecha, archivo aproximado y severidad. Se mueven al MASTERLOG cuando se
> resuelven.

## 🟡 Validación: Precio obligatorio al crear producto (falta el candado del servidor)

**Reportado:** 2026-05-25 (Joel) · **Actualizado:** 2026-12-07

**La regla hoy (desde Precargados, 2026-12-04):** el Precio Normal (`price_1 > 0`)
es obligatorio para **gerente y cajero**. El **admin** puede dar de alta sin precio
a propósito (precargado: basta nombre y precio **o** costo) y el producto queda
marcado «Precargado» hasta que tenga stock y precio. Ver «Precargados» en `AGENTS.md`.

**Ya está:**
- Web: `productFormRequirements` en `landing/src/lib/preload.ts` (usado en
  `ProductsPage.tsx`) no deja guardar a gerente ni cajero sin Precio Normal
  («Precio Normal es requerido»).
- Un producto sin precio no se vende: Caja no lo agrega (`hasSalePrice`) y
  `CheckoutService` rechaza la línea en $0 (salvo regalo o dañado con precio manual).

**Falta:**
- El servidor sigue aceptando `prices.price_1` vacío o en 0 de cualquier rol
  (`StoreProductRequest` tiene `nullable|min:0`). La app móvil o una llamada directa al API pueden dar de alta
  sin precio sin quedar marcadas como precargadas.
- Esperado: en `POST /products`, si quien lo manda **no es admin**, exigir
  `prices.price_1` > 0 (422 con mensaje claro). Al admin no se le exige (precargado).
  Antes de cerrarlo, revisar que la app móvil siempre mande precio al dar de alta.

**Archivos a tocar:**
- `backend/app/Http/Requests/StoreProductRequest.php` (regla según rol)

**Tests sugeridos:**
- Gerente o cajero: POST /products sin `price_1` o con 0 → 422.
- Gerente o cajero: con `price_1: 100` → 201.
- Admin: sin `price_1` → 201 y queda precargado.

**Severidad:** 🟡 Baja-media — la web ya lo impide y un producto sin precio no se
puede vender; solo queda el hueco del API directo (app móvil).

---
