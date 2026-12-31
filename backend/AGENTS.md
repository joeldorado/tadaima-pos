# Tadaima POS — Backend (Laravel API)

> **Antes que esto, lee [`../AGENTS.md`](../AGENTS.md)** (estado de producción y reglas
> internas de todo el proyecto). Este documento es la referencia del backend: cómo
> está armado, cómo correrlo y la referencia completa de endpoints.
>
> Para el detalle de los contratos JSON que consume la app móvil, ver también
> `../pos-app/docs/BACKEND_API.md`. La fuente de verdad de las rutas siempre es
> `routes/api.php`.

---

## 1. ¿Qué es Tadaima POS?

Sistema de **punto de venta multi-sucursal** para tiendas de electrónica,
accesorios y librería (mangas/tomos). El núcleo del negocio son las **preventas
(pre-órdenes)**: los clientes reservan productos que aún no llegan a la tienda,
pagando un anticipo, y liquidan al recoger.

Capacidades principales:
- **Caja / cortes** por persona (cada usuario abre y cierra su propio turno).
- **Ventas** con carrito client-authoritative (el carrito vive en el cliente; se
  manda completo al cobrar).
- **Preventas**: catálogos de proveedor + folios con anticipo → liquidación.
- **Apartados (layaways)**, **traslados** entre tiendas, **inventario** por bodega.
- **Reportes** (corte del día, ventas, inventario, top productos, preventas).
- **Lealtad** (integración con Supabase de socios Tadaima — solo lectura).
- **RBAC**: admin / gerente / cajero, con gating dentro de los controllers.

### Stack

| Capa | Tecnología |
|------|-----------|
| Framework | Laravel 13, PHP 8.3 |
| Auth | Laravel Sanctum (Bearer token) |
| DB producción | PostgreSQL en Supabase (proyecto `yndrdteeuljxsovvgyue`, pooler session :5432) — desde 2026-08-03 |
| DB tests | SQLite en memoria (`RefreshDatabase`) |
| Storage | Google Cloud Storage (`gs://tadaimapos-media`, público) en prod; local en dev |
| Deploy | Cloud Run (us-east1), build remoto en Cloud Build |
| Tests | PHPUnit |

### Entornos

| Entorno | API base |
|---------|----------|
| Local | `http://localhost:8000/api/v1` |
| Producción | `https://tadaimamexico.com/api/v1` (Cloud Run `tadaima`, proyecto `tadaimapos`, us-east1) |
| URL directa | `https://tadaima-747134907044.us-east1.run.app/api/v1` |

> ⚠️ `tadaima.poslite.com.mx` (proyecto viejo `impusodigitaldorado`) fue **eliminado el 2026-08-18** — ya no existe. Todo el equipo entra por `tadaimamexico.com`.

Credenciales: pídeselas a Joel. **Nunca** se escriben en el repo (es público) y prod
tiene datos reales del cliente.

---

## 2. Convenciones de la API

**Base URL:** todo cuelga de `/api/v1` (configurado en `bootstrap/app.php`).

**Auth:** Bearer token Sanctum en header `Authorization: Bearer <token>`. Casi
todo está bajo `auth:sanctum`. Públicas: `POST /auth/login` y
`GET /public/catalog/{catalogUrl}`.

**Envelope de éxito:**

```json
{ "success": true, "data": <payload>, "message": "..." }
```

**Envelope de error:**

```json
{ "success": false, "error": "mensaje legible", "errors": { "campo": ["..."] } }
```

**RBAC:** el gating por rol (admin/gerente/cajero) ocurre **dentro de los
controllers**, no en las rutas. Patrón típico: gerente scoped a su `store_id`,
cajero scoped a su tienda + solo sus propios datos, admin ve todo.

**Paginación:** respuestas paginadas traen `{ data: { data: [...], pagination: {
total, per_page, current_page, last_page } } }`. Algunas (clientes) devuelven
array plano.

---

## 3. Cómo correrlo en local

```bash
cd backend
composer install
cp .env.example .env        # ajusta DB/credenciales
php artisan key:generate
php artisan migrate --seed   # crea esquema + datos base (admin, roles, métodos de pago)
php artisan serve            # http://localhost:8000
```

Para desarrollo usa SQLite local (ver `docs/LOCAL_DEV_SETUP.md`). **No conectes tu
entorno local a la base de producción** (Supabase): tiene datos reales del cliente.

### Tests

```bash
php artisan test                       # toda la suite (SQLite aislado, no toca prod)
php artisan test --filter QABugFixesTest
```

### Deploy

Desde la **raíz** del repo (no desde `backend/`). Flujo completo, con prueba antes
de mandar tráfico y rollback, en [`../AGENTS.md`](../AGENTS.md) §6:

```bash
gcloud run deploy tadaima --source . --project tadaimapos --region us-east1 --no-traffic --tag candidate
```

El `docker/entrypoint.sh` corre `php artisan migrate --force` en el arranque del
contenedor → **las migraciones se aplican solas a prod en cada deploy**.

---

## 4. Arquitectura y decisiones clave (ADRs)

El backend mantiene servicios explícitos para la lógica de negocio (controllers
delgados → `app/Services/`). Decisiones load-bearing:

