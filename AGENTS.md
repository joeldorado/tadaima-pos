# Tadaima POS — Guía para agentes de IA

> **Empieza aquí.** Este archivo es lo primero que debe leer cualquier IA (Claude,
> Codex, Cursor, Copilot, Gemini…) o persona nueva que baje el repo. Dice qué es el
> sistema, cómo está hoy en producción y las reglas internas que no se pueden romper.
>
> Si algo de aquí contradice al código, **manda el código** (y actualiza este archivo).
> Detalle adicional: [`CLAUDE.md`](CLAUDE.md) (comandos y arquitectura del frontend) y
> [`backend/AGENTS.md`](backend/AGENTS.md) (API, ADRs y referencia de endpoints).
>
> Última revisión: 2026-12-29.

---

## 1. Qué es

**Tadaima POS** es el punto de venta de **Tadaima**, una empresa con varias tiendas
(Tijuana) que vende manga/tomos, figuras, TCG, electrónica y accesorios. Es **una
empresa con varias sucursales**: cada tienda tiene su inventario, sus cajas y su
personal, y un gerente/cajero solo ve lo de su tienda.

- **Núcleo del negocio: preventas.** El cliente aparta un producto que aún no llega
  (catálogo de proveedor), deja un anticipo y liquida al recogerlo.
- Además: caja y cortes por persona, ventas, apartados (layaways), traslados entre
  tiendas, inventario por bodega, promociones/descuentos, clientes y socios, reportes
  (Excel/PDF) y permisos por rol (admin / gerente / cajero).
- **Está en producción con datos reales del cliente.** Las tiendas cobran con este
  sistema todos los días.

---

## 2. Mapa del repositorio

| Ruta | Qué es |
|------|--------|
| `landing/` | **La app del POS** (React 19 + Vite + TypeScript, PWA). El nombre "landing" es histórico. |
| `backend/` | API REST (Laravel 13 + PHP 8.3). Fuera de los workspaces de npm. Rutas: `backend/routes/api.php`. |
| `packages/*` | Código TS compartido por `landing/`: `api` (cliente HTTP por dominio), `auth`, `permissions`, `hooks`, `utils`. |
| `tadaimaus/` | Tienda en línea de EE. UU. (`tadaimausa.com`), SPA estática con su propio Dockerfile. Consume `/api/v1/us/*` del mismo backend. |
| `apps/` | Vacío (placeholder). |
| `docs/` | Planes, QA y handoffs históricos. Útiles como contexto, no como verdad actual. |
| `MASTERLOG.md` | Bitácora de cada sesión y deploy (revisión de Cloud Run, qué cambió, rollback). |
| `BUGS_PENDING.md` | Bugs reportados aún sin arreglar. |
| `.mcp.json` | Servidores MCP del proyecto: `tadaima-catalog`, `tadaima-docs`, `supabase`. |

**La app móvil NO vive aquí.** Es el repo aparte `joeldorado/tadaima-app-pos` (Expo /
React Native). En este repo la carpeta `pos-app/` está en `.gitignore`.

---

## 3. Producción hoy

| Pieza | Dónde |
|-------|-------|
| POS + API | **`https://tadaimamexico.com`** (API en `/api/v1`). Cloud Run `tadaima`, proyecto GCP `tadaimapos`, región **us-east1**. Un solo contenedor (nginx + php-fpm) sirve la SPA y el API. |
| Base de datos | **PostgreSQL en Supabase** (us-east-1), por el *session pooler* puerto 5432. MySQL / Cloud SQL ya no existe. |
| Archivos (imágenes) | Google Cloud Storage. |
| Tienda EE. UU. | `https://tadaimausa.com` → Cloud Run `tadaimaus`, proyecto GCP `tadaimaus`, us-central1 (solo estáticos). También montada en `tadaimamexico.com/tadaimaus/`. |
| App móvil | Repo aparte; habla con `https://tadaimamexico.com`. |
| Socios / lealtad | **Otro** proyecto de Supabase, de **solo lectura** desde el POS. |
| Impresión de tickets | QZ Tray instalado en cada caja Windows (impresora térmica de 58 mm). |
| Tareas programadas | **No hay.** Cloud Run solo levanta nginx + php-fpm; el `Schedule` de `routes/console.php` nunca corre en prod. |

**Muertos, no usar:** `tadaima.poslite.com.mx` y cualquier `tadaima-*.us-central1.run.app`.

---

## 4. Reglas de oro (operación)

1. **Prod tiene datos reales del cliente.** Nunca crear ventas, cajas ni datos de
   prueba en prod. Nunca `TRUNCATE`, `migrate:fresh` ni borrados masivos sin respaldo
   previo y sin el OK de Joel. Las pruebas van en local.
2. **Las migraciones se aplican solas a prod en cada deploy** (`docker/entrypoint.sh`
   corre `php artisan migrate --force`). Una migración que llega a `main` corre en prod
   en el siguiente deploy: tiene que ser aditiva, idempotente y compatible con
   PostgreSQL.
3. **La suite SQLite no ve todo.** Para cambios de SQL corre también la suite en un
   Postgres local (`phpunit.pgsql.xml`, ver §6). En Postgres las búsquedas usan
   `whereLike(..., caseSensitive: false)`, no `LIKE` a secas.
4. **El repo es PÚBLICO.** Nunca subir contraseñas, llaves, `.env`, dumps ni
   certificados. Los secretos viven en Secret Manager / variables de Cloud Run. Si
   necesitas una credencial, pídesela a Joel.
5. **Usa siempre el dominio `https://tadaimamexico.com`**, nunca una URL `*.run.app`:
   cambia cuando el servicio se recrea o cambia de región. (Así se cayeron la tienda
   de EE. UU. y la app móvil al mudar la región en agosto de 2026.)
6. **Supabase de socios: solo lectura.** No escribir, no migrar, no sumar puntos desde
   el POS sin aprobación explícita.
7. **Ramas:** `main` = producción, se deploya de ahí. Ruben trabaja en `develop` y
   entra a `main` por PR. Prefiere fast-forward; si las ramas divergieron, detente y
   avisa en vez de forzar.
8. **Type-check rojo es normal.** `landing` arrastra ~450 errores preexistentes de
   `exactOptionalPropertyTypes`. Para detectar regresiones compara contra la lista de
   errores de la rama base, no contra el exit code. El build de prod no corre `tsc`.
9. **Caché PWA.** Tras un deploy los usuarios pueden seguir viendo el bundle viejo:
   para QA usa ventana de incógnito o recarga forzada.
10. **Idioma:** UI, docs, comentarios de dominio y commits en español de México.
11. **Cada deploy se registra en `MASTERLOG.md`** (revisión, qué entró, rollback).
12. **Cada consulta es un viaje de red a Supabase, y van en serie** (2026-11-17). El tiempo de una
    petición es casi todo eso: más CPU o más hilos no la aceleran, menos consultas sí. Dos ajustes lo
    sostienen y no se quitan sin medir: la conexión `pgsql` lleva `PDO::PGSQL_ATTR_DISABLE_PREPARES`
    (1 viaje por consulta en vez de 3; los parámetros siguen viajando aparte del SQL) y el grupo
    autenticado usa `App\Http\Middleware\ThrottleApi` en vez de `throttle:120,1`, con el contador en
    archivo (`cache.api_throttle_store`) y no en la caché de la base. Los límites de login y de la tienda
    US (`throttle:pos-login`, `us-*`) siguen en la base a propósito: su llave trae correo e IP y debe
    contar igual en todas las instancias. `ApiRoundTripsTest` pone techo a las consultas de `POST /sales`:
    si una venta necesita más, se sube el techo a propósito. Para medir en local hay que simular la red
    (Postgres local responde en 0 ms y esconde el problema). No muevas escrituras a `terminate()`:
    Cloud Run le quita CPU a la instancia al terminar la respuesta y pueden quedarse a medias.
13. **El pool de Supabase es de 15 conexiones y no espera** (2026-11-24): el cliente 16 recibe 500
    `EMAXCONNSESSION` al instante. Cada worker de php-fpm ocupa una conexión mientras dura su petición, así
    que **`pm.max_children` (Dockerfile) × `--max-instances` (Cloud Run) tiene que quedar abajo de 15** con
    holgura: 6 × 2 = 12. Si subes uno, baja el otro o sube el pool en Supabase (con OK de Joel). Las ráfagas
    se frenan con `ApiBurstGuard` ANTES de autenticar (por token, `API_BURST_LIMITS`, default 60/10 s y
    120/min): un 429 suyo no toca la base. No pases a transaction mode (6543) sin leer
    `docs/conexiones-supabase.md`: `ReadOnlyDatabase` de prodro dejaría prod en solo lectura.

---

## 5. Reglas de negocio (no romper)

### Dinero y cobro
- **La comisión de la terminal NUNCA se cobra al cliente**; la tienda la absorbe. Sí se
  guarda por venta (terminal, % y monto) para reportes. El Reporte del Día le suma IVA
  16% a esa comisión (`SalesPage.tsx`).
- **El servidor recalcula todo.** `backend/app/Services/SaleCalculator.php` (gemelo de
  `landing/src/lib/saleCalc.ts`) y `CheckoutService` validan cada precio (±$0.01) contra
  los niveles del catálogo. Nunca confíes en montos que manda el cliente.
- **Promos NxM primero, descuento manual después** (stacking). El detalle por línea
  vive en `sale_items` (ver "Descuentos y Promos" en `CLAUDE.md`).
- **Precio socio:** a un socio Tadaima activo se le aplica el nivel de precio "b"
  automáticamente, excepto si paga con tarjeta o es preventa.
  - **Socio inactivo (membresía vencida): precio Socio a mano sí (2026-11-18, pedido de la tienda).**
    Entra a precio Normal y Caja lo marca «Socio inactivo», pero el cajero puede elegir el nivel
    Socio en la línea (amigos, clientes de confianza), igual que con un cliente sin membresía. Del
    2026-06-25 a esa fecha la opción estaba bloqueada. Un precio Socio puesto a mano se conserva al
    cambiar entre Efectivo, Transferencia, Dólares o Mixto; con Tarjeta vuelve a Normal. La lógica
    vive en `landing/src/lib/socioPrice.ts`; el servidor no distingue (solo valida que el precio
    sea un nivel del catálogo). No queda registro de quién lo dio.
- **Promo y precio socio NO se suman** (2026-09-30): si una línea entra a una promo,
  TODA la línea se cobra a precio NORMAL (nivel A) con la promo encima, aunque diga
  SOCIO (siempre gana la promo). Lo aplican `saleCalc.ts` y `SaleCalculator.php`
  (`basePrice` / `base_price`); `sale_items.price` guarda ese precio efectivo.
- **Precio especial (2026-11-15, `type='special_price'`):** promo desde **1 pieza**, a cada pieza
  de la línea, para precios fijos ($350, $450) y Buen Fin (45%). `price_mode='fixed'` +
  `special_value` = precio final por pieza (ahorro = piezas × máx(0, precio − valor));
  `price_mode='percent'` + `special_value` 1–99 (ahorro = round2(piezas × precio × %/100)). Piezas =
  `floor(qty)`, tope al bruto de la línea. No junta piezas entre líneas: una línea que ya cuesta
  igual o menos que el precio fijo no entra (ni se re-precia de socio a normal). Todo lo demás es
  igual que las otras promos: socio → normal si entra, descuento manual encima, `allow_cash/card`,
  vigencia, tienda, prioridad, gana la que más ahorra. **Exclusividad de tipos** sigue: un producto
  no tiene 2x1, mayoreo y precio especial vigentes a la vez (para Buen Fin se pausa la otra). El
  «Descuento por cantidad» (mayoreo) sigue exigiendo 2+ piezas a propósito: no lo toques para esto.
  La app móvil (repo aparte) aún no conoce este tipo.
- **Regalo por línea (2026-10-31):** Caja → menú ⋮ → «Regalo» (cualquier rol, venta regular).
  La línea va en `sale_items` con `price = total = cost = 0` y el detalle (precio de catálogo,
  costo real, nota, quién) en `sale_gifts`; `products.cost` no se toca y el stock sí baja. El
  cliente manda el precio de CATÁLOGO + `is_gift` (se valida igual) y `SaleCalculator`/`saleCalc.ts`
  la dejan fuera de promos. Venta 100% regalo = pago Efectivo de $0 (el único pago en $0 permitido).
  Etiqueta «Regalo» en Caja, Historial, Ventas, corte y los 3 tickets.
- **Pagos:** `sales` no tiene método de pago; viven en `payments` (1:N) y deben sumar
  el total (±$0.01). "Mixto" = dos métodos distintos, sin dólares (desde
  2026-11-23 también en preventas y folios, ver «Preventa con Tarjeta y Mixto»).
- **Mixto con cualquier par (2026-11-28, pedido de la tienda):** Efectivo + Transferencia,
  Efectivo + Tarjeta o Tarjeta + Transferencia, en ventas, preventas y «Corregir pago». Caja
  captura UN monto (la tarjeta si va en el par, si no la transferencia) y el otro método es el
  resto; el efectivo siempre es el resto y conserva su cálculo de cambio. La terminal va solo en el
  renglón de tarjeta y la comisión sale **solo de la parte con tarjeta**. El Mixto **no cambia el
  precio** (Joel 2026-11-28, corrigió su primera decisión): un socio conserva su precio aunque una
  parte vaya con tarjeta; solo la Tarjeta sola cobra Normal (`methodForcesNormalPrice` en
  `landing/src/lib/socioPrice.ts`). Producto y promo deben aceptar los dos lados. El Reporte del Día parte esa venta
  entre «Ventas normales» y «Ventas con tarjeta» proporcional a lo pagado con tarjeta, con toda la comisión
  en la tabla Tarjeta, igual que el Excel de Reportes (`cardShareOf` en `landing/src/lib/dailyCorte.ts`,
  2026-11-28). Una venta solo con tarjeta o sin tarjeta queda entera como siempre. Lógica en `landing/src/lib/mixedPayment.ts`; candados del servidor en
  `PresalePayments::assertMixto` y `SalePaymentCorrectionService::ALLOWED_SHAPES` (`POST /sales`
  nunca tuvo regla de forma). El campo de la mesa se sigue llamando `transferAmount` por los
  carritos guardados: es el monto capturado.
- **Dólares:** los USD recibidos se quedan íntegros en el cajón y el cambio siempre es
  en pesos; el corte separa esperado en pesos y en dólares.
- **Tipo de cambio global (2026-12-14, AUTORIZADO POR PIER: «cualquiera lo actualiza, con warning»).**
  `system_settings.exchange_rate` es uno para todas las tiendas. Cualquier rol lo cambia desde Caja (botón de
  ajustes junto al método, con Efectivo) y el admin también en Configuración.
  - **Aviso:** el editor (`components/sell/ExchangeRateEditor.tsx`) dice que aplica a todas las tiendas y cajas y
    que queda con su nombre; un salto de más de 5% pide confirmar dos veces (`landing/src/lib/exchangeRate.ts`).
    Antes ese botón solo cambiaba el TC de esa pantalla.
  - **Servidor** (`App\Support\ExchangeRateSetting`, espejo del rango y redondeo del front): rango $5–$50, se
    guarda a 2 decimales, cada cambio real deja `settings.exchange_rate_changed` en Actividad (antes → después).
    Aplica en `PUT /settings/exchange_rate` y en el `PUT /settings` en lote.
  - **En vivo:** al guardar, el servidor manda `{rate}` con `realtime.send` al canal de cada tienda
    (`stock:store:{id}`, evento `exchange_rate`, un solo viaje y sin trigger nuevo; si falla, se traga). Caja lo
    escribe en el caché (`useStockRealtime` → `lib/exchangeRateCache.ts`) y avisa con un toast. Realtime está
    **encendido desde 2026-12-15** (rev `tadaima-00206-tat`). Si se cae la conexión, las cajas igual lo toman al
    abrir caja, al abrir el editor del TC o la calculadora de dólares, o al recargar.
  - El dinero cobrado no depende de este valor: cada venta y pago de preventa guarda su `exchange_rate`.
- **Dólares + pesos en preventas (2026-12-07, pedido de Joel; Ruben lo valida).** Dólares y pesos
  en el mismo cobro valen igual en productos, tomos, anticipos, liquidaciones de folio y mesas que
  mezclan todo. Solo con **Efectivo** de un método: el Mixto sigue sin dólares.
  - **Los dólares son del ticket:** un cobro de Caja = un «recibí US$X + $Y, cambio $Z», guardado en
    UN registro para que el corte los cuente una vez: la **venta** si la mesa la tiene (como siempre);
    si no, el pago en efectivo de la **liquidación** del folio; si no, el del **anticipo** de la
    preventa nueva. Lo decide `ticketCashBlock` en `landing/src/lib/mixedCheckout.ts`.
  - **Base:** `pre_sale_order_payments` tiene `cash_received_usd`, `exchange_rate`, `cash_received`,
    `change_amount` (nullable, mismos tipos que en `sales`). Reglas en `App\Support\PresaleCash`:
    dólares exigen TC y un pago en efectivo; con Tarjeta, Transferencia o Mixto → 422.
  - **Corte:** `expected_usd`, `usd_mxn_equiv`, `expected_cash_mxn` y `total_usd_received` suman ventas
    **y** pagos de preventa (`ReportsController::cash`). Antes, una mesa solo de preventa pagada con
    dólares descuadraba las dos monedas. Reportes («incluye N USD») y el Excel (fila informativa
    «Dólares recibidos» del Resumen, fuera de fórmulas) también los cuentan.
  - La app móvil no manda los campos nuevos y sigue igual. Pagos de preventa anteriores: en null.

### Caja y cortes
- **Una caja por persona** (ADR-017): cada usuario abre y cierra su propio turno.
- **Cortes visibles para toda la tienda:** gerentes y cajeros consultan e imprimen los
  cortes de todos los de su tienda (`GET /reports/cash` y su detalle). Operar la caja
  viva de otro (`/cash/movements`) sigue bloqueado.
- **Día de negocio = `America/Tijuana`** (`backend/app/Support/DateRange.php`).
- No se puede vender sobre una caja de un día anterior con 12 h o más abierta
  (`CASH_SESSION_STALE`). Cerrar sesión con caja abierta solo muestra un recordatorio
  (`LogoutCashReminder`): el corte es opcional, para poder cambiar de usuario.
- **El esperado del corte lo calcula solo el backend** (`GET /reports/cash`); ninguna
  pantalla lo recalcula. Cuenta pagos de ventas `completed` **y** `returned`: la
  cancelación ya resta el dinero una vez con un movimiento de salida. No lo cambies a
  "solo completed" (restaría doble).