| ADR | Qué |
|-----|-----|
| **ADR-014** | **Carrito client-authoritative.** El carrito vive en el frontend; `POST /sales` recibe `items[]` directos. Casi no se usan los drafts en vivo (endpoints comentados en `routes/api.php`). |
| **ADR-015** | **`cost_at_sale` (snapshot de costo).** `sale_items.cost`, `pre_sale_order_items.cost` y `layaways.cost` se congelan al INSERT. Re-preciar un producto NO altera reportes históricos. `cost` se expone solo a admin (o rol con `can_view_cost`). Desde 2026-08-18 también se congela la IDENTIDAD: `sale_items.product_name`/`product_sku` — eliminar un producto (ventas ya NO bloquean el DELETE; solo apartados) deja `product_id` NULL pero la venta conserva nombre/SKU en historial, reportes, top-products y ticket (`product_deleted: true` en el Resource). Desde 2026-10-10 también la IMAGEN: `sale_items.product_image` guarda el `image_path` de la primera imagen válida al cobrar (sin backfill: las líneas viejas quedan en NULL y el Resource cae a la imagen actual del catálogo); `SaleItemResource` la devuelve ya resuelta en `product_image` y en `product.image`. |
| **ADR-016** | **Cancelaciones con log + reverso de caja.** `POST /sales/{id}/cancel` y `POST /pre-sale-orders/{id}/cancel`: editan in-place, restauran stock (`InventoryMovement` type `devolucion`), reversan efectivo (`cash_movements` type `salida`) y guardan snapshot en `sale_cancellations`. Desde 2026-09-29 se devuelve lo **cobrado** (neto con descuento/aumento prorrateado por cantidad): `amount_refunded = total antes − total después`. Desde 2026-09-30 las ventas con **tarjeta** también se cancelan (del cajón sale solo la porción en efectivo; preventas con tarjeta y el `/return` viejo siguen bloqueados). |
| ADR-016 (preventas, 2026-11-13) | El rollback de preventa deshace la **última entrega** registrada en `pre_sale_deliveries` y su pago, no «el último pago»; `full` se bloquea con partidas entregadas; las preventas **no restauran stock** (entregar nunca lo descuenta). Folios sin registro de entrega: el último pago es la liquidación salvo que sea el «Anticipo inicial». Invariante: pagado ≥ Σ total de partidas entregadas (`PreSaleOrderService::assertPaidCoversDelivered`). |
| **ADR-017** | **Una caja por persona.** Cada usuario opera su propia sesión/corte; la caja se nombra `"{usuario} · {tienda}"`. Varios usuarios pueden tener caja abierta en la misma tienda a la vez. Corte = por persona (mismo user en 2 devices = 1 corte). |
| **ADR-018** | **Paquetes como productos (2026-10-07), virtuales desde 2026-12-09.** Un paquete es `products.product_type='bundle'` + `product_bundle_items`. **No tiene stock propio ni se arma:** vender un paquete descuenta sus piezas de Exhibición (`CheckoutService` las expande y bloquea por pieza; 422 con el nombre del paquete y de la pieza que falta) y guarda lo que salió en `sale_item_bundle_components`, que usan cancelar, devolver y borrar el corte para regresarlo. «Se pueden vender» = `min floor(exh_i / qty_i)` (`App\Support\BundleStock`). `bundle_assemblies` queda como historial de los armados viejos (la migración `2026_12_09_000002` los desarmó). Costo del paquete = Σ costo componente × qty (null si falta alguno; fórmula en `App\Support\BundleCost`), refrescado al crear/editar **y cuando cambia el costo de una pieza** (2026-10-14: PUT `/products` y `/mangas`, `tadaima:homologar-costo-tomos` y `tadaima:import-macro` llaman `BundleCost::syncForComponents`; quien escriba `products.cost` por query builder también debe llamarlo, con la misma conexión). No se trasladan entre tiendas (2026-10-08) ni se apartan (2026-12-09). Ver tabla "Paquetes" en §5 y `../AGENTS.md` §Paquetes. |
| Cobro mixto atómico (2026-11-17) | `POST /sales/mixed` → `App\Services\MixedCheckoutService`. Caja cobraba una mesa con folio cargado en tres llamadas (venta → preventa nueva → entrega del folio); cuando la última fallaba (folio ya entregado desde otra mesa) la venta ya estaba guardada. Lo mismo en la mesa sin folio con producto + preventa nueva (venta → folio nuevo sin cupo). Ahora es una sola transacción que envuelve a los servicios de siempre (cada uno abre la suya: savepoints), con 3 intentos: es la única que toma candados de catálogos de preventa Y de inventario, y ante un candado cruzado (deadlock) Postgres tumba a una sin guardar nada y Laravel la repite. **El `catch` de `DomainException` va FUERA de esa transacción** (en el controller): atraparla adentro confirmaría lo que ya se escribió. No tiene reglas propias: las de validación salen de `CheckoutRequest::saleLineRules`, `UpdatePreSaleOrderStatusRequest::deliveryRules` y `StorePreSaleOrderRequest::orderRules` (un solo lugar para los dos endpoints). `PreSaleOrderService` lanza `PreSaleOrderNotReadyException` (extiende `DomainException`: los endpoints viejos responden igual) para que el cobro mixto mande un código. |
| Guard de precios | `CheckoutService` valida server-side que cada `price` coincida (±$0.01) con un nivel del catálogo del producto para esa tienda. Items `is_damaged=true` permiten precio manual. Para cobrar ARRIBA del catálogo existe el aumento por línea (`items.*.line_surcharge`, 2026-09-29): el `price` sigue siendo el de catálogo y el aumento va en `sale_items.surcharge_*`. |

**Regla de negocio crítica:** la **comisión de terminal NUNCA se cobra al
cliente** — la tienda la absorbe. Se guarda el `commission_amount` por venta solo
para reportes.

> ⚠️ **NO QUITAR — `SaleResource.cancelled_items[].cost` (2026-07, Ruben/Reportes).**
> El `map` de `cancelled_items` en `app/Http/Resources/SaleResource.php` expone el
> campo **`cost`** (el `cost_at_sale` del snapshot, ver ADR-015 + línea 96 de
> `SaleCancellationService`), gateado igual que `SaleItemResource` (solo admin /
> `can_view_cost`, si no `null`).
> **Por qué existe:** el Reporte de Ventas (`landing/src/pages/ReportsPage.tsx`)
> netea las ventas canceladas (positivo + negativo → 0). Sin este `cost`, la
> cancelación restaría **$0 de costo**, inflando el Costo y descuadrando la
> Utilidad Neta (bug real: producto costo 100, se cancela 1 venta → utilidad salía
> $100 de menos). Es aditivo y respeta el gating; **no lo elimines** al refactorizar
> el Resource ni al regenerar `cancelled_items`.

> ⚠️ **NO QUITAR — filtros `from`/`to`/`store_id`/`user_id` en `GET /supplies/movements` (2026-07, Ruben/Reportes).**
> `SuppliesController::movements` acepta ahora `?from&to` (rango día-negocio, mismo
> `DateRange::fromUtc/toUtc` que `/reports/supplies`), `?store_id` (desde 2026-10-12
> filtra por la tienda del MOVIMIENTO, `supply_movements.store_id`; los registros
> anteriores, con esa columna NULL, caen a la tienda dueña del insumo,
> `supplies.store_id` vía `whereHas`; NULL en ambas = toda la empresa) y `?user_id` (filtra por quién REGISTRÓ la compra — filtro de usuario del
> Reporte; el cajero ya queda scoped a lo suyo). Desde 2026-10-19 también `?dates=a,b,c`
> (fechas sueltas, `DateRange::applyDates`, gana sobre `from`/`to`) para los egresos del modo
> "Fechas sueltas" de Reportes → Ventas. El eager-load ya trae `user:id,name`
> (**quién registró la compra**) y el select del `supply` incluye `store_id`.
> **Por qué:** el Reporte de Ventas lista los insumos (egresos) del MISMO rango y
> tienda que el resto del reporte, y muestra **quién metió cada gasto** (es dinero
> que sale de la tienda). Sin estos filtros la lista traía los últimos 200 de toda
> la empresa sin importar fechas. Es aditivo (los params son opcionales) y respeta
> el scope por empresa + el gating de cajero (solo ve las suyas). **No los elimines.**

**Tiendas y bodegas:** toda tienda necesita su almacén `type='store'` para
recibir inventario. El selector de inventario en alta de producto lista
*warehouses*, no *stores*. Por eso `StoreController::store` auto-crea el warehouse
al dar de alta una tienda (y existe la migración de backfill
`2026_06_03_000001` para tiendas legacy sin bodega).

---

## 5. Referencia de endpoints

> Base: `/api/v1`. ✅ = pública (sin auth). Todo lo demás requiere
> `Authorization: Bearer <token>`. Fuente de verdad: `routes/api.php`.

### Autenticación (`AuthController`)

| Método | Path | Notas |
|---|---|---|
| POST | `/auth/login` ✅ | `{ email, password }` → `{ token, user }`. Contraseña mala → 401 «Credenciales incorrectas.», exista o no la cuenta. Cuenta desactivada con su contraseña correcta → 403 «Tu cuenta está desactivada…», sin token (2026-12-29) |
| POST | `/auth/logout` | Invalida el token actual |
| GET | `/auth/me` | Usuario autenticado + tienda + roles |
| POST | `/auth/password` | Cambia la contraseña propia: `{ current_password, password }` (mínimo 8, distinta de la actual). Cierra sus otras sesiones y conserva la que la cambió. 5 intentos por minuto por persona → 429 (2026-12-29) |

### Catálogo público (`CatalogController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/public/catalog/{catalogUrl}` ✅ | Catálogo público de una tienda (tienda online) |

### Usuarios (`UserController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/users/online` | "Cajeros conectados" (heartbeat de presencia) |
| GET | `/users` · GET `/users/{id}` | Listar / ver. Quien no es admin solo ve los de su tienda: el listado los filtra y la ficha de otra tienda → 403; la propia siempre se ve (2026-12-29) |
| POST | `/users` · PUT `/users/{id}` · DELETE `/users/{id}` | CRUD (delete = soft: `active = false`). Cambiar `active` cierra todas las sesiones de esa cuenta (`UserAccessService`, 2026-12-29); por PUT solo lo cambia el admin (de otro rol se ignora) y el gerente da de baja con DELETE. 422 al desactivar la cuenta propia o al último administrador activo. Un token de una cuenta inactiva → 401 en todo el API (`AppServiceProvider`, sin consultas extra). **`password` por PUT** (solo admin) también cierra todas las sesiones de esa cuenta; si es la suya, menos la actual. **Al crear**, `can_view_cost`, `can_edit_catalog`, `can_manage_promos` y `company_id` solo cuentan si crea un admin; de un gerente se ignoran y los decide el servidor (promos: solo si el rol las trae y quien crea las maneja). `active` y los tres `can_*` son sí o no: null → 422 |
| POST | `/users/{user}/roles` | Asigna rol — **sincroniza** (borra previos + inserta). 422 si dejaría al sistema sin administradores activos. Pasar a gerente enciende `can_manage_promos` solo si quien da el rol las maneja (2026-12-30); pasar a cajero lo apaga; volver a dar el mismo rol no lo toca |
| DELETE | `/users/{user}/roles/{roleId}` | Quita un rol. Mismo permiso que asignarlo y mismo 422 (2026-12-29) |
| POST | `/users/{user}/avatar` | Sube avatar (multipart) |
| PUT | `/users/{user}/avatar/external` | Avatar por URL externa |
| DELETE | `/users/{user}/avatar` | Quita avatar |

### Roles y Permisos (`RoleController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/permissions` | Catálogo de permisos |
| GET | `/roles` · POST `/roles` · PUT `/roles/{role}` | Listar / crear / editar. Crear y editar, solo admin; el rol de administrador no se renombra → 422 (2026-12-29) |
| POST | `/roles/{role}/permissions` | Asigna permisos a un rol. Solo admin (2026-12-29) |

### Caja / Sesiones (`CashRegisterController`) — ADR-017

| Método | Path | Notas |
|---|---|---|
| GET | `/cash/registers` | Cajas activas (cada una con su `active_session`) |
| GET | `/cash/session` | Mi sesión activa (corte actual) o `null` |
| GET | `/cash/active-sessions` | Quién tiene caja abierta (admin: todas) |
| POST | `/cash/open` | Abrir/reanudar. 409 estructurado si ya hay sesión |
| POST | `/cash/close` | Cerrar corte (`{ closing_cash }`) |
| POST | `/cash/movements` | Entrada/salida/ajuste |
| GET | `/cash/movements` | Movimientos + balance en vivo |
| POST | `/cash/sessions/{session}/force-close` | **Solo admin** — cierra sesión colgada de otro |
| GET | `/cash/sessions/{session}/delete-preview` | **Solo admin** — todo lo que "Borrar corte" quitaría (ventas, stock que regresa, preventas, movimientos, insumos, avisos, bloqueos) |
| DELETE | `/cash/sessions/{session}` | **Solo admin** — borra el corte con todo lo suyo (`confirm: "BORRAR"`, `CashSessionDeletionService`; snapshot en `system_logs`) |

### Ventas (`SalesController`) — ADR-014/016