- **Preventa devuelta = pago marcado, no borrado (2026-12-07, caso PREV-00084: sobrante falso de
  $4,200 en el corte #114 de Macroplaza).** Cancelar un folio o revertir una entrega borraba el pago
  Y creaba la salida: el corte dejaba de contar el cobro y restaba la salida (el dinero salía dos
  veces), y si se devolvía en otra caja, el corte donde se cobró cambiaba ya cerrado. Ahora
  `SaleCancellationService::cancelPreSaleOrder` marca el pago con `pre_sale_order_payments.reverted_at`
  (+ `sale_cancellation_id`). El corte lo sigue contando donde entró, en pesos **y en dólares**
  (`cash_paid`, `usd_received`); la salida, en pesos, resta una sola vez. Ojo: una VENTA cancelada
  saca sus dólares del corte (`saleTotals` solo `completed`); un pago de preventa devuelto los deja,
  porque así el corte ya cerrado no cambia. «Preventas cobradas», tarjeta y transferencia del corte no
  cuentan lo devuelto, y el desglose (`/reports/cash/{id}/detail`) lo trae con `reverted: true`
  («DEVUELTO»). `reverted_at` es la columna de SoftDeletes del modelo: el saldo del folio, el Resource,
  los reportes por API, «Revertir entrega» y la app móvil lo ignoran solos; toda consulta con
  `DB::table('pre_sale_order_payments')` debe filtrar `reverted_at IS NULL` a mano (salvo el corte).
  «Borrar corte» no borra un folio con un pago devuelto que cuenta en otro corte. Nunca vuelvas a
  borrar un pago de preventa. El pago de PREV-00084 se regresó como devuelto con la migración
  `2026_12_08_000003` (desde su `payment_snapshot`). **Rollback de revisión:** el código de antes no
  conoce `reverted_at` y contaría esos pagos como vivos; antes de regresar a una revisión anterior,
  `DELETE FROM pre_sale_order_payments WHERE reverted_at IS NOT NULL`.
- La cancelación prorratea la salida de caja solo a la porción en efectivo.
- **Corregir ventas (2026-09-30):** cajeros y gerentes ven las ventas de toda su tienda
  (`whole_store=1` desde la UI) y cancelan cualquiera, también con **tarjeta** (no sale
  efectivo: se devuelve en la terminal; la comisión queda como gasto). La salida de una
  cancelación cae en la caja de quien cancela. Las PREVENTAS con tarjeta siguen sin
  cancelarse.
- **Corregir el método de pago** (`PUT /sales/{id}/payments`): cualquier rol mientras la
  caja donde se cobró siga abierta; con el corte cerrado solo admin. Misma suma, un método
  o Mixto (cualquier par de efectivo, tarjeta y transferencia), sin dólares, nunca en ventas con cancelaciones, motivo
  obligatorio. Pasar a EFECTIVO una venta de la caja de otro: solo su dueño, gerente o admin
  (si no, un cajero inventaría efectivo en caja ajena y lo sacaría cancelando en la suya).
  Recalcula comisión y el esperado del corte; queda en `system_logs` (`sale.payment_changed`).
- La salida de una cancelación solo va a una caja ABIERTA de quien cancela (admin: cualquiera
  abierta) — `Controller::refundSessionError()`. Si el cliente no manda la caja (la app móvil),
  se usa la abierta de quien cancela (`refundSessionId()`); con efectivo que devolver y sin caja
  abierta la cancelación se rechaza completa (2026-10-03).
- **Borrar corte (solo admin, 2026-10-01)** — `CashSessionDeletionService`: `GET
  /cash/sessions/{id}/delete-preview` + `DELETE /cash/sessions/{id}` con `confirm: "BORRAR"`.
  Borra ventas (regresa el stock neto de cancelaciones), folios de preventa CREADOS en ese corte
  por ese cajero y sin cobros en otros cortes (si no, BLOQUEA), movimientos e insumos. El DELETE
  manda los conteos que vio el admin (si cambiaron, no borra) y `acknowledge_cross` si mueve otros
  cortes (devoluciones cruzadas). Definitivo: renglones completos en `system_logs`
  (`cash_session.deleted`, auditoría, no restaurable). NUNCA `$session->delete()` a secas:
  `sales.register_session_id` hace cascade y no regresa stock. Fondo inicial máximo $1,000,000.
- **Insumos por tienda (2026-10-12, Ruben):** cada registro de insumo guarda SU tienda
  (`supply_movements.store_id`) = la de quien lo registra, no la de la categoría
  (`supplies.store_id`). Cajero y gerente quedan forzados a su tienda (sin tienda asignada → 422);
  el admin elige tienda o "toda la empresa". Los filtros por tienda usan la del movimiento y solo
  caen a la de la categoría en registros viejos (columna NULL, sin backfill a propósito).
  **Borrar un registro** (`DELETE /supplies/movements/{id}`, solo admin) pasa por
  `SupplyService::deleteMovement()`: borra también su `cash_movement` (el esperado del corte
  regresa) y deja snapshot en `system_logs` (`supply_movement.deleted`). Nunca
  `$movement->delete()` a secas: el cajón quedaría descuadrado.
- **Ingresos (2026-11-03, Ruben):** `/ingresos` registra dinero que entra sin ser venta (comisión,
  venta de equipo, devolución de proveedor, otro) en `income_movements`. Pide caja abierta. Solo el
  **efectivo** crea un `cash_movement` tipo `entrada` y mueve el esperado del corte; tarjeta y depósito
  son informativos y no tocan el cajón. Cajero y gerente quedan en su tienda; el admin puede elegir
  tienda y, si no, cuenta la de su caja. Una caja vieja (`CashRegisterSession::staleSince()`, la misma
  regla de `CASH_SESSION_STALE`) no recibe ingresos. **Borrar** (solo admin) pasa por
  `IncomeService::deleteMovement()`, que también borra su `cash_movement`; borrar un corte los enseña en
  la vista previa, los cuenta en `expected.incomes` y los respalda en `system_logs`. Con rango de fechas
  `GET /income-movements` trae hasta 5,000 (sin rango, los últimos 200). En Reportes y Excel los ingresos
  suman a su método y a la utilidad de TOTALES FINALES. `ReportExportParams` exige `incomeMovements`:
  Reportes y el corte (`buildCashCloseReport`) lo arman por separado.

### Productos e inventario
- **Dos almacenes por tienda:** Exhibición (`warehouses.type='store'`, lo único que se
  vende en Caja) y Bodega (no vendible). Las entradas y devoluciones caen en
  Exhibición.
- **Categorías múltiples:** escribe siempre con `Product::syncCategories()`.
  `products.category_id` es solo una caché de compatibilidad.
- **Regla TOMO** (qué es un tomo de manga): un solo lugar,
  `backend/app/Support/TomoRule.php`.
- **Costo de tomos (2026-10-03):** el manga nacional va al 30% de margen sobre el precio A
  (`price_1`, no el de socio): `costo = precio A × 0.70` — `backend/app/Support/TomoCost.php`.
  El margen no se guarda (se deriva de costo y precio). Al editar un tomo, margen vacío o 0
  = conservar el margen que ya tiene; nunca debe quedar costo = precio. Los tomos de un
  import de .bak entran SIN costo: después de cada import corre
  `php artisan tadaima:homologar-costo-tomos` (primero `--dry-run`; `--revertir=<id del
  system_log>` regresa al costo anterior). Solo toca `products.cost` de los tomos.
- **Borrar un producto no borra sus ventas:** usa
  `ProductController::snapshotAndDelete()`. `sale_items` congela nombre, SKU y costo
  al cobrar (ADR-015); solo los apartados bloquean el borrado.
- **Eliminar con vista previa (2026-10-09):** antes de borrar un producto o tomo, el modal
  pide `GET /products/{id}/delete-preview` y enseña stock por tienda (Exhibición/Bodega, la del
  usuario primero), ventas que quedan, apartados, preventas, traslados pendientes, paquetes y
  promos. Con stock hay que marcar "entiendo que se pierde" (el inventario se va en cascade, sin
  movimiento). `ProductDeletionService` es la ÚNICA puerta de borrado (productos y tomos): los
  bloqueos viven ahí una vez. El DELETE acepta `expected` opcional (los conteos vistos): si el
  stock cambió, 422. La app móvil no lo manda y sigue igual. Lo mismo ven admin y gerente con
  `can_view_cost` (el dato ya es visible a todos en "Existencias por Tienda").

- **Guardar stock a mano (2026-12-07, reporte de Mario: «el stock se regresa», «0 de lo que sí hay»):** el
  ajuste a mano FIJA un número (no suma), así que una pantalla con un número viejo pisa lo que pasó mientras
  estaba abierta. Tres reglas, no las quites:
  - **Solo viaja el almacén que el usuario cambió**, con `expected` = lo que la pantalla mostraba al abrir
    (`landing/src/lib/stockEdits.ts`, puro y con tests). Lo usan «Editar producto», «Editar tomo», «Stock»
    (QuickStock) y Administración → Inventario. Antes «Editar» mandaba TODOS los almacenes en cada guardado,
    aunque solo cambiaras el precio (259 guardados así en 45 días).
  - **El servidor rechaza un número viejo:** `StockAdjustmentService::setAbsolute` lee la fila con `FOR UPDATE`
    y, si llega `expected` y el stock real ya es otro, responde 422 con `errors.code = STOCK_CHANGED` y
    `errors.current` (`StockChangedException`). Si el stock ya es el que se quería poner, no hay error ni
    movimiento. Sin `expected` fija el número como siempre (app móvil).
  - **La pantalla no miente:** «Editar producto» no deja tocar el inventario hasta que carga (antes arrancaba
    en 0 y dejaba guardar; si la carga falla lo dice, con «Reintentar», y guardar no cambia stock), espera a
    que el stock se guarde antes de decir «actualizado» y, si un almacén falla, deja el modal abierto con el
    número real y avisa cuál fue.
  - Lo que sigue igual (uso, no falla): sumar a mano lo que llegó y luego recibir el traslado lo cuenta
    doble (hay aviso, ver abajo). Un botón «Entrada» que sume es idea pendiente (decisión de Pier).
- **Avisos contra el doble conteo de un traslado (2026-12-07, pedido de Joel):** son avisos, **no candados**
  (a veces sí llega mercancía aparte del traslado). El servidor solo lee; `complete` y el guardado de stock
  no revisan nada de esto.
  - **Al subir stock a mano:** «Stock» (QuickStock), «Editar producto» y «Editar tomo» muestran el letrero
    «Viene un traslado en camino» si el producto tiene un traslado PENDIENTE hacia esa tienda
    (`GET /products/{id}/incoming-transfers`, `useIncomingTransfers`, `IncomingTransferNotice`). Si además el
    guardado SUBE el stock de esa tienda en neto, pregunta antes de guardar. Pasar piezas de Bodega a Piso da
    neto 0 y no pregunta.
  - **Al dar «Recibir»:** Traslados consulta `GET /transfers/{id}/receive-preview`; si a algún producto del
    traslado ya le sumaron stock a mano en la tienda destino desde que se pidió (neto de `ajuste` + `entrada`
    > 0), la pregunta de «Recibir» los lista y advierte que quedarían contados dos veces.
  - Lógica pura y textos en `landing/src/lib/transferAlerts.ts` (con tests); servidor en
    `App\Services\TransferAlertService`. Si la consulta del aviso falla, no hay aviso y todo sigue igual.
    Administración → Inventario y la app móvil no tienen el aviso.
- **Traslado «en tránsito» (2026-12-07, pedido de la tienda, OK de Joel):** al **crear** el traslado las
  piezas salen de la tienda origen (piso primero, luego bodega) y ya no se venden ahí; entran al destino al
  dar «Recibir». Antes todo se movía hasta «Recibir» y el origen seguía vendiendo piezas que ya iban en camino.
  - **Solo salen al crear si lo crea el admin o el gerente de la tienda ORIGEN** (`TransferController::store`).
    Una solicitud hecha desde otra tienda (la B le pide a la A) no le quita stock a nadie: queda «Pendiente»
    y todo se mueve al recibir, como antes. Si no, un gerente dejaría sin stock vendible a otra tienda con
    solo pedirle un traslado. No lo abras a cualquier gerente sin hablarlo con Joel.
  - **Crear:** sin stock suficiente en el origen → 422 con los productos que faltan y no se crea nada. De qué
    almacén salió cada renglón queda en `transfer_item_sources`.
  - **Recibir:** solo mete al destino; ya no depende del stock que quede en el origen.
  - **Cancelar:** regresa cada pieza al almacén de donde salió (movimiento con referencia
    `TRASLADO-{id}-CANCELADO`). Cancela el admin, el gerente que lo creó y, desde este cambio, el gerente de
    la tienda ORIGEN (son sus piezas las apartadas). La web pregunta antes de cancelar.
  - **Solicitudes y traslados pendientes de antes** (`transfers.stock_out_at` NULL): todo se mueve al
    recibir y cancelar no toca stock. No hay backfill a propósito. La pantalla los muestra «Pendiente»; los
    que ya sacaron el stock, «En tránsito» (`in_transit` del Resource).
  - Las piezas en tránsito no están en ningún almacén: no salen en existencias de ninguna tienda hasta que
    se reciben. Se ven en Traslados y en el Historial del producto («Traslado enviado»).
  - Servidor: `TransferService` (consultas por lote: un traslado trae 70+ productos y cada consulta es un
    viaje, regla 12). Pantalla: `landing/src/lib/transferTransit.ts` (puro, con tests). La app móvil usa los
    mismos endpoints, así que también saca el stock al crear; aún dice «Pendiente» y no enseña «Cancelar» al
    gerente de la tienda origen (repo aparte).

- **Historial de stock por producto (2026-11-19, pedido de Tadaima Tijuana):** botón «Historial» en el
  detalle de producto/tomo (Productos) y en el producto elegido de Existencias por Tienda. Muestra cada
  movimiento (`inventory_movements`) con fecha en hora de Tijuana, tipo legible, +/−, quién, referencia
  (`VENTA-`, `APARTADO-`, `PAQ-`, `TRASLADO-`, `MOV-`…), almacén y **saldo después**. Gerente y cajero solo
  ven su tienda (lo limita el servidor); el admin elige tienda.
  - **Módulo propio (decisión de Joel, 2026-11-19):** `GET /products/{product}/stock-history`
    (`ProductStockHistoryController` + `ProductStockHistoryService` + `StockHistoryMovementResource`):
    paginado, `stock_delta` con signo y `current_stock` por almacén en la misma petición. Rango por día de
    Tijuana. Gerente o cajero que pide otra tienda o un almacén de otra tienda → 403 (`storeScopeError`).
    **`GET/POST /inventory/movements` no se toca** (la app móvil lo usa): sigue filtrando `from`/`to` por fecha
    UTC y con su forma de siempre. Lo que pida esta pantalla va en su endpoint, no en el viejo.
  - **No hay columna de saldo:** se reconstruye HACIA ATRÁS desde `inventory.quantity` de cada almacén
    (`landing/src/lib/stockHistory.ts`). Por eso el front pide desde «desde» hasta HOY aunque filtre un
    «hasta». La UI avisa que es aproximado en historia vieja o importada. No agregues `stock_after` a la
    tabla sin hablarlo con Joel.
  - Un `ajuste` guarda en la nota «antes → después»; si no cuadra con la cuenta, el renglón sale con ⚠ (cambió
    stock sin movimiento después de esa fecha) y la cuenta sigue desde lo que dice la nota.
  - «Entró/Salió» con todos los almacenes no cuenta el paso Exhibición ↔ Bodega (`MOV-`).
  - **Signo de apartados:** `apartado` saca stock y `apartado_cancelado` lo regresa (`TYPES_DECREASE` /
    `TYPES_INCREASE` de `InventoryMovement`; antes salían como +N en Actividad). `POST /inventory/movements`
    sigue aceptando los mismos tipos que antes (`ALL_TYPES`, sin los de apartado).
  - Recibir mercancía se sigue capturando como `ajuste` absoluto: en el Historial una entrada de mercancía y
    una corrección se ven igual. Un botón «Entrada» aparte es idea pendiente (decisión de Joel).

### Precargados (2026-12-04, pedido de Pier)
- **Qué es:** el admin da de alta un producto o tomo con lo mínimo, sin stock, y la tienda lo completa
  cuando llega la mercancía. Queda marcado «Precargado · por Pier» (`products.preloaded_at` /
  `preloaded_by`).
- **Solo el admin precarga (decisión de Joel).** Para él el alta de producto pide nombre y Precio Normal
  **o** costo, sin ninguna ubicación; el alta de tomos acepta tomos en 0 y antes pide confirmar (el
  precio del tomo sigue obligatorio: de ahí sale su costo). Gerente y cajero dan de alta como siempre
  (precio y stock; el candado de tomos del 2026-06-11 sigue para ellos). Reglas de los formularios en
  `landing/src/lib/preload.ts`.
- **La marca:** `POST /products` y `POST /mangas` aceptan `preloaded: true`; solo cuenta si quien lo
  manda es admin (`App\Support\PreloadedProduct::requested`), de otro rol se ignora. La web la manda
  cuando el alta del admin queda sin stock o sin precio. No está en `$fillable`: se escribe solo desde
  `PreloadedProduct`. La app móvil no la manda y sigue igual.
- **Se quita sola** cuando el producto tiene stock > 0 en algún almacén **y** Precio Normal > 0
  (`PreloadedProduct::settle`, un UPDATE condicionado; deja log `product.preload_completed`). Lo llaman
  `StockAdjustmentService::setAbsolute`, `POST /inventory/movements` y el `update` de producto y de
  tomo, y solo si el producto está marcado (sin viaje extra a la base en lo demás). Quien agregue otra
  forma de meter stock o precio a un producto debe llamarlo.
- **Sin precio no se vende.** Caja no agrega un producto sin ningún precio (`hasSalePrice`) y
  `CheckoutService` rechaza la línea en $0 de un producto sin precios en el catálogo, salvo regalo o
  dañado con precio manual. Antes esa línea pasaba sin validar.
- **Dónde se ven:** chip «Precargados» en Productos y Tomos (`?preloaded=1`, contador `precargados` de
  `/products/stats`), etiqueta en renglones, tarjetas y detalle, y en Existencias por Tienda. En Caja no
  salen en la lista mientras estén en 0 (la lista solo trae lo que tiene stock en Exhibición); el
  buscador y el lector sí los encuentran («Agotado» o «No asignado · Agregar stock»).
- **Quién completa:** el cajero ve «Stock» en los renglones precargados y «Cambiar existencia» en el
  letrero de código repetido, que para un precargado dice «ya está precargado: complétalo»
  (`lib/duplicateCodeActions.ts`); solo su tienda. Precio y código siguen siendo de gerente y admin. El
  letrero solo sale con el código real (un SKU temporal `PEND-…` no se consulta): conviene precargar con
  el código de barras cuando se conoce.
- `tadaima:purge-no-stock` y `tadaima:depurar-tomos` saltan los precargados.
- Pendiente: la app móvil no muestra la etiqueta. (Desde 2026-12-07 editar un producto ya no crea filas en
  0 en los almacenes que no se tocaron: ver «Guardar stock a mano».)

### Paquetes (2026-10-07; virtuales desde 2026-12-09)
- Un **paquete** es un producto (`products.product_type='bundle'`) hecho de 2+ productos con
  cantidad (`product_bundle_items`). Se vende en Caja como cualquier producto (SKU `PAQ-0001`
  y EAN-13 interno).
- **Paquetes virtuales (2026-12-09, decisión de Joel: «quien manda es el artículo»).** Un paquete
  **no tiene stock propio ni se arma**: en la tienda arman los combos al vuelo sin mover piezas, y la
  misma pieza se vende suelta o en paquete. Reglas:
  - **Vender un paquete descuenta sus piezas** de Exhibición (paquetes × qty de cada pieza), con
    movimientos `venta` `VENTA-{id}` por pieza. `CheckoutService::reserveStock` suma pieza suelta + pieza
    dentro de paquetes y bloquea por pieza. Lo que salió queda en **`sale_item_bundle_components`**
    (pieza, almacén, qty por paquete, piezas): cancelar (`SaleCancellationService`), devolver
    (`SalesController::return`) y borrar el corte (`CashSessionDeletionService`) regresan exactamente
    eso aunque la composición cambie después. Ventas de paquete anteriores (sin esa tabla) regresan las
    piezas de la composición actual a Exhibición (`App\Support\BundleSalePieces`).
  - **Si a una pieza no le alcanza, se detiene el cobro** (el stock nunca queda negativo): 422
    «Stock insuficiente en Exhibición para '{paquete}'. Disponible: N, solicitado: M. Falta «{pieza}»: hay
    X en Exhibición[, Y en bodega].». Lleva el nombre del PAQUETE a propósito: el regex de
    `SellPage.handleCheckoutError` ajusta esa línea. Bodega no cuenta (Caja solo vende Exhibición).
  - **«Se pueden vender N»** por tienda = `min_i floor(exh_i / qty_i)`, negativo = 0 (`App\Support\BundleStock`,
    `BundleAvailability`). `/products?light=1&store_id` lo devuelve como `stock_total` del paquete
    (`stock_bodega` 0) con `bundle_components[{product_id, name, quantity, stock}]`, en una consulta extra
    solo si la página trae paquetes (regla 12); `in_stock=1` lo filtra igual. Los paquetes salen en el
    listado de todas las tiendas (no tienen fila de `inventory`).
  - **Caja** avisa antes del servidor: `landing/src/lib/bundleCartStock.ts` (puro, con tests) suma la
    demanda de cada pieza en todas las mesas (sueltas + dentro de paquetes) en `addToCart`,
    `addScanToCart` y `updateQty`. Un paquete en 0 sale «Agotado · falta una pieza». Stock en vivo: un aviso
    de una pieza recalcula los paquetes en caché (`refreshBundle` en `lib/stockRealtime.ts`); el trigger no
    manda avisos de paquetes porque no tienen inventario.
  - `POST /bundles/{id}/assemble|disassemble` → 422 «Los paquetes ya no se arman…» (la ruta se queda
    para la app móvil vieja). La pantalla Paquetes ya no tiene Armar/Desarmar; el historial de armados
    viejos se ve en el detalle.
  - **Un paquete no se aparta** (`LayawayService`, 422 «aparta sus piezas por separado»).
  - **Migración `2026_12_09_000002`:** desarmó los paquetes armados (16 de 1 pieza en Macro al
    2026-12-09): cada pieza regresó al almacén donde estaba el paquete, el paquete quedó en 0, con
    movimientos `transferencia` `PAQ-{id}`, renglón `desarmado` en `bundle_assemblies` y log
    `bundle.virtualized`. Filas negativas → 0 sin mover piezas. Idempotente.
  - **Rollback de revisión:** el código anterior vende el paquete de SU fila de inventario (en 0): los
    paquetes simplemente no se venderían, sin daño. Cancelar en el código viejo una venta de paquete hecha
    con el nuevo regresaría 1 paquete y no las piezas (corregir a mano).
- El stock de un paquete **no se ajusta a mano** (QuickStock / `PUT /inventory` lo rechazan: ajusta el de
  sus piezas). La composición se edita siempre (las ventas guardan su snapshot) y borrar un paquete ya no
  pide desarmar; un producto que es componente no se borra (primero quita el paquete). Definición global;
  cualquier rol crea; editar = admin/gerente (como productos); borrar = permiso de borrar productos.
- **No se trasladan entre tiendas** (2026-10-08): `POST /transfers` y recibir un traslado con un
  paquete responden 422 («traslada sus piezas»). En la otra tienda el paquete se vende de sus piezas.
- Existencias por Tienda ya no tiene el chip «Paquetes». `tadaima:depurar-tomos` deja los paquetes fuera
  y nunca borra ni desactiva un componente.
- **Costo del paquete** (2026-10-14) = Σ costo de sus piezas × qty y **sigue a sus piezas**: al
  cambiar el costo de un componente (editar producto o tomo, homologar costo de tomos, import) se
  recalcula solo (`App\Support\BundleCost`). Es el que se congela en `sale_items.cost` al vender.
- En la pantalla, la composición no se edita (el API sí lo permite): otra combinación = paquete nuevo. El
  cajero no ve Editar/Activar ni Borrar (el backend se los niega); Traslados muestra el motivo real del 422 y
  su buscador ya no ofrece paquetes.
- **Paquetes de tomos (2026-11-30, pedido de la tienda):** `products.bundle_kind` = `'manga'` (paquete de
  tomos, SKU `PAQT-0001` con numeración propia) o `'product'`/NULL (paquete de productos, `PAQ-0001`). **No se
  revuelven:** uno de tomos lleva solo tomos y uno de productos no lleva tomos (regla en
  `App\Support\BundleKind::componentError`, espejo `isPickable` en `landing/src/lib/bundlePicker.ts`; solo se
  revisa al crear o cambiar la composición). Los paquetes anteriores quedan NULL = de productos, sin backfill a
  propósito, aunque traigan tomos. El tipo se fija al crear (el PUT no lo cambia). `/paquetes` tiene pestañas
  Productos / Tomos (`?tipo=tomos`). En Reportes, Excel, PDF y orden del reporte un paquete de tomos va en
  **Manga Nacional** (`isTomoLine` en `landing/src/lib/productKind.ts`) y en Excel/PDF todo paquete lleva su SKU
  junto al nombre; en Estadística `item_type=manga` lo incluye y `product` no (`ReportsController::topProducts`).
  `product_type` sigue siendo `'bundle'`: la app móvil no necesita cambio. `sale_items` no congela el tipo: si se
  borra un paquete de tomos, sus ventas viejas caen del lado productos (igual que un tomo borrado).

### Preventas
- Catálogo de proveedor → folios con anticipo → liquidación al recoger.
- **Preventa con Tarjeta y Mixto (2026-11-23, AUTORIZADO POR PIER; lo pidió él a Joel).**
  - **Qué dice:** el anticipo, la liquidación del folio y la preventa nueva se cobran con cualquier
    método: Efectivo, Transferencia, Tarjeta (con su terminal) o Mixto (desde 2026-11-28 cualquier par).
    Antes Caja solo dejaba Efectivo/Transferencia (el candado vivía solo en `SellPage.tsx`; el backend
    nunca lo tuvo). Si algo sale mal con cobros de preventa con tarjeta, esta decisión fue de Pier.
  - **Comisión:** como en ventas, la absorbe la tienda; se guarda por pago en
    `pre_sale_order_payments.terminal_id` / `commission_amount`. El cliente nunca la paga. Sale en la
    tabla «Liquidaciones» del Reporte del Día y, desde 2026-11-23 (segunda parte), en Reportes y en el Excel
    del corte: se reparte por línea igual que el abono (`presaleCommissionByLine`), el renglón de la
    preventa en Reportes la resta de la utilidad y, en la pestaña Tarjeta del Excel, la tabla de Preventas
    suma «Comisión TPV» e IVA y su total entra al Neto (`drawPresales` con `ivaRate`; sin comisión la tabla
    queda igual que antes).
  - **API:** `payments: [{amount, payment_method_id, terminal_id?}]` (máx. 2) en `POST /pre-sale-orders`,
    `PATCH /pre-sale-orders/{id}/status` y los bloques `liquidation` / `new_order` de `POST /sales/mixed`;
    manda sobre los campos de siempre (`advance_amount`+`payment_method_id`, `payment`), que siguen
    igual para la app móvil. Reglas en `App\Support\PresalePayments` (Mixto = 2 métodos distintos sin
    dólares, terminal solo con tarjeta). Caja reparte el cobro de la mesa entre bloques con `landing/src/lib/presalePayments.ts`.
  - **Entrega en Mixto = dos pagos:** ambos llevan `pre_sale_order_payments.delivery_id`
    (`pre_sale_deliveries.payment_id` sigue apuntando al primero). «Revertir entrega» quita los dos y
    del cajón sale solo el efectivo. Los reportes ligan pagos y partidas con `paymentLiquidatesLine`.
  - **Se queda la regla de siempre:** un folio con algún pago con Tarjeta NO se cancela ni se revierte
    en el sistema (`assertNoCardPayments`); se devuelve en la terminal.
- Límites: **por tienda** (`store_limits`, el cupo real: sin entrada = esa tienda no
  vende) y **por cliente en cada tienda** (`limit_per_customer`; identifica a la persona por
  id, teléfono o tarjeta de socio). `preorder_limit` ("Límite de unidades") es un tope global
  viejo que el backend ya NO aplica: no lo uses como cupo ni como límite por cliente
  (2026-10-09: Caja mostraba "Reservados 24 / 1" con 12+12 por tienda). En Caja el cupo
  sale de `lib/presaleAvailability.ts`.
- **Cada sucursal se maneja aparte (regla definida por Pier el 2026-11-18).**
  - **Qué dice:** con límite 2, la misma persona puede apartar 2 en Macro y otros 2 en Centro.
    Cada folio se recoge y liquida **solo en la tienda donde se apartó**: apartó en Macro, no
    recoge en Centro. Aplica a todos los roles, también al admin.
  - **Por qué cambió:** antes el límite era global, de por vida en todo el catálogo. Salió al
    revisar PREV-00097 (Macro) y PREV-00100 (Centro), Booster Bundle Delta con límite 2: dos
    cuentas de nombre parecido se llevaron 4 piezas entre las dos tiendas. Pier decidió que
    apartar en cada sucursal es válido y que lo que no se permite es cruzar el recoger.
  - **Consecuencia aceptada:** una persona puede llevarse límite × número de tiendas. No lo
    regreses a global sin hablarlo con Pier.
  - **Dónde vive:** el conteo en `PreSaleOrderService::assertCapacity` (por `pre_sale_orders.store_id`,
    sin migración: los folios viejos cuentan en la tienda donde se crearon) y el recoger en
    `Controller::presalePickupStoreError` → 422 `PRESALE_ORDER_WRONG_STORE`. Cajero y gerente ya
    estaban limitados a su tienda (403). Revertir entregas, cancelar y abonar no cambian.
- No se entrega/liquida una partida sin **costo real** capturado.
  - **Editar un catálogo sin permiso de costos no borra el costo (2026-12-30, caso OP-18 wave 2 en Centro).** El
    servidor manda `cost: null` a quien no tiene `can_view_cost`; el modal regresaba ese vacío al guardar cualquier
    otro cambio (la fecha de llegada), se borraba el costo del catálogo y de sus folios abiertos y Caja decía «Falta
    el costo del producto». Ahora `PreSaleCatalogsController::update` ignora `cost` / `margin_percent` vacíos o en 0
    de quien no ve costos (si teclea un monto, sí se guarda, como siempre) y el modal solo manda el costo si se tocó
    (`landing/src/lib/presaleCatalogCost.ts`). Quien sí ve costos lo puede quitar a propósito. Regla general: un
    dato que el Resource oculta llega vacío a la pantalla; nunca lo regreses al guardar. Productos y Tomos no
    tienen el problema porque su Resource omite la llave (`when()`) en vez de mandarla en null.
- Las preventas no tocan el stock de Exhibición/Bodega.
- **Cancelar catálogo (2026-10-09):** NO existe "eliminar catálogo"; cancelar cancela TODOS sus
  folios abiertos (pending/ready). Pasa por `PreSaleCatalogCancellationService`: vista previa
  (`GET /pre-sale-catalogs/{id}/cancel-preview`: folios por estado, anticipos cobrados, tiendas),
  transacción, log por folio y `system_logs`, `expected` opcional. Decisión de Joel: los anticipos
  cobrados **no bloquean**, se avisa que ese dinero NO se devuelve solo (para devolverlo se cancela
  el folio desde Caja). El flag `BLOCK_WHEN_MONEY` del servicio cambia esa regla. El modal nuevo
  ignora el "No mostrar de nuevo" viejo (`td_confirm_skip_catalog_cancel`).

- **Entrega parcial (2026-11-13, caso: folio de 3 productos y llegaron 2):** en Caja el cajero carga el
  folio y QUITA del carrito las piezas que el cliente no se lleva hoy; se cobra solo lo que les falta a las
  que sí se lleva y la pendiente conserva su anticipo y su saldo. El anticipo se reparte parejo por pieza
  (`lib/presaleAllocation.ts` → `presaleDeliveryCharge`, en centavos enteros). Cobro y entrega viajan en UNA
  llamada: `PATCH /pre-sale-orders/{id}/status` con `item_ids` + `payment` (`PreSaleOrderService::liquidate`);
  si la entrega no procede, el pago tampoco queda. Invariante del servidor: **pagado ≥ Σ total de partidas
  entregadas** (±$0.01). Cada entrega queda en `pre_sale_deliveries` (su pago en `payment_id`, null = sin
  cobro) y las partidas apuntan con `delivery_id`. Sin `item_ids`/`payment` el endpoint hace lo de siempre
  (app móvil): entrega todo lo llegado, sin validar dinero ni registrar entrega. El folio cierra al entregar
  la última partida. El botón «✓ Entregado» por línea ya no existe en Caja (entregaba sin cobrar).
- **Descuento al liquidar (2026-11-16, T-003, caso: la pieza llegó dañada):** en Caja, menú ⋮ de una pieza del
  folio cargado → «Descuento»: el mismo descuento de una venta ($ o %, por pieza o por línea, motivo y nota), sobre
  el precio pactado de la pieza. **Tope: lo que le falta pagar a la pieza** (anticipo parejo por pieza): nunca sale
  dinero de la caja (decisión de Joel). Viaja en `item_discounts` de `PATCH /pre-sale-orders/{id}/status` (solo
  partidas de `item_ids`); el servidor calcula el monto y valida el tope con `App\Support\PresaleItemDiscount`
  (espejo de `presaleDeliveryCharge`: si cambias el reparto en uno, cámbialo en el otro). Se guarda en
  `pre_sale_order_items.discount_*` (espejo de `sale_items`) y el **neto** de la partida es `quantity × unit_price −
  discount_amount`: con él se calculan el total y el saldo del folio, la regla «pagado ≥ entregado», los reportes y
  el reparto de pagos (`presaleLineTotal`). **Revertir la entrega quita el descuento** (la pieza vuelve a su precio).
  Queda en Actividad dentro del log de la entrega (`pre_sale_order.delivery`, `meta.discounts`). La app móvil no
  manda `item_discounts` y sigue igual.
- **Línea del folio en Caja (2026-11-17, caso: «pide $798 y son $700»):** la línea de un folio cargado enseña el
  precio PACTADO y el anticipo («2 × $599 = $1,198 · − $400 anticipo») y el número grande es «Por cobrar». Antes
  decía «2 × $399» (lo que falta por pieza) y parecía que el anticipo no se restaba. El desglose sale de
  `presaleLineBreakdown` (`lib/presaleDiscount.ts`). El precio del folio se congela al crearlo
  (`pre_sale_order_items.unit_price`): si la tienda esperaba otro precio, se corrige con «Descuento» al liquidar.
  Con un folio cargado, una preventa NUEVA en la misma mesa suma solo su anticipo al total
  (`computeLoadedFolioChargeAmount`, `lib/promo.ts`); antes sumaba su precio completo y el botón se quedaba en
  «Faltan $X».
- **Fecha de entrega (2026-11-19, pedido de Tadaima Tijuana):** Preventas → Folios y las tarjetas de Caja →
  Preventas muestran «Apartado …» y «Entregado … · hora» (o «Entrega parcial … (N de M)»). La fecha sale de
  `pre_sale_order_items.delivered_at` (la del folio es la de la partida entregada más reciente; revertir la pone
  en null). Lógica en `landing/src/lib/presaleDeliveryDate.ts`, en hora de Tijuana. Sin cambio de backend.
- **Revertir una entrega de preventa (2026-11-13).** `POST /pre-sale-orders/{id}/cancel` con
  `liquidation_rollback` deshace la ÚLTIMA entrega del folio y SU pago; nunca el anticipo (antes borraba «el
  último pago», que con una liquidación de $0 era el anticipo). Vale para folio liquidado o con entrega
  parcial; dos entregas se revierten de la más nueva a la más vieja. Folios anteriores al registro: el último
  pago cuenta como liquidación salvo que sea el «Anticipo inicial» (entrega sin cobro); no se comparan fechas
  (el pago lo fecha la base y la entrega la app). Caja → historial vuelve a mostrar el botón en folios
  liquidados (del 2026-06-13 a esta fecha no lo tenían); como ese historial solo lista folios con cobro de
  HOY, el mismo botón («Revertir entrega») está en Preventas → Folios para cualquier fecha y debajo de la
  tarjeta del folio en Caja → Preventas (pestañas Liquidadas y Apartadas; `canRevertPresaleDelivery`). Con **tarjeta** nada se revierte (regla de siempre).
  - **Cancelar el folio completo** (`full`) se bloquea mientras tenga partidas entregadas: primero se
    revierten las entregas.
  - **Las preventas no tocan inventario:** ni entregar ni revertir mueven stock (antes revertir SUMABA stock
    que la entrega nunca restó). No vuelvas a meter `restoreInventory` en preventas.
  - Una partida entregada con cobro desde Caja no se regresa a pendiente con el endpoint viejo por partida
    (`PATCH …/items/{id}/deliver` → 422): se revierte la entrega.
  - El pago de una reversa ya no se borra (2026-12-07): queda con `reverted_at` (ver «Preventa devuelta» en Caja
    y cortes) y además deja su snapshot (monto, método, cajero, fecha, dólares) en
    `sale_cancellations.payment_snapshot`; la reversa queda en el historial del folio (`pre_sale_order_logs`).
  - **Reporte:** una partida trae `delivery_payment_id` (el pago que la liquidó); `allocatePresalePayments`
    reparte ese pago primero a sus partidas. Sin el dato (todo lo anterior) el reparto es idéntico al de antes.
  - Pendiente conocido: el Reporte del Día de Ventas (`SalesPage.tsx`) clasifica el folio entero por su
    estado, así que una entrega parcial sale como «anticipo» hasta que el folio cierra (los totales cuadran).
    El ticket no imprime «queda N pendiente». Reversas de errores de usuario (anular un abono, reactivar un
    folio cancelado, deshacer «Llegó») están programadas en la rama `feat/preventas-reversas`, sin subir.

- **Cobro de una mesa que mezcla preventa y venta = UNA operación (2026-11-17, T-006, caso: el mismo folio cobrado
  desde dos mesas).** Caja cobra el folio cargado, los productos normales y la preventa nueva de la mesa con una sola
  llamada a `POST /sales/mixed` (`MixedCheckoutService`: `liquidate` → `checkoutDirect` → `createOrder` en una
  transacción). Vale igual para la mesa SIN folio que lleva producto + preventa nueva (ahí no viaja `liquidation`).
  **Si algo falla no se guarda nada**: ni venta, ni pago, ni entrega, ni stock. Antes eran hasta tres llamadas en
  serie: con el folio ya entregado, o con la preventa nueva sin cupo, la venta quedaba cobrada. El payload se arma en
  `landing/src/lib/mixedCheckout.ts` (puro, con tests), que también arma las líneas de TODA venta
  (`buildSaleDirectItems`): no vuelvas a copiar ese armado dentro de `SellPage.tsx`.
  - **Un folio vive en una sola mesa:** `loadPreSaleOrderIntoCart` no lo carga si otra mesa ya lo tiene; avisa y
    cambia a esa mesa (`findMesaWithFolio`).
  - **Folio que ya no se puede entregar** (`errors.code` `PRESALE_ORDER_ALREADY_DELIVERED` / `PRESALE_ORDER_NOT_READY`):
    Caja quita el folio de la mesa, deja los productos normales y avisa «Este folio ya se entregó. No se cobró nada».
  - Los endpoints de siempre (`POST /sales`, `POST /pre-sale-orders`, `PATCH /pre-sale-orders/{id}/status`) no
    cambian: la app móvil los sigue usando. Sin llave de idempotencia: el candado es el estado del folio
    (`lockForUpdate` en `liquidate`), que va PRIMERO en la transacción.
  - Solo la preventa nueva (sin producto ni folio) sigue por `POST /pre-sale-orders`: ya era una sola llamada.
    Una venta sola es `POST /sales`; el cobro mixto exige `liquidation` o `new_order`.

### Actividad y auditoría (2026-10-29)
- **Administración → Actividad** (solo admin, `/admin?tab=actividad`): feed unificado de
  `inventory_movements` + `system_logs` — quién hizo qué, con qué producto y en qué tienda.
  Endpoints `GET /activity`, `/activity/summary`, `/activity/export` (CSV, tope 20k);
  `ActivityFeedService` (UNION ALL paginado en servidor) + catálogo action→grupo/título en
  `backend/app/Support/ActivityGroups.php` (espejo: `landing/src/lib/activityFormat.ts`).
  **Una action nueva de `system_logs` se agrega ahí** (si no, cae en «Sistema» con su nombre crudo).
  `GET /logs` también quedó solo admin (`POST /logs` sigue abierto: telemetría QZ).
- Ruido oculto por default en el feed (`include_noise=0`): ajustes con `quantity=0`, `qz_print_*` y
  el log `inventory.adjusted` (duplica al movimiento `ajuste`; el antes/después se lee de `notes`).
  La pestaña abre **vacía** (Joel: no cargar datos que no va a ver): el admin arma rango (default
  Hoy), producto/usuario/tienda, chips de tipo (apagados = todos) y da «Filtrar»; producto, usuario
  y tienda aplican al momento. Sin producto/usuario el rango se limita a 92 días (el API sin fechas
  usa los últimos 30).
- **Ajuste absoluto de stock = `StockAdjustmentService::setAbsolute`** (`PUT /inventory/{p}/{w}` y
  `PUT /manga-inventory/{p}/{w}`): deja movimiento `ajuste` + log `inventory.adjusted`, y **sin cambio
  real no escribe nada** (antes el modal de editar producto dejaba miles de «0 → 0»; los tomos no
  dejaban rastro). El diff de `product.updated` / `manga.updated` incluye precios
  (`prices.price_N`), métodos de pago (`payment.*`) y categorías (`ProductAuditSnapshot`); sin
  cambio real no hay log. Precios por tienda: `product.store_price_updated/removed`.
- **Cobertura total (2026-11-02, `App\Support\ModelAudit`):** promos, usuarios y roles (nunca la
  contraseña: solo `password_changed`), clientes y crédito, tiendas/bodegas/terminales/métodos de pago,
  proveedores e insumos (catálogo y cada registro), catálogo online, apartados y abrir/cerrar/mover caja
  dejan `system_logs` con diff antes→después; sin cambio real no escriben. Grupos nuevos del feed:
  `apartado`, `promo`, `cliente`, `usuario`, `catalogo`, `config` (espejo en `activityFormat.ts` y
  `packages/api/src/activity.ts`). Preventas (catálogo, cupos, «llegó», partidas): `PreSaleAudit` (2026-11-01).
- **Regalos en Actividad (2026-11-02, `App\Support\GiftAudit`):** cada línea regalada deja `sale.gift` y
  cancelarla `sale.gift_cancelled` (grupo `regalo`, `entity_type=product`), con qué, cuánto valía, costo
  real, venta y nota. Chip «Regalos» + filtro de usuario = quién dio qué. Son los únicos logs que el filtro de
  tienda encuentra (`meta.store_id` como string). Los regalos anteriores a este cambio no tienen log.
- Follow-up pendiente: `inventory_movements.product_id/user_id` son `cascadeOnDelete` → borrar un
  producto o usuario borra su historial (solo queda el log de borrado con `meta.snapshot`).

### Permisos
- Roles: admin, gerente, cajero (`User::ADMIN_ROLES` incluye variantes de dueño).
- **Aislamiento por tienda en el backend.** Todo endpoint que reciba `store_id`,
  `warehouse_id` o `session_id` usa `storeScopeError()` / `User::canActOnStore()` y lleva
  un test de rol cruzado (gerente de la tienda A → 403 en la tienda B). La configuración
  de tiendas, bodegas y terminales es solo admin (`adminOnlyError()`). Clientes,
  categorías y proveedores son globales a propósito.
- **`/settings` (2026-12-14):** escribir una llave es solo admin, salvo `exchange_rate`
  (cualquier rol, autorizado por Pier) y `catalog_*` (admin o `can_edit_catalog`). Antes
  un cajero podía escribir `price_permissions` o `maintenance_mode` desde el API. Lista
  en `SystemSettingController::OPEN_KEYS`; detalle en `backend/AGENTS.md` §5.
- **Costos y utilidad** solo para admin o usuarios con `can_view_cost`. El gerente NO
  lo tiene por default y no se enciende solo por rol. Gatea en Resources **y** en UI.
- Un gerente gestiona usuarios solo de su tienda y nunca crea ni promueve admins. Quién administra a quién
  (editar, dar de baja, foto y roles) está en un solo lugar, `UserController::canManage()`: el admin a cualquiera;
  el gerente a cuentas que no son de admin y son de su tienda; un gerente sin tienda, a nadie.
- **Permisos de una cuenta: solo el admin (2026-12-29).** Ver costos, editar catálogo, manejar promos y la empresa
  los elige solo el admin, también al crear. Si la cuenta la crea un gerente, esos campos se ignoran y los decide el
  servidor (promos según el rol; empresa, la de quien crea o la de la tienda). Crear un rol, renombrarlo o cambiar
  sus permisos es solo admin.
  - **Nadie da promos si no las maneja (2026-12-30, decisión de Joel):** el rol de gerente las trae encendidas, pero si
    a quien crea la cuenta o da el rol se las quitaron, queda sin ellas y el admin las enciende en Permisos.
  - **Lo que una cuenta ya tiene no cambia solo:** editarla, volver a guardar su mismo rol o cambiar su contraseña no
    da ni quita permisos.
- **Ver la ficha de alguien** (`GET /users/{id}`) sigue la regla de tienda del listado; la propia siempre se ve.
- **Cambiar una contraseña cierra sesiones (2026-12-29).** Si la cambia el admin, esa persona sale de todos sus
  equipos. Quien cambia la suya sigue dentro solo en el equipo que está usando. Va por
  `UserAccessService::update()`, igual que `active`: no escribas `password` con un `update()` a secas. Su caja
  abierta no se toca: entra con la nueva y sigue. `POST /auth/password` acepta 5 intentos por minuto por persona.
- **Cuenta desactivada = sin acceso (2026-12-29).** Dar de baja a alguien («Eliminar», o apagar «Usuario
  Activo») cierra sus sesiones en todos sus equipos y ya no puede entrar. Al reactivarla (solo admin) entra otra
  vez con su contraseña.
  - `users.active` se cambia solo con `App\Services\UserAccessService`, que borra los tokens de la cuenta en la
    misma transacción. No lo escribas con un `update()` a secas.
  - Login de una cuenta desactivada: con su contraseña correcta, 403 «Tu cuenta está desactivada…» y sin token;
    con la contraseña mala, el 401 de siempre, exista o no la cuenta. Un login fallido tarda por lo menos 0.6 s
    (`auth.timebox_duration`); el correcto no espera.
  - `AppServiceProvider` rechaza (401) cualquier token de una cuenta inactiva. Usa el usuario que Sanctum ya
    cargó: no agrega consultas (§4 regla 12) y solo aplica a `User` (los clientes de la tienda US no cambian).
  - **Siempre queda al menos un administrador activo:** ni una baja ni un cambio de rol pueden quitar al último,
    y el rol de administrador no se renombra. Nadie desactiva su propia cuenta. Código nuevo que le quite ese
    acceso a alguien llama `assertNotLastActiveAdmin()` dentro de su transacción.
  - Quitar un rol pide el mismo permiso que asignarlo.
  - **Su caja abierta no se cierra sola.** Pídele el corte antes de la baja: la web no tiene pantalla para cerrar
    la caja de otra persona (solo `POST /cash/sessions/{id}/force-close`, admin). Si ya pasó: reactívala, que
    haga su corte y dala de baja otra vez.
- El admin puede consultar contraseñas de otros usuarios (`password_enc`, copia
  cifrada). Nunca exponerla a otro rol.

### Impresión de tickets
- Un solo decisor: `dispatchTicket()` en `landing/src/lib/ticketPrint.ts`. Con QZ
  configurado imprime en silencio; si no, abre la ventana de impresión. Sin configurar
  debe comportarse igual que siempre. Un `print-timeout` no reintenta por ventana
  (evita tickets dobles).
- El ticket se arma en **tres lugares**: venta nueva (`SellPage`), reimpresión
  (`SalesPage`) y corte (`CashCloseSummaryModal`). Cambios de formato van en los tres.
- En térmica solo imprime el **negro puro** (`#000`); los grises salen lavados.
- La firma de QZ (`landing/src/lib/qz.ts`) usa una fábrica estilo `(resolve, reject)`;
  no devuelvas una Promise desde una arrow normal (así estuvo roto un mes sin que nadie lo notara).

### Frontend
- **Carrito client-authoritative** (zustand + localStorage): se manda completo al
  cobrar. El checkout escribe optimista en el caché (`lib/optimisticSale.ts`). Sin Redux.
- **Método de pago favorito** (2026-10-09, `lib/favoritePaymentMethod.ts`): el cajero marca
  uno con el check del menú de método; cada venta y mesa nueva arranca con él (sin favorito,
  Efectivo). Es por usuario en esa PC (localStorage `tadaima-caja-metodo-fav:{userId}`, sin
  backend); con Tarjeta recuerda la última terminal. Solo decide el método de ARRANQUE: las
  reglas de preventa, productos solo efectivo/tarjeta y precio socio siguen mandando.
- **Aviso promo vs método de pago** (2026-10-10, `lib/promoPaymentAlert.ts` +
  `components/sell/PromoPaymentAlertModal.tsx`): cuando la promo que ganó una línea no se
  cobra con el método actual (p. ej. favorito Tarjeta y promo solo efectivo), Caja abre un
  aviso y el cajero decide: cambiar al método que acepta la promo, seguir con el método y
  cobrar sin la promo, o "Decidir después". Caja NO cambia el método sola por una promo
  (decisión de Joel); el cambio automático con aviso sigue siendo solo para restricciones
  del PRODUCTO y de preventa. El modal no roba el foco ni tiene botón por defecto: el
  lector sigue activo y un Enter no elige por el cajero.
- **Lector USB en Caja (2026-11-03, `hooks/useBarcodeScanner.ts` + `lib/scanBurst.ts`):** el
  detector global mide las teclas con `ev.timeStamp` (hora del sistema, no cuándo se procesó: un
  re-render entre dos teclas partía el código y Caja buscaba `060913035` en vez de `7503060913035`),
  tolera 100 ms entre teclas fuera de un input y 40 ms dentro, y nunca entrega un código recortado
  como bueno (`incomplete` → «Lectura incompleta»). Si el foco entra al campo de producto a mitad del
  escaneo, lo acumulado se inserta ahí (`carry`). En `handleScannedCode` el dedupe de 3 s solo cuenta
  escaneos resueltos; mientras consulta al servidor el campo dice «Buscando …»; sin red avisa de
  conexión (no «sin coincidencias»); «sin coincidencia» deja el código seleccionado para que el
  siguiente escaneo lo reemplace. La heurística es pura y con tests (`scanBurst.test.ts`): cualquier
  cambio de umbral va con su test.
- **Stock en Caja: gana la consulta más nueva** (2026-12-03, Macro y Centro: «el agotado sigue saliendo»). Caja
  tiene el mismo producto en tres consultas (lista vendible, búsqueda, `?ids=` del carrito) y otra PC no avisa
  cuando vende. `lib/cajaStock.ts` arma el stock con la de `dataUpdatedAt` mayor y pone al día las líneas del
  carrito (aviso si ya no alcanza). No vuelvas a dejar que la lista mande sobre la búsqueda. Todo cambio de stock
  hecho desde una pantalla llama `invalidateStockQueries` (`lib/stockCaches.ts`). El servidor valida el stock por
  PRODUCTO, no por línea (`CheckoutService::reserveStock`); desde 2026-12-09 suma también las piezas que van dentro de
  paquetes, y Caja hace lo mismo antes de cobrar (`lib/bundleCartStock.ts`, ver «Paquetes»).
- **Stock en vivo (Supabase Realtime, 2026-12-03, pedido de Joel: «sin recargas»).** Es la única excepción a
  «Sin auto-recarga». Caja no consulta al servidor: aplica avisos. Productos, Tomos y Existencias, si están
  abiertas, sí se vuelven a pedir, con tope de tiempo (2026-12-17, ver «Web»).
  - **Base:** un trigger en `inventory` (`App\Support\Realtime\StockBroadcastSql`, migración
    `2026_12_03_000001`) manda con `realtime.send` el total de Exhibición y Bodega del producto al canal PRIVADO
    `stock:store:{id}`, evento `stock`, dentro de la misma transacción (cero viajes extra desde PHP; con rollback
    no sale). Cubre TODO lo que mueve stock. El aviso va en un bloque `EXCEPTION`: nunca tumba una venta. Solo
    existe en Supabase (se salta en SQLite y en el Postgres local). Quitar: `DROP TRIGGER
    tadaima_inventory_broadcast_stock ON inventory`.
  - **Quién escucha:** el POS usa Sanctum, no Supabase Auth. `GET /realtime/token` (`RealtimeController`, sin
    consultas a la base) firma un JWT de 1 h con `store_id` (la tienda del usuario; nunca la que pida) y
    `pos_admin`. La política `tadaima_pos_stock_read` en `realtime.messages` solo deja escuchar ese canal; no hay
    política de INSERT (ningún cliente manda mensajes). **No uses Postgres Changes**: exigiría dar SELECT de las
    tablas a claves públicas y el repo es público. Las tablas siguen sin permisos para `anon`/`authenticated`:
    ese token no lee datos. No le des permisos a `authenticated` sobre tablas del POS.
  - **Config (Cloud Run), ENCENDIDO desde 2026-12-15 (rev `tadaima-00206-tat`):** `SUPABASE_REALTIME_URL`,
    `SUPABASE_REALTIME_KEY` (llave publicable `sb_publishable_…`) y `SUPABASE_REALTIME_JWT_SECRET` (Secret Manager
    `supabase-realtime-jwt-secret:latest`, el JWT secret legado de Supabase, sin salto de línea; la cuenta de
    servicio de Cloud Run tiene `secretAccessor`). Si falta una, el endpoint responde `enabled: false` y Caja sigue
    como antes, con «Actualizar». **Apagar** sin tocar código: regresar a una revisión sin esas variables o
    `gcloud run services update tadaima --remove-env-vars SUPABASE_REALTIME_URL --project tadaimapos --region us-east1`.
  - **Web:** `useStockRealtime` (montado en `Layout`) → `lib/stockRealtimeClient.ts` (conexión, token que se
    renueva solo) → `lib/stockRealtime.ts` (puro, con tests): parcha las consultas LIGERAS de la tienda y marca
    como viejas las demás; no re-consulta por aviso (N cajas × N ventas pegarían al pool, regla 13). Solo pide la
    lista de Caja al (re)conectar o cuando vuelve a haber stock de algo que no estaba en ella, máximo cada 10 s.
    Indicador «Stock en vivo» junto a «Actualizar». La CSP (`landing/index.html`) lista el host del proyecto.
  - **Pantallas de existencias (2026-12-17, pedido de Joel: «pasar el en vivo a todo»):** Productos, Tomos y
    Existencias montan `useStockLiveRefresh` → `lib/stockLiveRefresh.ts` (puro, con tests). Con un aviso de la
    tienda (o al RECONECTAR el canal; en el arranque no, la pantalla acaba de cargar) la pantalla ABIERTA vuelve
    a pedir sus consultas (`isStockScreenQuery`: listas y contadores de Productos/Tomos, lista y desglose de
    Existencias). El primer aviso pide casi de inmediato (cada PC espera hasta 1 s al azar,
    `STOCK_SCREEN_REFRESH_SPREAD_MS`, para no pedir todas juntas) y una ráfaga se resuelve con una sola petición
    a los 10 s (`STOCK_SCREEN_REFRESH_MIN_MS`). Con la pestaña del navegador escondida no pide; al regresar pide
    una vez. En Productos solo se pide la lista de la pestaña que se ve (`visibleList`); la otra se pide al
    cambiar de pestaña si quedó marcada como vieja. No se parchan porque llevan filtros, orden, contadores y
    stock de otras tiendas que el aviso no trae. Con un aviso NO se filtra por `isInvalidated`: una carga en
    curso quita esa marca al terminar y el aviso se perdería. Por la regla 13 no bajes esos topes, no montes
    el hook en Caja ni en pantallas que no sean de existencias y no metas ahí el historial de un artículo
    (hasta 5,000 renglones). Límite conocido: una cuenta de tienda (cajero, gerente) solo recibe los avisos de
    la suya; el stock de OTRA sucursal en esas pantallas se pone al día cuando cambia algo de la propia o con
    «Actualizar» (para abrirlo habría que cambiar la política `tadaima_pos_stock_read`, con OK de Joel). En
    prod desde `tadaima-00208-hoc` (2026-12-18), probado con ventas reales en candidata.
  - **Administradores (2026-12-18, rama `fix/en-vivo-admin-y-guia-caja`):** un admin escucha el canal de
    TODAS las tiendas que ve (`stockChannelStoreIds`), por una sola conexión, tenga o no sucursal elegida. Antes
    solo se escuchaba la tienda activa y, como `activeStore` vive en memoria, un admin con varias tiendas no
    recibía nada hasta elegir una en Inicio o Caja. Caja solo se parcha con los avisos de la tienda activa
    (`handleStockEvents`); los de otra tienda marcan como viejas las consultas de existencias y ponen al día la
    pantalla abierta. No cambia la política: el token de admin (`pos_admin`) ya podía escuchar cualquier tienda.
    El indicador dice «en vivo» solo con todos los canales suscritos (`combineChannelStates`); un canal que no
    entra no detiene la puesta al día de los demás (`channelsSettled`). `connectStockChannel` hace
    `await client.setAuth()` antes de suscribir: sin eso la primera suscripción sale sin token, Realtime la
    rechaza (~2 s por canal) y el indicador pasa por «Sin stock en vivo» en cada arranque. No lo quites.
  - **App móvil:** mismo endpoint y mismo canal (pendiente en su repo). Notificaciones en vivo: pendiente.
- Estado de servidor en TanStack Query, persistido en IndexedDB (soporte offline).
- La lógica de negocio pura va en `landing/src/lib/` con su test al lado.
- **Botón global "Actualizar"** (2026-10-01, `lib/screenRefresh.ts`): vive en el sidebar
  del Layout (flotante en Caja sin menú) y vuelve a pedir las queries activas. Toda pantalla
  que cargue SIN React Query debe registrar su `load` con `useScreenRefresh` (modo
  silencioso: sin spinner de pantalla completa y el error sube para que el botón avise).
- **Sin auto-recarga** (Joel 2026-10-02): las pantallas de datos (Ventas, Reportes,
  Productos, Preventas, Inventario, Traslados, Insumos, Promos) NO hacen polling ni recargan
  al volver a la ventana (`refetchOnWindowFocus: false` global). Cargan al entrar y con
  "Actualizar" (también en la barra de filtros de Ventas y Reportes). Solo siguen en fondo:
  caja abierta, avisos, carritos de Caja y usuarios conectados. No vuelvas a meter
  `refetchInterval` en una pantalla de datos. Productos, Tomos y Existencias sí se vuelven a pedir cuando
  llega un aviso de stock en vivo (no es polling: sin avisos no piden nada; ver «Stock en vivo»).
- **Catálogo paginado en el servidor** (Productos 2026-08-04, Tomos 2026-10-12): con ~14k
  productos y ~2.8k tomos la página cargada NO es el catálogo. Chips, búsqueda, contador y
  paginador viajan al backend (`buildProductsListParams` / `buildMangasListParams`) y el total
  sale de `pagination.total`; nunca filtres ni cuentes en el navegador sobre lo cargado (así
  Tomos mostraba "50 tomos" con el badge de Agotados en 2,206). Cada chip usa la misma
  definición que `GET /products/stats` (`App\Support\StockSql`): tabla y badge deben cuadrar.
- **Tipo de producto en filtros** (2026-11-10): tomos = `product_type='manga'`; «Productos» en Estadística
  (`/reports/top-products?item_type=product`) = todo menos tomos, incluye paquetes y productos borrados
  (sin fila en `products`). `sale_items` no congela el tipo: un tomo borrado cuenta como producto.
- **Exportar = todas las páginas** (2026-11-04): el backend topa `per_page` sin dar error, así que
  un Excel que pide "5000" recibe solo el tope y se corta en silencio (Existencias bajaba 200 de
  ~14k). Usa `lib/fetchAllPages.ts`, con páginas grandes para no gastar el límite de 120
  peticiones por minuto. Los encabezados cuentan las filas que de verdad salen.
- **Azul cielo en los Excel = renglón sin costo capturado** (2026-12-22, pedido de Pier, Ruben): Reportes, corte y
  Reporte del Día. Solo sale a quien ve costos (sin el permiso el costo llega vacío y se pintaría todo) y nunca
  en un regalo, que va en costo 0 a propósito. Reglas en `excelTopTables.ts` con su test `excelNoCost.test.ts`.
- **Borrador de traslados** (2026-11-24, «nos sacó de la nada» escaneando): el modal «Nueva
  Transferencia» ya no se cierra con clic afuera (antes cerraba y borraba la lista). Lo capturado
  (origen, destino, notas, artículos) se guarda con `useFormDraft` por usuario en esa PC
  (`lib/transferDraft.ts`): sobrevive a la X, a «Cerrar» y a recargar; se borra al crear o con
  «Empezar de cero». No vuelvas a poner un `onClick` de cierre en el fondo de un modal de captura.
- **Traslados sin ráfagas de stock** (2026-11-24): un traslado de ~76 productos hizo ~18,900
  `GET /inventory?product_id` en 2 h (la lista recargaba el stock de TODOS los artículos, 2 consultas
  cada uno, dos veces por artículo elegido): 429 por usuario (el teléfono del mismo usuario también) y
  `EMAXCONNSESSION` del pooler de Supabase (session mode, `pool_size` 15). Ahora elegir+agregar = 1
  consulta; la lista solo se recarga al cambiar tienda origen o destino, de a 3
  (`lib/transferStock.ts`). Una pantalla que dispare N consultas en paralelo puede tumbar Caja de todas
  las tiendas: limita la concurrencia.
- **El POS no se traduce y tiene su pantalla de error** (2026-12-08, Caja Centro: pantalla negra con
  «Failed to execute 'insertBefore' on 'Node'» después de cobrar con tarjeta). No era un import: `index.html`
  decía `lang="en"`, Edge tradujo la página y el traductor cambia los nodos de texto; React truena al
  actualizar la pantalla.
  - `landing/index.html` va con `lang="es-MX" translate="no" class="notranslate"` y el meta `google
    notranslate`. No los quites. No se agrega el parche que «traga» ese error: dejaría totales viejos en
    pantalla.
  - Todas las rutas cuelgan de una ruta sin path con `errorElement` (`router/index.tsx`): un fallo al pintar
    muestra `components/CrashScreen.tsx` (español, «Recargar», aviso de revisar Ventas antes de cobrar otra
    vez) en vez de la pantalla de desarrollador de React Router. Una dirección que no existe muestra «Esta
    página no existe». El `ErrorBoundary` de `App.tsx` usa la misma pantalla; por eso `CrashScreen` no usa
    hooks del router ni contextos.
  - El fallo queda en `system_logs` con la action `client_error` (Actividad → Sistema, «Error en pantalla»):
    ruta, error, pista (traductor / versión nueva sin recargar) y arranque del stack. Solo en pantallas con
    sesión y una vez por minuto por error. Lógica pura en `landing/src/lib/crashReport.ts`.
  - Cuando la tienda mande una pantalla de error: primero busca el `client_error` de esa hora y revisa en
    `sales` si la venta quedó, antes de pensar en un import.
- **El caché guardado en el navegador es por versión** (2026-12-11, Paquetes en Caja Centro y en la PC de
  Mario: «Cannot read properties of undefined (reading 'toLocaleString')»). No era un import ni un asset: el
  deploy de paquetes virtuales agregó `availability[].sellable` y las PCs con la lista de paquetes guardada
  desde antes (caché de React Query en IndexedDB, `tadaima-rq-cache`) pintaban esa copia sin el campo. La
  pantalla tronaba al pintar, la consulta nunca llegaba a pedir datos nuevos y recargar repetía el fallo.
  - Cada build lleva un id (`__APP_BUILD__`, `landing/vite.config.ts`) que viaja como `buster` del caché
    guardado (`landing/src/lib/queryPersist.ts`, puro y con tests): al cargar una versión nueva se descarta lo
    que guardó la anterior y todo se pide fresco. No quites el `buster` ni lo dejes fijo.
  - La pantalla de error (`CrashScreen`) tira al aparecer la copia guardada y las consultas que ninguna
    pantalla está leyendo, así «Recargar» o F5 arrancan con datos frescos. No uses `queryClient.clear()` ahí:
    se avisa a las otras pestañas y le quitaría datos a una Caja sana. El carrito no vive ahí (zustand +
    localStorage).
  - Esto no cubre una pestaña que se quedó abierta durante el deploy: sigue con el código viejo contra el
    servidor nuevo hasta que recarga. Por eso el API conserva los campos viejos un tiempo (como hizo
    `max_buildable` y `stock_exhibicion` en paquetes).
  - Cuando llegue un `client_error` que solo pasa en algunas PCs y se repite al recargar, piensa primero en
    datos guardados; se reproduce en local quitando el campo de `tadaima-rq-cache` en IndexedDB.
- **El caché es de la cuenta que lo cargó** (2026-12-30): las PCs de las tiendas se comparten. Al cerrar sesión,
  con un 401 o al entrar con otra cuenta, los datos del servidor de la persona anterior se tiran (memoria e
  IndexedDB) antes de pintar la primera pantalla de la siguiente. Recargar con la misma cuenta sigue arrancando
  con lo guardado.
  - **Reglas del caché:** `landing/src/lib/sessionCache.ts` (puro, con tests). La copia guardada lleva su cuenta
    (`owner`), cada sesión tiene su propio persister (lo que quedó en espera al salir ya no se escribe) y las
    pestañas se avisan por un canal por cuenta (`tadaima-rq-{id}`).
  - **Conexión:** `AuthProvider` llama `onSessionStart` / `onSessionEnd` ANTES de publicar el usuario y `App.tsx`
    los une con `sessionCache`. No los pases a un efecto: correrían después de pintar. `packages/auth` no conoce
    React Query. Si un merge toca `App.tsx`, `persistOptions` se queda en `PERSIST_OPTIONS` (hay prueba).
  - **Una sesión por navegador** (`packages/auth/src/session.ts`, sin React): el token guardado lo comparten las
    pestañas, pero cada una manda el suyo (`session.token`). Cerrar sesión en una cierra las demás; entrar con otra
    cuenta pasa a las demás a esa cuenta. Una que abre sin red pide entrar y no saca a las que ya trabajan. Una
    pestaña solo borra el token guardado si es el de su sesión, y un 401 solo cuenta si la petición iba con el
    token actual (`packages/api/src/client.ts`).
  - **Lo que nunca se escribe en el navegador:** las raíces de `MEMORY_ONLY_ROOTS` (`lib/queryPersist.ts`, hoy
    `users`). Una consulta nueva con datos delicados de personas se agrega ahí. Además el API responde
    `Cache-Control: no-store` (`backend/bootstrap/app.php`, `ApiResponsesNotStoredTest`).
  - **Estado fuera de React Query** con datos del servidor también es de la cuenta: `StoreContext` se reinicia al
    pintar cuando cambia `user.id`. Un contexto o store nuevo debe hacer lo mismo.
  - **No se borran:** carrito de Caja, borradores de altas y sus fotos, método de pago favorito, tema y ajustes de
    la PC.

---

## 6. Cómo trabajar

**Comandos:** ver [`CLAUDE.md`](CLAUDE.md). Lo mínimo antes de subir cambios:

```bash
cd backend && php artisan test                       # suite SQLite en memoria, no toca prod
cd backend && vendor/bin/phpunit -c phpunit.pgsql.xml  # si tocaste SQL: Postgres 17 LOCAL
cd landing && npm run test                           # vitest
cd landing && npm run check:names                    # nombres sin definir (un import que falta truena en prod); el deploy también lo corre
```

⚠️ Nunca apuntes una suite de tests a Supabase ni a ninguna base real: `RefreshDatabase`
hace `migrate:fresh` y la vacía.

**Ver datos reales en local sin tocar prod (2026-10-29).** `backend/.env.prodro` (gitignored; copia
de `.env.sqlitelocal` con `DB_CONNECTION=pgsql` y las credenciales `POS_PG_*` de tu `.env`) +
`APP_ENV=prodro`: `bootstrap/app.php` registra `ReadOnlyDatabase` (cada request corre con
`default_transaction_read_only = on`, salvo el login) y no toca `last_seen_at`. Cualquier escritura
truena en vez de llegar a prod. Como el :8000 suele estar ocupado y la CSP solo deja `'self'` o
`127.0.0.1:8000`, el backend va en :8002 y el front en :5179 con `landing/vite.prodro.config.ts`
(gitignored, proxy `/api` → 8002) y `VITE_API_URL=http://localhost:5179`; ambos están en
`.claude/launch.json` (`backend-prodro`, `landing-prodro`). Login con tu cuenta de prod (el admin ve
`password_plain` en null porque la APP_KEY local no descifra la copia). Cada consulta tarda ~0.3 s
de red: lo lento ahí no es el código.

**Deploy (Cloud Run, sin Docker local).** Siempre desde la **raíz** del repo y con
`--project` explícito (en la máquina de Joel hay cuentas de otros clientes):

```bash
gcloud run deploy tadaima --source . --project tadaimapos --region us-east1 --no-traffic --tag candidate
```

Prueba la URL `candidate---…` que imprime gcloud (login, Caja, `/tadaimaus/`) y
luego promueve:

```bash
gcloud run services update-traffic tadaima --to-latest --project tadaimapos --region us-east1
```

- Sin `--no-traffic` la revisión nueva queda viva al 100% de inmediato.
- No pases `--set-env-vars` ni `--set-secrets`: sin esos flags se conservan los de la
  revisión actual.
- Si el log dice "Building using Buildpacks" en vez de "Dockerfile", estás en la
  carpeta equivocada.
- Rollback: `gcloud run services update-traffic tadaima --to-revisions <revisión-anterior>=100 --project tadaimapos --region us-east1`.
- `deploy.sh` está obsoleto (apunta al proyecto viejo): no lo uses.
- El `Dockerfile` corre `npm run check:names` antes de `vite build` (2026-12-08): si falta un import, el build
  falla y no sale revisión. No lo quites para «destrabar» un deploy: arregla el nombre.
- Si el build truena en `composer install` con «your php version (8.x) does not satisfy that requirement»: la
  imagen `composer:2` sube sola de PHP. Desde 2026-11-19 el `Dockerfile` usa `--ignore-platform-req=php` en ese
  paso (el runtime es `php:8.3`). No lo quites; si el runtime cambia de versión, revisa el lock.
- Tienda EE. UU.: `(cd tadaimaus && gcloud run deploy tadaimaus --source . --project tadaimaus --region us-central1)`.

---

## 7. Dónde leer más

| Tema | Archivo |
|------|---------|
| Comandos, arquitectura del frontend, modelo de descuentos | `CLAUDE.md` |
| API: convenciones, ADRs, endpoints | `backend/AGENTS.md` |
| Historial de deploys y decisiones | `MASTERLOG.md` |
| Bugs abiertos | `BUGS_PENDING.md` |
| Guías de uso para el equipo (in-app) | `landing/src/content/docs/` |