| Método | Path | Notas |
|---|---|---|
| GET | `/sales` · GET `/sales/{id}` | Lista paginada (scoped por rol) / detalle |
| POST | `/sales` | **Checkout.** `items[]` + `payments[]` directos (carrito client-authoritative). `items.*.comment` (opcional, máx. 80, exige `calc_version: 2`): comentario interno del cajero → `sale_items.comment`; no toca montos ni se imprime. `items.*.is_gift` + `items.*.gift_note` (2026-10-31, exige `calc_version: 2`): regalo — `price` = el de catálogo (se valida), la línea se guarda en price/total/cost 0 y el detalle en `sale_gifts`; sin descuento/aumento/dañado. `payments.*.amount` acepta 0 solo si el total es 0 (venta 100% regalo) |
| POST | `/sales/mixed` | **Cobro mixto de Caja en UNA transacción (2026-11-17).** Una mesa que mezcla preventa y venta. Tiene que venir `liquidation` o `new_order` (una venta sola es `POST /sales`). `liquidation` (el folio cargado que se entrega; si viaja, exige `pre_sale_order_id` e `item_ids[]` — aquí las piezas SIEMPRE viajan, no existe el modo «entrega todo sin validar dinero» de la app móvil —, más `payment {amount, payment_method_id?}` e `item_discounts[]` opcionales; mismas reglas que `PATCH /pre-sale-orders/{id}/status`), `sale` (opcional: `calc_version: 2`, `items[]`, `payments[]`, `cash_received*`, `exchange_rate`, `change_amount`, mismas reglas por línea que `POST /sales`) y `new_order` (opcional: `items[{catalog_id, quantity, price_level}]`, `advance_amount`, `payment_method_id`; exige `customer_id`). `store_id`, `register_session_id` (siempre obligatorio) y `customer_id` van arriba y son de toda la operación. `MixedCheckoutService` llama, en este orden, a `liquidate` → `checkoutDirect` → `createOrder` (con `linked_sale_id`) dentro de una sola `DB::transaction`: si cualquiera falla, no queda venta, pago, entrega ni stock movido. Candados: `storeScopeError` para la tienda de la venta **y** la del folio, y el de caja (`CASH_SESSION_CLOSED` / `CASH_SESSION_STALE`). Respuesta 201: `{ sale, delivered_order, new_order }` (en `null` lo que no viajó). Folio que ya no se puede entregar → 422 con `errors.code[0]` = `PRESALE_ORDER_ALREADY_DELIVERED` (folio o partida ya entregados) o `PRESALE_ORDER_NOT_READY` (cancelado, vencido, sin partidas por entregar). Folio de otra tienda que la del cobro (solo le puede pasar al admin; 2026-11-18) → 422 `PRESALE_ORDER_WRONG_STORE`. Los endpoints de siempre no cambian (los usa la app móvil) |
| POST | `/sales/{sale}/return` | Devolución (restaura inventario) |
| POST | `/sales/{sale}/cancel` | Cancelación parcial/total con log + reverso (también tarjeta desde 2026-09-30: sin salida de caja) |
| PUT | `/sales/{sale}/payments` | Corregir el método de pago (2026-09-30): caja de la venta abierta o admin; misma suma; `SalePaymentCorrectionService` |
| GET | `/sale-cancellations` | Historial de cancelaciones (filtros + paginado) |

### Sales Drafts (`SalesDraftController`)

> Casi todo comentado por ADR-014. Solo queda inspección admin.

| Método | Path | Notas |
|---|---|---|
| GET | `/sales-drafts` · POST `/sales-drafts` | Listar / crear |
| GET | `/sales-drafts/{salesDraft}` · DELETE `/sales-drafts/{salesDraft}` | Ver / cancelar |

### Preventas — Catálogos (`PreSaleCatalogsController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/pre-sale-catalogs` · POST `/pre-sale-catalogs` | Listar / crear |
| GET | `/pre-sale-catalogs/{id}` · PATCH `/pre-sale-catalogs/{id}` | Ver / editar. `cost` y `margin_percent` llegan en null a quien no tiene `can_view_cost` (`has_real_cost` dice si hay costo); en el PATCH, un `cost` / `margin_percent` null o 0 de ese usuario se ignora (2026-12-30: no borra lo que no ve), un monto mayor a 0 sí se guarda |
| GET | `/pre-sale-catalogs/{id}/customer-usage` | `?customer_id=&store_id=` → `{ limit, used, remaining }` del cliente (identidad amplia) **en esa tienda** (2026-11-18, regla de Pier; ver `../AGENTS.md` §5). Sin `store_id` usa la tienda del usuario; tienda ajena → 403 |
| PATCH | `/pre-sale-catalogs/{id}/status` | Cambiar estado. `cancelled` pasa por `PreSaleCatalogCancellationService` (2026-10-09): cancela los folios abiertos en transacción, log por folio + `system_logs` (`pre_sale_catalog.cancelled`); body opcional `expected: {to_cancel, with_money}` → 422 si entraron folios/cobros desde la vista previa. Los anticipos cobrados NO bloquean (decisión Joel): se avisa que no se devuelven |
| GET | `/pre-sale-catalogs/{id}/cancel-preview` | **Vista previa de "Cancelar catálogo".** Folios por estado, cuántos tienen dinero / tarjeta / artículos de otros catálogos, anticipos cobrados (efectivo/tarjeta), por cobrar, tiendas afectadas (la del gerente primero), unidades, `warnings`, `blockers` y `counts` |
| POST/DELETE | `/pre-sale-catalogs/{id}/image` | Imagen del catálogo |

### Preventas — Folios/Órdenes (`PreSaleOrdersController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/pre-sale-orders` · POST `/pre-sale-orders` | Listar / crear folio. POST acepta (2026-12-07) `cash_received_usd`, `exchange_rate`, `cash_received`, `change_amount` opcionales: el efectivo del anticipo con dólares, guardado en su pago en efectivo (`App\Support\PresaleCash`; dólares sin TC, sin pago en efectivo o en Mixto → 422). Los mismos campos en `PATCH …/status` (liquidación) y en `liquidation` / `new_order` de `POST /sales/mixed`. `payments[]` del Resource y `pre_sale_payments[]` de `GET /reports/cash/{session}/detail` los devuelven; el corte suma esos dólares a `expected_usd` |
| GET | `/pre-sale-orders/{id}` | Detalle del folio |
| POST | `/pre-sale-orders/{id}/payments` | Registrar anticipo / abono |
| PATCH | `/pre-sale-orders/{id}/status` | Cambiar estado. Con `status=delivered` (2026-11-13) acepta `item_ids[]` (partidas que se lleva el cliente) y `payment {amount, payment_method_id?}`: entrega SOLO esas y cobra en la misma transacción; exige pagado ≥ Σ total de partidas entregadas (±0.01), el cobro no puede exceder el saldo y la entrega queda en `pre_sale_deliveries`. Sin esos campos entrega todas las partidas llegadas, sin validar dinero ni registrar entrega (app móvil). El folio pasa a `delivered` cuando no queda ninguna pendiente. `item_discounts[] {item_id, kind, basis, value, reason, note?}` (2026-11-16): descuento manual por partida de esa entrega; el servidor calcula el monto (`PresaleItemDiscount::amount`) y lo rechaza si pasa lo que le falta pagar a la pieza (422). El neto de la partida (`subtotal`) ya lo trae. Un admin con caja abierta en otra tienda recibe 422 `PRESALE_ORDER_WRONG_STORE` al entregar (2026-11-18: se recoge donde se apartó) |
| PATCH | `/pre-sale-orders/{id}/items/{itemId}/deliver` | Entregar/desentregar un item sin cobro (legacy; Caja web ya no lo usa). 422 al regresar a pendiente una partida que pertenece a una entrega registrada (se revierte la entrega). Al entregar aplica el mismo 422 `PRESALE_ORDER_WRONG_STORE` |
| POST | `/pre-sale-orders/{id}/cancel` | ADR-016. `mode=full`: cancela el folio y reversa todos los pagos — **422 si tiene partidas entregadas**. `mode=liquidation_rollback`: deshace la ÚLTIMA entrega (sus partidas → pendiente y sin descuento, SU pago queda devuelto, folio → `ready`); vale en `delivered` y en `ready` con entregas. Tarjeta bloquea. No mueve inventario. Los pagos devueltos no se borran (2026-12-07): `pre_sale_order_payments.reverted_at` + `sale_cancellation_id` (SoftDeletes: el folio y el Resource no los ven; el corte sí, donde entraron) y además quedan en `sale_cancellations.payment_snapshot` |

### Apartados / Layaways (`LayawayController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/layaways` · POST `/layaways` | Listar / crear apartado |
| GET | `/layaways/by-product/{productId}` | Apartados de un producto |
| GET | `/layaways/{layaway}` · PATCH `/layaways/{layaway}` | Ver / editar |
| PATCH | `/layaways/{layaway}/status` | Cambiar estado (incluye entrega → venta) |
| POST/GET | `/layaways/{layaway}/payments` | Abonos |

### Productos (`ProductController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/products` | `?preloaded=1` (solo precargados, 2026-12-04; también en `/mangas`; el Resource trae `preloaded_at` y `preloaded_by_name`, y `/products/stats` el contador `precargados`). `?light=1` (payload ligero), `?search=`, `?store_id=`, `?sort=top\|stock_desc\|stock_asc\|price_desc\|price_asc\|newest\|oldest` (precio = nivel A; los agotados siempre al final; un valor desconocido cae al orden por defecto), `?type=`, `?no_cost=1` (+`?no_cost_stock=con_stock\|exhibicion\|bodega\|todos`) |
| GET | `/products/lookup` | `?code=` (+`?exclude_id=`) — productos que YA tienen ese código (exacto contra SKU o barcode, sin distinguir mayúsculas; máx 3, SKU primero). Aviso de duplicado en el alta |
| GET | `/products/missing-cost/summary` | Contadores del modal "Productos sin Costo" por chip (`con_stock`, `exhibicion`, `bodega`, `todos`). Requiere `can_view_cost`; no-admin anclado a su tienda |
| GET | `/products/{id}` | Detalle completo |
| POST | `/products` · PUT `/products/{id}` · DELETE `/products/{id}` | CRUD. POST acepta `preloaded: true` (2026-12-04, igual en `POST /mangas`): marca el alta como precargada solo si quien lo manda es admin; de otro rol se ignora. La marca se quita sola con stock > 0 y `price_1` > 0 (`App\Support\PreloadedProduct`; ver «Precargados» en `../AGENTS.md` §5). DELETE = borrado físico con snapshot en `sale_items` (ADR-015); `ProductDeletionService` es la única puerta (apartados y componente de paquete bloquean). Body opcional `expected: {stock_total, layaways, transfers_pending}` (lo que vio el modal): si cambió → 422 "vuelve a abrir la vista previa". Sin body sigue igual (app móvil) |
| GET | `/products/{product}/delete-preview` | **Vista previa antes de eliminar (2026-10-09).** Stock por tienda (Exhibición/Bodega, la del usuario primero), ventas que quedan, apartados, preventas, traslados pendientes, paquetes, promos, `warnings`/`force_warnings`, `blockers`/`force_blockers` y `counts` (se reenvían como `expected`). Mismo gate que el DELETE; sirve también para tomos |
| GET | `/products/{product}/stock-history` | **Historial de stock (2026-11-19)**, también para tomos. `?store_id&warehouse_id&from&to&page&per_page` (`from`/`to` = día de negocio Tijuana, `per_page` máx 500, default 100). Respuesta: `{ data: [{ id, type, quantity, stock_delta, reference, notes, warehouse_id, warehouse{id,name,type,store_id,store_name}, user{id,name}, created_at }], pagination, current_stock: [{ warehouse_id, warehouse_name, warehouse_type, store_id, store_name, quantity }] }` (más nuevo primero; `current_stock` con los mismos filtros). Gerente/cajero: sin `store_id` = su tienda; otra tienda o almacén ajeno → 403; sin tienda asignada → 403. Admin: todas o la que elija. Sin costos. `ProductStockHistoryController` + `ProductStockHistoryService` |
| GET | `/products/{product}/incoming-transfers` | **Traslados pendientes hacia la tienda con este producto (2026-12-07)**, también para tomos; aviso al subir stock a mano. `?store_id`. Array (máx. 20, más viejo primero) de `{ transfer_id, reference "TRASLADO-48", quantity, to_warehouse_id, to_store_id, to_store_name, from_store_id, from_store_name, requested_by, created_at }`. Gerente/cajero: su tienda (otra → 403; sin tienda → `[]`). Admin: todas o la que pida. Una consulta, solo lectura (`TransferController::incomingForProduct`) |
| DELETE | `/products/{product}/force` | "Borrar TODO" (solo admin): también sus apartados. Mismo `expected` opcional |
| POST | `/products/{product}/images/upload` · POST `images` · DELETE `images/{image}` · PUT `images/reorder` | Imágenes |
| GET | `/products/{product}/store-prices` · PUT/DELETE `store-prices/{store}` | Precios override por tienda |

### Paquetes (`BundlesController`) — 2026-10-07, virtuales desde 2026-12-09

> Un paquete es una fila de `products` con `product_type='bundle'` (como los tomos con
> `'manga'`): composición en `product_bundle_items`. **No tiene stock propio**: se vende de sus
> piezas en Exhibición (ADR-018). `bundle_assemblies` es solo el historial de armados viejos.
> Lógica en `App\Services\BundleService` (CRUD), `BundleAvailability` / `App\Support\BundleStock`
> («se pueden vender N» por tienda) y `App\Support\BundleSalePieces` (piezas de una venta);
> códigos en `App\Support\BundleCodes` (SKU `PAQ-0001`, EAN-13 interno prefijo 200).
> Definición global (todas las tiendas la ven). Cualquier rol crea; editar = admin/gerente
> (`adminOrManagerGateError`, misma política que productos; `catalog_visible` además exige
> `catalogEditError`); borrar = `canDeleteProductsError`. La UI esconde Editar/Activar y Borrar a
> quien no los tiene (`bundlePermissions` en `landing/src/lib/permisos.ts`, 2026-10-14).

| Método | Path | Notas |
|---|---|---|
| GET | `/bundles` | `?store_id=&search=&active=&bundle_kind=product\|manga&page=&per_page=` (máx 200; `product` incluye los viejos con `bundle_kind` NULL). Cada paquete trae `availability[]` por tienda permitida: `sellable` (lo que se puede vender con Exhibición) y por componente `stock_exhibicion`, `stock_bodega`, `max_from_exhibicion`, `limiting`. `max_buildable` y `stock_exhibicion` del paquete = `sellable` y `stock_bodega` = 0 (compatibilidad). Un stock negativo de una pieza cuenta como 0 |
| POST | `/bundles` | `{ name, description?, sku?, barcode?, prices{price_1 requerido}, components[{product_id, quantity}] (≥2 distintos, sin paquetes anidados ni inactivos), catalog_visible?, bundle_kind?: product\|manga }`. SKU/barcode se generan si no vienen (`PAQ-0001` o `PAQT-0001` para tomos). `bundle_kind` (2026-11-30, default `product`) se fija al crear: `manga` acepta solo tomos y `product` rechaza tomos (`App\Support\BundleKind`) |
| POST | `/bundles/preview` | `{ components[], store_id?, bundle_id? }` → `suggested_price_sum`, `cost_sum` (gateado), `availability[]`. Acepta desde 1 componente (el asistente lo consulta en vivo) |
| GET | `/bundles/{id}` | Detalle + `availability` + últimas 20 `assemblies` (historial viejo) |
| PUT | `/bundles/{id}` | Admin/gerente. Datos, precios y `components` siempre (`composition_locked` siempre false: las ventas guardan su snapshot de piezas) |
| DELETE | `/bundles/{id}` | Sin apartados; `snapshotAndDelete` (las ventas quedan). Sus piezas no se tocan |
| POST | `/bundles/{id}/assemble` · `/disassemble` | **422** «Los paquetes ya no se arman: se venden directo de sus piezas en Exhibición.» (la ruta se queda para clientes viejos) |
| GET | `/bundles/{id}/assemblies` | Historial paginado de armados viejos (no-admin: su tienda) |

Reglas que lo protegen: `CheckoutService` vende el paquete de sus piezas y para el cobro si una pieza no
alcanza; `InventoryController::update`/`storeMovement`/`move` rechazan paquetes (se ajustan sus piezas);
`LayawayService` rechaza apartar un paquete; `ProductController::destroy`/`forceDestroy` y
`MangaController::destroy` rechazan borrar un producto que es **componente** de un paquete
(FK `restrictOnDelete`); **`TransferService::create`/`complete` rechazan paquetes con 422** («traslada sus
piezas»; cancelar la solicitud sigue permitido); `/products` no crea ni re-tipa paquetes, los lista en todas
las tiendas con `stock_total` = se pueden vender y `bundle_components`; `PurgeNoStockProductsCommand` los
conserva; `tadaima:depurar-tomos` los deja fuera del universo y nunca borra ni desactiva un componente
(2026-10-08); `/products/stats` los separa en `total_bundles`.

### Mangas / Tomos (`MangaController`, `MangaInventoryController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/mangas` | Lista paginada: `?page=&per_page=` (default 50, máx 200) → `{ data, pagination: { total, per_page, current_page, last_page } }`. `?store_id=` (+`?include_unassigned=1`), `?search=` (nombre, SKU, código de barras, editorial y género), `?active=`, `?genre=`, `?editorial=`. Filtros del tab Tomos (2026-10-12), combinables por AND: `?out_of_stock=1`, `?low_stock=1` (+`?threshold=`, default 10) y `?no_category=1` — mismo stock (`App\Support\StockSql`) y misma definición que `/products/stats?type=manga`, así que `pagination.total` = el badge. Orden: con stock primero, luego nombre, desempate por `id` |
| POST | `/mangas` · PUT `/mangas/{id}` · DELETE `/mangas/{id}` | CRUD. DELETE = misma puerta que `/products` (`ProductDeletionService`, `expected` opcional); la vista previa es `GET /products/{id}/delete-preview` |
| POST | `/mangas/{manga}/image/upload` | Imagen |
| GET | `/manga-inventory` | Inventario de mangas |
| PUT | `/manga-inventory/{mangaId}/{warehouseId}` | Ajuste de stock de un tomo. Mismo `expected` opcional y mismo 422 `STOCK_CHANGED` que `PUT /inventory/{p}/{w}` |

### Inventario (`InventoryController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/inventory` | Existencias scoped por tienda del usuario (eager-load warehouse.store) |
| GET/POST | `/inventory/movements` | Historial / registrar movimiento. Lo usa la app móvil: **no cambiarlo** (`from`/`to` por fecha UTC; el Historial de stock tiene su propio endpoint, ver Productos) |
| PUT | `/inventory/{productId}/{warehouseId}` | Ajuste ABSOLUTO de stock (`StockAdjustmentService::setAbsolute`, registra movimiento `ajuste`; sin cambio real no escribe nada). `{ quantity, notes?, expected? }`. `expected` (2026-12-07) = el stock que mostraba la pantalla: la fila se lee con `FOR UPDATE` y, si el stock real ya es otro, 422 con `errors.code[0] = STOCK_CHANGED` y `errors.current[0]` = el stock de ahora (no se guarda nada). Si el stock ya es `quantity`, 200 sin movimiento. Sin `expected` fija el número como siempre (app móvil). La web manda solo los almacenes que el usuario cambió |
| GET | `/inventory/products-stock` | **Cross-tienda.** Lista paginada de productos con existencias por tienda embebidas. Cualquier rol autenticado; sin filtro de tienda; sin costos. `?search=&page=&per_page=` (máx 1000, para el Excel; orden con desempate por `id`). Respuesta: `{ data: [{ id, name, sku, image, stock: [{ store_id, store_name, phone, exhibicion, bodega }] }], pagination }`. Cada producto trae `preloaded` (bool, 2026-12-04). Exclusivo de la pantalla "Existencias por Tienda". |
| GET | `/inventory/by-product/{productId}` | **Cross-tienda.** Existencias de UN producto en todas las tiendas. Mismo alcance que `products-stock`. Respuesta: array de `InventoryItem` con warehouse.store. |

### Traslados (`TransferController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/transfers` · POST `/transfers` | Listar / solicitar. **«En tránsito» (2026-12-07):** si lo crea el admin o el gerente de la tienda ORIGEN, el POST saca las piezas de la tienda origen en ese momento (piso primero, luego bodega; movimientos `transferencia` con `reference TRASLADO-{id}`; origen por renglón en `transfer_item_sources`) y marca `stock_out_at`. Sin stock suficiente → 422 con los productos que faltan y no se crea nada. Si lo pide un gerente de otra tienda queda como solicitud (`stock_out_at` NULL): no revisa ni mueve stock hasta que se reciba. El Resource trae `stock_out_at` e `in_transit` (pendiente con las piezas ya fuera del origen). **Paquetes → 422** (no se trasladan; ver "Paquetes", 2026-10-08) |
| GET | `/transfers/{transfer}` · GET `/transfers/{transfer}/items` | Detalle / items |
| GET | `/transfers/{transfer}/receive-preview` | **Antes de «Recibir» (2026-12-07).** `{ manual_increases: [{ product_id, product_name, sku, added, transfer_quantity, last_at }] }`: productos del traslado con neto > 0 de movimientos `ajuste` + `entrada` en la tienda destino desde `transfers.created_at` (sumar y corregir, o pasar de Bodega a Piso, da 0). Vacío si el traslado ya no está pendiente. Mismo acceso que el detalle. Es un aviso: `complete` no lo revisa. `App\Services\TransferAlertService` |
| PUT | `/transfers/{transfer}/complete` | Recibir: mete las piezas al almacén destino (del origen salieron al crear). Un pendiente anterior a «en tránsito» (`stock_out_at` NULL) también las descuenta del origen en ese momento, piso primero y luego bodega (2026-10-26), y falla si ya no alcanza. Lo completa admin, el gerente que CREÓ el traslado o el gerente de la tienda ORIGEN o DESTINO (2026-10-26). Un gerente puede solicitar traslados entre dos tiendas ajenas (2026-10-26, decisión Joel); el cajero no crea ni completa. Una solicitud con paquetes tampoco se recibe (422): cancélala |
| PUT | `/transfers/{transfer}/cancel` | Cancelar (solo pendiente). Las piezas «en tránsito» regresan al almacén de donde salieron (`reference TRASLADO-{id}-CANCELADO`); un pendiente anterior al cambio no mueve stock. Cancela admin, el gerente que lo creó o (2026-12-07) el gerente de la tienda ORIGEN |

### Clientes (`CustomerController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/customers` | `?search=`, `?tier=` (array plano, sin paginar) |
| GET | `/customers/{id}` · POST · PUT · DELETE | CRUD |
| GET/POST | `/customers/{customer}/credit` | Saldo / abonar-descontar crédito |

### Lealtad y Socios externos (`LoyaltyController`, `ExternalCardController`)

| Método | Path | Notas |
|---|---|---|
| POST | `/loyalty/award` | Otorgar puntos |
| GET | `/loyalty/customers/{customerId}/history` | Historial de puntos |
| GET | `/external/card/{code}` | Lookup de socio Tadaima por código (Supabase, solo lectura) |
| GET | `/external/customers` · POST `/external/customer` | Buscar / registrar socio |

### Stock en vivo (`RealtimeController`) — 2026-12-03

| Método | Path | Notas |
|---|---|---|
| GET | `/realtime/token` | Credenciales para escuchar el canal privado de stock de la tienda en Supabase Realtime (web y app). `{ enabled: false }` si falta configuración o el usuario no tiene tienda. Si no: `{ enabled, url, apikey, token, expires_at, stock_topic_prefix: "stock:store:", stock_event: "stock", store_id }` (`store_id` null = admin, cualquier tienda). El `token` es un JWT HS256 de 1 h (`App\Support\Realtime\RealtimeToken`) con claims `store_id` y `pos_admin`; ignora cualquier `store_id` del request. No consulta la base. Mensaje del canal: `{ product_id, store_id, exhibicion, bodega }` (totales absolutos del producto en la tienda), lo manda el trigger de `inventory` (`StockBroadcastSql`). Ver `../AGENTS.md` §5 Frontend |

### Notificaciones (`NotificationsController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/notifications` | Bandeja del usuario |
| POST | `/notifications/stock-alert` | Avisar stock (upsert por store+product+recipient) |
| PATCH | `/notifications/{id}/read` · DELETE `/notifications/{id}` | Marcar leída / borrar |

### Tiendas, Bodegas, Métodos de pago, Terminales, Empresas

| Método | Path | Notas |
|---|---|---|
| GET | `/stores` · POST · PUT `/stores/{id}` | CRUD (POST **auto-crea warehouse** `type=store`) |
| GET/POST | `/stores/{store}/payment-methods` | Métodos habilitados de la tienda |
| GET | `/warehouses` · POST · PUT · DELETE | CRUD de bodegas |
| GET | `/payment-methods` · POST · PUT | Catálogo global de métodos |
| GET | `/terminals` · POST · PUT · DELETE | Terminales (con `commission_percent`) |
| GET | `/companies` · POST · PUT | Empresas |

### Categorías y Proveedores

| Método | Path | Notas |
|---|---|---|
| GET | `/categories` · POST · PUT · DELETE | Categorías de producto |
| GET | `/suppliers` · POST · PUT · DELETE | Proveedores |

### Reportes (`ReportsController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/reports/sales` | Ventas por rango |
| GET | `/reports/inventory` | Existencias |
| GET | `/reports/cash` | Cortes (agrupa por `register_session_id`) |
| GET | `/reports/top-products` | Top productos |
| GET | `/reports/customers` | Clientes |
| GET | `/reports/pre-sales` | Preventas (anticipos + liquidaciones, utilidad real) |
| GET | `/reports/supplies` | Insumos por rango: `total`, `by_category`, `by_source` (caja/caja_chica/propio), `top_supplies`. Scoped por empresa. |

### Insumos / Suministros (`SuppliesController`)

> Compras de operación (egresos). El origen del dinero (`money_source`) define si
> pega o no al corte: `caja` crea `cash_movements salida` (el corte la refleja);
> `caja_chica`/`propio` NO tocan la caja (solo registro). Ver notas de Descuentos/
> Insumos en el MASTERLOG (sesiones 2026-07-15…07-18).

| Método | Path | Notas |
|---|---|---|
| GET | `/supplies` | Catálogo de insumos (scoped por empresa + tienda del insumo) |
| POST | `/supplies` · PUT `/supplies/{supply}` | Alta / edición (admin o gerente). `store_id`: solo el admin lo decide (null = toda la empresa) y desde 2026-10-12 el PUT sí lo reasigna; el gerente queda forzado a su tienda (sin tienda → 422) |
| POST | `/supplies/movements` | Registrar compra/consumo/ajuste (`storeMovement`). `money_source` bifurca caja vs no-caja (`SupplyService`). `store_id` del movimiento (2026-10-12): cajero/gerente = su tienda (sin tienda → 422); admin lo manda, o cae a su tienda, o NULL |
| GET | `/supplies/movements` | Movimientos. **Filtros (Ruben/Reportes 2026-07): `?from&to&store_id`** + `?supply_id&type`; `?dates=a,b,c` (fechas sueltas, 2026-10-19) gana sobre `from/to`. Trae `user` (quién registró); cajero solo ve los suyos. Ver ⚠️ NO QUITAR arriba. |
| DELETE | `/supplies/movements/{movement}` | **Solo admin** (2026-10-12). `SupplyService::deleteMovement()`: borra el registro y su `cash_movement` ligado, snapshot en `system_logs` (`supply_movement.deleted`). Definitivo |
| GET | `/reports/supplies` | Ver tabla de Reportes (resumen agregado). |

### Catálogo online / admin (`CatalogController`)

| Método | Path | Notas |
|---|---|---|
| GET/PUT | `/catalog/settings/{store}` | Config de catálogo público de la tienda |
| GET | `/catalog/products/{store}` | Productos publicados |
| POST | `/catalog/products/{store}` · PUT/DELETE `/{product}` | Agregar/editar/quitar del catálogo |

### Configuración y Logs (`SystemSettingController`, `SystemLogController`)

| Método | Path | Notas |
|---|---|---|
| GET | `/settings` · PUT `/settings` | Mapa clave→valor / actualización batch. Leer: cualquier rol |
| GET/PUT | `/settings/{key}` | Una clave (ej. `points_multiplier`) |
| PUT | `/settings` · `/settings/{key}` — **quién escribe** | Desde 2026-12-14 (`SystemSettingController::writeGateError`): `exchange_rate` cualquier rol (lista `OPEN_KEYS`); `catalog_*` admin o `can_edit_catalog`; **cualquier otra llave solo admin** (403, `adminOnlyError`): `price_permissions`, `maintenance_mode`, `app_name`, `currency`, `timezone`, etc. En lote, una sola llave sin permiso rechaza todo el lote y no guarda nada. Antes cualquier usuario autenticado escribía cualquier llave que no fuera `catalog_*` (un cajero podía darse permisos de precio). Una llave nueva que deba escribir un no-admin se agrega a `OPEN_KEYS` con su test en `SettingsWriteGateTest` |
| PUT | `/settings/exchange_rate` | Tipo de cambio global (2026-12-14): cualquier rol; rango $5–$50, 2 decimales, log `settings.exchange_rate_changed` y aviso `{rate}` evento `exchange_rate` al canal `stock:store:{id}` de cada tienda (`App\Support\ExchangeRateSetting`). Las mismas reglas en el `PUT /settings` en lote. `/realtime/token` trae `exchange_rate_event` |
| GET/POST | `/logs` | Auditoría de mutaciones (entity_type + entity_id + meta JSON). GET solo admin (2026-10-29); POST abierto (telemetría QZ) |
| GET | `/activity` | **Solo admin (2026-10-29).** Feed unificado `inventory_movements` + `system_logs`, paginado en servidor: `?from&to` (día negocio; máx 92 días salvo producto/usuario/dates), `?dates=a,b`, `?product_ids[]`/`product_id`, `?user_id`, `?store_id` (movimientos y regalos), `?group=stock,venta…`, `?action` (`mov.<tipo>` o action de log), `?search`, `?include_noise=1`, `?per_page` (≤200). Evento: `{id "mov:1"|"log:2", at, user, group, action, title, product{deleted}, store, warehouse, qty_delta, stock_before/after, reference, meta}`. `ActivityFeedService` + `App\Support\ActivityGroups` |
| GET | `/activity/summary` | Mismos filtros: `totals`, `by_group`, `by_action`, `by_user`, `by_day`, `top_products`, `noise_excluded` |
| GET | `/activity/export` | Mismos filtros → CSV UTF-8 (BOM), tope 20,000 filas |

---

## 6. Reglas para trabajar en el backend

- **Archivos chicos** (< 800 líneas), controllers delgados, lógica en `app/Services/`.
- **Validación** en `FormRequest` (carpeta `app/Http/Requests/`), no en el controller.
- **Resources** para toda respuesta JSON (`app/Http/Resources/`) — respetan el gating de `cost`.
- **Tests primero** cuando toques caja, precios, costos, cancelaciones o reportes
  (son invariantes load-bearing). Ver `tests/Feature/FullSalesQATest.php` como referencia E2E.
- **Nunca** hardcodear secretos. Usar env vars / Secret Manager.
- **Migraciones idempotentes** cuando hagan backfill de datos (corren solas en cada deploy).
- **Prod tiene datos reales del cliente** (la fase de pruebas terminó en junio de 2026).
  Nada de QA ni datos de prueba contra prod: se prueba en local (SQLite, o Postgres 17
  local con `phpunit.pgsql.xml` para cambios de SQL).
