# MASTERLOG — Tadaima POS

> Registro maestro del proyecto: arquitectura, evolución, decisiones clave y estado actual.

---

### Sesión 2026-12-30 — Editar una preventa sin permiso de costos ya no borra el costo (PR #165) — rev tadaima-00219-zer

**Origen:** la tienda no podía cobrar la preventa Booster Box OP-18 wave 2 aunque ya estaba en «Llegó». Al cambiar la fecha de llegada desde una cuenta que no ve costos se borró el costo del catálogo y de sus 4 folios, y Caja no entrega una pieza sin costo real. Joel pidió corregirlo y publicarlo.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00217-ned`. Sin migraciones y sin variables nuevas. Al regresar, editar un catálogo sin permiso de costos vuelve a borrar el costo.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00217-ned=100 --project tadaimapos --region us-east1`

- **Qué cambió:**
  - `backend`: `PATCH /pre-sale-catalogs/{id}` ignora `cost` y `margin_percent` vacíos o en 0 de quien no ve costos. Un monto capturado sí se guarda, como siempre. Protege también a las PCs con la versión anterior abierta y a la app móvil.
  - `landing`: al editar, el costo solo viaja si se tocó (`lib/presaleCatalogCost.ts`). A quien no lo ve, el campo le dice «Ya capturado. Vacío no lo cambia».
  - Quien sí ve costos lo puede quitar a propósito, igual que antes. Regla en `AGENTS.md` §5 «Preventas».
- **Validación:** PHPUnit 1,281 pruebas en SQLite (7 omitidas, las de siempre; sin cambios de SQL); vitest 1,345 ✓; `check:names` y build OK; `tsc` 444 errores y lint, los mismos que `main`. App en local con un gerente sin permiso de costos: «Producto llegó», cambiar la fecha y guardar; el costo se queda y los folios siguen listos. Candidata y dominio, sin iniciar sesión: rutas 200, API sin sesión 401, mismas 30 variables y límites que la revisión anterior, «Nothing to migrate», sirve `index-PLhZKLXt.js`.
- **No probado:** una sesión real en prod; el cobro desde Caja (lo cubre la prueba automática); la app móvil en un teléfono.
- **Ojo:** no recupera costos ya borrados. Al publicar, los folios PREV-00171, 00172, 00174 y 00175 siguen sin poder cobrarse hasta que alguien con permiso de costos lo capture en Preventas → Catálogos → Editar → Precios. «Booster Box OP-18» (PREV-00168, 00169 y 00170) nunca ha tenido costo: hay que capturarlo antes de marcar «Llegó».
- **En prod 2026-12-30 19:29 (Tijuana).**

### Sesión 2026-12-30 — Cuentas desactivadas sin acceso y permisos que da solo el administrador (PR #164) — rev tadaima-00217-ned

**Origen:** revisión de cuentas y permisos del POS. Joel pidió publicarla junto con el cambio de sesión del navegador (PR #163), que entró el mismo día un poco antes.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00215-xek`. Sin migraciones y sin variables nuevas. Al regresar, las cuentas, permisos y contraseñas se quedan como estén; solo se pierden estas reglas.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00215-xek=100 --project tadaimapos --region us-east1`

- **Qué cambió:**
  - **Cuentas desactivadas:** dar de baja a alguien cierra sus sesiones en todos sus equipos y ya no puede entrar: ve «Tu cuenta está desactivada. Habla con tu gerente o con un administrador.». Al reactivarla entra otra vez con su contraseña. Siempre queda al menos un administrador activo y nadie desactiva su propia cuenta. `users.active` se cambia solo con `App\Services\UserAccessService`.
  - **Permisos:** al crear una cuenta, ver costos, editar catálogo, manejar promos y la empresa los elige el administrador; si la crea un gerente, los decide el servidor. Quien no maneja promos no las da a otra cuenta. La ficha de un usuario sigue la regla de tienda del listado. Crear roles y cambiar sus permisos es del administrador. Quién administra a quién está en un solo lugar, `UserController::canManage()`.
  - **Contraseñas:** cambiar una contraseña cierra las otras sesiones de esa cuenta; quien cambia la suya sigue dentro en el equipo que usa. 5 intentos por minuto al cambiar la propia.
  - **Pantalla de Usuarios:** «Usuario Activo» sale bloqueado, con el motivo, cuando quien edita no lo puede cambiar.
  - Reglas en `AGENTS.md` §5 «Permisos» y `backend/AGENTS.md` §5.
- **Lo que hoy tiene cada cuenta no cambia:** no hay cambio de datos, y editar una cuenta, volver a guardar su mismo rol o cambiar su contraseña no da ni quita permisos. Comparado contra lo que estaba en producción con 8 tipos de cuenta y 378 acciones del API: las únicas diferencias están en Usuarios y Roles.
- **Validación:** PHPUnit 1,278 pruebas en SQLite (7 omitidas, las de siempre) y en Postgres local; vitest 1,337 ✓; `check:names` y build OK; `tsc` 444 errores, los mismos que `main`; lint sin avisos nuevos. Navegador en local con el build de producción y cuentas de prueba: baja con dos equipos abiertos, reactivación, contraseña propia y puesta por el administrador, dos pestañas, cambio de cuenta en la misma PC, abrir caja y cobrar una venta. Candidata y dominio, sin iniciar sesión: rutas 200, API sin sesión 401, mismas 30 variables y límites que la revisión anterior, «Nothing to migrate», sirve `index-D1ZIzsb3.js`. Tras activar, las tiendas siguieron con su sesión y sin errores en el registro.
- **No probado:** una sesión real en prod; la app móvil en un teléfono (se leyó su código: con la sesión cerrada regresa a la entrada).
- **Ojo:** (1) la caja abierta de alguien que se da de baja no se cierra sola: pídele el corte antes. Si ya pasó: reactívala, que haga su corte y dala de baja otra vez. (2) Un gerente sin promos que haga gerente a alguien: esa cuenta queda sin promos hasta que el administrador las encienda. (3) Una pestaña abierta antes de publicar sigue con la versión anterior hasta recargar.
- **En prod 2026-12-30 12:20 (Tijuana).**

### Sesión 2026-12-30 — El caché del navegador es de la cuenta que lo cargó (PR #163) — rev tadaima-00215-xek

**Origen:** las PCs de las tiendas se comparten entre varias personas. Se pidió que, al cerrar sesión o entrar con otra cuenta, el navegador arranque sin datos de la sesión anterior. Joel aprobó publicarlo.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00213-boy`. Sin migraciones y sin variables nuevas. Al regresar se pierde la limpieza al cambiar de cuenta; los datos guardados en cada PC se descartan solos por el cambio de versión.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00213-boy=100 --project tadaimapos --region us-east1`

- **Qué cambió:**
  - `landing`: al cerrar sesión, con un 401 o al entrar con otra cuenta se tira el caché (memoria e IndexedDB) antes de pintar la siguiente pantalla (`lib/sessionCache.ts`). Recargar con la misma cuenta sigue arrancando con lo guardado. Los datos de usuarios viven solo en memoria. `StoreContext` se reinicia al cambiar de cuenta.
  - `packages/auth`: las reglas de la sesión pasan a `session.ts`, sin React. Cerrar sesión o entrar con otra cuenta en una pestaña aplica a todas las del navegador; una que abre sin red no saca a las que ya trabajan.
  - `packages/api`: un 401 solo cierra la sesión si la petición iba con el token actual.
  - `backend`: el API responde `Cache-Control: no-store`.
  - Se conservan el carrito de Caja, los borradores y sus fotos, el método de pago favorito, el tema y los ajustes de la PC. Reglas en `AGENTS.md` §5 «Frontend», «El caché es de la cuenta que lo cargó».
- **Validación:** vitest 1,333 ✓ (46 nuevas); PHPUnit 1,193 ✓ y 7 omitidas (4 nuevas); `check:names` y build OK; `tsc` 444 errores, los mismos que `main`. Navegador en local (`sqlitelocal`) con cuentas de prueba: salir y entrar con otra, cambio directo, 401, sin red, dos pestañas, recarga, carrito de Caja y actualización desde la versión anterior. Revisión de código y de seguridad por separado: nada crítico; lo que señalaron se corrigió con su prueba. Candidata y dominio, sin iniciar sesión: rutas 200, API sin sesión 401, `Cache-Control: no-store` en las respuestas del API, mismas 30 variables y límites que la revisión anterior; la entrada, el catálogo en línea y la tienda de EE. UU. cargan sin errores y al abrir sin sesión no queda caché guardado.
- **No probado:** una sesión real en prod; una PC de tienda; navegadores que no son Chromium.
- **Ojo:** (1) una pestaña abierta antes de publicar sigue con la versión anterior hasta recargar: hay que cerrar y volver a abrir el POS en cada PC. (2) Después de cerrar sesión la primera carga viene del servidor, aunque entre la misma persona. (3) `feat/checador` choca en `App.tsx`: se queda `persistOptions={PERSIST_OPTIONS}` y su raíz `attendance` se agrega a `MEMORY_ONLY_ROOTS` (`lib/queryPersist.ts`).
- **En prod 2026-12-30 12:05 (Tijuana).**

### Sesión 2026-12-22 — Excel de reportes: negativos en rojo y renglones sin costo en azul (Ruben, PR #161) — rev tadaima-00213-boy

**Origen:** pedido de Pier del 2026-12-21, hecho por Ruben en `develop` (4cc6fef). Joel pidió bajarlo, revisar que no pisara lo que ya está en producción y publicarlo.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00211-bob`. Sin migraciones, sin backend y sin variables nuevas. Al regresar, los Excel pierden el azul y el rojo; los montos son los mismos.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00211-bob=100 --project tadaimapos --region us-east1`

- **Qué cambió (solo `landing`):** en el Excel de Reportes, el del corte y el del Reporte del Día, los montos negativos salen en rojo con signo menos y los renglones **sin costo capturado** salen en azul cielo (`87CEEB`): productos, preventas y abonos.
- **Integración:** `develop` venía de #149 (9 PRs atrás). Se integró sobre `main`; ningún archivo se tocó en ambos lados y no hubo conflictos, así que #150 a #160 siguen iguales.
- **Ajustes al integrar:** (1) el azul solo sale a quien ve costos: sin `can_view_cost` el costo llega vacío y se pintaba todo el Excel; (2) un regalo no se marca (costo 0 a propósito, igual que en pantalla; `GroupedProduct.is_gift`); (3) una preventa liquidada con costo real no se marca aunque su anticipo ya lo haya cubierto.
- **Validación:** vitest 1,287 ✓ (11 nuevas en `excelNoCost.test.ts`); `check:names` y build OK; `tsc` 444 errores, los mismos que `main`. Local (`sqlitelocal`), descargando los Excel de Reportes y del Reporte del Día y leyendo sus celdas: con costos, solo el producto sin costo sale azul (ni el regalo ni el que tiene costo); gerente sin permiso, 0 celdas azules. Candidata: rutas 200, API sin sesión 401, 30 variables iguales, «Nothing to migrate». Dominio tras promover: igual, y sirve `index-k_WZSye6.js`.
- **No probado:** descargar el Excel en prod con sesión real; el Excel del corte de caja por separado (usa las mismas tablas que Reportes).
- **En prod 2026-12-22 14:18 (Tijuana).**

### Sesión 2026-12-18 — Stock en vivo para administradores sin elegir sucursal, conexión sin parpadeo y guía «Cobro en Caja» (PR #159) — rev tadaima-00211-bob

**Origen:** los dos pendientes anotados en la sesión anterior (un admin no escuchaba el en vivo hasta elegir sucursal; la guía «Cobro en Caja» no salía en Ayuda). Joel pidió prepararlos, probarlos en candidata y promover.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00208-hoc`. Sin migraciones, sin backend y sin variables nuevas. Al regresar, un admin vuelve a necesitar elegir sucursal para tener el en vivo, la conexión vuelve a parpadear unos segundos y la guía «Cobro en Caja» se esconde otra vez.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00208-hoc=100 --project tadaimapos --region us-east1`

- **Qué cambió (solo `landing`):**
  - **Administradores:** `useStockRealtime` ya no espera a que haya tienda activa. Escucha todas las tiendas que el usuario ve, con un solo cliente y un canal por tienda (`stockChannelStoreIds`). Caja solo se parcha con los avisos de la tienda activa; los de otra tienda marcan las consultas de stock como viejas y avisan a las pantallas de existencias (`handleStockEvents`). El indicador sale de todos los canales juntos (`combineChannelStates`) y la puesta al día espera a que ninguno esté entrando (`channelsSettled`). Las cuentas de tienda siguen con un solo canal, el suyo.
  - **Token antes de suscribir:** `await client.setAuth()` en `stockRealtimeClient.ts`. Sin eso el primer `phx_join` salía sin token, Realtime lo rechazaba («Unauthorized», ~2 s por canal) y el canal solo entraba al reintentar: ~3 s de «Sin stock en vivo» con un canal (así estaba en prod) y ~7 s con tres. No quitar esa línea.
  - **Guía:** `content/docs/data/caja.json` `"tone": "warning"` → `"warn"`. Vuelve `vite dev`, pasan `route-help.test.ts` y `schema.test.ts`, y la guía «Cobro en Caja» aparece en Ayuda.
  - Reglas en `AGENTS.md` §5 «Stock en vivo», viñeta «Administradores».
- **Validación:** vitest 1,276 ✓; `tsc` 444 errores, los mismos que `main`; `vite build` OK; revisión de código con 4 hallazgos, 3 corregidos y 1 dejado igual a propósito (reconectar al elegir tienda, mismo camino que ya estaba en prod). Local (`sqlitelocal`): un admin con 2 tiendas pide `/realtime/token` al entrar a Inicio sin elegir tienda; la guía abre completa. Candidata con el usuario admin de Joel, solo lectura y sin abrir caja: sin tienda elegida el indicador dice «Stock en vivo» en Inicio y Productos; ventas reales de Centro y Macro refrescaron Productos una vez cada una (0 peticiones con la pestaña escondida, 1 ronda al volver); con el token antes de suscribir los 3 canales entran en ~0.3 s tras abrir el socket, sin «Unauthorized», y al elegir o soltar tienda el indicador pasa por «Conectando…» ~0.4 s sin llegar a «Sin stock en vivo». Dominio tras promover: `/`, `/login`, `/caja`, `/tadaimaus/` 200, token sin sesión 401, 30 variables iguales, «Nothing to migrate», sin errores ni 5xx en los logs.
- **No probado:** una cuenta de tienda (no admin) en la candidata; Caja con caja abierta recibiendo avisos de varias tiendas (no se abre caja en datos reales); una venta solo de Centro vista por separado.
- **Ojo:** (1) a un admin ahora también le cambia en vivo el stock de las otras sucursales; a las cuentas de tienda no (cada una solo recibe sus avisos; cambiarlo pide tocar la política). (2) Elegir o soltar tienda reconecta el canal (< 1 s). (3) Una pestaña abierta antes de promover sigue con la versión anterior hasta recargar.
- **En prod 2026-12-18 12:01 (Tijuana).**

### Sesión 2026-12-18 — Productos, Tomos y Existencias se ponen al día con el stock en vivo (PR #157) — rev tadaima-00208-hoc

**Origen:** queja del 2026-12-17 desde Centro («tomos que ya se vendieron y siguen apareciendo»). No era el sistema ni Realtime: esos tomos seguían con la cifra de la carga de agosto y en Centro nunca se movieron. De ahí Joel pidió «pasar el en vivo a todo»: con Realtime encendido solo Caja se actualizaba sola. Aprobó probar en candidata y promover.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00206-tat`. Sin migraciones, sin backend y sin variables nuevas. Al regresar, Productos, Tomos y Existencias vuelven a pedir «Actualizar» o salir y entrar; Caja sigue en vivo.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00206-tat=100 --project tadaimapos --region us-east1`

- **Qué cambió (solo `landing`):** `lib/stockLiveRefresh.ts` y `hooks/useStockLiveRefresh.ts`, montado en `ProductsPage` y `StockSearchPage`. Con un aviso de stock de la tienda activa (o al reconectar el canal), la pantalla abierta vuelve a pedir sus listas, contadores y desglose. El primer aviso pide en ≤ 1 s (cada PC espera un rato al azar), una ráfaga se junta en una petición cada 10 s, con la pestaña del navegador escondida no pide y al regresar pide una vez; en Productos solo se pide la pestaña que se ve. Reglas y límites en `AGENTS.md` §5 «Stock en vivo».
- **Validación:** vitest 1,235 ✓ (17 nuevas); `tsc` 444 errores, los mismos que `main`; `vite build` OK. Navegador en local (backend `sqlitelocal`, avisos simulados): Productos 16 → 15 solo en < 1 s con 2 peticiones; 5 avisos en 5 s → 2 rondas (0.3 s y 10.3 s); Tomos no se pide mientras no se ve y se pone al día al cambiar de pestaña; pestaña escondida 0 peticiones y 1 al volver; Existencias cambia lista y desglose solos. Candidata con el usuario de Joel y la tienda Macro elegida en Caja (solo lectura, sin abrir caja): venta real 19:32:39 → Existencias pidió sola a las 19:32:40; venta real de 3 piezas 19:38:05 con la pestaña escondida → 0 peticiones, y al volver (19:38:24) Productos pidió una vez y «Valor invertido» bajó $220, el costo de lo vendido. Tras promover: el dominio sirve `index-CXqAhr0x.js`, `/` y `/login` 200, `/tadaimaus/` carga, API sin token 401, sin errores ni 5xx.
- **No probado:** Tomos con una venta real (solo en local); varias PCs de la misma tienda recibiendo el aviso a la vez; Caja no se usó en la candidata (su lógica no cambió).
- **Ojo:** (1) un admin con varias tiendas no escucha el en vivo hasta elegir sucursal en Inicio o Caja (`activeStore` vive en memoria y se pierde al recargar); las cuentas de tienda sí lo tienen siempre. La política ya deja a `pos_admin` oír cualquier tienda, así que se puede arreglar solo en el front. (2) Cada tienda solo recibe sus avisos: el stock de la otra sucursal no cambia en vivo. (3) Una pestaña abierta antes de promover sigue con la versión anterior hasta recargar.
- **Pendiente aparte (sin tocar):** `landing/src/content/docs/data/caja.json:153` trae `"tone": "warning"` (válidos: `info`, `warn`, `gold`) desde el 2026-12-14. Deja en blanco `vite dev`, hace fallar `route-help.test.ts` y `schema.test.ts`, y en prod `hydrateTopics` descarta la guía «Cobro en Caja». Se arregla cambiando esa palabra por `warn`.
- **En prod 2026-12-18 (Tijuana).**

### Sesión 2026-12-15 — Se enciende Supabase Realtime: stock y tipo de cambio en vivo — rev tadaima-00206-tat

**Origen:** Joel creía que «Supabase en vivo» ya estaba encendido; no lo estaba (faltaban las variables y el secreto). Subió el JWT secret y aprobó probar en candidata y promover.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00204-for` (mismo código, sin las variables de Realtime). Sin migraciones. Al regresar, las cajas vuelven a «Actualizar» y toman el TC al abrir caja, el editor o la calculadora.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00204-for=100 --project tadaimapos --region us-east1`
> Solo si el problema fuera en la base al guardar stock (no visto desde el 2026-12-03): `DROP TRIGGER tadaima_inventory_broadcast_stock ON inventory;` (con respaldo y OK de Joel).

- **Qué cambió:** solo configuración de Cloud Run, sin código nuevo: `SUPABASE_REALTIME_URL`, `SUPABASE_REALTIME_KEY` (llave publicable) y `SUPABASE_REALTIME_JWT_SECRET` desde Secret Manager (`supabase-realtime-jwt-secret`, versión 2; la 1 tenía el texto de ejemplo y quedó desactivada). `secretAccessor` para la cuenta de servicio de Cloud Run. El trigger de stock y la política del canal ya estaban en la base desde el 2026-12-03.
- **Validación:** el secreto verifica la firma del anon key público de Supabase (es el JWT secret correcto). Candidata con el usuario de Joel en la tienda «Tadaima Test #2»: `/realtime/token` con `enabled: true`, «Stock en vivo» en verde en dos pestañas; TC $18.00 → $18.01 por API desde una pestaña y la otra lo tomó sola en < 3 s, y de regreso a $18.00 (2 logs en Actividad, TC quedó igual). Sin errores de consola ni en los logs; tokens en 0.2–0.4 s. Dominio tras promover: `/`, `/login`, `/caja`, `/tadaimaus/` 200, token sin sesión 401.
- **No probado:** el toast dentro de Caja con caja abierta y un movimiento de stock real entre dos cajas (no se crearon ventas ni se abrió caja).
- **Ojo:** una pestaña que ya estaba abierta antes de promover no se conecta hasta recargar o cambiar de tienda (pidió el token cuando estaba apagado).
- **En prod 2026-12-15 (Tijuana).**

### Sesión 2026-12-15 — `/settings`: solo el admin escribe configuración, salvo tipo de cambio y catálogo (PR #154) — rev tadaima-00204-for

**Origen:** hueco visto de paso en la sesión del tipo de cambio: cualquier usuario autenticado podía escribir por API cualquier llave de `/settings` que no fuera `catalog_*` (p. ej. `price_permissions` para darse permisos de precio, o `maintenance_mode`). Joel aprobó cerrarlo y desplegarlo.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00202-but`. Sin migraciones. Al regresar, cajero y gerente vuelven a poder escribir cualquier llave no `catalog_*` desde el API.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00202-but=100 --project tadaimapos --region us-east1`

- **Regla nueva** (`SystemSettingController::writeGateError`): `exchange_rate` cualquier rol (`OPEN_KEYS`, autorizado por Pier); `catalog_*` admin o `can_edit_catalog` (igual que antes); cualquier otra llave solo admin (403). En lote, una llave sin permiso rechaza todo el lote y no guarda nada. Una llave nueva que deba escribir un no-admin se agrega a `OPEN_KEYS` con su test.
- **Sin cambio en pantallas:** Configuración y Administración → Permisos ya eran solo admin en la web; Caja solo escribe `exchange_rate`.
- **Validación:** phpunit 1,189 ✓ (nuevo `SettingsWriteGateTest`; `CatalogConfigTest` ahora espera 403 para el cajero). Candidata y dominio: `/`, `/login`, `/caja`, `/tadaimaus/` 200, `PUT /settings/{key}` sin token 401, sin errores ni 5xx tras promover. El 403 de un cajero real no se probó en prod (no se usan cuentas reales para QA); lo cubren los tests.
- **Pendiente aparte:** Supabase Realtime sigue APAGADO; falta que Joel suba el JWT secret (`supabase-realtime-jwt-secret`, sin salto de línea).
- **En prod 2026-12-15 (Tijuana).**

### Sesión 2026-12-14 — Cualquier rol actualiza el tipo de cambio global desde Caja, con aviso (PR #152) — rev tadaima-00202-but

**Origen:** Joel: Pier autorizó que cualquiera actualice el tipo de cambio, con warning, y que se actualice solo en todas las cajas (Supabase en vivo).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00200-zon`. Sin migraciones. Al regresar, el botón de ajustes de Caja vuelve a cambiar solo el TC de esa pantalla y el servidor deja de validar rango y de registrar el cambio.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00200-zon=100 --project tadaimapos --region us-east1`

- **Decisión:** AUTORIZADO POR PIER (2026-12-14). El TC (`system_settings.exchange_rate`) es uno para todas las tiendas; cualquier rol lo cambia desde Caja (Efectivo → botón de ajustes). Antes ese botón solo cambiaba el TC de esa pantalla y el global lo ponía el admin en Configuración.
- **Aviso:** `ExchangeRateEditor` dice que aplica a todas las tiendas y cajas, que queda con su nombre y que las ventas cobradas no cambian; un salto de más de 5% pide confirmar dos veces (`landing/src/lib/exchangeRate.ts`, con tests).
- **Servidor:** `App\Support\ExchangeRateSetting`: rango $5–$50, 2 decimales, log `settings.exchange_rate_changed` en Actividad (grupo Config, antes → después). Aplica en `PUT /settings/exchange_rate` y en el lote de Configuración.
- **En vivo:** al guardar, `realtime.send` de `{rate}` al canal `stock:store:{id}` de cada tienda (evento `exchange_rate`), en un viaje y sin trigger nuevo; si falla se traga. Caja lo escribe en caché (`useStockRealtime` → `lib/exchangeRateCache.ts`) y avisa con toast. **Realtime sigue APAGADO** (faltan `SUPABASE_REALTIME_*` y el JWT secret): mientras tanto las cajas toman el TC al abrir caja, el editor del TC o la calculadora de dólares, o al recargar.
- **Validación:** phpunit 1,177 ✓; Postgres 17 local ✓ (aviso a cada tienda de la empresa y no a otra; si el aviso falla el TC se guarda igual); vitest 1,218 ✓; `check:names` ✓; sin errores nuevos de tsc. Navegador local como cajero: aviso, confirmación con 17.50 → 27.50, guardado 17.50 → 18.20 con log, y la calculadora de dólares tomó un TC cambiado desde otra caja. Candidata y dominio: `/`, `/login`, `/caja`, `/tadaimaus/` 200, API 401 sin token, bundle `index-BJ4qCuoq.js` con el editor nuevo, sin errores ni 5xx tras promover.
- **Pendientes:** prueba en tienda; aviso en vivo entre dos cajas cuando se encienda Realtime. Visto de paso (preexistente, en otra sesión): `/settings` deja a cualquier rol escribir cualquier llave no `catalog_*` (p. ej. `price_permissions`, `maintenance_mode`).
- **En prod 2026-12-15 (Tijuana).**

### Sesión 2026-12-11 — Paquetes tronaba con datos guardados de la versión anterior; el caché del navegador ahora es por versión (PR #150) — rev tadaima-00200-zon

**Origen:** Tadaima Tijuana mandó la pantalla «Algo falló en esta pantalla» al entrar a Paquetes («Cannot read properties of undefined (reading 'toLocaleString')»). Joel pensó en un asset faltante, pidió revisar logs, repararlo y un QA de más casos; aprobó el plan y el deploy.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00198-juf`. Sin migraciones ni cambios de backend. Al regresar, las PCs con la lista de paquetes guardada desde antes del 9-dic volverían a tronar en Paquetes.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00198-juf=100 --project tadaimapos --region us-east1`

- **Causa:** no era un asset ni un import (los 11 JS/CSS de prod en 200, `check:names` ✓). PR #149 agregó `availability[].sellable`; el servidor lo manda siempre, pero la lista de paquetes guardada en el navegador (caché de React Query en IndexedDB, 24 h, sin `buster`) desde antes del deploy no lo trae. La pantalla tronaba al pintar esa copia (`SellablePill`), antes de que la consulta se suscribiera y pidiera datos nuevos, así que recargar repetía el fallo.
- **Alcance:** `client_error` en `system_logs`: 4 veces el 11-dic, todas en `/paquetes`, en 2 PCs (Caja Principal Centro ×3 en 5 minutos, Mario ×1). Ninguna otra pantalla ha tronado desde el 8-dic. Caja y cobros no se afectaron.
- **Arreglo:** cada build lleva un id (`__APP_BUILD__`, `landing/vite.config.ts`) que viaja como `buster` del caché guardado: una versión nueva descarta lo que guardó la anterior. `CrashScreen` tira al aparecer la copia guardada y las consultas sin lector, y «Recargar» espera esa limpieza (tope 1.5 s); no usa `queryClient.clear()` para no quitarle datos a otra pestaña por BroadcastChannel. Lógica en `landing/src/lib/queryPersist.ts`; regla nueva en `AGENTS.md` §5 Frontend.
- **Validación:** vitest 1,238 ✓ (7 nuevas, el `buster` contra la librería real); `check:names` ✓; type-check 444 = 444; `vite build` ✓; revisión de código sin hallazgos críticos ni altos. Navegador local: con el código de prod y el caché sin `sellable`, mismo error y se repite al recargar; con el arreglo, caché de otra versión → Paquetes abre, y caché envenenado de la misma versión → truena una vez, «Recargar» lo saca y el carrito sigue. Prueba de actualización: caché llenado con la versión anterior (`3b06a5c`, 19 pantallas, 50 consultas) leído por el código de prod → solo truena Paquetes; con el arreglo, ninguna. Candidata y dominio: `/`, `/login`, `/caja`, `/paquetes` y `/tadaimaus/` 200, API 401 sin token, id de build en el bundle (`index-C9lPPixX.js`), «Nothing to migrate», sin errores ni 5xx tras promover.
- **Consecuencia aceptada:** después de cada deploy, la primera carga de cada PC vuelve a bajar los datos (ya no arranca con la copia guardada).
- **Pendientes:** que Centro y Mario recarguen y confirmen que Paquetes abre. Sin test de componente para `CrashScreen` (probado en navegador). La prueba de actualización en local usó pocos datos (7 productos, 1 paquete).
- **En prod 2026-12-11 (Tijuana).**

### Sesión 2026-12-09 — Paquetes virtuales: vender un paquete descuenta sus piezas (PR #149) — rev tadaima-00198-juf

**Origen:** Joel (2026-12-09): «quien manda es el artículo, no el paquete». En la tienda arman los combos al vuelo sin mover piezas; la misma pieza se vende suelta o en paquete.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00196-cub`. **Dos migraciones:** `2026_12_09_000001_create_sale_item_bundle_components_table` (tabla nueva) y `2026_12_09_000002_disassemble_bundles_for_virtual_stock` (desarma los paquetes armados: piezas al mismo almacén, paquete en 0, log `bundle.virtualized`). **Ojo al regresar:** el código viejo vería los paquetes en 0 (no se venderían hasta armarlos) y cancelar una venta NUEVA de paquete no regresaría sus piezas (regresaría al paquete).
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00196-cub=100 --project tadaimapos --region us-east1`

- **Decisiones de Joel:** falta una pieza → se detiene el cobro (el stock nunca queda negativo) diciendo qué pieza y si hay en bodega; los paquetes armados no se recrean (la migración los desarma); un paquete no se aparta.
- **Cobro:** `CheckoutService` expande cada paquete a sus piezas de Exhibición y suma pieza suelta + en paquete; 422 «Falta «pieza»: hay X en Exhibición, Y en bodega». Movimiento `venta` por pieza con nota «Paquete PAQ-…». La línea del paquete conserva precio y costo (Σ piezas).
- **Regresar stock:** snapshot `sale_item_bundle_components` (pieza, almacén, cantidad) para cancelar, devolver y borrar corte; ventas viejas sin snapshot regresan las piezas de la composición actual a Exhibición.
- **Paquetes:** `assemble`/`disassemble` → 422; composición editable y borrar sin desarmar. `/products?light=1` trae `stock_total` derivado + `bundle_components`; `in_stock` derivado.
- **Web:** Paquetes sin Armar/Desarmar («Se pueden vender N», qué pieza falta); Caja avisa con `lib/bundleCartStock.ts`; Realtime recalcula paquetes desde sus piezas. Docs, tour y `AGENTS.md`.
- **Validación:** phpunit SQLite 1,172 ✓ (5 omitidos); Postgres 17 local 1,177 ✓; vitest 1,231 ✓; `check:names` ✓; navegador local (vender, cobro detenido por pieza, cancelar regresa piezas). Candidata y dominio: `/` y `/tadaimaus/` 200, API 401 sin token, «Se pueden vender» en el bundle (`index-CKSVNvtM.js`), las dos migraciones DONE, sin errores en logs tras promover.
- **App móvil:** PR joeldorado/tadaima-app-pos#5 → `desarrollo` (sin merge, lo publica Ruben): sin Armar/Desarmar, avisos de pieza, 422 traducido y fix del overlay «Generando venta…» que congelaba la pantalla en cualquier cobro rechazado rápido. Mientras no se publique, el botón Armar de la app recibe 422.
- **Pendientes:** prueba en tienda (vender un paquete y ver bajar sus piezas); confirmar en prod los 16 paquetes en 0 y sus piezas sumadas (la consulta de solo lectura no se corrió en esta sesión). Catálogo público/US no ve paquetes virtuales.
- **En prod 2026-12-09 (Tijuana).**

### Sesión 2026-12-08 — El POS ya no se traduce y un fallo de pantalla tiene salida en español (PR #147) — rev tadaima-00196-cub

**Origen:** Tadaima Centro mandó foto y dos videos de una pantalla negra con «Failed to execute 'insertBefore' on 'Node'»: a las 6:20 p.m. después de cobrar con tarjeta, a las 6:58 al bajar el Excel del reporte del día y a las 7:00 al cerrar la caja. Joel pidió revisar logs e imports y aprobó el plan y la promoción.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00194-fac`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00194-fac=100 --project tadaimapos --region us-east1`

- **Causa:** no era un import (`check:names` pasaba en `main`). `landing/index.html` decía `lang="en"` con la app en español; Edge tradujo la página en esa PC y el traductor cambia los nodos de texto, así que React truena al actualizar la pantalla. Prueba: la pantalla de error de React Router salía en español y en el bundle está en inglés; el ícono de traducir se ve en la barra. Reproducido en local simulando el traductor: mismo error y mismo stack.
- **No se perdió nada:** venta #8451 ($388, Tarjeta Débito) registrada una vez con ticket impreso; el Excel se descargó; `POST /cash/close` 200 a las 7:00:04. Servidor sin errores en toda la tarde.
- **Arreglo:** `index.html` con `lang="es-MX" translate="no" class="notranslate"` y meta `google notranslate`. Todas las rutas cuelgan de una ruta con `errorElement`: `components/CrashScreen.tsx` (español, «Recargar», aviso de revisar Ventas antes de cobrar otra vez; una dirección que no existe muestra «Esta página no existe»); el `ErrorBoundary` de `App.tsx` usa la misma pantalla. El fallo queda en `system_logs` como `client_error` (Actividad → Sistema), solo con sesión y una vez por minuto por error; lógica en `lib/crashReport.ts`. No se agregó el parche que «traga» el error de `insertBefore` (dejaría totales viejos en pantalla).
- **Deploy más seguro:** el `Dockerfile` corre `npm run check:names` antes de `vite build`; un import que falta detiene el deploy. Corrió bien en Cloud Build en este deploy.
- **Validación:** vitest 1,225 ✓ (17 nuevas); `check:names` ✓; type-check 444 = 444; `vite build` ✓; phpunit SQLite 1,173 ✓ (5 omitidos). Navegador local con traductor simulado: antes, pantalla de desarrollador; después, pantalla nueva, «Recargar» regresa a Caja con el carrito y un solo `client_error` guardado. Candidata y dominio: `/`, `/login`, `/caja` y `/tadaimaus/` 200, API 401 sin token, `lang="es-MX" translate="no"` en el HTML, pantalla nueva en el bundle (`index-Bux0Q28z.js`), «Nothing to migrate», sin errores en logs.
- **Pendientes:** que Centro recargue la PC y confirme que ya no aparece el ícono de traducir ni la pantalla negra (no se probó con el traductor real de Edge, solo simulado). `tadaimaus/index.html` sigue con `lang="en"` a propósito.
- **En prod 2026-12-08 (Tijuana).**

---

### Sesión 2026-12-07 (c) — Una preventa cancelada o con entrega revertida ya no resta dos veces en el corte (PR #144) — rev tadaima-00194-fac

**Origen:** al revisar los dólares en preventas salió que cancelar un folio o revertir una entrega restaba el dinero dos veces en el corte. Caso real: PREV-00084 (Macroplaza), corte #114 del 2026-11-13, con $4,200 de sobrante falso. Joel aprobó el arreglo, la corrección de ese corte y el deploy.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00192-koj`. **Dos migraciones:** `2026_12_08_000002_add_reverted_at_to_pre_sale_order_payments` (`reverted_at` y `sale_cancellation_id`, nullable) y `2026_12_08_000003_restore_reverted_presale_payments` (regresa como devuelto el pago 159 de PREV-00084 desde su `payment_snapshot`). **Ojo al regresar:** el código viejo no conoce `reverted_at` y contaría esos pagos como vivos (PREV-00084 saldría pagado $5,000). Antes de mover el tráfico corre `DELETE FROM pre_sale_order_payments WHERE reverted_at IS NOT NULL;` (borra el 159 y los que se devuelvan mientras tanto, que es lo que el código viejo habría hecho; el corte #114 vuelve a su sobrante falso).
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00192-koj=100 --project tadaimapos --region us-east1`

- **Causa:** `SaleCancellationService::cancelPreSaleOrder` (`full` y `liquidation_rollback`) borraba el pago y además creaba la salida de caja. El corte suma el efectivo de los pagos de preventa y resta las salidas: el pago dejaba de sumarse y la salida se restaba, así que el dinero salía dos veces. Si se devolvía en otra caja, el corte donde se cobró cambiaba ya cerrado. En prod había un caso: el anticipo de $4,200 en efectivo de PREV-00084, cobrado y devuelto en la misma caja (#114): esperado $8,877 contra $13,077 contados.
- **Arreglo:** el pago ya no se borra: queda marcado con `pre_sale_order_payments.reverted_at` + `sale_cancellation_id` (SoftDeletes del modelo con `DELETED_AT = 'reverted_at'`: el saldo del folio, el Resource, los reportes por API, «Revertir entrega» y la app móvil lo ignoran solos). El corte (`ReportsController::cash`) lo sigue contando donde entró, en pesos y en dólares; «Preventas cobradas», tarjeta y transferencia no lo cuentan. El desglose del corte lo trae con `reverted: true` y Caja y Cortes lo marcan «DEVUELTO». `/reports/sales` y `/reports/pre-sales` filtran `reverted_at IS NULL`. «Borrar corte» no borra un folio con un pago devuelto que cuenta en otro corte. Regla en `AGENTS.md` §5 «Preventa devuelta = pago marcado, no borrado».
- **Diferencia a propósito:** una VENTA cancelada saca sus dólares del corte; un pago de preventa devuelto los deja, para que un corte ya cerrado no cambie.
- **Validación:** phpunit SQLite 1,173 ✓ (5 omitidos); Postgres 17 local 1,178 ✓ (8 pruebas nuevas en `PresaleCancelCashCutTest`, rojas antes del arreglo); vitest 1,208 ✓; `check:names` ✓; `vite build` ✓; migraciones up/down/up en Postgres local. Candidata y dominio: `/`, `/login` y `/tadaimaus/` 200, API 401 sin token, «DEVUELTO» en el bundle (`index-C9uy-INU.js`), las dos migraciones DONE y sin errores en logs. Prod (solo lectura): solo se restauró el pago 159 ($4,200, devuelto el 2026-11-14 01:34 UTC, cancelación 24); corte #114 = esperado $13,077, contado $13,077, diferencia $0; PREV-00084 sigue «ready» con $800 pagados; en el minuto entre la migración y la promoción no hubo pagos ni cancelaciones de preventa.
- **Pendientes:** prueba en tienda con sesión real: abrir el corte #114 de Macroplaza (diferencia $0, el anticipo sale «DEVUELTO»), y cancelar o revertir una preventa pagada en efectivo y cerrar el corte sin sobrante. App móvil sin cambios.
- **En prod 2026-12-07 (Tijuana).**

---

### Sesión 2026-12-07 (b) — Traslados «en tránsito» + avisos de doble conteo + dólares en preventas (PR #140, #141, #142; release #143) — rev tadaima-00192-koj

**Origen:** tres cambios que salieron juntos en un solo deploy. Traslados: la tienda pidió que el origen deje de vender lo que ya va en camino y Joel pidió avisar antes de contar dos veces un traslado (caso TRASLADO-48). Dólares: Joel pidió que el pago con dólares + pesos funcione igual en productos, tomos y preventas; Ruben lo valida en prod.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00189-wol`. **Dos migraciones aditivas:** `2026_12_07_000001_add_in_transit_to_transfers` (`transfers.stock_out_at` y tabla `transfer_item_sources`) y `2026_12_08_000001_add_usd_cash_to_pre_sale_order_payments` (`cash_received_usd`, `exchange_rate`, `cash_received`, `change_amount`, nullable). El código viejo no las lee. **Ojo al regresar:** los traslados creados en tránsito mientras tanto ya sacaron el stock del origen y la revisión vieja, al recibirlos, volvería a sacarlo del origen (no conoce `stock_out_at`). Antes de un rollback, revisa `select id from transfers where stock_out_at is not null and status = 'pending'`. Los dólares de preventa guardados mientras tanto se quedan en la base; la revisión vieja no los cuenta en el corte.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00189-wol=100 --project tadaimapos --region us-east1`

- **#140, avisos contra el doble conteo (sin migración):** letrero «Viene un traslado en camino» en «Stock», «Editar producto» y «Editar tomo», y pregunta antes de guardar si el guardado sube el stock de esa tienda. «Recibir» lista los productos a los que ya les sumaron stock a mano desde que se pidió el traslado. Son avisos, no candados. `GET /products/{id}/incoming-transfers`, `GET /transfers/{id}/receive-preview`, `TransferAlertService`, `landing/src/lib/transferAlerts.ts`.
- **#141, traslado «en tránsito»:** si lo crea el admin o el gerente de la tienda ORIGEN, las piezas salen del origen al crear (piso primero, luego bodega). Sin stock suficiente da 422 y no se crea nada. «Recibir» solo mete al destino. «Cancelar» regresa cada pieza a su almacén (también lo puede cancelar el gerente de la tienda origen). Una solicitud hecha desde otra tienda y los pendientes de antes (`stock_out_at` NULL) siguen como siempre. `TransferService`, `landing/src/lib/transferTransit.ts`. La app móvil usa los mismos endpoints: también saca el stock al crear, pero aún dice «Pendiente».
- **#142, dólares + pesos en preventas:** «los dólares son del ticket»: se guardan en UN registro, la venta si la mesa trae producto; si no, el pago en efectivo de la liquidación del folio; si no, el del anticipo de la preventa nueva. Solo con Efectivo; Mixto sigue sin dólares. Columnas nuevas en `pre_sale_order_payments` (`App\Support\PresaleCash`); `POST /pre-sale-orders`, `PATCH /pre-sale-orders/{id}/status` y `POST /sales/mixed` las aceptan. El corte (`expected_usd`, `usd_mxn_equiv`, `expected_cash_mxn`, `total_usd_received`) cuenta los dólares de preventa; el detalle del corte, Cortes, el Historial de Caja (bloque «Cómo se pagó», filtro «Dólares», reimpresión), Reportes y el Resumen del Excel (fila informativa «Dólares recibidos», sin tocar fórmulas) los muestran. Antes, una mesa solo de preventa pagada con dólares descuadraba el corte en las dos monedas. App móvil sin cambios.
- **Validación:** phpunit SQLite 1,165 ✓ (5 omitidos); Postgres 17 local 1,170 ✓; vitest 1,208 ✓; `check:names` ✓; `vite build` ✓. Navegador local: anticipo de $200 con US$10 a 15.50 + $50 → guarda dólares, TC, recibido 205 y cambio 5; «Debe haber» Pesos $545 / US$10 (antes $700 / US$0) y el corte cierra en 0 en las dos monedas; traslado nuevo «En tránsito» con el origen 11 → 8 y cancelar lo regresa a 11. Candidata y dominio: `/`, `/login`, `/transfers` y `/tadaimaus/` 200, API 401 sin token, textos nuevos en el bundle (`index-VUDFHpB8.js`), las dos migraciones DONE en los logs, sin errores. Prod (solo lectura): columnas, tabla y renglones de `migrations` presentes.
- **Pendientes:** prueba en tienda con sesión real (Ruben revisa los dólares en Caja, corte, Reportes y Excel). App móvil: no conoce «En tránsito» ni los dólares de preventa, y al editar producto manda el stock de todos los almacenes sin `expected`. Aparte, en revisión: cancelar o revertir una preventa parece restar el dinero dos veces en el corte (un caso en prod, $4,200 del 2026-11-14). Resuelto en la sesión 2026-12-07 (c), rev tadaima-00194-fac.
- **En prod 2026-12-07 (Tijuana).**

---

### Sesión 2026-12-07 — El guardado de stock a mano ya no pisa lo que el usuario no tocó (PR #138) — rev tadaima-00189-wol

**Origen:** Mario (gerente de Macro, «pasa en ambas sucursales»): traslados que «se revierten» a los días, stock que aparece o queda en 0, una pieza de más al agregar stock mientras se vende y cambios que «no surten efecto» con mala conexión.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00187-xoh`. Sin migraciones. Al regresar, el servidor ignora el `expected` que mande un navegador con el bundle nuevo (el guardado funciona como antes).
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00187-xoh=100 --project tadaimapos --region us-east1`

- **Diagnóstico (prod, solo lectura):** el sistema no revierte stock solo. Las 7,161 filas de `inventory` cuadran con `inventory_movements` (0 descuadres, 0 negativos), no hay tarea programada, un traslado recibido no se puede revertir y en 21 días de logs no hay guardados de stock fallidos (solo 4 × 429 del 24-nov, ya arreglado). Lo que ven es en buena parte uso: el traslado mueve stock hasta «Recibir» (de 1 a 40 h después de crearlo); sumar a mano lo que llegó y luego recibir el traslado lo cuenta doble (TRASLADO-48); los «regresos» en Centro son ajustes a mano de la cuenta compartida «Caja Principal Centro». Realtime no escribe stock: el trigger solo avisa.
- **Fallas nuestras que sí había:** «Editar producto» y «Editar tomo» mandaban el stock de TODOS los almacenes en cada guardado, con el número de cuando se abrió el modal (259 guardados así en 45 días: Mario 143, Centro 77, Pier 39); el modal arrancaba en 0 y dejaba guardar antes de cargar las existencias; decía «actualizado» sin esperar el stock; el ajuste absoluto no tenía candado (7 altas de stock a menos de 3 min de una venta del mismo producto en 45 días).
- **Backend:** `StockAdjustmentService::setAbsolute` lee la fila con `FOR UPDATE` y acepta `expected` opcional; si llega y el stock real ya es otro responde 422 con `errors.code = STOCK_CHANGED` y `errors.current` (`StockChangedException`). Si el stock ya es el deseado, 200 sin movimiento. `PUT /inventory/{p}/{w}` y `PUT /manga-inventory/{p}/{w}` lo aceptan; sin `expected` todo sigue igual (app móvil).
- **Front:** `landing/src/lib/stockEdits.ts` (puro, con tests) saca solo los almacenes cambiados, cada uno con su `expected`. «Editar producto» bloquea el inventario hasta que carga (aviso y «Reintentar» si falla), espera el stock antes de cerrar y, si un almacén falla, deja el modal abierto con el número real y un aviso por almacén. «Editar tomo», «Stock» (QuickStock) y Administración → Inventario mandan `expected` y recargan al recibir el rechazo. Regla en `AGENTS.md` §5 «Guardar stock a mano».
- **Validación:** phpunit 1,122 ✓ (5 omitidos); Postgres 17 local 1,127 ✓; vitest 1,142 ✓; `check:names` ✓; type-check 444 = 444 (sin nuevos); `vite build` ✓. Navegador local: cambiar solo el precio no manda stock; guardar con un número viejo da 422, avisa «ahora hay 6 (tú veías 7)» y recarga; el guardado bueno manda un solo almacén. Candidata y dominio: `/`, `/login` y `/tadaimaus/` 200, API 401 sin token, `STOCK_CHANGED` en el bundle (`index-Bg6N6Ien.js`), «Nothing to migrate», sin errores en logs.
- **Pendientes:** prueba en tienda con sesión real (en prod no se probó con sesión). No hay test de la carrera real venta contra ajuste, solo de la regla de `expected`. Las dos últimas correcciones de `ProductsPage.tsx` (recargar el inventario solo si el stock ya viajó; respaldo de «Regresar a como estaba» en guardados parciales) no se probaron en navegador. Decisión de negocio con Pier: traslado «en tránsito» al crearlo y botón «Entrada de mercancía» que sume.
- **Realtime sigue APAGADO:** el secreto `supabase-realtime-jwt-secret` no existe en Secret Manager; lo sube Joel.
- **En prod 2026-12-07 (Tijuana).**

---

### Sesión 2026-12-06 — El detalle del corte tronaba si traía un regalo (PR #136) — rev tadaima-00187-xoh

**Origen:** Tadaima Centro: al abrir el detalle de un corte desde Caja salía la pantalla negra «Unexpected Application Error! GIFT_COLOR is not defined».

> **PUNTO DE ROLLBACK:** revisión `tadaima-00185-luj`. Sin migraciones ni cambios de backend: solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00185-luj=100 --project tadaimapos --region us-east1`

**Causa:** `landing/src/components/cash/CashCloseSummaryModal.tsx` pinta la etiqueta «REGALO» con `GIFT_COLOR` y nunca lo importó. Venía desde el botón Regalo (`0441a3b`, 2026-10-31, rev 00110-yaf). Solo tronaba cuando el corte traía un ticket con una línea de regalo; sin regalos esa línea no se evalúa, por eso tardó cinco semanas en salir. Los datos del corte (esperado, pagos, diferencia) nunca estuvieron mal: solo fallaba la pantalla. La página Ventas → Cortes no usa ese modal y no tronaba.

**Qué entró:**
- Import de `GIFT_COLOR` (`@/lib/giftLine`) en el modal del corte.
- `npm run check:names` en `landing` (`scripts/check-names.mjs`): corre el type-check y falla solo con nombres sin definir (TS2304 / TS2552 / TS18004). El build de prod no corre `tsc` y el type-check completo arrastra ~450 errores viejos, así que un import que falta llegaba a prod sin aviso. Era el único caso en todo `landing`. Agregado a `AGENTS.md` §6 como paso antes de subir.

**Pruebas:** `check:names` rojo antes y verde después; vitest 1,131 en verde; en local (SQLite) Caja → Cortes → corte con 2 regalos abre y muestra «REGALO». En la candidate: login 200, API 401 sin sesión, `/tadaimaus/` 200 y el bundle nuevo (`index-CfOs_E-y.js`) ya no trae `GIFT_COLOR` como nombre suelto (el anterior, `index-CfvECRhf.js`, sí). **Falta:** que Centro abra el corte real en prod (no se probó con sesión en prod).

---

### Sesión 2026-12-04 — Precargado rápido de productos y tomos (PR #134) — rev tadaima-00185-luj

**Origen:** Pier: dar de alta productos y tomos con lo mínimo (nombre y precio o costo), sin stock, y que la tienda complete el resto cuando llegue la mercancía. Decía que no lo dejaba guardar en 0.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00183-coj`. **Migración aditiva** (`2026_12_04_000001_add_preloaded_to_products`: `products.preloaded_at` y `preloaded_by`, nullable): al regresar las columnas se quedan y no estorban (el código viejo no las lee). Los productos precargados mientras tanto siguen existiendo, solo sin su etiqueta.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00183-coj=100 --project tadaimapos --region us-east1`

- **Causa:** el servidor nunca bloqueó guardar sin stock; los candados estaban en los formularios de la web (el producto pedía una ubicación capturada y cada tomo más de 0 piezas, candado del 2026-06-11).
- **Decisiones de Joel:** solo el admin precarga; etiqueta «Precargado · por Pier» y chip «Precargados» para que la tienda los vea; un producto puede existir sin precio pero no se vende hasta tenerlo; el cajero también completa, solo stock.
- **Backend:** marca `products.preloaded_at` / `preloaded_by`, escrita solo desde `App\Support\PreloadedProduct` (`POST /products` y `POST /mangas` aceptan `preloaded: true`, que de otro rol se ignora). Se quita sola con stock > 0 y Precio Normal > 0 (log `product.preload_completed`). Filtro `?preloaded=1`, contador `precargados` en `/products/stats`, `preloaded` en Existencias por Tienda. `CheckoutService` rechaza la línea en $0 de un producto sin precios, salvo regalo. `tadaima:purge-no-stock` y `tadaima:depurar-tomos` saltan los precargados.
- **Front:** el alta de producto del admin pide nombre y precio o costo, sin ubicación; el lote de tomos acepta tomos en 0 con confirmación; gerente y cajero dan de alta como siempre (`landing/src/lib/preload.ts`). Etiqueta en Productos, Tomos, detalle y Existencias por Tienda; «Sin precio» en la lista; Caja no agrega un producto sin precio; el cajero tiene «Stock» en los renglones precargados y «Cambiar existencia» en el letrero de código repetido. Detalle en `AGENTS.md` §5 «Precargados».
- **Validación:** phpunit 1116 ✓; Postgres 17 local 1121 ✓; vitest 1131 ✓; type-check sin errores nuevos. Navegador local como admin y cajero: alta con solo nombre y costo, lote de tomos en 0, chip, Caja sin precio, completar stock y que la marca se quite. Candidato y dominio: `/` y `/tadaimaus/` 200, API 401 sin token, login con datos falsos 401, textos nuevos en el bundle, migración aplicada (lote 24), sin errores en logs.
- **Conteo previo en prod (solo lectura):** 1 solo producto activo con stock y sin ningún precio (id 15408 «borrar», Centro, nunca vendido) y 0 líneas en $0 que no sean regalo en 90 días: el candado de precio no cambia nada de lo que la tienda vende hoy.
- **Pendientes:** prueba en tienda con Pier y con sesión real en prod (el flujo del gerente solo está cubierto por tests). Editar un producto sigue creando filas en 0 en todos los almacenes de quien edita. El cajero puede abrir el alta de tomos desde el selector de tipo. La app móvil no muestra la etiqueta. El letrero de código repetido no sale con un SKU temporal `PEND-…`: conviene precargar con el código de barras real.
- **En prod 2026-12-04 (Tijuana).**

### Sesión 2026-12-03 (b) — Stock en vivo con Supabase Realtime, desplegado APAGADO (PR #132) — rev tadaima-00183-coj

**Origen:** Joel: que el stock de Caja se actualice solo en todas las PCs, sin recargas («usemos el live de Supabase»). Sigue al arreglo del PR #130.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00181-qib`. **Migración aditiva** (`2026_12_03_000001_install_stock_realtime_broadcast`): no toca datos; crea la función `tadaima_broadcast_stock`, el trigger en `inventory` y la política `tadaima_pos_stock_read` en `realtime.messages`. El trigger vive en la base, así que regresar la revisión NO lo quita. Para quitarlo:
> `DROP TRIGGER tadaima_inventory_broadcast_stock ON inventory;` y `DROP POLICY tadaima_pos_stock_read ON realtime.messages;`
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00181-qib=100 --project tadaimapos --region us-east1`

- **Estado: APAGADO.** Faltan las tres variables en Cloud Run (`SUPABASE_REALTIME_URL`, `SUPABASE_REALTIME_KEY`, `SUPABASE_REALTIME_JWT_SECRET`). Sin ellas `GET /realtime/token` responde `enabled: false`, la web no abre conexión y Caja funciona igual que con el PR #130 (botón «Actualizar»).
- **Lo que sí quedó activo:** el trigger. Desde este deploy cada cambio de stock guarda un aviso en `realtime.messages` (canal privado `stock:store:{id}`); Supabase los borra a los 3 días. Nadie los escucha hasta encender. El aviso va en un bloque `EXCEPTION`: si falla, la venta se guarda igual.
- **Diseño:** Broadcast desde la base (`realtime.send` en el trigger, cero viajes extra desde PHP), no Postgres Changes: las tablas siguen sin permisos para `anon`/`authenticated`. Laravel firma un JWT de 1 h con la tienda del usuario (`RealtimeToken`); la política solo deja escuchar el canal de esa tienda (admin: cualquiera). La web parcha la lista de Caja con el aviso y no re-consulta (`lib/stockRealtime.ts`, `lib/stockRealtimeClient.ts`, `useStockRealtime`); indicador «Stock en vivo» junto a «Actualizar». Detalle en `AGENTS.md`.
- **Validación:** phpunit 1100 ✓; Postgres 17 local 120 ✓ (trigger contra un `realtime.send` de mentira, incluido «si el aviso falla el stock se guarda igual»); vitest 1105 ✓; `vite build` ✓ (la librería va en un chunk aparte de 57 KB que solo se baja si está encendido). Candidato y dominio: `/`, `/login`, `/caja`, `/tadaimaus/` 200, API y `/realtime/token` 401 sin token, migración DONE, sin errores en logs. En la base (solo lectura): trigger y política presentes, 0 permisos de `anon`/`authenticated` sobre tablas.
- **Sin respaldo aparte:** Joel aprobó «despliega apagado»; no se hizo copia a otro proyecto porque la migración no toca datos y se quita con los dos `DROP` de arriba.
- **Para encender (pendiente de Joel):** subir el JWT secret (legacy) de Supabase a Secret Manager como `supabase-realtime-jwt-secret` y actualizar el servicio con `--update-env-vars` (URL y llave publicable) y `--update-secrets`. Después: prueba con dos navegadores de la misma tienda y confirmar que un gerente de otra tienda no recibe avisos.
- **Pendientes:** el trigger todavía no ha disparado con un movimiento real (el deploy fue con las tiendas cerradas): revisar `realtime.messages` tras la primera venta. Imports masivos generan un aviso por renglón. Fase 3 (notificaciones en vivo) y fase 4 (app móvil, repo aparte) sin empezar. Prueba en tienda con dos cajas del PR #130 sigue pendiente.
- **En prod 2026-12-03 (Tijuana).**

### Sesión 2026-12-03 — Caja: un producto agotado en otra caja ya no sale con stock (PR #130) — rev tadaima-00181-qib

**Origen:** Macro y Centro: cuando un producto se termina, les sigue apareciendo en Caja.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00179-ney`. **Sin migración.**
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00179-ney=100 --project tadaimapos --region us-east1`

- **Causa:** no era el servidor (no cachea y rechaza la venta sin stock). Caja guarda una lista local de lo vendible que solo se refrescaba por acciones de esa misma PC; al buscar o escanear ganaba ese dato viejo sobre el resultado fresco, y el cajero se enteraba hasta cobrar.
- **Front (Fase 0, sin Realtime):** gana el stock de la consulta más reciente entre lista, búsqueda y carrito (`landing/src/lib/cajaStock.ts`, con tests); las líneas del carrito se ponen al día y avisan si ya no alcanza; etiqueta «Agotado» en el buscador; Traslados, ajuste de inventario en Administración y editar stock en Productos refrescan existencias (`lib/stockCaches.ts`); la lista de Caja se vuelve a pedir al reconectar.
- **Backend:** `CheckoutService::reserveStock` valida el stock por producto y no por línea (el mismo producto en dos líneas podía dejar −1); `SaleCancellationService::restoreInventory` suma con `increment` (antes leer-sumar-guardar).
- **Validación:** phpunit 1093 ✓; ventas y cancelaciones en Postgres 17 local ✓; vitest 1096 ✓; type-check sin errores nuevos. Caja local: producto cargado con 3, puesto en 0 por fuera, al buscarlo sale «Agotado · Exhibición: 0». Candidato y dominio: `/`, `/login`, `/tadaimaus/` 200, API 401 sin token, «Nothing to migrate».
- **Pendientes:** prueba en tienda con dos cajas; el aviso del carrito y el lector solo están cubiertos por tests. Sigue Supabase Realtime (trigger en `inventory` + canales privados por tienda) para que el stock se actualice solo; requiere OK de Joel y respaldo. `per_page: 0` forzado en `getProductsLight` queda anotado, sin tocar.
- **En prod 2026-12-03 (Tijuana).**

### Sesión 2026-11-30 — Paquetes de tomos aparte (PAQT-0001) que salen en Manga Nacional (PR #128) — rev tadaima-00179-ney

**Origen:** pedido de la tienda: armar paquetes de tomos por aparte para no revolverlos con los de productos, con su propio SKU y que en el reporte salgan con su nombre y SKU.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00177-paq`. **Migración aditiva** (`products.bundle_kind`, nullable): al regresar la columna se queda y no estorba (el código viejo no la lee). Los paquetes de tomos creados mientras tanto se verían como paquetes normales (siguen vendiéndose) y en reportes caerían del lado productos.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00177-paq=100 --project tadaimapos --region us-east1`

- **Decisiones de Joel:** separados (paquete de tomos = solo tomos; paquete de productos = sin tomos), clave `PAQT-0001` con numeración propia, en reportes junto a Manga Nacional, pestañas Productos / Tomos en `/paquetes`.
- **Datos:** `products.bundle_kind` = `manga` | `product` | NULL (= productos). Sin backfill: los paquetes que ya existían quedan como de productos aunque traigan tomos. `product_type` sigue `'bundle'`; la app móvil no cambia. El tipo se fija al crear.
- **Backend:** regla en `App\Support\BundleKind` (FormRequest + `BundleService`), `BundleCodes::nextSku($kind)`, `GET /bundles?bundle_kind=`, `bundle_kind` en `BundleResource`, `ProductLightResource`, `ProductResource`, `SaleItemResource` y `cancelled_items`; `ReportsController::topProducts`: `item_type=manga` incluye paquetes de tomos.
- **Front:** pestañas `BundleKindTabs` (`?tipo=tomos`), asistente y selector por tipo (`isPickable(p, kind)`, aviso si escanean el tipo equivocado, borrador aparte), etiqueta azul «Paquete de tomos» en Caja; reportes/Excel/PDF con `isTomoLine` (`landing/src/lib/productKind.ts`) y SKU junto al nombre de todo paquete en Excel/PDF. Guía in-app y tour al día.
- **Validación:**
  - phpunit 1091 ✓ (nuevo `BundleTomosTest`); Postgres 17 local en tests de paquetes y reportes ✓; vitest 1089 ✓; type-check sin errores nuevos; `vite build` ✓.
  - Navegador local: crear `PAQT-0001` con 2 tomos, armar, cobrar en Caja, Reportes en Manga Nacional con su SKU, Estadística en «Mangas».
  - Candidato: `/up`, `/`, `/caja`, `/paquetes`, `/tadaimaus/` 200, API 401 sin token, migración `add_bundle_kind_to_products` DONE, sin errores en logs. Dominio tras promover: mismas rutas 200.
- **Pendientes:** prueba en tienda (crear, armar, vender, Reporte del Día y Excel). Si se borra un paquete de tomos, sus ventas viejas caen del lado productos (`sale_items` no congela el tipo).
- **En prod 2026-11-30 (Tijuana).**

### Sesión 2026-11-28 (c) — El Mixto con tarjeta conserva el precio (PR #126) — rev tadaima-00177-paq

**Origen:** Joel corrigió su decisión del PR #123: en un Mixto la tarjeta solo cambia cómo se cobra, no el precio.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00175-mar`. **Sin migración.** Al regresar, un Mixto con tarjeta vuelve a cobrar toda la venta a precio Normal.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00175-mar=100 --project tadaimapos --region us-east1`

- **Regla:** Mixto (cualquier par) no toca el precio: un socio conserva su precio Socio. Solo la **Tarjeta sola** cobra Normal, como siempre. Terminal y comisión sin cambio (solo de la parte con tarjeta).
- **Dónde:** `methodForcesNormalPrice` en `landing/src/lib/socioPrice.ts` (con test); SellPage lo usa al agregar/escanear, al elegir cliente y en la etiqueta. Elegir par o terminal del Mixto ya no re-precia. Backend sin cambio.
- **Validación:** vitest 1074 ✓; type-check sin errores nuevos; Caja local cambiando pares sin errores. Candidato y dominio: `/`, `/caja`, `/tadaimaus/` 200, API 401 sin token, sin errores en logs.
- **En prod 2026-11-28 (Tijuana).**

### Sesión 2026-11-28 (b) — Reporte del Día parte la venta Mixta con tarjeta (PR #125) — rev tadaima-00175-mar

**Origen:** revisando si los reportes cuadran con el Mixto con tarjeta (sesión de arriba).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00173-bih`. **Sin migración.** Al regresar, una venta Mixta con tarjeta vuelve a salir entera en «Ventas con tarjeta».
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00173-bih=100 --project tadaimapos --region us-east1`

- **Problema:** el Reporte del Día mandaba ENTERA a «Ventas con tarjeta» cualquier venta con un pago con tarjeta. Con $50 efectivo + $100 tarjeta: Venta $150 con comisión $3.50 («Venta × %» no cuadraba), «Ventas normales» sin los $50 y distinto a la pestaña Tarjeta del Excel. Los totales (comisión, IVA, neto) sí estaban bien.
- **Arreglo:** `cardShareOf` + `accSaleItems({ shareOf })` en `landing/src/lib/dailyCorte.ts`: se reparten piezas (2 decimales), venta y costo proporcional a lo pagado con tarjeta; la comisión completa va a la tabla Tarjeta. Venta solo con tarjeta o sin tarjeta: igual que antes.
- **Validación:** vitest 1073 ✓ (4 nuevas); local con $50 ef + $100 tj y $90 tj + $60 transf → Efectivo $110, Tarjeta $190 con comisión $6.65 (3.5%), total $300. Candidato y dominio: `/`, `/caja`, `/tadaimaus/` 200, API 401 sin token, sin errores en logs.
- **En prod 2026-11-28 (Tijuana).**

### Sesión 2026-11-28 — Pago Mixto con cualquier par: efectivo, tarjeta, transferencia (PR #123) — rev tadaima-00173-bih

**Origen:** pedido de la tienda: «¿habría manera de que el pago mixto se pueda elegir entre efectivo, tarjeta o transferencia?».

> **PUNTO DE ROLLBACK:** revisión `tadaima-00170-rir`. **Sin migración.** Al regresar, Caja vuelve a ofrecer solo Efectivo + Transferencia; las ventas que ya se cobraron con otro par quedan bien guardadas (son renglones normales en `payments`).
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00170-rir=100 --project tadaimapos --region us-east1`

- **Qué cambió:** el Mixto acepta Efectivo + Transferencia, **Efectivo + Tarjeta** o **Tarjeta + Transferencia** en ventas, preventas (anticipo/liquidación) y «Corregir pago». Se captura un monto (tarjeta si va en el par, si no transferencia); el otro método es el resto. Terminal solo en el renglón de tarjeta; comisión solo de esa parte.
- **Decisiones de Joel:** con tarjeta en el par, toda la venta a precio Normal (el socio lo pierde); el Reporte del Día manda la venta entera a «Ventas con tarjeta».
- **Backend:** `PresalePayments::assertMixto` (cualquier par, sin dólares), `SalePaymentCorrectionService::ALLOWED_SHAPES`, `PaymentMethod::kind()`, filtro `mixto` por tipos de método (`SalesController::MIXTO_KINDS_SQL`). `POST /sales` no cambió.
- **Front:** `landing/src/lib/mixedPayment.ts` (par, reparto, pagos, comisión), Caja con botones de par y chip de terminal, `CorrectPaymentModal` con par, Flujo semanal de Ventas por pago.
- **Validación:**
  - phpunit 1081 ✓ (tras rebase); Postgres 17 local en tests de pago y filtro ✓; vitest 1069 ✓; type-check sin errores nuevos; `vite build` ✓.
  - Caja local: $50 efectivo + $100 tarjeta → comisión $3.50 solo en el renglón de tarjeta; $90 tarjeta + $60 transferencia → comisión $3.15, sin efectivo.
  - Candidato y dominio tras promover: `/`, `/caja`, `/tadaimaus/` 200, API 401 sin token, sin errores en logs de la revisión.
- **Pendientes:** prueba en tienda con terminal real; el servidor no exige `terminal_id` en un renglón con tarjeta (Caja sí); la app móvil no conoce el Mixto con tarjeta; la captura de la guía in-app es la vieja.
- **En prod 2026-11-28 (Tijuana).**

### Sesión 2026-11-24 (d) — Sin 502 al arrancar una instancia: nginx espera a php-fpm (PR #121) — rev tadaima-00170-rir

**Origen:** en la prueba del candidato de la sesión (c) salieron 5 × 502 cuando arrancó la 2.ª instancia; en el incidente de Traslados hubo 32.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00168-gok`. **Sin migración.** Al regresar vuelven los 502 en las primeras peticiones de cada instancia nueva.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00168-gok=100 --project tadaimapos --region us-east1`

- **Causa:** Cloud Run da la instancia por lista cuando el 8080 acepta conexiones (startup probe TCP). supervisord levantaba php-fpm y nginx casi a la vez; nginx abría el 8080 antes de que existiera `/run/php-fpm.sock` → `connect() to unix:/run/php-fpm.sock failed (2: No such file)` → 502.
- **Arreglo:** `docker/nginx-after-fpm.sh` espera el socket (cada 0.1 s, tope 60 s) y hace `exec` de nginx; `supervisord.conf` lo usa y el `Dockerfile` lo copia. Mientras espera, el 8080 sigue cerrado y Cloud Run no manda tráfico.
- **Validación:**
  - Local (sin Docker): socket a 1.5 s → espera y pasa `-g "daemon off;"` intacto; sin socket → arranca igual al tope.
  - Candidato: `/up`, `/`, `/tadaimaus/` 200. 360 peticiones con 40 en paralelo: 0 × 502. Las 2 instancias abrieron nginx 0.2 s después de «ready to handle connections»; la 2.ª arrancó con carga y atendió 111 peticiones sin error.
  - Dominio tras promover: `/up` 200, API 401 sin token, `/tadaimaus/` 200.
- **En prod 2026-11-24 (Tijuana).**

### Sesión 2026-11-24 (c) — El servidor ya no deja que una PC agote las conexiones a Supabase (PR #119) — rev tadaima-00168-gok

**Origen:** el incidente de Traslados de la tarde (sesión b). Arreglado el front, faltaba que el servidor no pudiera caerse con la próxima pantalla que tenga un bug igual.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00166-tow`. **Sin migración.** Al regresar vuelven 20 workers × 5 instancias (100 conexiones posibles contra 15) y el throttle solo después de autenticar.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00166-tow=100 --project tadaimapos --region us-east1`

- **Causa (logs 21:00–22:45 UTC):** `pm.max_children` 20 × `--max-instances` 5 = 100 conexiones posibles contra el `pool_size` 15 del session pooler, que no hace esperar. En el incidente hubo hasta 100 peticiones en vuelo y **3,697 respuestas 500** `EMAXCONNSESSION` (la sesión b contó ~1,500 por error), todas de la PC de Traslados. Ya había pasado el 5, 13, 14, 15 y 17-nov. El throttle de 120/min corría después de Sanctum (cada 429 gastaba una conexión) y cuenta por instancia.
- **Arreglo:**
  - `ApiBurstGuard`: freno por token ANTES de autenticar, 60 en 10 s y 120/min (`API_BURST_LIMITS`). Su 429 no consulta la base. `TouchLastSeen` tampoco en un 429.
  - Dockerfile: `pm.max_children` 20 → 6.
  - Cloud Run: `--max-instances` 5 → **2**, `--concurrency` 40 → **20**. 6 × 2 = 12 conexiones de 15.
  - `ReadOnlyDatabase` (prodro) truena si lo apuntan al 6543 (transaction mode).
  - Detalle y opciones en `docs/conexiones-supabase.md`; regla 13 en `AGENTS.md`.
- **Validación:**
  - phpunit 1074 ✓ (5 nuevas en `ApiBurstGuardTest`).
  - Candidato: `/up`, `/`, `/tadaimaus/` 200, API 401 sin token. Ráfaga de 150 con 30 en paralelo y token falso: 63 × 401, 82 × 429 con `Retry-After`.
  - 5 × 502 en esa prueba: la 2.ª instancia recibió peticiones antes de que php-fpm creara su socket (`connect() to unix:/run/php-fpm.sock failed`). Ya pasaba antes (32 × 502 en el incidente). **Pendiente aparte:** que nginx espere al socket.
  - Pendiente: confirmar en logs que `EMAXCONNSESSION` no vuelve y que nadie ve 429 en uso normal.
- **En prod 2026-11-24 (Tijuana).**

### Sesión 2026-11-24 (b) — Traslados: sin ráfagas de consultas de stock (PR #117) — rev tadaima-00166-tow

**Origen:** feedback de la tienda tras el PR #116: con algunos productos «Agregar» marcaba error de stock aunque sí había, el teléfono salía en rojo y a veces había que intentar 3+ veces.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00164-dep`. **Solo frontend, sin migración.** Al regresar vuelven las ráfagas de consultas en traslados largos.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00164-dep=100 --project tadaimapos --region us-east1`

- **Causa (logs de Cloud Run, 21:00–22:33 UTC):** una sola PC hizo ~18,900 `GET /inventory?product_id` en ~2 h, en ráfagas de 100–250 por segundo con una lista de ~76 productos. La pantalla recargaba el stock de TODOS los artículos (2 consultas cada uno) y lo hacía dos veces por artículo elegido (el origen rebotaba a `""` mientras cargaba). Resultado: 429 por usuario (el teléfono del mismo usuario también) y ~1,500 respuestas 500 por `EMAXCONNSESSION` del pooler de Supabase (session mode, `pool_size` 15). No hubo 5xx en otros endpoints, pero el riesgo era tumbar Caja.
- **Arreglo (`TransfersPage.tsx` + `lib/transferStock.ts`):** elegir + agregar = 1 consulta (Agregar usa el inventario ya cargado); la lista solo se recarga al cambiar tienda origen o destino (o al restaurar el borrador), de a 3; 1 consulta por artículo; sin rebote del origen; si falla, el artículo queda elegido para reintentar. Admin: el máximo de origen es la tienda origen, no la suma de todas.
- **Validación:**
  - vitest 1053 ✓ (9 nuevas); type-check y lint sin errores nuevos; `vite build` ✓.
  - Local como gerente: agregar el 4.º artículo = 1 consulta; recargar con borrador de 4 = 4 consultas, máx. 3 a la vez.
  - Candidato y dominio: `/login` y `/tadaimaus/` 200, API 401 sin token, bundle con el arreglo.
  - Pendiente: confirmar en logs el siguiente traslado largo de la tienda.
- **En prod 2026-11-24 (Tijuana).**
- **Aparte:** la defensa del lado del servidor (pooler de Supabase / concurrencia de php-fpm) se evalúa en otra sesión.

### Sesión 2026-11-24 — Traslados: el clic afuera ya no cierra el modal y lo escaneado se guarda (PR #116) — rev tadaima-00164-dep

**Origen:** la tienda mandó un video: «estábamos escaneando productos para traslado, llevábamos apenas unos y nos sacó de la nada» y «tampoco aparece como si se hubiera guardado lo que ya se había escaneado».

> **PUNTO DE ROLLBACK:** revisión `tadaima-00162-nes`. **Solo frontend, sin migración.** Al regresar vuelve el cierre con clic afuera; los borradores guardados en localStorage se ignoran.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00162-nes=100 --project tadaimapos --region us-east1`

- **Causa:** no era cierre de sesión (en el video siguen en la lista con sesión abierta). El fondo oscuro del modal «Nueva Transferencia» tenía un `onClick` que cerraba y llamaba `resetModal()`, que vaciaba la lista. La lista vivía solo en memoria: nada se guarda hasta «Crear». Alternando lector y mouse, un clic fuera del recuadro es fácil.
- **Arreglo (`TransfersPage.tsx`):** el fondo ya no cierra; se cierra con la X o «Cerrar» (antes «Cancelar»), sin borrar. Borrador con `useFormDraft` por usuario en esa PC (`lib/transferDraft.ts`, llave `tadaima-transfer-draft:{userId}`): origen, destino, notas, artículos y paso. El botón dice «Continuar traslado (N)» y al reabrir avisa «Se restauró…». Se borra al crear o con «Empezar de cero» (pide confirmación). Almacenes restaurados que ya no existen se descartan.
- **Validación:**
  - vitest 1044 ✓ (14 nuevas); type-check 446 errores y lint igual que `main`; `vite build` ✓.
  - Navegador local como gerente: clic afuera → sigue abierto; X → «Continuar traslado (1)»; recargar → se restaura con aviso; crear → borrador borrado; «Empezar de cero» → lista vacía.
  - Candidato y dominio: `/login` y `/tadaimaus/` 200, API 401 sin token, bundle con el borrador.
  - No probado en prod con sesión: lo prueba la tienda con su lector.
- **En prod 2026-11-24 (Tijuana).** Guía in-app de Traslados y `AGENTS.md` al día.

### Sesión 2026-11-23 (b) — Comisión de preventas con Tarjeta en Reportes y en el Excel del corte (PR #115) — rev tadaima-00162-nes

**Origen:** pendiente de la sesión anterior. La comisión de las preventas cobradas con tarjeta solo salía en el Reporte del Día.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00160-wiy`. **Solo frontend, sin migración.** Al regresar, Reportes y el Excel vuelven a ignorar la comisión de preventas.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00160-wiy=100 --project tadaimapos --region us-east1`

- **Reparto:** la comisión de cada pago de preventa con terminal se reparte por pieza igual que el abono (`presaleCommissionByLine` en `buildReportData.ts`).
- **Reportes (pantalla):** el renglón de la preventa trae la comisión, y la utilidad resta comisión + IVA como en las ventas con tarjeta.
- **Excel (Reportes y corte):**
  - En la pestaña Tarjeta, la tabla de Preventas agrega «Comisión TPV» e IVA, y la Utilidad queda Abonado − Comisión − IVA − Costo.
  - TOTAL FINAL TARJETA y la fila «Preventas» del Resumen usan el abonado neto.
  - Sin comisión, la tabla queda igual que antes.
- **App móvil:** PR tadaima-app-pos#3 hacia `desarrollo` (preventas con Tarjeta y Mixto en Apartar, Liquidar y Cobrar). Sin merge ni prueba en teléfono; queda con Ruben.
- **Validación:**
  - vitest 1030 ✓ (7 nuevas).
  - Candidato y dominio: `/`, `/login`, `/caja` y `/tadaimaus/` responden 200; el API sin token, 401. Bundle nuevo (`index-C91blJss.js`) y sin errores en los registros.
  - No probado con un Excel real: lo revisa Ruben.
- **En prod 2026-11-23 (Tijuana).**
- **Aclaración:** de cancelaciones con tarjeta, solo las preventas siguen bloqueadas (regla del 2026-06-10). Las ventas normales con tarjeta se cancelan desde el 2026-09-30.

### Sesión 2026-11-23 — Preventa con Tarjeta y Mixto (AUTORIZADO POR PIER) + aviso de código repetido en alta de tomos (PR #113) — rev tadaima-00160-wiy

**Origen:**
1. **Pier autorizó** cobrar preventas con Tarjeta y Transferencia. Joel pidió dejar registrado quién pidió el cambio, por si después hay algún problema. Transferencia ya se permitía; lo bloqueado eran Tarjeta y Mixto, y solo en Caja (`SellPage.tsx`). El backend nunca tuvo candado. Se abrieron los dos.
2. El alta de tomos no tenía el aviso de «este código ya existe» que sí tiene el alta de productos.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00158-gur`. **Hay migración ADITIVA** (`2026_11_23_000001`: `pre_sale_order_payments.terminal_id`, `commission_amount`, `delivery_id`). No hace falta revertirla: la revisión anterior ignora esas columnas. Al regresar vuelve el candado de Tarjeta/Mixto en Caja.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00158-gur=100 --project tadaimapos --region us-east1`

- **Preventa con Tarjeta y Mixto (autorizado por Pier):**
  - **Dónde aplica:** anticipo, liquidación del folio y preventa nueva, también en la mesa que mezcla folio, productos y preventa nueva.
  - **Tarjeta:** pide la terminal; cada pago guarda la terminal y la comisión. La comisión la absorbe la tienda y sale en la tabla «Liquidaciones» del Reporte del Día, con IVA. **No** se sumó al corte de caja ni a Reportes.
  - **Mixto:** la transferencia se reparte sola entre folio, venta y preventa nueva, en centavos exactos (`landing/src/lib/presalePayments.ts`).
  - **API:** `payments[]` (máx. 2) en `POST /pre-sale-orders`, `PATCH /pre-sale-orders/{id}/status` y `/sales/mixed`. Los campos de siempre siguen iguales para la app móvil. Las reglas viven en `App\Support\PresalePayments`: Mixto sin tarjeta y terminal solo con tarjeta.
  - **Revertir una entrega cobrada en Mixto:** quita los dos pagos (se ligan por `delivery_id`) y del cajón sale solo la parte en efectivo.
  - **Sigue igual:** un folio con algún pago con Tarjeta no se cancela ni se revierte en el sistema; se devuelve en la terminal.
  - **Documentado en:** `AGENTS.md` §5 Preventas y la guía de Caja.
- **Alta de tomos:**
  - **Aviso por tomo:** cada tomo del lote avisa si su código ya existe. Si es de un tomo, ofrece «Editar tomo» y «Cambiar existencia»; si es de un producto, «Editar ese producto». Solo para admin y gerente.
  - **Sin lotes a medias:** si algún código está tomado o se repite dentro del lote, no se crea ningún tomo. Antes los tomos anteriores al repetido ya quedaban guardados.
  - **Alta de producto:** si el código es de un tomo, ahora abre el editor de tomos.
- **Validación:**
  - Pruebas: `php artisan test` 1069 ✓ (12 casos nuevos), Postgres local de preventas y cobro mixto 165 ✓, vitest 1024 ✓. Sin errores de tipos nuevos contra `main`.
  - Navegador local:
    - Una preventa con Tarjeta guardó terminal y comisión de $7 (3.5% de $200).
    - Una en Mixto guardó $120 en efectivo y $80 por transferencia.
    - Tomos con código repetido: el lote no creó nada.
  - Candidato y dominio: `/`, `/login`, `/caja` y `/tadaimaus/` responden 200; el API sin token, 401. El bundle trae los textos nuevos y no el candado viejo. La migración corrió en 230 ms y no hay errores en los registros.
  - No probado en prod con sesión: lo prueba la tienda con una terminal real.
- **En prod 2026-11-23 (Tijuana).**
- **Pendiente:** la app móvil (repo aparte) sigue cobrando preventas con un solo método y sin terminal. La comisión de preventas no aparece en el corte de caja ni en Reportes.

### Sesión 2026-11-20 — Historial de stock por producto (PR #111) — rev tadaima-00158-gur

**Origen:** Tadaima Tijuana pidió ver cuánto stock entra y sale de cada producto, para encontrar una entrada mal capturada o algo que no se descontó. Joel pidió que fuera un módulo aparte, sin tocar el API que ya existe (la app móvil usa `/inventory/movements`).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00156-qom`. **Sin migración.** Al regresar se pierde el botón «Historial», y Actividad vuelve a mostrar los apartados con signo al revés.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00156-qom=100 --project tadaimapos --region us-east1`

- **Pantalla:** botón «Historial» en el detalle de producto, en el de tomo y en Existencias por Tienda. Muestra fecha (hora de Tijuana), tipo, +/−, saldo después, quién, referencia y almacén, con filtros de almacén y rango. El admin además elige tienda.
- **Endpoint nuevo:** `GET /products/{product}/stock-history` (`ProductStockHistoryController` + `ProductStockHistoryService` + `StockHistoryMovementResource`). Gerente y cajero solo su tienda; sin tienda asignada → 403. Sin costos.
- **`/inventory/movements` no cambió:** su código es idéntico al anterior y hay tests que lo fijan (misma forma, `from`/`to` en UTC, el POST sigue rechazando `apartado`).
- **Fix:** `apartado` ahora resta y `apartado_cancelado` suma en `InventoryMovement::stockDelta()`. Antes Actividad mostraba los apartados como +N.
- **Saldo:** se reconstruye hacia atrás desde el stock actual (`landing/src/lib/stockHistory.ts`). Es aproximado en historia vieja o importada y la pantalla lo avisa; un ajuste que no cuadra sale con ⚠. No hay columna de saldo en la tabla.
- **Validación:**
  - `php artisan test` 1057 ✓; Postgres local (inventario, actividad, apartados) 59 ✓; vitest 997 ✓.
  - Navegador local como cajero y admin (lo hizo la sesión que lo construyó).
  - Candidato y dominio: `/` y `/tadaimaus/` 200; la ruta nueva sin token pasó de 404 a 401; `/inventory/movements` igual; bundle con el Historial; sin errores en los registros.
  - No probado en prod con sesión: lo prueba la tienda.
- **En prod 2026-11-20 ~13:00 (Tijuana).**
- **Pendiente (idea):** recibir mercancía se sigue capturando como `ajuste` absoluto, así que en el Historial una entrada y una corrección se ven igual. Un botón «Entrada» aparte ayudaría.

### Sesión 2026-11-19 — Preventas: fecha de entrega en Folios y Caja (PR #110) + fix del build de composer — rev tadaima-00156-qom

**Origen:** Tadaima Tijuana pidió que al entregar una preventa aparezca la fecha de entrega y no solo la fecha en que se hizo, «para tener un control por si algo extraño sucediera».

> **PUNTO DE ROLLBACK:** revisión `tadaima-00154-hit`. **Solo frontend + Dockerfile, sin migración.**
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00154-hit=100 --project tadaimapos --region us-east1`

- **Preventas → Folios**, columna Fecha: «Apartado 17 nov 26», y debajo «Entregado 18 nov 26 · 2:42 p.m.» o «Entrega parcial 18 nov 26 (1 de 2)». Cada pieza entregada lleva su fecha. El «Hasta …» ya no sale en folios entregados.
- **Caja → Preventas**: las tarjetas (Apartadas, Liquidadas, Vencidas) muestran «Apartado …» y, si hubo entrega, «Entregado …». Antes no mostraban ninguna fecha.
- **Dato:** `pre_sale_order_items.delivered_at`, que ya existía desde abril. El API ya lo mandaba; no hubo cambios de backend. Lógica pura en `landing/src/lib/presaleDeliveryDate.ts` con pruebas (zona America/Tijuana).
- **Fix de deploy (Dockerfile):** el primer build falló en `composer install` porque la imagen `composer:2` subió a PHP 8.6 y `nette/schema`, `nette/utils` y `league/config` del lock solo aceptan hasta 8.5. Se agregó `--ignore-platform-req=php` en ese paso. El runtime sigue en `php:8.3` y las extensiones se siguen validando. Sin esto, cualquier deploy desde `main` fallaba.
- **Validación:**
  - vitest 985 ✓ (8 nuevas); type-check con 451 errores, igual que `main`.
  - Navegador local con la base SQLite de prueba: folio entregado, parcial y pendiente en Folios, y la tarjeta en Caja → Liquidadas.
  - Candidato y dominio: `/` y `/tadaimaus/` 200, API sin token 401, bundle con los textos nuevos, sin errores en los registros.
  - No probado en prod con sesión: lo prueba la tienda.
- **En prod 2026-11-19 ~19:15 (Tijuana).**
- **Estimado entregado a Joel:** historial de stock por producto (kardex) para gerente y cajero. Se trabaja en la rama `feat/historial-stock`, sin subir. Se encontró además que los apartados se ven con signo al revés en Actividad (+N cuando sale stock).

### Sesión 2026-11-18 (c) — Caja: precio Socio a mano para socio inactivo (PR #109, T-009) — rev tadaima-00154-hit

**Origen:** la tienda reportó que con la membresía vencida Caja ya no dejaba elegir precio Socio a mano. El bloqueo existía desde el 2026-06-25. Piden que no se aplique solo, pero que el cajero pueda darlo (amigos, clientes de confianza).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00152-nos`. **Solo frontend, sin migración.**
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00152-nos=100 --project tadaimapos --region us-east1`

- **Caja:** el socio inactivo entra a precio Normal con la etiqueta «Socio inactivo»; la opción Socio del selector ya no está bloqueada y dice «· manual»; al usarla la etiqueta pasa a «Socio inactivo · precio socio manual».
- **Precio manual que se conserva:** cambiar entre Efectivo, Transferencia, Dólares o Mixto ya no regresa la línea a Normal cuando el cliente no es socio activo (antes se perdía sin avisar, también con clientes sin membresía). Con Tarjeta sigue forzando Normal.
- **No cambia:** socio activo automático, tarjeta y preventa sin precio Socio, promo gana sobre Socio. El servidor no distingue: solo valida que el precio sea un nivel del catálogo.
- **Código:** lógica pura en `landing/src/lib/socioPrice.ts` con pruebas; `repriceForSocio` se movió ahí.
- **Validación:** vitest 977 ✓ (10 nuevas); type-check y ESLint sin errores nuevos contra `main`; build de producción. En Caja local: de $1,100 a $980 a mano, se conserva con Transferencia, la venta se guarda a $980 y el socio activo sigue automático. Tarjeta con socio inactivo no se probó en navegador.
- **En prod 2026-11-18 ~16:45 (Tijuana):** candidato y dominio `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle con el cambio y sin errores en los registros de la revisión. No probado en prod con sesión: lo prueba la tienda.
- **Pendiente:** no queda registro de quién dio precio Socio a un inactivo. La app móvil es otro repositorio.

### Sesión 2026-11-18 (b) — Limpieza de revisiones, imágenes y archivos de despliegue (sin cambio de código)

**Origen:** Joel pidió liberar espacio y dejar al menos 20 revisiones para rollback. No hubo despliegue: la revisión viva sigue siendo `tadaima-00152-nos`.

> **EL ROLLBACK AHORA LLEGA HASTA `tadaima-00116-qut` (2026-11-02).** Las revisiones `tadaima-00114-jar` y anteriores ya no existen, ni sus imágenes: los puntos de rollback más viejos que cita esta bitácora quedan solo como historia.

- **Cloud Run `tadaima` (us-east1):** de 79 revisiones quedaron las 20 más nuevas (`00152-nos` … `00116-qut`), incluidas la viva y la etiquetada `especial` (`00137-nox`). Se borraron 59.
- **Imágenes (Artifact Registry `cloud-run-source-deploy`):** us-east1 de 79 a 20 (una por revisión conservada, comprobado digest por digest); us-central1 de 24 a 0 (región sin servicio desde agosto).
- **Archivos de despliegue (`run-sources-tadaimapos-*`):** us-east1 de 79 zip (6.7 GiB) a 20 (1.3 GiB); us-central1 de 27 a 0. Los buckets tienen borrado suave de 7 días: el espacio termina de liberarse el 2026-11-25.
- **No se tocó:** `tadaimapos-media`, secretos, variables del servicio, Supabase ni el proyecto `tadaimaus`. Sin políticas automáticas de borrado (una política podría borrar la imagen de una revisión etiquetada).
- **Respaldo previo** (no versionado): `.claude/entregables/limpieza-2026-11-18/` con la configuración del servicio y las listas de lo conservado y lo borrado.
- **Cómo repetirlo:** conservar las N revisiones más nuevas más cualquiera con tráfico o etiqueta; borrar revisiones, luego las imágenes cuyo digest no use ninguna conservada, luego los zip viejos. Siempre con `--project tadaimapos`.
- **Verificación:** 20 revisiones, las 20 con su imagen; dominio `/login`, `/caja`, `/tadaimaus/` 200 y API sin token 401.

### Sesión 2026-11-18 — Preventas: límite por cliente por sucursal y recoger solo donde se apartó (PR #108, T-008) — rev tadaima-00152-nos

**Origen:** regla nueva definida por Pier el 2026-11-18, tras revisar PREV-00097 (Macro) y PREV-00100 (Centro): mismo producto, límite 2 por cliente, dos cuentas de nombre parecido y 4 piezas entre las dos tiendas. Pier decidió que cada sucursal se maneja aparte y que lo que no se permite es apartar en una y recoger en otra.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00150-luf`. **Sin migración ni cambios de datos.** Al regresar, el límite vuelve a ser global: quien ya apartó en dos tiendas no pierde sus folios, pero no podrá apartar más.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00150-luf=100 --project tadaimapos --region us-east1`

- **Límite:** `limit_per_customer` se cuenta por persona (id, teléfono o tarjeta de socio) y por tienda en `PreSaleOrderService::assertCapacity`. Vale para `POST /pre-sale-orders` y `POST /sales/mixed`. Los folios existentes cuentan en la tienda donde se crearon.
- **Recoger:** `POST /sales/mixed` rechaza un folio de otra tienda con 422 `PRESALE_ORDER_WRONG_STORE`. En `PATCH` de folio y de partida, el admin se compara contra la tienda de su caja abierta. Cajero y gerente ya recibían 403. Revertir, cancelar y abonar no cambian.
- **Caja:** `customer-usage` recibe `store_id`, los avisos dicen «en esta tienda» y un folio de otra tienda no se carga.
- **Validación:** backend 1,047 ✓ en SQLite y Postgres 17 local; vitest 967 ✓; type-check 451 contra 451 de `main`, sin errores nuevos; ESLint igual que `main`. En local con API y Caja: 2 + 2 entre tiendas, la tercera se bloquea; admin no carga ni cobra un folio de otra tienda.
- **En prod 2026-11-18 ~14:43 (Tijuana):** candidato y dominio `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle con la regla nueva y sin errores en los registros de la revisión. No probado en prod con sesión: lo prueba la tienda.
- **Pendiente:** un admin SIN caja abierta que entrega por `PATCH` no se bloquea, porque ese endpoint no indica la tienda (lo usa la app móvil).

### Sesión 2026-11-17 (c) — Caja: el cobro con preventa es una sola operación (PR #107, T-006) — rev tadaima-00150-luf

**Origen:** al validar PREV-00100 en prod salió que el 17-nov a las 14:38 se guardaron dos ventas (#5523 y #5524) al reintentar el cobro de una mesa cuyo folio ya estaba entregado. Caja guardaba primero la venta y después entregaba el folio, en llamadas separadas; el folio estaba cargado en dos mesas del mismo navegador. La tienda canceló las ventas a mano.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00148-nik`. **Sin migración.** Los endpoints anteriores no cambiaron, así que el frontend viejo funciona igual con cualquiera de las dos revisiones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00148-nik=100 --project tadaimapos --region us-east1`

- **`POST /sales/mixed`** (`MixedCheckoutService`): entrega del folio, venta regular y preventa nueva en UNA transacción; si algo falla no queda venta, pago ni entrega. Llama a los servicios de siempre (`liquidate`, `checkoutDirect`, `createOrder`) con los mismos candados de tienda y de caja. Folio que ya no se puede entregar → 422 con código `PRESALE_ORDER_ALREADY_DELIVERED` / `PRESALE_ORDER_NOT_READY`.
- **Caja:** la mesa con folio cargado y la mesa sin folio con producto + preventa nueva cobran con una sola llamada (`lib/mixedCheckout.ts`). Un folio no se carga en dos mesas: Caja cambia a la mesa que ya lo tiene. Si el folio ya se entregó, lo quita de la mesa, deja los productos y avisa «Este folio ya se entregó. No se cobró nada».
- **No cambia:** `POST /sales`, `PATCH /pre-sale-orders/{id}/status` y `POST /pre-sale-orders` (app móvil igual). La preventa nueva sola sigue por su endpoint.
- **Desarrollo:** lo hizo otra sesión en dos commits (e400795 y 0840cd7); aquí se revisó el diff completo.
- **Validación (sobre el PR mezclado con `main`, mismo árbol que se desplegó):** backend 1,032 ✓ en SQLite y Postgres 17 local; vitest 963 ✓; type-check 451 contra 458 de `main`. En Caja local: folio + producto en una llamada; mismo folio en segunda mesa → no carga; folio entregado por fuera → 422 y sin ventas, stock ni pagos nuevos; producto + preventa nueva en una llamada, y sin cupo → 422 y nada guardado.
- **En prod 2026-11-17 ~17:42 (Tijuana):** candidato y dominio `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, `POST /sales/mixed` sin token 401 (antes 405); bundle con el aviso nuevo. No probado en prod con sesión: lo prueba la tienda.
- **Velocidad en prod (rev 00148-nik, ventas reales):** `POST /sales` 2.34 → 0.78 s de mediana (4 ventas), `/cash/session` 0.93 → 0.24 s.
- **Pendiente:** el candado de un folio por mesa es por pestaña (dos pestañas o dos PCs aún pueden cargarlo; el segundo cobro ya se rechaza completo). Sin llave de idempotencia para reintentos por red. Dólares y pago mixto con folio no se probaron en navegador.

### Sesión 2026-11-17 (b) — API más rápido: un viaje a la base por consulta (PR #106, T-007) — rev tadaima-00148-nik

**Origen:** al revisar el cobro de PREV-00100 salió que cada venta tardaba 2.1–2.8 s y cualquier ruta del API al menos 0.6 s (logs de Cloud Run del 17-nov).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00146-zor`. **Sin migración**, solo backend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00146-zor=100 --project tadaimapos --region us-east1`
> Sin redeploy también se apaga la mitad: variable `DB_PGSQL_DISABLE_PREPARES=false`.

- **Causa:** el tiempo se va en viajes de red a Supabase, en serie (no es CPU ni hilos). Cada consulta eran 3 viajes (sentencia preparada en el servidor) y el `throttle:120,1` del grupo autenticado contaba en la caché de la base (~6 consultas por petición).
- **Conexión `pgsql`:** `PDO::PGSQL_ATTR_DISABLE_PREPARES` → 1 viaje por consulta; los parámetros siguen viajando aparte del SQL.
- **`App\Http\Middleware\ThrottleApi`:** el contador del grupo autenticado va a archivo (`cache.api_throttle_store`); el límite es por instancia. Los límites de login y de la tienda US siguen en la base.
- **Descartado en revisión:** `cache.limiter=file` global (llaves que escribe el visitante) y mover `TouchLastSeen` a `terminate()` (Cloud Run quita CPU al terminar la respuesta).
- **Validación:** backend 998 ✓ en SQLite y Postgres 17 local con la opción activa; `ApiRoundTripsTest` (techo de consultas de `POST /sales`: hoy 32, techo 40). Local con 15 ms de red simulada, mediana de 10: `POST /sales` 2.51 s → 0.86 s, `/cash/session` 0.83 → 0.18 s, `/auth/me` 0.34 → 0.14 s.
- **En prod 2026-11-17 ~17:05 (Tijuana):** candidato y dominio `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401; `us/catalog` igual que antes salvo el dominio de las imágenes. Primeros minutos de tráfico real, sin errores: `/notifications` 0.82 → 0.21 s, `/cash/session` 0.93 → 0.29 s, `/auth/me` 0.42 → 0.23 s (mediana).
- **Pendiente:** confirmar `POST /sales` con ventas reales (aún no hubo ninguna en la revisión nueva). Quitar consultas redundantes dentro de `CheckoutService` y Redis quedan fuera.

### Sesión 2026-11-17 — Caja: la línea del folio de preventa enseña el precio pactado (PR #105, T-005) — rev tadaima-00146-zor

**Origen:** Pier reenvió de la tienda que una preventa «Booster Bundle Delta» ×2 con $400 de anticipo pedía $798 y «eran $700», y que «no dejaba cobrar».

> **PUNTO DE ROLLBACK:** revisión `tadaima-00144-doj`. **Sin migración**, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00144-doj=100 --project tadaimapos --region us-east1`

- **Diagnóstico (confirmado en prod, PREV-00100):** Caja sí restó el anticipo. El folio se apartó el 2-nov a precio NORMAL ($599 × 2 = $1,198 − $400 = $798); el cliente no está ligado a socio y el catálogo no cambió de precio (NORMAL $599 / SOCIO $550). Los $700 salen del precio socio. La línea decía «2 × $399» (lo que falta por pieza) y parecía el precio. «No dejaba cobrar» = botón en «Faltan $98» con $700 recibidos. La tienda lo liquidó el 17-nov 14:38 en $700 con descuento de $98 («ajuste»).
- **Línea del folio cargado:** «2 × $599 = $1,198 · − $400 anticipo» y el número grande se llama «Por cobrar» (`presaleLineBreakdown`, `lib/presaleDiscount.ts`).
- **Folio cargado + preventa nueva en la misma mesa:** el total sumaba la preventa nueva a precio completo aunque solo se cobra su anticipo; la pantalla pedía de más y el botón se bloqueaba. Ahora `computeLoadedFolioChargeAmount` (`lib/promo.ts`), igual a lo que cobra `handleCheckout`. El resumen separa «+ Items» de «+ Anticipo preventa nueva».
- **Validación:** vitest 919 ✓ (9 nuevas, vistas fallar antes); type-check 458 contra 455 de `main` (3 `TS18048 activeMesa` más, misma clase que ya arrastra `SellPage.tsx`). En local (SQLite) en navegador: folio de 2 × $599 con $400 → total $798; con descuento de $98 → $700; con una preventa nueva de anticipo $200 → $998 (antes $1,197). No se cobró de punta a punta en local.
- **En prod 2026-11-17 ~16:00 (Tijuana):** candidato y dominio `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401; bundle con «Anticipo preventa nueva». No probado en prod con sesión: lo prueba la tienda.
- **Pendiente:** que la tienda confirme si el cliente es socio y si apartaron $700 del cajón (el cobro sí está en el corte). El carrito guardado no se revalida contra el servidor antes de cobrar.

### Sesión 2026-11-16 (noche) — Excel de Reportes: negativos en rojo (Ruben, develop 1f7bf06) — rev tadaima-00144-doj

**Origen:** Ruben subió a `develop` un commit de formato del Excel de Reportes → Ventas.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00142-niz`. **Sin migración**, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00142-niz=100 --project tadaimapos --region us-east1`

- `excelTopTables.ts` / `excelVentas.ts`: utilidad por método, neto y utilidad de tarjeta, renglones del resumen, subtotal, utilidad final, «Neto Ingresos−Egresos» y «TOTAL FINAL» salen en ROJO cuando son negativos (antes siempre verdes). Solo cambia el color; montos y fórmulas iguales.
- `main` fast-forward a `develop` (1f7bf06).
- **Validación:** vitest 910 ✓; type-check 455 = `main`; `vite build` ✓. Candidato y dominio `/`, `/login`, `/caja`, `/reportes`, `/tadaimaus/` 200, API sin token 401; bundle nuevo con el cambio. No probado con sesión: el Excel lo revisa Ruben/la tienda.

### Sesión 2026-11-16 — «Revertir entrega» en Caja → Preventas + guía con el descuento (PR #101) — rev tadaima-00142-niz

**Origen:** el cajero buscaba el folio cobrado por error en Caja → Preventas → Liquidadas (caso PREV-00084) y esa tarjeta era solo de consulta. El PR estaba abierto desde el 14-nov y chocaba con `main` tras la entrega parcial (#99/#100) y el descuento (#104).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00140-fub`. **Sin migración**, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00140-fub=100 --project tadaimapos --region us-east1`

- **Caja → Preventas (Liquidadas y Apartadas):** botón «Revertir entrega» debajo de la tarjeta del folio, solo con piezas entregadas (`canRevertPresaleDelivery`). Abre el mismo modal del Historial.
- **Guía in-app:** Preventas con «Si no llegó todo el pedido», «Descuento a una pieza (llegó dañada)» (tope y ejemplo) y «Si se cobró o entregó por error» (revertir también quita el descuento); Caja, Ayuda, Glosario y tutoriales al día. Las capturas de la guía no se actualizaron.
- **Merge con `main`:** el único conflicto era de imports en `SellPage.tsx`.
- **Validación:** vitest 910 ✓ (contenido 65 ✓); type-check 455 = `main`; `vite build` ✓.
- **En prod 2026-11-16 (Tijuana):** candidato y dominio `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401; bundle con «Descuento a una pieza» y «Revertir entrega». No probado en prod con sesión: lo prueba la tienda.

### Sesión 2026-11-15 (b) — Descuento por pieza al liquidar una preventa (PR #104, T-003) — rev tadaima-00140-fub

**Origen:** la tienda pidió (audio de WhatsApp, T-003) poder hacer descuento a una preventa al liquidarla, por ejemplo si la pieza llega dañada, «casi como en Caja». Hasta hoy una pieza de preventa solo se podía quitar del carrito («No se la lleva hoy»).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00138-zij`. **Con migración** aditiva (`pre_sale_order_items.discount_*`, en 0/NULL para todo lo existente); el código anterior funciona con ella puesta, no hay que revertirla. Ojo: si se regresa a 00138 después de que la tienda haya dado descuentos, esas partidas volverían a contar a su precio bruto en total/saldo (el dinero cobrado no cambia).
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00138-zij=100 --project tadaimapos --region us-east1`

- **Caja:** menú ⋮ de una pieza del folio cargado → «Descuento»: el mismo modal de los productos ($ o %, por pieza o por línea, motivo y nota), sobre el precio pactado. **Tope: lo que le falta pagar a la pieza** (decisión de Joel: nunca sale dinero de la caja). La línea, el cobro del folio y el ticket salen con el neto.
- **API:** `PATCH /pre-sale-orders/{id}/status` acepta `item_discounts[]` (solo partidas de `item_ids`); el servidor calcula el monto y valida el tope con `App\Support\PresaleItemDiscount` (espejo de `presaleDeliveryCharge`). Sin `item_discounts`, igual que antes (app móvil).
- **Neto de la partida** = `quantity × unit_price − discount_amount`: total/saldo del folio, «pagado ≥ entregado», `/reports/pre-sales`, reparto de pagos, Reporte del Día, Ventas y Reportes. **Revertir la entrega quita el descuento** (decisión de Joel).
- **Revisión independiente:** quitar el descuento de una pieza de preventa la fusionaba con una venta normal del mismo producto (se salía del folio). Corregido con prueba.
- **Validación:** backend 994 ✓ en SQLite y Postgres 17 local; vitest 910 ✓; type-check 455 = `main`. En local (SQLite) en navegador: figura de $800 con $200 de anticipo, 20% por dañada → $440; 80% bloqueado (tope $600); revertir devolvió $640 y quitó el descuento.
- **En prod 2026-11-15 ~20:40 (Tijuana):** migración «DONE» en 0.9 s al arrancar el candidato; candidato y dominio: `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle con el texto nuevo del tope. No probado en prod con sesión: lo prueba la tienda.
- **Pendiente:** prueba en tienda; la guía in-app de preventas (rama del PR #101) no menciona el descuento.

### Sesión 2026-11-15 — Promo «Precio especial» (PR #102) + Reporte del Día con lo cobrado (PR #103) — rev tadaima-00138-zij

**Origen:** la tienda reportó por WhatsApp (T-001, T-002) que no podía poner precio fijo a ciertas piezas ($350, $450) ni un Buen Fin del 45% desde 1 pieza. Al probarlo salió que el Reporte del Día de Ventas sumaba el bruto e ignoraba promos y descuentos (T-004, ya existía). Joel pidió probarlo en local y publicarlo esa noche, con rollback si la tienda encuentra un error.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00134-doc`. **Con migración** aditiva (`product_promotions.price_mode` y `special_value`, NULL en las promos existentes); el código anterior funciona con ella puesta, no hay que revertirla. Ya había corrido en prod al arrancar el candidato `00137-nox` (tag `especial`).
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00134-doc=100 --project tadaimapos --region us-east1`

- **PR #102 — tipo de promo `special_price`:** desde 1 pieza, `price_mode = fixed` (precio final por pieza) o `percent` (1–99 %). No junta piezas entre líneas; una pieza que ya cuesta menos que el precio fijo no se re-precia. Socio → normal, stacking con descuento manual, vigencia, tienda, métodos de pago y prioridad igual que las demás promos. El mayoreo (2+ piezas) no cambia. Motor en `SaleCalculator::specialPricePerLine` y su gemelo en `saleCalc.ts`.
- **PR #103 — Reporte del Día (Ventas → Historial → Reporte):** Efectivo y Tarjeta suman el neto cobrado por línea (`saleItemRevenue`, la misma regla que Reportes); la comisión de terminal se reparte según lo cobrado; «P. Unit» = neto por pieza con el precio de lista tachado. Solo frontend.
- **Qué NO cambia:** el corte (`GET /reports/cash` lee `payments`), Reportes y el ticket. Los dos PR no comparten archivos.
- **Validación (rama `release/2026-11-15`, ambos PR juntos):** backend 984 ✓ en SQLite y en Postgres 17 local, vitest 900 ✓, `vite build` OK. En local (SQLite): venta en efectivo $1,899 bruto → $1,255 y venta con tarjeta $2,098 → $1,305 (Buen Fin 45% + precio fijo $350 ×2), comisión $45.68. El Reporte del Día da Efectivo $1,255 y Tarjeta $1,305 con comisión $45.68, igual que el esperado del corte (efectivo $1,255, tarjeta $1,305, total $2,560).
- **En prod 2026-11-15 ~19:25 (Tijuana):** smoke del candidato y del dominio OK (`/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle con `special_price` y «Precio de lista», «Nothing to migrate»). No probado en prod con sesión: lo prueba la tienda.
- **Pendiente:** la app móvil (Ruben) no conoce `special_price`: con un producto en esa promo la app calcula sin descuento y el servidor rechaza el cobro (422). Avisar a Ruben. T-003 (descuento al liquidar una preventa) sigue en diseño. Recargar con Ctrl+F5 por la caché PWA.

### Sesión 2026-11-13 (b) — «Revertir entrega» en Preventas → Folios para cualquier fecha (PR #100) — rev tadaima-00134-doc

**Origen:** duda del cliente tras el PR #99: «si se cobró por error, ¿dónde está el botón?». El botón de revertir vivía solo en Caja → Historial, que lista los folios con cobro de HOY: una preventa liquidada otro día (caso PREV-00084) no tenía botón en ninguna pantalla. La tarjeta de Caja → Preventas → «Liquidadas» es solo de consulta.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00132-qiq`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00132-qiq=100 --project tadaimapos --region us-east1`

- **Cambio:** Preventas → Folios tiene la columna «Corregir» con **Revertir entrega** en los folios con piezas entregadas (liquidados o con entrega parcial; `canRevertPresaleDelivery` en `lib/presaleLastDelivery.ts`). Abre el mismo modal que Caja (`CancelTicketModal`): deshace la última entrega y regresa ese cobro; el efectivo sale de la caja abierta de quien revierte. Solo frontend: el endpoint ya no dependía de la fecha y conserva sus reglas (alcance por tienda, caja abierta, tarjeta bloqueada).
- **Ojo con folios anteriores al registro de entregas (antes del 2026-11-13):** revertir regresa TODAS sus piezas a pendiente y devuelve el último pago del folio (salvo que sea el «Anticipo inicial»). El modal muestra el monto en «Salida estimada»: revisarlo antes de confirmar.
- **Validación:** vitest 878 ✓, type-check 455 = `main`, `vite build` OK. En local (SQLite) en Chrome: el botón sale en un folio con entrega parcial, revertir devolvió $800, el folio volvió a $600 de anticipo y el botón desapareció. Candidato y dominio: `/login` y `/tadaimaus/` 200, API sin token 401, bundle con los textos nuevos, «Nothing to migrate», sin errores en logs.
- **No probado en prod con sesión.** Recargar con Ctrl+F5 por la caché PWA.
- **Pendiente:** el historial del folio (`pre_sale_order_logs`) no se muestra en ninguna pantalla. La rama local `feat/preventas-reversas` toca el mismo panel (misma columna «Corregir»): habrá conflicto al unirla.

### Sesión 2026-11-13 — Preventas: entrega parcial elegida en Caja + reversa exacta de la entrega (PR #99) — rev tadaima-00132-qiq

**Origen:** la tienda preguntó cómo proceder con un folio de preventa de 3 productos distintos del que solo llegaron 2. Caja cobraba el saldo de TODO el folio y, al cobrar, el backend marcaba entregadas todas las partidas con catálogo llegado aunque el cajero las quitara del carrito (el folio podía quedar «Liquidado» con piezas sin entregar).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00130-rah`. **Con migración** (aditiva: tabla `pre_sale_deliveries`, `pre_sale_order_items.delivery_id`, `sale_cancellations.payment_snapshot`); el código anterior funciona con ella puesta, no hay que revertirla.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00130-rah=100 --project tadaimapos --region us-east1`

- **Entrega parcial:** Caja carga cada partida con lo que LE falta por cobrar (anticipo parejo por pieza, en centavos enteros: `lib/presaleAllocation.ts` → `presaleDeliveryCharge`). Menú ⋮ → «No se la lleva hoy» quita la línea, baja el cobro y la pieza conserva su anticipo y su saldo. Cobro y entrega van en UNA llamada (`PATCH /pre-sale-orders/{id}/status` con `item_ids` + `payment`); el servidor exige pagado ≥ total de partidas entregadas. Cada entrega queda en `pre_sale_deliveries` con su pago. Sin `item_ids`/`payment` el endpoint hace lo de siempre (app móvil). Se quitó de Caja el botón «✓ Entregado» por línea (entregaba sin cobrar).
- **Reversa exacta:** `liquidation_rollback` deshace la ÚLTIMA entrega y SU pago, no «el último pago» (con una liquidación de $0 devolvía el anticipo). Vale en folio liquidado o con entrega parcial. Folios sin registro de entrega: el último pago es la liquidación salvo que sea el «Anticipo inicial». Cancelar el folio completo se bloquea mientras tenga partidas entregadas. El pago borrado queda en `sale_cancellations.payment_snapshot` y la reversa en el historial del folio.
- **Cambios de comportamiento a propósito:** (1) el historial de Caja vuelve a mostrar el botón de revertir en folios LIQUIDADOS (estaba oculto desde 2026-06-13); (2) revertir una preventa ya NO suma stock: entregar nunca lo restaba, así que inflaba el inventario; (3) `delivered_count` del catálogo cuenta por partida entregada, no por folio cerrado.
- **Reporte de preventas:** el pago de una entrega se reparte primero a sus partidas (`delivery_payment_id`); los folios anteriores salen idénticos.
- **Revisión de código independiente:** 5 hallazgos corregidos con prueba antes del merge (cobro sin partidas que entregar, botón viejo por partida sobre una entrega registrada, candados folio → catálogo, «Liquidada» con el pago de otra visita, regla de folios viejos sin comparar relojes).
- **Validación:** backend 971 ✓ en SQLite y en Postgres 17 local; vitest 873 ✓; type-check 455 vs 456 de `main`; `vite build` OK. En local (SQLite) en Chrome: folio de 3 catálogos con 2 llegados y anticipo $600 → carga $800 + $300, quitar una línea baja el cobro a $800, cobrar deja el folio en «Listo» con 2 pendientes, segunda entrega por $300, revertir la última entrega devuelve $300 (salida de caja) y deja el anticipo y la primera entrega. Candidato y dominio: `/login` y `/tadaimaus/` 200, API sin token 401, bundle con los textos nuevos, migración «DONE» en 0.7 s, sin errores en logs.
- **No probado en prod con sesión:** el flujo con un folio real. Usar incógnito o recarga forzada por la caché PWA.
- **Pendiente:** el ticket no imprime «queda N pendiente»; el Reporte del Día de Ventas clasifica el folio entero por su estado (una entrega parcial sale como «anticipo» hasta que el folio cierra; los totales cuadran). Reversas de errores de usuario (anular un abono, reactivar un folio cancelado, deshacer «Llegó») programadas y con pruebas en la rama local `feat/preventas-reversas`, sin subir: Joel pidió sacar primero la entrega parcial.

### Sesión 2026-11-10 — Estadística por tienda y tomos + chips de tipo en Existencias (PR #98) — rev tadaima-00130-rah

**Origen:** Ruben subió a `develop` `0c0b3f8` («cambios en estadística y api para filtrar por manga»). Joel pidió bajarlo, revisarlo y publicarlo. `develop` iba 1 adelante de `main`, sin divergir.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00128-yuw`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00128-yuw=100 --project tadaimapos --region us-east1`

- **De Ruben:** Estadística filtra «Mangas» por `products.product_type='manga'` (antes solo veía los legacy por `manga_id`, casi nada) y tiene selector de tienda (`store_id`; no-admin queda en su tienda por `scopedStoreId`). Existencias por Tienda tiene chips Todos / Productos / Tomos / Paquetes (`product_type` en `GET /inventory/products-stock`), que también filtran el Excel.
- **Bug que se corrigió antes de publicar:** «Productos» exigía `product_type='product'`; los paquetes (`bundle`) y las líneas de productos borrados (sin fila en `products`) no salían en ningún filtro, solo en «Todos». Ahora «Productos» = todo menos tomos.
- **Ajustes:** Estadística usa `useStoresQuery` (no un query ad hoc con key `["stores"]`); el encabezado del Excel dice el tipo filtrado.
- **Limitación conocida:** un tomo ya borrado cae en «Productos» (`sale_items` no congela el tipo). La suma de los chips cuadra con «Todos».
- **Validación:** backend 955 ✓ en SQLite y Postgres local; la prueba nueva de top-products falla con el código de Ruben y contra `main`. Vitest 846 ✓, type-check 456 = `main`, `vite build` OK, el lint no sube. Local en Chrome: chip Tomos filtra lista y Excel; Estadística manda `store_id` e `item_type`, sin errores de consola. Candidate y dominio: `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle nuevo, «Nothing to migrate», sin errores en logs.
- **No probado en prod con sesión:** lo valida Ruben (incógnito por la caché PWA).

### Sesión 2026-11-04 — Excel de Existencias por Tienda de Ruben (PR #97) — rev tadaima-00128-yuw

**Origen:** Ruben subió a `develop` el botón **Excel** de Existencias por Tienda (`35bd377`). Joel pidió bajarlo, revisarlo y publicarlo. `develop` había divergido (le faltaba #95): entró por `release/2026-11-04` con merge.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00126-qoz`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00126-qoz=100 --project tadaimapos --region us-east1`

- **Bug que se corrigió antes de publicar:** el Excel pedía `per_page=5000`, pero `GET /inventory/products-stock` topaba en 200: bajaba solo 200 productos aunque el encabezado dijera el total real.
- **Fix:** tope a 1000 y `fetchAllProductsStock` (`lib/fetchAllPages.ts`) recorre todas las páginas: ~14 peticiones con 14k productos, contra el límite de 120/min por usuario. Desempate `products.id` para no repetir ni perder nombres iguales al paginar. Quita repetidos y avisa si el total no cuadra (una venta durante la descarga puede mover filas con orden por stock). Avisos si falla o no hay productos. Nombre del archivo con fecha de Tijuana.
- **Sin cambiar, para decidir:** el filtro por tienda cuenta solo Exhibición y las columnas suman Exhibición + Bodega; «Centro = 0» puede listar una fila con Centro = 5. La pantalla ya se comportaba así. Las preventas no salen en el Excel.
- **Validación:** backend 953 ✓ en SQLite y Postgres local, vitest 846 ✓, type-check 456 = `main`, `vite build` OK. La prueba del tope falla contra `main` (200 de 202) y la de desempate sin el `orderBy`. Descarga real en Chrome con SQLite local y 14,000 productos: 14 peticiones, 14,000 filas sin SKU repetidos, 5.3 s, 467 KB. Página de 1000: pico de ~56 MB (1,250 productos sembrados, 2 tiendas) contra 512 MB de prod. Candidate y dominio: `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle con los textos nuevos, «Nothing to migrate», sin errores en logs del candidato.
- **No probado en prod:** la descarga con sesión real y el catálogo completo. Usar incógnito o recarga forzada por la caché PWA.

### Sesión 2026-11-03 (d) — El lector de Caja recortaba códigos (PR #95) — rev tadaima-00126-qoz

**Origen:** Tadaima Centro mandó foto y mensaje: «se queda el dragón y no siempre registra los productos que escaneamos… al escanearlo varias veces de la nada agarra». En la foto el buscador tenía `060913035` y el código real era `7503060913035`.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00124-bov`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00124-bov=100 --project tadaimapos --region us-east1`

- **Causa:** el detector global del lector (`useBarcodeScanner`, activo cuando el cursor no está en el campo de producto) medía el intervalo entre teclas con `performance.now()` al PROCESAR cada tecla; un re-render de Caja entre dos teclas abría un hueco > 35 ms, hacía `reset()` y mandaba el resto como código → «Sin coincidencias». El Charizard no es un loader: es el fondo nítido con el carrito vacío. Agravantes: dedupe de 3 s registrado antes de consultar (re-escaneo ignorado en silencio), sin indicador de búsqueda, error de red = «sin coincidencias», y el código fallido se quedaba en el campo (el siguiente escaneo se concatenaba).
- **Fix:** heurística pura en `landing/src/lib/scanBurst.ts` (16 tests): tiempo = `ev.timeStamp`, 100 ms entre teclas fuera de un input / 40 ms dentro, flush por tiempo 400 ms, `incomplete` → «Lectura incompleta del lector» (nunca se busca un código recortado; toast por default en todas las pantallas que usan el hook), `carry` cuando el foco entra al campo a mitad de la ráfaga, Shift no rompe la ráfaga. `handleScannedCode`: dedupe solo de escaneos resueltos, «Buscando …» con spinner mientras consulta (`networkMode: 'always'`), aviso de conexión aparte, «Sin coincidencia exacta» deja el código seleccionado, el listado filtra también por barcode. Regla en `AGENTS.md` §5 Frontend.
- **Validación:** vitest 844 ✓, type-check 456 = `main`, `vite build` OK, lint limpio en lo nuevo; navegador con emulador del lector (foco en body, pausa de 80 ms a mitad, foco entrando al campo con y sin Shift, foco en efectivo, código inexistente dos veces, backend caído). Revisión de código: 1 HIGH + 3 MEDIUM corregidos antes del merge. Candidate: `/`, `/login`, `/caja`, `/tadaimaus/` 200, API sin token 401, bundle con los textos nuevos, «Nothing to migrate». Tras promover: smoke igual en el dominio.
- **No probado en prod:** el lector físico en tienda. La tienda debe cerrar Caja y volver a entrar (o Ctrl+F5) por la caché PWA.

### Sesión 2026-11-03 (c) — Hora de Tijuana en el detalle del corte (PR #92) — rev tadaima-00124-bov

**Origen:** al probar Ingresos en local, un movimiento de la 1:23 p.m. salía como 9:23 p.m. al desplegar un corte. Joel pidió subir el arreglo.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00122-dum`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00122-dum=100 --project tadaimapos --region us-east1`

- **Causa:** `ReportsController::cashDetail` arma `movements`, `pre_sale_payments` y `supply_purchases` con `DB::table`, que devuelve `created_at` como texto sin zona; `new Date()` lo tomaba como hora local. Ahora van en ISO 8601 UTC (`rawUtcToIso`). Sin cambios en el frontend.
- **Confirmado en prod por SQL de solo lectura:** la base está en UTC, las tres columnas son `NOT NULL` y sin nulos, y en 63 preventas de 14 días el primer cobro coincide con la creación del folio (±2 s). Las horas guardadas no se tocan: solo cambia cómo se envían.
- **Validación:** backend 951 ✓ en SQLite y Postgres local sobre el merge con `main` (`CashDetailTimezoneTest` nueva). Candidate: «Nothing to migrate», `/`, `/login`, `/tadaimaus/` 200, `/reports/cash/{id}/detail` 401 sin token.
- **No probado en prod con sesión:** abrir un corte real y ver la hora; Joel lo revisa en Cortes de Caja.

### Sesión 2026-11-03 (b) — Huecos de Ingresos y aislamiento de insumos por tienda (PR #91) — rev tadaima-00122-dum

**Pedido Joel:** arreglar los huecos que quedaron de la revisión del módulo Ingresos y subirlos con el mismo proceso.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00120-woy`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00120-woy=100 --project tadaimapos --region us-east1`

- **Ingresos:** el admin sin tienda elegida cuenta la de su caja; corte y logs con el tipo legible («Comisión/Servicio»); con rango de fechas `/income-movements` trae hasta 5,000 (sin rango, 200) y el historial filtra en el servidor; una caja vieja ya no recibe ingresos (`CashRegisterSession::staleSince()`, la regla de ventas en un solo lugar).
- **Borrar corte:** la vista previa enseña los ingresos, `expected.incomes` es requerido y `archive.incomes` los respalda en `system_logs`.
- **Bug nuevo:** una nota de 255 caracteres reventaba la entrada del corte en Postgres (`cash_movements.description` es string(255)); ahora se recorta solo ahí.
- **Insumos:** el gerente queda anclado a su tienda en `/supplies/movements` (403 si pide otra) y en `/reports/supplies`; el cajero también en el reporte. Un cajero con `store_id` ajeno en movimientos NO recibe 403 a propósito: queda anclado a lo suyo (`WholeStoreReportScopeTest`).
- **Cambia para el equipo:** los gerentes dejan de ver registros y gasto de insumos de otras tiendas, y los registros viejos de «toda la empresa».
- **Validación:** backend 948 ✓ en SQLite y Postgres local, vitest 828 ✓, `vite build` OK, sin errores de tipos nuevos. Local con base temporal: historial por fechas, tienda del admin, etiqueta en el corte y borrar corte con respaldo. Candidate: «Nothing to migrate», `/`, `/login`, `/tadaimaus/` 200, rutas con token 401, bundle con el modal nuevo. Tras promover: smoke igual en el dominio.
- **No probado en prod:** registrar o borrar un ingreso real y borrar un corte con ingresos (regla de oro 1). Sigue pendiente la prueba en tienda de ingresos y Excel del corte.
- **Aparte:** el detalle del corte mostraba la hora de movimientos en UTC; se arregló en la entrada de arriba (PR #92).

### Sesión 2026-11-03 — Módulo Ingresos de Ruben + arreglos de revisión (PR #89) — rev tadaima-00120-woy

**Pedido Joel:** bajar lo que subió Ruben a `develop` y deployarlo directo a prod, con rollback y revisando que no truene nada de lo que ya existe. `develop` iba 14 adelante y 44 atrás de `main`: entró por merge en `release/2026-11-03`, sin conflictos.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00118-fos`. Las 2 migraciones solo crean `income_movements` (batch 17); la revisión anterior la ignora y no hay que revertirlas.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00118-fos=100 --project tadaimapos --region us-east1`

- **De Ruben:** pantalla `/ingresos`, API `/income-movements`, tabla `income_movements` con método de pago, ingresos en KPI y Excel de Reportes (tablas nuevas y Preventas antes de Manga). Solo el efectivo crea `cash_movement` y mueve el esperado del corte. Quitó el botón PDF de Reportes: Joel decidió dejarlo así (`exportPdf.ts` sigue en el repo).
- **Arreglado antes de subir:** (1) el Excel del corte tronaba porque `buildCashCloseReport` no mandaba `incomeMovements`; ahora los trae. (2) Borrar un ingreso siempre daba 404: la ruta usaba `{income_movement}` y el controlador `$movement`; la prueba de Ruben llamaba al servicio y no lo veía. (3) Un gerente leía ingresos de otras tiendas. (4) Registrar no dejaba log; se agregó `income_movement.created` y las dos actions al catálogo de Actividad (grupo `caja`). (5) El bloque de Efectivo del Excel perdía Egresos y Total efectivo con egresos en $0; regresan.
- **Validación:** backend 937 ✓ en SQLite y Postgres local, vitest 828 ✓, `vite build` OK, sin errores de tipos nuevos. Local con base temporal: registrar, historial, borrar y KPI de Reportes, y gerente con 403 en tienda ajena. Candidate: migraciones DONE, `/`, `/login`, `/tadaimaus/` 200, `/income-movements` 401 sin token (404 en la revisión vieja). Tras promover: sin errores ni 5xx en los primeros minutos con tráfico real.
- **No probado en prod:** registrar o borrar un ingreso real, ni descargar el Excel del corte con ingresos (regla de oro 1: sin datos de prueba en prod). `income_movements` tenía 0 filas al deploy. Falta la prueba en tienda.
- **Huecos que quedan:** borrar un corte no guarda snapshot de sus ingresos; `/income-movements` topa en 200 filas sin avisar y el historial filtra fechas en el navegador; en el corte la entrada se lee «Ingreso: service_fee»; lo que registra un admin queda sin tienda y no sale al filtrar por tienda; una caja de 12 h o más puede recibir ingresos; el gerente tampoco tiene límite de tienda en `/supplies/movements` (ya estaba).

### Sesión 2026-11-02 — Regalos en Actividad: quién dio qué (PR #87) — rev tadaima-00118-fos

**Pedido Joel:** saber quién dio cada regalo de Caja desde el panel admin, con filtro.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00116-qut`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00116-qut=100 --project tadaimapos --region us-east1`

- `GiftAudit`: `sale.gift` por línea regalada y `sale.gift_cancelled` al cancelarla (producto, cantidad, valor, costo real, venta, tienda, nota). Grupo y chip **Regalos** en Actividad; con el filtro de usuario se ve quién dio qué.
- El filtro de tienda de Actividad ahora también encuentra los regalos (`meta.store_id`); los demás logs siguen fuera porque no guardan tienda.
- Ventas: la etiqueta dice «Regaló {nombre}» (`gift.given_by`).
- Validación: backend 916 ✓ (`ActivityGiftLoggingTest` 9 nuevos), Postgres 17 local ✓ en regalos/Actividad/cancelaciones, vitest 825 ✓, `vite build` OK. Local: regalo desde Caja y chip Regalos muestra solo ese renglón. Candidate: `/`, `/caja`, `/tadaimaus/` 200, API 401 sin token, sin errores en logs. Promovida al 100%.
- Al deploy, `sale_gifts` en prod tenía 0 registros: el botón aún no se usa en tienda; falta probar ticket con QZ, corte y Excel con un regalo real.

### Sesión 2026-11-02 — Actividad cubre promos, usuarios, clientes, configuración, catálogo online, apartados y caja (PR #85) — rev tadaima-00116-qut

**Pedido Joel («dale para tener visión de todo»):** tras tapar preventas, un barrido de todos los controllers mostró que promos, usuarios y roles, clientes y crédito, tiendas/bodegas/terminales/métodos de pago, proveedores e insumos, el catálogo online, los apartados y abrir/cerrar/mover caja no dejaban `system_logs`.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00114-jar`. Sin migraciones ni cambios de API.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00114-jar=100 --project tadaimapos --region us-east1`

- `backend/app/Support/ModelAudit.php`: receta única — `snapshot()` antes del `update()`, `updated()` escribe el diff antes→después y **sin cambio real no escribe**; `created()`/`deleted()` guardan la foto. Nunca entran `password`/`password_enc`/tokens (usuarios: solo `password_changed`). 48 actions nuevas tituladas en `ActivityGroups::LOG_ACTIONS`; `logTitle` enumera campos para cualquier `.updated`; etiquetas en español para los campos nuevos.
- Grupos nuevos del feed (chips): `apartado`, `promo`, `cliente`, `usuario`, `catalogo`, `config`, con espejo en `landing/src/lib/activityFormat.ts` y `packages/api/src/activity.ts`. Controllers tocados: Promotions, ProductPromotions, User, Role, Customer, Store, Warehouse, Terminal, PaymentMethod, Suppliers, Supplies (catálogo y cada registro con origen del dinero), Catalog (online), Layaway, CashRegister.
- Validación: `ActivityCoverageTest` 7 ✓ (uno por módulo + uno que exige que toda action apunte a un grupo conocido); suite backend 907 ✓ / 4,288 aserciones; `activityFormat`/`activityParams` 20 ✓; tsc sin errores nuevos. Candidate: `/login` 200, API 401 sin token, bundle `index-zkiIHZFc.js`. Promovida al 100% (con OK de Joel); no se probó en el navegador contra prod. Aplica solo de ahora en adelante.
- **Queda sin pantalla:** el historial interno de cada folio de preventa (`pre_sale_order_logs`) y de cada apartado (`layaway_logs`) existe en la base pero no se muestra en la UI.

### Sesión 2026-11-01 (b) — Rastro de catálogos, cupos, «llegó» y entrega de partidas en Actividad (PR #82) — rev tadaima-00114-jar

**Origen:** el caso Delta Reign dejó ver que editar catálogos y cupos de preventa no dejaba `system_logs` (la edición de cupos de Macro de ese día solo se atribuyó por IP en Cloud Run).

> **PUNTO DE ROLLBACK:** revisión `tadaima-00112-xen`. Sin migraciones ni cambios de API.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00112-xen=100 --project tadaimapos --region us-east1`

- `backend/app/Support/PreSaleAudit.php` escribe `pre_sale_catalog.created` / `.updated` (solo con cambio real; `changes` y `store_limits` con antes/después) / `.status_changed` y `pre_sale_order_item.delivered` / `.reverted`. «Llegó» pasa los folios a listo uno por uno, en transacción y con su `PreSaleOrderLog` (antes un `update` masivo sin rastro). Las 5 actions tituladas en `ActivityGroups` (grupo «preventa»): se ven en Actividad sin tocar el front.
- Validación: `ActivityPreSaleLoggingTest` 6 ✓ y suite de preventas 69 ✓ en local. Candidate: `/login`, `/tadaimaus/` 200, API 422 sin credenciales, `/activity` 401 sin token, sin errores en el arranque. Promovida al 100%; falta que Joel edite un cupo y lo vea en Actividad.

### Sesión 2026-11-01 — Abono de preventa repartido parejo por pieza (PR #81) — rev tadaima-00112-xen

**Reporte del cliente:** en Delta Reign cada pieza se apartó con $200, pero el reporte decía que la Booster Box de Macro (10 apartadas) llevaba **$3,360.59** abonados en vez de $2,000; sospechaban que «le movieron el costo».

> **PUNTO DE ROLLBACK:** revisión `tadaima-00110-yaf`. Sin migraciones ni backend, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00110-yaf=100 --project tadaimapos --region us-east1`

- **Diagnóstico (prod, solo lectura):** los pagos, la caja y los totales estaban bien (22 folios de Booster Box, todos a $200 por pieza; costo $2,151 sin cambios). Los pagos viven por folio y `buildReportData.ts` repartía cada anticipo entre las líneas **según el precio**: de un anticipo de $600 por ETB + Bundle + Box, la Box ($2,800) se llevaba $377.78 y el Bundle $74.18. Reproducido en SQL al centavo. El «Costo Unitario» $336.06 era abono ÷ piezas (modelo del dueño para apartadas), no el costo real.
- **Fix:** `lib/presaleAllocation.ts` reparte cada pago parejo por pieza con tope en lo que falta por cubrir de cada línea, en orden cronológico (al liquidar cada línea queda exacta a su precio; sobrepago y folio en $0 se reparten por pieza). La usan los 4 puntos del reporte (tabla de productos, `buildPresaleRows`, `buildPresaleRowsByMethod`, `buildPresaleFolioRows`): pantalla, Excel y PDF. Macro: Box $3,360.59 → $2,000, Bundle $3,142.83 → $4,400, ETB $3,696.57 → $3,800; totales iguales.
- Validación: `presaleAllocation.test.ts` 12 ✓ + `buildReportData.presaleAllocation.test.ts` con los 10 folios reales de Macro (sin datos de cliente) 6 ✓; vitest 822 ✓; tsc y eslint limpios en lo nuevo. Candidate: `/login`, `/tadaimaus/` 200, API 422 sin credenciales, bundle con el reparto nuevo. Promovida al 100%; no se abrió el reporte en el navegador contra prod (requiere cuenta de Joel): lo revisa Joel (incógnito por la caché PWA).
- **Huecos vistos, sin tocar:** crear/editar catálogos y cupos, el paso masivo a «listo» y entregar una partida suelta no dejan `system_logs` (el 2026-11-01 13:54 Tijuana alguien recreó los cupos de Macro y solo se ve por IP en Cloud Run). La columna «Costo Unitario» de apartadas sigue siendo abono ÷ piezas (ahora $200) y confunde.

### Sesión 2026-10-31 — Botón «Regalo» por línea en Caja (PR #79) — rev tadaima-00110-yaf

**Pedido Joel / cliente (punto 3 «Botón de Regalo»):** marcar piezas como regalo en Caja para que la venta registre precio y costo 0 y no meta ruido en los reportes; el costo del inventario no cambia.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00108-pih`. Migración aditiva `2026_10_31_000001_create_sale_gifts_table` (tabla nueva, la versión anterior la ignora): no estorba al revertir.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00108-pih=100 --project tadaimapos --region us-east1`

- **Modelo** (decisión Joel: tabla aparte): `sale_gifts` 1:1 con `sale_item_id` (`list_price`, `unit_cost`, `quantity`, `note`, `authorized_by`, `store_id`). La línea queda en `sale_items` con price/total/**cost = 0** (nunca NULL: los reportes caerían a `products.cost`), así todos los reportes cuadran sin tocar sus consultas. Stock se descuenta normal.
- **Checkout:** `items.*.is_gift` + `gift_note` (solo `calc_version: 2`; app móvil igual). Caja manda el precio de catálogo y se valida igual. Regalo fuera de promos (`SaleCalculator` / `saleCalc.ts`) y de las restricciones de método de pago. Venta 100% regalo = pago Efectivo $0 (único pago en $0 permitido). Cualquier rol.
- **Cancelación:** si solo quedan regalos la venta queda `partial` (antes `full` con piezas fuera); `sale_gifts.quantity` sigue la línea; snapshot con `is_gift`.
- **UI:** menú ⋮ → «Regalo» (`LineGiftModal`, separa piezas como el descuento); etiqueta «Regalo» en Caja, Historial, Ventas, corte y los 3 tickets («★ REGALO»); renglón aparte «(Regalo)» en Ventas/Excel, Estadística, Reporte del Día y `top-products` (`is_gift`).
- Validación: `GiftLineCheckoutTest` 10 ✓ (también en Postgres 17 local), suite backend 890 ✓ + 4 fallas preexistentes en `main` (3 `FullSalesQATest`, 1 `StoreScopeEnforcementTest`), vitest 804 ✓, `vite build` OK. Local: venta mixta $1,350 con 1 cable regalado y venta 100% regalo $0. Candidate: `/`, `/caja`, `/tadaimaus/` 200, API 401 sin token, migración DONE en el arranque. Promovida al 100%; falta que el equipo pruebe en tienda (incógnito por la caché PWA).
- Follow-up: reporte «cuánto regalamos» = Σ `sale_gifts.quantity × list_price` / `× unit_cost`.

### Sesión 2026-10-30 — Excel de Ventas: Preventas antes que Manga en el Resumen (Ruben, PR #77) — rev tadaima-00108-pih

**Pedido Joel:** bajar y validar el cambio de Ruben para deployar.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00106-nug`. Sin migraciones, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00106-nug=100 --project tadaimapos --region us-east1`

- Commit de Ruben `78c2d66` («ordenamiento de exel», en `develop`) traído a `main` con cherry-pick: `develop` estaba 20 commits atrás de `main`, pero el archivo no había cambiado desde su base, así que entró sin conflicto.
- `excelVentas.ts` → `drawResumen`: en cada método del Resumen el orden queda Regular → **Preventas** → Manga (antes Preventas iba al final). El subtotal suma las filas por referencia, así que los totales no cambian.
- Test nuevo en `excelVentas.test.ts` que fija el orden (falla con el código anterior). Vitest 793 ✓, `vite build` OK.
- Candidate: `/`, `/login`, `/tadaimaus/` 200, API 401 sin token. Promovida al 100%. El Excel lo revisa Joel en prod (incógnito por la caché PWA).

### Sesión 2026-10-29 (b) — Módulo Actividad (solo admin) + huecos de registro (PR #75) — rev tadaima-00106-nug

**Pedido Joel:** módulo nuevo solo para admin con los logs de actividad: que Pier pueda filtrar y buscar por producto o por cajero, porque no sabía quién modificaba el stock de un producto ni qué había pasado con uno o varios productos. Revisado primero en local con datos reales y pulido antes del deploy.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00104-riz`. Migración aditiva de 2 índices (`inventory_movements(user_id, created_at)`, `system_logs(user_id, created_at)`): no estorba al revertir.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00104-riz=100 --project tadaimapos --region us-east1`

- **Diagnóstico (prod, solo lectura):** `system_logs` 13.5k filas y `inventory_movements` 19.7k; los ajustes de stock sí quedaban con quién y cuándo, pero 3,696 de 5,476 `product.updated` traían `changes: []` (no se registraban precios), el stock de **tomos** no dejaba rastro y 6,625 de 9,755 ajustes desde el 1-oct eran "0 → 0" (el modal de editar producto manda todos los almacenes).
- **Administración → Actividad** (`TabActividad`, `/admin?tab=actividad`): feed unificado movimientos + bitácora con filtros por rango (día de negocio, default Hoy), producto (buscador, varios), usuario, tienda, chips de tipo y texto; resumen (quién más movió, productos más tocados: top 5 fijo, clic = filtra); ficha del producto con stock actual por tienda; historial de la persona; detalle legible ("10 → 8 (−2) · Tadaima CENTRO", "Precio Normal: $980 → $1,100"); export CSV. Decisiones de Joel: la pestaña **entra vacía** (nada se consulta hasta dar «Filtrar»), chips apagados = todos los tipos, producto/usuario/tienda aplican al momento, velo «Filtrando…» / «Actualizando nuevos registros…». Filtros en la URL (`go=1` arma la consulta).
- **Backend:** `GET /activity`, `/activity/summary`, `/activity/export` (`ActivityController`, `ActivityFeedService` UNION ALL portable PG/SQLite, `ActivityGroups`, `ActivityFilters`, `ActivityIndexRequest`, `DateRange::businessDayExpr`). `GET /logs` ahora solo admin. Ruido oculto por default (0→0, `qz_print_*`, log `inventory.adjusted` duplicado).
- **Huecos tapados** (sesión paralela): `StockAdjustmentService::setAbsolute` unifica `PUT /inventory` y `PUT /manga-inventory` (tomos con rastro; sin cambio real no escribe nada); `ProductAuditSnapshot` mete precios, métodos de pago y categorías al diff de `product.updated`/`manga.updated`; precios por tienda dejan `product.store_price_updated/removed`.
- `UserResource`: una copia de contraseña cifrada con otra APP_KEY ya no tumba el login (`password_plain` null). Entorno local `prodro` (`ReadOnlyDatabase`, solo `APP_ENV=prodro`) documentado en `AGENTS.md` §6.
- Validación: SQLite 884 ✓ (`ActivityFeedTest` 15 + `ActivityLoggingTest` 8 nuevos), `ActivityFeedTest` en Postgres 17 local ✓, vitest 792 ✓ (19 nuevos), `vite build` OK, lint limpio en lo nuevo. Candidate: `/` 200, `/up` 200, `/api/v1/activity*` y `/logs` 401 sin token, migración `2026_10_29_000001` DONE en el arranque (índices confirmados en Supabase), bundle con la pestaña. Promovida al 100%; `tadaimamexico.com` sirve `index-DEFo1T_n.js`.
- Follow-up: `inventory_movements.product_id/user_id` son `cascadeOnDelete` (borrar producto/usuario borra su historial; queda el log con snapshot) → pasar a `nullOnDelete` + columnas snapshot.

### Sesión 2026-10-29 — Ventas: todas las páginas + buscador por snapshot (PR #73) — rev tadaima-00104-riz

**Pedido Joel:** la cajera de Centro reportó que en Ventas "no encuentra algunas ventas ni por nombre ni por código de barras" (caso: DBS premium card collection, SKU 810059789340). Ruben quería ver cuánto se vendió, cuánto entró y cuándo.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00102-qoy`. Sin migraciones, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00102-qoy=100 --project tadaimapos --region us-east1`

- **Diagnóstico (prod, solo lectura):** las ventas y el stock del producto cuadran exacto (16 entradas; 10 sueltas vendidas, 1 en paquete, 3 en paquetes en stock, 2 en Macro). No faltaba nada.
- **Causa:** `SalesPage` pedía UNA página de `GET /sales` (tope 100, orden `sold_at` desc) y el buscador de Lista de Ventas / Por Producto filtraba en el cliente solo esas 100. Centro hace ~49 ventas/día: cualquier rango de más de ~2 días cortaba sin aviso (también los totales del Reporte del Día de esa pantalla). Reportes, Historial y corte ya usaban `fetchAllSales`.
- `af53abf`: `useSalesQuery` → `fetchAllSales` (misma forma de respuesta; `optimisticSale.ts` sigue igual). Nuevo `lib/salesSearch.ts`: el buscador compara nombre/SKU actuales Y el snapshot de la línea (`product_name`/`product_sku`), sin acentos, mayúsculas ni espacios sobrantes (`normalizeSearchText`). Tests `salesSearch.test.ts`.
- Validación: vitest 773 ✓ (8 nuevos), type-check sin errores nuevos (452 preexistentes), `vite build` OK; local con 232 ventas en el mes pidió `page=1,2,3` y encontró el ticket del inicio del mes. Candidate `/`, `/login`, `/tadaimaus/` = 200, API 422 sin datos. Promovida al 100%; `tadaimamexico.com` ya sirve el bundle `index-H_gVWO7q.js`.
- Mensaje a la tienda: no es caché ni hay que recargar; ya pueden buscar con rangos largos (incógnito o recarga forzada por la caché PWA).

### Sesión 2026-10-26 (b) — Traslados entre tiendas ajenas (Ruben, PR #71) — rev tadaima-00102-qoy

**Pedido Joel:** bajar el nuevo cambio de Ruben y deployar.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00100-tis`. Sin migraciones, solo backend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00100-tis=100 --project tadaimapos --region us-east1`

- `7909cc6` (Ruben): un gerente puede solicitar traslados entre cualquier par de tiendas, aunque la suya no sea origen ni destino (el cajero sigue en 403).
- `6231b1b` (Ruben): el gerente que CREÓ el traslado lo ve en su lista y lo completa aunque sea entre tiendas ajenas. Un gerente ajeno que no lo creó sigue en 403.
- `backend/AGENTS.md` actualizado con la regla nueva.
- Validación: SQLite 861 ok, Postgres (traslados) 23 ok; candidate `/`, `/tadaimaus/` = 200, API 401 sin token. Promovida al 100%.

### Sesión 2026-10-26 — Traslados: origen = tienda, piso primero y luego bodega (Ruben, PR #69) — rev tadaima-00100-tis

**Pedido Joel:** bajar el cambio de Ruben (backend que usa también la app móvil) y deployar.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00098-wid`. Sin migraciones.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00098-wid=100 --project tadaimapos --region us-east1`

- `d649b4f` (Ruben): `TransferService::complete` descuenta del piso (Exhibición) de la tienda origen y lo que falte de Bodega, un movimiento por almacén; el error de stock trae desglose piso/bodega. `TransfersPage` agrupa el origen por tienda y el destino siempre es el piso.
- Fix nuestro: un renglón negativo cuenta como 0 (si no, `fromPiso` negativo descuadraba). Test nuevo `TransferPisoBodegaTest` (4 casos).
- Prod antes del deploy: 0 traslados pendientes con origen Bodega (los 2 pendientes salen de piso).
- Validación: SQLite 861 ok, Postgres (traslados) ok, vitest 764 ok; candidate `/`, `/tadaimaus/` = 200, API 401/422 sin token. Promovida al 100%.

### Sesión 2026-10-25 (b) — Ticket: "Toda venta es final" (Ruben, PR #67) — rev tadaima-00098-wid

**Pedido Joel:** bajar los cambios de Ruben, validar, deployar y PR.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00096-roh`. Sin migraciones, solo frontend.
> `gcloud run services update-traffic tadaima --to-revisions tadaima-00096-roh=100 --project tadaimapos --region us-east1`

- `f85b1cd` (Ruben): leyenda "Toda venta es final / No hay cambios ni devoluciones" en el ticket de venta nueva (`SellPage.tsx`).
- `7cbfb17`: la misma leyenda en la reimpresión (`SalesPage.tsx`). El corte no la lleva (no es venta).
- Validación: vitest 764/764, `vite build` OK, bundle con la leyenda; candidate `/`, `/login`, `/tadaimaus/` = 200, API 401 sin token. Promovida al 100%.

### Sesión 2026-10-25 — Traslados: también los completa el gerente de la tienda origen (Ruben, PR #65) — rev tadaima-00096-roh

**Pedido Joel:** bajar los cambios de backend de Ruben (`develop`) y deployarlos.

> **PUNTO DE ROLLBACK:** revisión `tadaima-00094-niw`, `main` en `fa96ef0`. Sin migraciones.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00094-niw=100 --project tadaimapos --region us-east1
> ```

**Qué entró** (PR #65, merge `be5db00`):
- `PUT /transfers/{id}/complete`: admin o gerente de la tienda ORIGEN o DESTINO (antes solo destino).
- Ruben lo había abierto a cualquier gerente; decisión Joel: un gerente de una tercera tienda sigue en 403 (`canAccessTransfer`).
- El rename `fromWarehouse`/`toWarehouse` de Ruben se revirtió (rompía la pantalla de Traslados); el JSON sigue en snake_case.
- UI: el botón Recibir aparece también al gerente de origen (`TransfersPage.tsx`).

**Pruebas:** `php artisan test` 857 ✓, vitest 764 ✓; candidate: `/` 200, `/api/v1/transfers` 401, `/tadaimaus/` 200.

---

### Sesión 2026-10-22 — Estadística mejorada + aviso de componentes sin costo en Paquetes (Ruben, PR #64) — rev tadaima-00094-niw

**Pedido Joel:** bajar el update nuevo de Ruben (`develop`), verificarlo y deployarlo.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00092-joc`, `main` en `1f8e01b`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00092-joc=100 --project tadaimapos --region us-east1
> ```

**Qué entró** (PR #64, merge `3365f99`):
- **Estadística** (Ruben, solo frontend):
  - orden por columna, que hace el servidor (`sort_by`/`sort_dir`, límite 500);
  - clic en un renglón lo apaga del resumen y la basura lo quita de la lista;
  - buscador multi-select para fijar productos;
  - tarjeta "Productos" y botón "volver arriba".
  - `ReportsController` queda igual a prod: el merge `eb26595` de Ruben integró las correcciones del PR #63.
- **Paquetes** (Ruben, `6bac026` y `57315a9`):
  - `has_cost` (sí/no, sin monto) en `ProductLightResource` y en los componentes de `BundleResource`,
    visible para todos los roles, como el filtro `?no_cost=1` de `/products`. El monto sigue gateado por `canViewCost`.
  - En el paso 3 del asistente sale un aviso amarillo con los componentes sin costo. Se puede continuar.
- **Pruebas** (`1ec7aaf`):
  - `BundleHasCostTest`, que falla con los Resources de `main`;
  - `bundleDraft.test.ts` con `hasCost`. Las 2 de `toDraftComponent`/`draftFromBundle` fallaban porque
    comparan el objeto exacto, no por un bug.

**Verificado:**
- Backend SQLite 854 OK.
- Postgres 17 local 854 OK.
- Vitest 764 OK.
- `vite build` OK; type-check 451 errores, los mismos que `main`.

**QUÉ PROBAR EN PROD (incógnito):**
- Estadística: ordenar por columnas, apagar y ocultar renglones.
- Paquetes → Nuevo con un componente sin costo: en el paso 3 sale el aviso amarillo.

**Deploy (2026-10-22 ~14:08 Tijuana) — rev tadaima-00094-niw (rollback `tadaima-00092-joc`).**
- Candidato sin tráfico desde un worktree limpio en `3365f99`.
- `Nothing to migrate`, 0 errores en el log.
- Smoke en el candidato y luego en `https://tadaimamexico.com`:
  - `/login`, `/estadistica`, `/paquetes` y `/tadaimaus/` 200;
  - `/api/v1/reports/top-products`, `/bundles`, `/products` y `/auth/me` sin token 401;
  - bundle `index-DKaTMcJm.js`, con los textos nuevos.
- **No hubo prueba con sesión en prod.**
- `develop` igualado a `main`: Ruben debe hacer `git pull` antes de volver a subir.

---

### Sesión 2026-10-21 — Pantalla Estadística (Ruben) + correcciones de costo y fotos (PR #63) — rev tadaima-00092-joc

**Pedido Joel:** revisar lo que Ruben subió a `develop`, bajarlo y deployarlo a prod.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00090-wur`, `main` en `34bb75f`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00090-wur=100 --project tadaimapos --region us-east1
> ```

**Qué entró** (PR #63, merge `67e6924`):
- **De Ruben** (`84a0ff8`, `83eb79b`): pantalla **Estadística** (`/estadistica`, solo admin, grupo Ventas). Usa
  `GET /reports/top-products`, ahora con `image_url`, `unit_price`, `unit_cost`, búsqueda, categoría, tipo,
  `sort_by`/`sort_dir` y límite hasta 500.
  - Un renglón por producto + precio + costo, **a propósito** (Ruben): socio vs normal y el costo real
    de cada compra cambian la utilidad. La pestaña "Top productos" de Reportes está oculta, así que no
    cambia ninguna pantalla existente.
- **Correcciones** (`8688247`), sin cambiar lo que ve el admin:
  - `unit_cost` solo para admin o `can_view_cost` (ADR-015). El endpoint no tiene gate de rol y un gerente
    o cajero lo recibía por API. Sin permiso tampoco se ordena por costo o utilidad.
  - La foto se busca aparte. El JOIN a `product_images` duplicaba renglones (unidades y total al doble)
    cuando 2 fotos empatan en `sort_order`; subir foto siempre guarda 0. En prod había 4 productos así.
  - `sort_by=utilidad` daba error SQL en Postgres (alias dentro de una expresión del ORDER BY). Productos
    + mangas se reordenan y se cortan juntos.
  - Búsqueda con `whereLike(caseSensitive: false)`; "hoy" de la página en día de negocio (Tijuana).
- Prueba: `TopProductsReportTest` (5). Falla con el controller de `develop` (fotos y costo en SQLite, y
  además utilidad en Postgres).

**Verificado:**
- Backend SQLite 852 OK.
- Postgres 17 local 852 OK.
- Vitest 763 OK.
- `vite build` OK; type-check 451 errores, los mismos que `main`.

**QUÉ PROBAR EN PROD (incógnito):** como admin, Ventas → Estadística: ingresos, utilidad, costo y fotos.
Un gerente no ve la pantalla.

**Deploy (2026-10-21 ~22:20 Tijuana) — rev tadaima-00092-joc (rollback `tadaima-00090-wur`).**
- Candidato sin tráfico desde un worktree limpio en `67e6924`.
- `Nothing to migrate`, 0 errores en el log.
- Smoke en el candidato y luego en `https://tadaimamexico.com`:
  - `/login`, `/estadistica` y `/tadaimaus/` 200;
  - `/api/v1/reports/top-products` y `/auth/me` sin token 401;
  - bundle `index-CiuONrdH.js`, con el texto de Estadística.
- **No hubo prueba con sesión en prod.**
- `develop` igualado a `main`: Ruben debe hacer `git pull` antes de volver a subir.

---

### Sesión 2026-10-20 — `CashReportRangeTest` con reloj fijo: ya no falla según la hora (PR #42, solo tests, SIN deploy)

**Pedido Joel:** integrar el PR #42 para que la suite Postgres no falle según la hora. El 2026-10-19 en la noche fallaron
`test_expected_cash_usa_solo_dinero_fisico_y_no_tarjeta` y `test_transferencia_no_entra_al_esperado_del_cajon`
(`total_pre_sale_payments` 0 en vez de 170).

- **Por qué seguía fallando:** `6b45282` (2026-10-08) ya le ponía `created_at` explícito al anticipo, pero como
  `now()->subMinutes(30)` con el reloj REAL. Según la hora, el anticipo y la sesión caían en otro día de negocio.
  Además el rango se pedía con `now()->toDateString()` (fecha UTC, que en la noche de Tijuana ya es mañana).
- **Fix del PR #42** (solo `backend/tests/Feature/CashReportRangeTest.php`):
  - reloj congelado en `setUp` a 2026-06-11 20:20 Tijuana (03:20 UTC del día siguiente, a propósito);
  - el rango usa `hoy()` = día de NEGOCIO;
  - `makePreSalePayment()` pone `created_at` explícito dentro de la ventana del corte (`opened_at + 30 min`).
  - Sustituye al helper `anticipo()` de `6b45282`, que se quitó.
  - Docblock con la regla: misma trampa para cualquier columna `useCurrent()` en pgsql.
- **Sin cambios en `app/` ni migraciones. Sin deploy:** las pruebas no corren en prod.

---

### Sesión 2026-10-19 (3) — Reportes: los egresos respetan las fechas sueltas (PR #62) — rev tadaima-00090-wur

**Pedido Joel:** cerrar el hueco del release #61: con "Fechas sueltas", los egresos (insumos) usaban el rango del primer al último día elegido.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00088-nej`, `main` en `069482b`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00088-nej=100 --project tadaimapos --region us-east1
> ```

**Qué entró** (PR #62, merge `8caed7a`):
- `GET /supplies/movements` acepta `?dates=a,b,c`. Usa `DateRange::applyDates`, igual que `/reports/sales` y `/sales`; cuando viene, gana sobre `from`/`to`.
- Sin `dates`, todo funciona igual que antes. No se tocaron los filtros de empresa, tienda ni usuario (⚠️ NO QUITAR en `backend/AGENTS.md`).
- `ReportsPage` manda `dates` en `supplyMovementsQuery`, también en su queryKey.
- Prueba: `SupplyMovementsDatesTest`.

**Verificado:**
- Backend SQLite 847 OK.
- Vitest 763 OK.
- Postgres local: verde salvo las 2 de `CashReportRangeTest` que dependen de la hora (corrido en la sesión del PR).

**QUÉ PROBAR EN PROD:** en Reportes → Ventas → "Fechas sueltas", elegir 2 días separados. Los egresos solo muestran compras de esos días; las de los días intermedios ya no.

**Deploy (2026-10-19 ~23:36 Tijuana) — rev tadaima-00090-wur (rollback `tadaima-00088-nej`).**
- Candidato sin tráfico desde un worktree limpio en `8caed7a`.
- `Nothing to migrate`, 0 errores en el log.
- Smoke en el candidato y luego en `https://tadaimamexico.com`:
  - `/`, `/login`, `/caja`, `/reportes` y `/tadaimaus/` 200;
  - `/api/v1/supplies/movements`, `/reports/sales` y `/auth/me` sin token 401;
  - bundle `index-CQW-gSgZ.js`.
- **No hubo prueba con sesión en prod.**

---

### Sesión 2026-10-19 (2) — Reportes: fechas sueltas en la pestaña Ventas (Ruben) + arreglo de fechas inválidas (release #61) — rev tadaima-00088-nej

**Pedido Joel:** bajar lo que Ruben subió a `develop`, PR a `main` y deploy de todo.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00086-nix`, `main` en `83a742c`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00086-nix=100 --project tadaimapos --region us-east1
> ```

**Qué entró** (release `release/2026-10-19` desde `origin/develop`, PR #61, merge `ab3f8c5`):
- **Ruben, `6b49c75` (backend):** fechas sueltas (no consecutivas).
  - `DateRange::parseDatesParam` + `applyDates`: ventanas UTC día por día unidas con OR, con la misma lógica de zona horaria que el rango.
  - Endpoints: `GET /reports/sales?dates=a,b,c`, `GET /sales?dates=` y `GET /pre-sale-orders?payment_dates=`. `dates` gana sobre `from`/`to`; sin `dates`, todo igual que antes.
  - Prueba `ReportsSalesDatesTest`.
- **Ruben, `12b5d94` (frontend):** Reportes → Ventas trae el interruptor **Rango / Fechas sueltas** (`MultiDatePicker`).
  - Las tablas de ventas y preventas, y los exportes Excel/PDF, respetan los días elegidos; el encabezado los lista.
  - Test `buildReportData.dates.test.ts`.
- **Release, `8c0c20b`:** si `dates` traía solo fechas ilegibles, el OR quedaba vacío y `/reports/sales` y `/sales` regresaban **todas** las ventas.
  - Ahora no regresan nada.
  - Se quitan las fechas repetidas y hay un tope de 366 (`DateRange::MAX_DATES`).
  - Prueba de regresión (falla contra el código de Ruben).

**Ojo (no se cambió):** en modo Fechas sueltas, los **egresos (insumos)** usan el rango del primer al último día elegido, porque `/supplies/movements` no acepta `dates`. Es la aproximación que Ruben documentó: con días separados también cuentan los egresos de los días intermedios.

**Verificado:**
- Backend SQLite 844 OK.
- Postgres 17 local: verde salvo las 2 de `CashReportRangeTest` que dependen de la hora. Con su versión de reloj fijo (PR #42) pasan 14/14, incluido `ReportsSalesDatesTest`.
- Vitest 763 OK.
- `tsc` 451 = base, ninguno nuevo.
- Lint de `MultiDatePicker` limpio; `buildReportData` 52 = base.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada):
- Reportes → Ventas → "Fechas sueltas": elegir 2 o 3 días no seguidos. Total y tablas cuadran con esos días; Excel y PDF los listan.
- "Rango" sigue igual que antes.
- Lo del deploy anterior (PR #60) sigue pendiente de probar con sesión.

**Señales para regresar:**
- Reportes → Ventas no carga o los totales del modo Rango cambian.
- Ventas no lista.

**Deploy (2026-10-19 ~23:10 Tijuana) — rev tadaima-00088-nej (rollback `tadaima-00086-nix`).**
- Candidato sin tráfico desde un worktree limpio en `ab3f8c5` (Dockerfile; solo archivos versionados).
- `Nothing to migrate`, 0 errores en el log.
- Smoke en el candidato y luego en `https://tadaimamexico.com`:
  - `/`, `/login`, `/caja`, `/reportes` y `/tadaimaus/` 200;
  - `/api/v1/reports/sales`, `/auth/me` y `/bundles` sin token 401 con el envelope;
  - el bundle `index-BPRUqCfo.js` trae "Fechas sueltas" y conserva lo del PR #60.
- **No hubo prueba con sesión en prod:** queda para el equipo.

---

### Sesión 2026-10-19 — Paquetes: precio Socio a la vista + Caja: Historial del Día y "Otras ventas" sin amontonarse (PR #60) — rev tadaima-00086-nix

**Pedido del cliente vía Joel:**
1. "En el armado de paquetes no hay un campo para el precio de los socios con tarjeta Tadaima."
2. El historial de Caja se atora cuando se juntan muchos tickets.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00084-huh`, `main` en `e0a21c1`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00084-huh=100 --project tadaimapos --region us-east1
> ```

**Qué entró:**
- **Paquetes: los 5 precios a la vista.**
  - El campo Socio ya existía (`price_2` = nivel b = "Precio Socio", el mismo de Productos y Mangas), pero estaba escondido en el desplegable "Más precios".
  - Ahora el asistente y el editar muestran Normal / Socio / Mayorista y D / E, como el alta de Productos (`BundlePriceFields`).
  - Se capturan **a mano** (decisión de Joel: Productos tampoco calcula el socio).
  - Aviso no bloqueante si Socio ≥ Normal.
  - Tarjeta, tabla y resumen muestran "Socio $X".
  - Backend sin cambios: Caja ya cobraba el socio a paquetes. Prueba nueva: `BundleCheckoutTest::test_vender_paquete_a_precio_socio`.
- **Historial del Día (Caja).**
  - Causa raíz: las tarjetas eran hijas de una columna flex de alto fijo con `overflow:hidden` y se ENCOGÍAN (≈2 px cada una) en vez de dar scroll.
  - Ahora `HistorialList`:
    - agrupa por hora en un grid, con encabezado fijo "3 p. m. · 14 tickets";
    - pinta de 50 en 50 ("Mostrar 50 más"; vuelve a 50 al cambiar filtro o búsqueda);
    - trae botón "Arriba".
  - Cada fila muestra solo la hora.
  - Las acciones dejaron de ser `div role=button` anidados en un `<button>`.
  - Las preventas del día traen todas las páginas (antes se cortaban en 50).
  - `historialEntries` usa un arreglo vacío estable: `?? []` re-disparaba el efecto del pareo mixto en ciclo mientras cargaba.
- **"Otras ventas" (ventas en espera).**
  - `OtherSalesDock`: alto máximo con scroll, filas compactas con más de 4 ventas y se pliega en una píldora (`tadaima-caja-otras-ventas`).
  - **Bug arreglado:** el subtotal sumaba `i.price`, que las líneas del carrito no traen, y salía **"$NaN"**. Ahora usa `getItemPrice`.
- Docs in-app: Paquetes ("¿Dónde pongo el precio para socios…?") y Caja (agrupado por hora).

**Verificado (commit `023dff5`):**
- Backend 841 OK (SQLite).
- Vitest 760 OK.
- `tsc` sin errores nuevos (3 menos, entre ellos el de `i.price`).
- QA en navegador local con base SQLite propia: 130 ventas y 12 ventas en espera.
- Fotos antes/después en `.claude/entregables/historial-caja/` (ignorado por git). Joel dio luz verde con las fotos.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada):
- Paquetes → Nuevo paquete → paso 2: se ven los 5 precios. Crear o editar uno con Precio Socio.
- Caja con un socio activo y Efectivo: el paquete se cobra a precio Socio; con Tarjeta, a normal.
- Caja → Historial en una tienda con muchas ventas: no se aplasta, agrupa por hora, "Mostrar 50 más".
- Varias ventas en espera: "Otras ventas" muestra montos reales, scrollea y se pliega.

**Señales para regresar:**
- Caja → Historial no abre o no deja reimprimir/cancelar.
- Paquetes no guarda precios.

**Deploy (2026-10-19 ~20:05 Tijuana) — rev tadaima-00086-nix (rollback `tadaima-00084-huh`).**
- Candidato sin tráfico desde un worktree limpio en `023dff5` (Dockerfile; solo archivos versionados).
- `Nothing to migrate`, sin errores en el log.
- Smoke en el candidato y luego en `https://tadaimamexico.com`:
  - `/`, `/login`, `/caja` y `/tadaimaus/` 200;
  - `/api/v1/bundles`, `/auth/me` y `/sales` sin token 401 con el envelope;
  - el bundle (`index-Codc2Pj-.js`) trae los textos nuevos y ya no el desplegable "Más precios".
- **No hubo prueba con sesión en prod:** queda para el equipo (ver QUÉ PROBAR).

---

### Sesión 2026-10-14 — Paquetes: costo que sigue a sus piezas, botones del cajero, Traslados y ayuda + tour (PR #57, #58, release #59) — rev tadaima-00084-huh

**Pedido Joel:** resumen del módulo Paquetes; de ahí salieron detalles que confundían al cliente. Se
arreglaron en dos ramas y se deployaron juntas (release `release/2026-10-14`, PR #59).

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00082-juw`, `main` en `3fbc8ec`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00082-juw=100 --project tadaimapos --region us-east1
> ```

**Qué entró:**
- **Costo del paquete (PR #58).** Antes `products.cost` de un paquete solo se recalculaba al
  crear/editar/armar/desarmar; si cambiaba el costo de una pieza, el paquete se vendía con el costo
  viejo congelado en `sale_items.cost`. Ahora `App\Support\BundleCost` (fórmula única) +
  `syncForComponents` lo recalculan al cambiar el costo de una pieza:
  - PUT `/products` y `/mangas` (log `bundles_cost` old/new en `product.updated`/`manga.updated`);
  - `tadaima:homologar-costo-tomos` (también `--revertir`);
  - `tadaima:import-macro`.
  Los comandos lo hacen con su propia conexión. `POST /bundles/preview` usa la misma fórmula.
- **Cajero (PR #58).** `bundlePermissions` (`lib/permisos.ts`): el cajero ya no ve Editar, Activar/Desactivar
  ni Borrar (tarjeta, tabla y detalle); antes los veía y el backend le daba 403. Borrar = misma regla que
  Productos (admin, o gerente con `can_view_cost`).
- **Traslados (PR #58).** El buscador no ofrece paquetes; si el backend rechaza, el toast trae el motivo
  real ("Los paquetes no se trasladan… desármalo aquí y ármalo en la otra tienda.").
- **Ayuda in-app + tour (PR #57).** Tema `paquetes` reescrito (10 secciones, preguntas frecuentes,
  tablas de inventario y permisos) + tour de 8 pasos (`data-tour` `bundles-new/search/list`). En la
  release se corrigió la tabla de permisos: el cajero **no** borra paquetes aunque vea costos.

**Impacto en prod:** por consulta de solo lectura antes del deploy, hay 1 paquete (id 16176) con el
costo al día. No hace falta corregir datos. Desde ahora el costo de un paquete puede cambiar solo
cuando alguien edita el costo de una pieza: queda en `system_logs`.

**Verificado (rama `release/2026-10-14`, commit `4e14727`):**
- Backend completo 840 OK (SQLite). `BundleCostSyncTest` 7/7 también en Postgres local; 5 de 7
  fallan contra el código anterior.
- Vitest 747 OK, `vite build` OK. `tsc` 454 = base, ninguno nuevo.
- QA en navegador local (base SQLite propia): el cajero solo ve "Ver detalle"; el gerente sin costos
  ve Editar/Desactivar sin Borrar; Traslados no ofrece el paquete y el 422 trae el texto real.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada):
- Paquetes como cajero: el menú ⋮ solo trae "Ver detalle".
- Editar el costo de una pieza de un paquete → el costo del paquete cambia (Productos/Reportes).
- Traslados: buscar un paquete → no aparece.
- Ayuda → Paquetes y el tour.

**Señales para regresar:** Productos o Tomos no guardan el costo; Paquetes no carga; Traslados no deja
crear traslados de productos normales.

**Pendiente (ya existía, fuera de alcance):** el backend `canDeleteProductsError` solo mira
`canViewCost()`, no el rol. Un cajero con `can_view_cost` podría borrar productos o paquetes por API,
aunque la UI no le muestre el botón.

**Deploy (2026-10-14 ~15:46 Tijuana) — rev tadaima-00084-huh (rollback `tadaima-00082-juw`).** Candidato
sin tráfico desde un worktree limpio en el commit `4e14727` (Dockerfile; solo se subieron archivos
versionados): `Nothing to migrate`, sin errores en el log. Smoke en el candidato y luego en
`https://tadaimamexico.com`: `/`, `/login` y `/tadaimaus/` 200; `/api/v1/bundles`, `/auth/me` y
`/transfers` sin token 401 con el envelope. El bundle (`index-BaW2cdyk.js`, mismo hash que el build
local) trae los textos nuevos y los `data-tour` de Paquetes. **No hubo prueba con sesión en prod:** queda
para el equipo (ver QUÉ PROBAR).

---

### Sesión 2026-10-12 (3) — Reportes: comisión de terminal en tickets con varios pagos (Ruben, PR #56) — rev tadaima-00082-juw

**Pedido Joel:** bajar lo que Ruben subió a `develop` (`e080457` "comisión inflada en pagos de distintos
tipos efectivo / tarjeta / transfer" + merge `149b88f`), PR a `main` y deploy.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00080-zoy`, `main` en `b4cd063`.
> **Sin migraciones ni backend:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00080-zoy=100 --project tadaimapos --region us-east1
> ```

**Qué entró (de Ruben):** en `buildGroupedProducts` (`landing/src/pages/reports/buildReportData.ts`) la
comisión de la venta solo se repartía a sus productos cuando el pago MÁS GRANDE del ticket era tarjeta.
En un ticket mixto con la tarjeta como pago menor (60% efectivo / 40% tarjeta) la tabla de Tarjeta traía
el bruto de tarjeta pero comisión 0 → Neto Tarjeta inflado. Ahora basta con que la venta tenga comisión
(`sale.commission_amount > 0`); el reparto entre productos sigue proporcional al valor del renglón.

**Qué entró (de esta sesión):** `buildReportData.commission.test.ts` (5 casos: tarjeta como pago menor,
como pago mayor, reparto entre dos productos, solo tarjeta, efectivo + transferencia sin comisión). Dos
de los cinco fallan contra el código anterior.

**Impacto en prod:** por consulta de solo lectura antes del deploy, de 1,415 ventas hay 0 tickets mixtos
con tarjeta, 0 ventas con comisión sin pago de tarjeta, y en todas `sales.commission_amount` = suma de la
comisión de sus pagos. Con los datos de hoy **ningún número de los reportes cambia**. La pantalla web no
deja cobrar efectivo + tarjeta (Mixto = efectivo + transferencia) pero el API sí lo acepta: el arreglo
aplica a lo que mande la app móvil.

**Verificado (rama `release/2026-10-12b`, commit `71409d8`):** vitest 738 (733 + 5), `vite build` OK,
`tsc` 454 = base, ninguno nuevo. Backend sin cambios, no se corrió. **No hubo QA en navegador:** la
función es pura y la cubre la prueba; lo que pinta pantalla, Excel y PDF no cambió.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada): Reportes → Ventas del día, los totales de Tarjeta
(bruto, comisión, IVA, neto) deben salir iguales que antes; el Excel debe cuadrar con la pantalla.

**Señales para regresar:** la comisión o el neto de Tarjeta cambian en un día que no tuvo tickets mixtos,
o Reportes no carga.

**Deploy (2026-10-12 ~20:06 Tijuana) — rev tadaima-00082-juw (rollback `tadaima-00080-zoy`).** Candidato
sin tráfico desde un worktree limpio en el commit `71409d8` (Dockerfile): `Nothing to migrate`. Smoke en
el candidato y luego en `https://tadaimamexico.com`: `/`, `/login` y `/tadaimaus/` 200; login con datos
falsos 401; rutas de insumos sin token 401; el bundle (`index-DfIX-H-l.js`) trae la condición nueva
(`commission_amount||0)>0&&`, 1 coincidencia contra 0 en la revisión anterior). Promovido con
`update-traffic --to-latest`; sin errores en los logs de la revisión. PR #56 con merge commit y `develop`
igualada a `main` (fast-forward).

---

### Sesión 2026-10-12 (2) — Insumos por tienda + borrar registro de insumo (Ruben, PR #55) — rev tadaima-00080-zoy

**Pedido Joel:** bajar lo que Ruben subió a `develop` (`445c772` "insumos y eliminar insumo con super
admin" + merge `86261c1`), PR a `main` y deploy. `develop` iba 2 adelante / 0 atrás de `main`.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00078-yem`, `main` en `466c511`.
> **Hay una migración** (`supply_movements.store_id`, nullable): se queda aunque se regrese, el código
> anterior no la usa. Regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00078-yem=100 --project tadaimapos --region us-east1
> ```

**Qué entró (de Ruben):**
- **Migración `2026_10_12_000001_add_store_id_to_supply_movements`:** `store_id` nullable + FK a `stores`
  (nullOnDelete) + índice `(store_id, created_at)`. Aditiva, idempotente, sin backfill a propósito.
- **El registro de insumo queda atado a la tienda de quien lo registra**, no a la de la categoría
  (`supplies.store_id`). Cajero y gerente forzados a su tienda (sin tienda asignada → 422, también al
  crear un insumo en el catálogo); el admin elige tienda o "toda la empresa". Antes, una compra contra
  una categoría de toda la empresa ("Sueldos") no salía en el reporte de la tienda del cajero.
- **`GET /supplies/movements`** (`?store_id` y `?whole_store=1`) filtra por la tienda del movimiento y
  cae a la de la categoría en los registros viejos (columna NULL).
- **`PUT /supplies/{id}`:** el admin ya puede reasignar la tienda del insumo (el selector del modal se
  ignoraba). El gerente no lo puede sacar de su tienda.
- **`DELETE /supplies/movements/{movement}` (solo admin):** `SupplyService::deleteMovement()` borra el
  registro y su `cash_movement` ligado (el esperado del corte regresa) con snapshot en `system_logs`
  (`supply_movement.deleted`). Botón de bote en "Compras de hoy", con confirmación.
- **Insumos (pantalla):** selector "Cargar a la tienda" para el admin, aviso "Se registra para: …" para
  cajero/gerente y chip de tienda en cada compra de hoy.
- **Cerrar Caja:** se oculta "Descargar reporte del turno (Excel)" (línea comentada en
  `CloseCashModal`); queda solo el de toda la tienda.

**Qué entró (de esta sesión):** la guía in-app de Caja habla de un solo reporte en Excel
(`content/docs/data/caja.json`); `AGENTS.md` §5 y `backend/AGENTS.md` con la regla y el endpoint nuevos.

**Verificado (rama `release/2026-10-12`, commit `44f53a6`):** backend 833 en SQLite (18 pruebas nuevas:
`SupplyMovementDeleteTest`, `SupplyStoreAssignmentTest`); Postgres 17 local 831 de 833 — las 2 que fallan
son las de `CashReportRangeTest` ya anotadas (con la versión de reloj fijo del PR #42 pasan las 11 contra
este código); vitest 733; `vite build` OK; `tsc` 454 = base, ninguno nuevo. QA local (backend SQLite +
landing): 16 casos por API (tienda del movimiento por rol, cajero que manda otra tienda queda en la suya,
403 al borrar para gerente y cajero, esperado del corte 420 → 500 al borrar un insumo de caja, reasignar
tienda del insumo) y en pantalla como admin (alta a Tienda 2, chip, borrado con confirmación) y como
gerente (aviso de su tienda, sin selector ni bote); Cerrar Caja con un solo botón de Excel. En prod, por
consulta de solo lectura antes del deploy: 0 cajeros y 0 gerentes sin tienda (el 422 nuevo no bloquea a
nadie) y 13 registros de insumos.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada):
1. Admin → Insumos: registrar una compra de caja chica eligiendo tienda y ver el chip correcto.
2. Cajero → registrar "Sueldos" (categoría de toda la empresa) y bajar el reporte de toda la tienda
   desde Cerrar Caja: debe salir.
3. Admin → borrar un registro de prueba con el bote; si era de caja, el esperado del corte regresa.
4. Cerrar Caja enseña un solo botón de Excel.

**Señales para regresar:** Insumos no carga o no deja registrar, errores 500 en `/supplies/movements`,
o el reporte de la tienda deja de traer insumos que antes sí traía.

**No se probó:** nada con sesión en producción (no se entró con credenciales reales).

**Pendientes para Ruben (no bloquearon):**
- Admin **con** tienda propia (1 de 3 en prod) que deja "Toda la empresa (sin tienda)" en el selector:
  el backend lo carga a SU tienda (`storeMovement` cae a `user.store_id`). La opción engaña; el chip de
  la lista sí enseña la tienda real.
- Borrar un insumo pagado de caja de un corte **ya cerrado** cambia el esperado de ese corte (se calcula
  en vivo) sin avisar. Hoy el bote solo sale en "Compras de hoy".
- El gerente ve en "Compras de hoy" los insumos de otras tiendas: `GET /supplies/movements` solo acota al
  cajero. Ya era así; el chip nuevo lo hace evidente.
- `GET /reports/supplies` (totales de la pestaña Reporte) sigue sin filtro por tienda.
- En "Compras de hoy" el nombre del insumo se corta cuando el chip de tienda es largo.
- La sesión de caja en caché no es por usuario (`['cash','activeSession']`): al cambiar de usuario en la
  misma PC, Insumos puede decir "necesitas una caja abierta" unos segundos. Ya era así.
- `CashReportRangeTest` en Postgres sigue fallando 2 pruebas por la hora (PR #42 abierto).

**Deploy (2026-10-12 ~17:12 Tijuana) — rev tadaima-00080-zoy (rollback `tadaima-00078-yem`).** Candidato
sin tráfico desde un worktree limpio en el commit `44f53a6` (Dockerfile). Al arrancar corrió la migración
(`add_store_id_to_supply_movements`, 292 ms, batch 14); verificado en Supabase por consulta de solo
lectura: columna `bigint` nullable, FK `ON DELETE SET NULL`, índice, y las 13 filas existentes con
`store_id` NULL. Smoke en el candidato y luego en `https://tadaimamexico.com`: `/`, `/login` y
`/tadaimaus/` 200; login con datos falsos 401; `DELETE /api/v1/supplies/movements/0` sin token 401 (en la
revisión anterior daba 404: la ruta es nueva); el bundle trae "Cargar a la tienda" y ya no trae
"Descargar reporte del turno". Promovido con `update-traffic --to-latest`; sin errores en los logs de la
revisión. PR #55 con merge commit y `develop` igualada a `main` (fast-forward).

---

### Sesión 2026-10-12 — Tomos: la lista no desplegaba todos los mangas (PR #54) — rev tadaima-00078-yem

**Reporte de tienda (video):** en Productos → Tomos / Manga Nacional "no despliega todos los mangas". El
contador decía "50 tomos" y al elegir Agotados el badge marcaba 2,206 pero la tabla enseñaba unos cuantos.

**Causa:** la pestaña pedía `GET /mangas` UNA vez (el backend pagina a 50) y aplicaba chips, contador,
orden y paginador en el navegador sobre esas filas. Los badges sí eran reales (`/products/stats`). No
hubo pérdida de datos. Mismo problema que se arregló en la pestaña Productos el 2026-08-04; Tomos se
había quedado con el esquema viejo (solo la búsqueda iba al servidor).

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00076-dam`, `main` en `c394582`.
> **Sin migraciones:** regresar es solo mover el tráfico.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00076-dam=100 --project tadaimapos --region us-east1
> ```

**Qué entró:**
- **`GET /mangas` filtra y pagina de verdad** (aditivo: sin params nuevos responde igual).
  `?out_of_stock`, `?low_stock` (+`threshold`) y `?no_category` usan el mismo stock y la misma definición
  que `/products/stats` → `pagination.total` = el badge. `App\Support\StockSql` es ahora el único lugar
  del SQL de stock de `/products` y `/mangas`.
- **La búsqueda de tomos también cubre editorial y género** (lo prometía el buscador y solo "funcionaba"
  sobre las 50 filas cargadas).
- **Orden: con stock primero**, luego nombre, desempate por `id`. Antes era alfabético puro (decisión
  aprobada por Joel en el plan; es una línea si se quiere regresar).
- **Pestaña Tomos:** pide página por página (`buildMangasListParams`), contador y pie con el total real
  ("Mostrando 1–20 de N · página 1 de M"), tamaños 10/20/50/100, regresa a la página 1 al cambiar
  búsqueda, chip o tienda. Ya no se re-filtra en el navegador (un tomo encontrado por SKU desaparecía si
  además tenía código de barras; la búsqueda arranca a partir de 2 caracteres). Un error de red ya no se
  muestra como "no hay tomos". El pie de paginación es un componente compartido con Productos
  (`TablePaginationFooter`).
- **Bug aparte, encontrado al probar: el botón «Stock» de un tomo nunca guardaba.** `QuickStockModal`
  llamaba `updateMangaInventory(id, almacén, { quantity })` y esa función recibe el número: se mandaba
  `{ quantity: { quantity: n } }` → 422 "Los datos enviados no son válidos". Venía así desde mayo;
  «Mover stock» y el modal de edición sí guardaban. Al guardar ahora también se refresca el badge.

**Verificado (rama `fix/tomos-paginacion-server`):** backend 814 en SQLite; vitest 733; `tsc` 454 contra 455
de `main` (ninguno nuevo); `vite build` OK. En Postgres 17 local pasan las suites de productos y tomos; la
suite completa pasa salvo 2 pruebas de `CashReportRangeTest` que fallan IGUAL en `main` (`c394582`) —
ver pendientes. En local con 130 tomos sembrados: paginación hasta la última página, cada chip = su badge,
búsqueda por nombre / editorial / género / código de barras / SKU, cambio de tienda, guardar stock sin
perder la página (y el badge baja), y la pestaña Productos con el pie compartido. Revisión de código
independiente: aprobado, sin críticos ni altos.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada):
1. Productos → Tomos: el contador debe decir el total real (~2,800) y se debe poder pasar de página.
2. Filtros → Agotados / Por agotarse / Sin categoría: el total de la tabla = el número del badge.
3. Buscar un tomo por nombre, por código (lector + Enter), por editorial y por género.
4. Botón «Stock» (o «Agregar stock») de un tomo: cambiar la cantidad y guardar — debe decir "Stock
   actualizado" y la fila cambia sin salirse de la página.
5. Pestaña Productos: la paginación de abajo se ve y funciona igual que antes.

**Señales para regresar:** la pestaña Tomos no carga o se queda en "Actualizando tomos…", los totales no
cuadran con los badges, la pestaña Productos pierde su paginación, o errores 500 en `GET /mangas` o
`GET /products`.

**No se probó:** nada con sesión en producción (no se entró con credenciales reales) ni con los ~2,800
tomos reales; el rendimiento del orden por stock en Supabase se asume igual al de `/products`, que hace lo
mismo con ~14k filas.

**Pendientes:**
- **Ruben / app móvil:** si consume `GET /mangas`, el orden por defecto ahora es "con stock primero" y
  `search` también busca en editorial y género. En la copia local de `pos-app` no se encontró uso.
- **`CashReportRangeTest` en Postgres:** hoy fallan 2 pruebas de forma consistente en Postgres 17 local,
  también sobre `main` sin cambios (`test_expected_cash_usa_solo_dinero_fisico_y_no_tarjeta` y
  `test_transferencia_no_entra_al_esperado_del_cajon`: esperado 0.0 en vez de 80 / 170). La entrada del
  2026-10-11 la daba por estable; hay que ver si es la prueba (fechas) o el cálculo. Relacionado: PR #42.
- Ordenar por columna en Tomos y Productos sigue siendo sobre la página visible.

**Deploy (2026-10-12 ~13:20 Tijuana) — rev tadaima-00078-yem (rollback `tadaima-00076-dam`).** Candidato
sin tráfico desde un worktree limpio en el commit `62ec388` (Dockerfile): `Nothing to migrate`, `/`,
`/login`, `/caja`, `/products`, `/pre-sales`, `/sales`, `/reports` y `/tadaimaus/` 200, `GET /mangas` y
`/products/stats` responden 401 sin sesión, el bundle trae "Tomos sin cargar", cero errores en logs.
Promovido al 100%; `tadaimamexico.com` sirve `index-BQqBYyx7.js`.

### Sesión 2026-10-11 (2) — Vista previa de borrado + PDF con formato del Excel (PR #53: #51 y #36) — rev tadaima-00076-dam

**Pedido Joel:** deployar todo lo pendiente para probarlo en prod, con opción de rollback a este punto.

> **PUNTO DE ROLLBACK (antes de este deploy):** revisión `tadaima-00074-tir`, `main` en `97ae2b0`
> (rama de respaldo `backup/pre-vista-previa-pdf-2026-10-11`). Este deploy **no trae migraciones**:
> regresar es solo mover el tráfico, no hay que tocar la base.
>
> ```
> gcloud run services update-traffic tadaima --to-revisions tadaima-00074-tir=100 --project tadaimapos --region us-east1
> ```
>
> Con el rollback se pierden SOLO la vista previa de borrado y el PDF nuevo. Lo de Ruben del mismo día
> (imagen congelada, orden y filtros de Productos, Excel) y el aviso de promo ya venían en `00074-tir`
> y se quedan. Si se regresa, avisar al equipo que recargue (caché PWA) y decidir si `main` se revierte
> (`git revert -m 1 c6c1555`) o se corrige hacia adelante.

**Qué entró:**
- **Vista previa de borrado (PR #51)** — detalle en la entrada "Sesión 2026-10-09 — Eliminar producto y
  cancelar catálogo con vista previa", justo abajo. `ProductDeletionService` y
  `PreSaleCatalogCancellationService` son las únicas puertas; el candado de paquetes del PR #45
  (`BundleService::hasStock`) quedó dentro del servicio.
- **PDF de ventas con el formato del Excel (PR #36, abierto desde el 2026-10-03).** `exportPdf.ts` deja
  de agrupar por categoría y usa las tablas por método del Excel (`methodTable`/`cardTable`): Efectivo,
  Tarjeta, Transferencias, Preventas, Devoluciones, con detalle por ticket. Aplica al PDF de Reportes y
  al del corte. Conflicto de una línea en `excelTopTables.ts`; a `exportPdf.test.ts` se le agregaron los
  campos nuevos de `ReportExportParams`. Ojo: el PDF muestra las preventas en su tabla general, no
  dentro de cada método como el Excel de hoy.
- **Fuera:** PR #42 (`CashReportRangeTest` determinista en Postgres) choca con `6b45282`, que ya dejó
  esa prueba estable; la suite de Postgres pasó 4 veces hoy. Queda para cerrarse.

**Verificado (rama `release/2026-10-11b`):** backend 799 en SQLite; backend idéntico al del PR #51, que
pasó 799 en Postgres 17 local; vitest 717 (6 del PDF, arman el PDF real); `tsc` 455 = 455 contra `main`;
`vite build` OK. En local con backend y frontend integrados: eliminar un producto con stock en 2 tiendas
(tabla por tienda, botón deshabilitado sin la casilla, borrado y aviso) y abrir/cerrar la vista previa de
cancelar catálogo.

**QUÉ PROBAR EN PROD** (incógnito o recarga forzada). Abrir una vista previa y cerrarla no cambia nada;
confirmar SÍ borra o cancela de verdad, así que confirmar solo en casos reales:
1. Productos → Editar → Eliminar en un producto con stock: tabla por tienda, casilla obligatoria.
2. Lo mismo en un tomo (pide escribir el nombre) y en un producto con apartado (debe bloquear y sugerir
   "Borrar TODO" solo al admin).
3. Preventas → Catálogos → Acciones → Cancelar: folios por estado, anticipos cobrados, por tienda; con
   folios pide escribir CANCELAR. Los anticipos NO se devuelven solos.
4. Reportes → PDF de un día con ventas en los tres métodos y devoluciones; y el PDF de un corte.
5. App móvil: borrar un producto sigue funcionando (no manda `expected`).

**Señales para regresar:** no se puede eliminar un producto que antes sí (422 inesperado), el modal de
eliminar o de cancelar catálogo no abre o truena, el PDF no descarga o sale en blanco, o errores 500 en
`DELETE /products/*`, `GET /products/*/delete-preview`, `PATCH /pre-sale-catalogs/*/status`.

**No se probó:** el PDF en pantalla (descarga), cancelar un catálogo CON folios después de la mezcla (se
probó el 2026-10-09 y lo cubren 9 pruebas de backend), el borrado de tomos en pantalla, ni nada con
datos reales.

**Deploy (2026-10-11 ~15:35 Tijuana) — rev tadaima-00076-dam (rollback `tadaima-00074-tir`).** PR #53
mergeado (`c6c1555`). Candidato sin tráfico desde un worktree en `main` (Dockerfile): `Nothing to
migrate`, `/`, `/login`, `/caja`, `/products`, `/pre-sales`, `/sales`, `/reports` y `/tadaimaus/` 200,
las rutas nuevas responden 401 sin sesión, el bundle trae "Entiendo que se pierden". Promovido al 100%;
`tadaimamexico.com` sirve `index-CdEkA4ad.js`.

### Sesión 2026-10-09 — Eliminar producto y cancelar catálogo con vista previa (PR #51) — en prod desde rev tadaima-00076-dam

**Pedido Joel:** antes de eliminar un producto, enseñar si tiene stock y en qué tiendas (admin y
gerente), avisar fuerte cuando lo hay, revisar que el borrado funcione bien de punta a punta; y en
preventas enseñar folios/ventas/anticipos antes de la acción destructiva. Decisiones de Joel: en
preventas solo vista previa al **Cancelar catálogo** (no se agrega borrado físico); los folios con
anticipos cobrados **no bloquean**, se avisa que ese dinero NO se devuelve solo.

**Hallazgos que motivaron el cambio:**
- El modal de eliminar producto no enseñaba stock ni ventas; `inventory` y `transfer_items` se van
  en cascade sin aviso ni movimiento.
- Bug real: el toast de error leía `err.response.data.error`, pero el cliente API rechaza con
  `ApiError { message }` → los 422 de apartados/paquetes nunca se veían (ProductsPage y
  MangaEditModal).
- Cancelar un catálogo cancelaba en masa los folios pending/ready sin transacción, sin log por folio
  y sin decir cuántos ni cuánto dinero había; además "No mostrar de nuevo" lo saltaba.

**Backend:**
- `ProductDeletionService` (nuevo): única puerta de borrado de productos y tomos
  (`ProductController::destroy/forceDestroy`, `MangaController::destroy`). `preview()` = stock por
  tienda en una query (Exhibición/Bodega, la del usuario primero), ventas, apartados, preventas,
  traslados pendientes, paquetes, promos, `warnings`/`force_warnings`, `blockers`/`force_blockers`,
  `counts`. `delete()` en transacción con lock + `assertUnchanged(expected)`; imágenes se borran
  después del commit. `bundleDeleteGuardError` se fue (vivía en 3 lugares).
- `GET /products/{product}/delete-preview` (gate `canDeleteProductsError`). `DeleteProductRequest`:
  `expected {stock_total, layaways, transfers_pending}` OPCIONAL → 422 si cambió (app móvil y
  PWA vieja no lo mandan, siguen igual). `system_logs` guarda `audit` (stock por tienda perdido).
- `PreSaleCatalogCancellationService` (nuevo) + `GET /pre-sale-catalogs/{id}/cancel-preview`;
  `updateStatus → cancelled` lo usa: transacción + lock, `expected {to_cancel, with_money}`
  opcional, `pre_sale_order_logs` por folio y `system_logs` `pre_sale_catalog.cancelled` con el
  preview. Flag `BLOCK_WHEN_MONEY = false` (decisión Joel).
- Tests nuevos: `ProductDeletePreviewTest` (10), `ProductDeleteExpectedTest` (8),
  `PreSaleCatalogCancelPreviewTest` (9). Verde en SQLite y Postgres 17 local; regresión de borrado,
  paquetes, scope, catálogos, folios y cancelaciones sin cambios (160 pruebas).

**Frontend:**
- `components/common/DeletePreviewParts.tsx` (Cell/Box/Table, extraídas del modal de Borrar corte,
  que ahora las importa) + `lib/deletePreviewFormat.ts`.
- `components/products/DeleteProductModal.tsx` reemplaza el modal inline de `ProductsPage` y el
  diálogo de `MangaEditModal`: tabla de stock por tienda (badge "tu tienda"), celdas de ventas/
  apartados/preventas/traslados/promos/movimientos, avisos y bloqueos del backend, radio Solo el
  producto / Borrar TODO (admin), casilla obligatoria con stock, nombre tipeado en force y tomos;
  manda `expected`; el error del backend llega al toast y refresca la vista previa.
  `lib/deletePreviewGuards.ts` (lógica pura) + 9 pruebas Vitest.
- `components/presales/CancelCatalogModal.tsx`: folios a cancelar, anticipos cobrados, por cobrar,
  unidades, tablas por estado y por tienda, avisos; exige escribir CANCELAR si hay folios; sin folios
  botón directo. `PreSaleCatalogsPanel` abre este modal para `cancelled` ANTES de leer el skip de
  localStorage (ya no se puede saltar).
- `packages/api`: `getProductDeletePreview`, `deleteProduct/forceDeleteProduct/deleteManga(id,
  {expected})`, `getPreSaleCatalogCancelPreview`, `UpdatePreSaleCatalogStatusInput.expected`.

**Verificado:** vitest 655 (+9), tsc = base (459, mismos errores), eslint 0 nuevos. QA local
(backend SQLite + landing): eliminar con stock en 2 tiendas (tabla + casilla + toast), bloqueo por
apartado con sugerencia de Borrar TODO, Borrar TODO con nombre tipeado, tomo con nombre tipeado,
**carrera**: entró stock con el modal abierto → 422 con el mensaje del backend y la vista previa se
refrescó sola; cancelar catálogo con 3 folios ($600 en anticipos, 1 con tarjeta, 1 entregado
intacto) → folios cancelados, pagos intactos, 3 logs + system_log; catálogo sin folios → directo.

**Docs:** `AGENTS.md` §5 (productos y preventas), `backend/AGENTS.md` §5 (endpoints nuevos).
**Deploy:** 2026-10-11, rev `tadaima-00076-dam` (ver la entrada "Sesión 2026-10-11 (2)").

**2026-10-11 — PR #51.** Commit `c658448` y PR a `main`. Se trajo `main` a la rama (17 commits): el
único choque de código fue `ProductController::bundleDeleteGuardError`, que el PR #45 endureció y esta
rama ya había movido a `ProductDeletionService::blockers`; el candado nuevo (paquete con alguna fila de
`inventory` ≠ 0, `BundleService::hasStock`, mismo mensaje) quedó portado al servicio.

### Sesión 2026-10-11 — Cambios de Ruben + aviso de promo en Caja (PR #52, incluye #50) — rev tadaima-00074-tir

**Pedido Joel:** Ruben subió cambios a `develop`; verificarlos junto con el aviso de promo de ayer y
deployar, dejando todo al día. La vista previa de borrado (PR #51) **no** entra (decisión de Joel).

**De Ruben (`develop`, 5 commits):**
- `79b20c1` Excel de ventas (Pier #17): cada pestaña va Ventas → Preventas → Manga, TOTAL FINAL suma
  las tres, "Costo Producto" es fórmula y la pestaña Tarjeta usa el Neto en el Resumen.
- `093e463` imagen congelada al cobrar: migración `sale_items.product_image` (`varchar(255)` nullable,
  sin backfill), `CheckoutService` guarda el `image_path` de la primera imagen válida y
  `SaleItemResource` la devuelve en `product_image` y `product.image`.
- `ccb54b5` Ventas: lista a pantalla completa (botón Ampliar) y usa la imagen congelada.
- `e4382c2` Productos: `GET /products?sort=stock_asc|price_desc|price_asc|newest|oldest` con su menú.
- `6189ac8` filtro de categoría en Productos y en Existencias.

**Aviso de promo en Caja (PR #50, pedido de Joel 2026-10-10).** Caso real en Macro: favorito Tarjeta +
3 Toploader con la promo "Top loader 3x10" (solo efectivo) dejaba el cobro trabado y el cajero apretaba
"Cobrar sin promo". Ahora, cuando la promo que ganó una línea no se cobra con el método actual, Caja abre
un aviso y el cajero decide: cambiar al método que acepta la promo, seguir y cobrar sin la promo, o
"Decidir después". Caja no cambia el método sola por una promo. `lib/promoPaymentAlert.ts` (+12
pruebas), `components/sell/PromoPaymentAlertModal.tsx` (no roba el foco, sin botón por defecto, absorbe
el doble clic), `SellPage`, `AGENTS.md` §5.

**Agregado en la rama integrada (`release/2026-10-11`):**
- `SaleItemImageSnapshotTest` (5 casos): el cambio de cobro no traía pruebas.
- La migración revisa `Schema::hasColumn` (corre sola al arrancar cada contenedor).
- Excel: la fórmula de TOTALES FINALES / Costo sumaba dos veces el subtotal de Efectivo (`C11+C11+…`).
  El valor guardado estaba bien, pero Excel y Sheets recalculan al abrir y el costo total salía
  inflado. Venía desde `365c426`, ya en prod.
- Excel, pestaña Efectivo: Devoluciones podía pisar la última columna de Preventas; ahora va a la
  derecha de la tabla más ancha.
- `backend/AGENTS.md`: `product_image` en ADR-015 y los `sort` nuevos.

**Pendientes para Ruben / Pier (no se tocaron):**
- La imagen congelada es solo la ruta: al cambiar la foto o borrar el producto el archivo se elimina
  del storage (`removeImage`, `destroy`) y la venta muestra "sin imagen"; antes mostraba la foto actual.
- Excel, pestaña Tarjeta: con preventas cobradas con tarjeta, "Bruto Tarjeta" no las incluye y "Neto
  Tarjeta" sí. El Resumen de Tarjeta ahora usa el Neto: confirmar con Pier que es lo buscado.
- En local la miniatura de Ventas no se pinta: la CSP de `index.html` no permite imágenes de
  `127.0.0.1` (en prod vienen de `storage.googleapis.com`).
- Siguen abiertos los del favorito: precio socio tras el cambio automático a Efectivo, favorito Mixto con
  preventa (se guarda todo como Efectivo) y la venta normal cobrada como tarjeta por olvido.

**Verificado (sobre la rama integrada):** backend 771 en SQLite y en Postgres 17 local; vitest 702; `tsc`
455 = 455 contra `main`; lint sin errores nuevos; `vite build` OK; revisión de código de los commits de
Ruben sin hallazgos críticos ni altos. QA local con backend y frontend integrados: un cobro guardó y
devolvió la imagen congelada, orden por precio (`sort=price_desc`), filtro de categoría, Existencias,
lista de Ventas a pantalla completa y el aviso de promo con favorito Tarjeta. **No** se revisó el Excel
con datos reales ni con lector físico.

**Deploy (2026-10-11 ~14:20 Tijuana) — rev tadaima-00074-tir (rollback `tadaima-00072-wol`).** PR #52
mergeado (`dcb91da`). Candidato sin tráfico desde un worktree en `main` (Dockerfile): la migración
`add_product_image_to_sale_items` corrió en 176 ms, la columna existe en prod, `/`, `/login`, `/caja`,
`/products`, `/sales`, `/reports`, `/buscar-tiendas` y `/tadaimaus/` 200, API 401 sin sesión, el bundle
trae "Promo solo" y "Precio: mayor a menor". Promovido al 100%; `tadaimamexico.com` sirve
`index-BZcDPj8G.js`. Rollback (la columna se queda y no estorba):
`gcloud run services update-traffic tadaima --to-revisions tadaima-00072-wol=100 --project tadaimapos --region us-east1`.

**Ramas al día:** `develop` avanzado a `main` (fast-forward). PR #51 (`feat/vista-previa-borrado`) con
`main` mezclado y sus suites en verde (backend 799 en SQLite y Postgres, vitest 711); sigue abierto.

### Sesión 2026-10-10 — Reportes: Excel de preventas por método de pago (Ruben, PR #49) — rev tadaima-00072-wol

**Qué subió Ruben** (`develop`, commit `abdc11a` "exel preventas"; solo frontend de Reportes, sin backend ni
migraciones). Cambia el Excel de Ventas y el Excel del Corte:
- Cada pestaña Efectivo / Tarjeta / Transferencias lleva abajo su tabla de preventas abonadas con ese
  método (`buildPresaleRowsByMethod`; "Costo Unitario" para quien ve costos).
- La pestaña Preventas pasa a ser por folio (Folio · Cliente · Total · Anticipo · Pendiente · Estado ·
  Tienda · Fecha · Método), en 3 tablas por método y agrupada por producto (`buildPresaleFolioRows`,
  `drawPresaleFolios`).
- El Resumen agrega la fila "Preventas:" por método y la suma al subtotal y a TOTALES FINALES.
- El PDF y la pantalla de Reportes no cambian (siguen con `buildPresaleRows`).

**Fix encima (`3607001`, decisión de Joel antes del deploy).** `buildPresaleRowsByMethod` cargaba el costo
completo de una preventa liquidada en cada pestaña donde tuvo abonos: con apartado y liquidación en el
mismo rango y métodos distintos ($300 efectivo + $700 tarjeta, costo $800) el Resumen marcaba costo $1,600
y utilidad −$600 en vez de $800 y +$200. Ahora el costo real y los abonos previos se reparten según lo
abonado con cada método en el rango (`methodShare`); la suma de las tres pestañas da lo mismo que
`buildPresaleRows`. Con un solo método, o con el apartado antes del rango, no cambia nada. Pruebas en
`landing/src/pages/reports/buildReportData.presaleMethod.test.ts` (7 casos).

**Cómo entró:** rama `feat/excel-preventas-ruben` desde `main` = merge de `develop` (sin conflictos) + el
fix; PR #49 mergeado con merge commit (`0d73e54`), así `abdc11a` queda en la historia de `main`. Ruben
tiene que bajar `main` a `develop`.

**Pendientes para Ruben (no se tocaron):**
- Una preventa pagada completa ANTES del rango y entregada dentro del rango no sale en ninguna tabla por
  método (`if (paidInRange <= 0) continue`), así que su utilidad no llega al Resumen del Excel; el PDF sí
  la muestra. Falta decidir a qué método se asigna.
- El reparto es proporcional a lo abonado: el apartado en efectivo de una preventa liquidada con tarjeta en
  el mismo rango sale como "(Liquidada)" con parte de la utilidad. Alternativa: que la liquidación cargue
  todo el costo y el apartado quede en utilidad $0. Los totales son iguales con las dos.
- Pestaña Preventas: "Total" y "Pendiente" del TOTAL PREVENTAS se repiten si un folio tiene dos pagos del
  mismo método en el rango.
- `buildPresaleFolioRows` duplica los clasificadores de método de `excelTopTables.ts`; "Depósito" con
  acento no entra a Transferencias (`isTransferMethod` busca "deposit").
- "Costo Unitario" de una apartada muestra el abono entre la cantidad.

**Verificado:** vitest 686 (main 677; +2 de Ruben, +7 del fix), `tsc` 455 = 455 contra `main`, `vite build`
OK, lint limpio en el fix (el commit de Ruben suma 2 `!` innecesarios en `buildReportData.ts`, 50 → 52),
revisión de código del fix sin hallazgos críticos ni altos. **No** se revisó el Excel con datos reales:
falta abrir Reportes en prod (incógnito) y exportar un rango con preventas.

**Deploy (2026-10-10 ~02:40 Tijuana) — rev tadaima-00072-wol (rollback `tadaima-00070-yuv`).** Candidato
sin tráfico desde un worktree en `main` (Dockerfile): `Nothing to migrate`, `/`, `/login`, `/caja`,
`/reports` y `/tadaimaus/` 200, API 401 sin sesión, el bundle trae "EFECTIVO — APARTADOS Y PREVENTAS".
Promovido al 100%; `tadaimamexico.com` sirve `index-Clq3BxYM.js`. Rollback:
`gcloud run services update-traffic tadaima --to-revisions tadaima-00070-yuv=100 --project tadaimapos --region us-east1`.

### Sesión 2026-10-09 (3) — Preventas: tarjeta de Caja "Reservados 24 / 1" (PR #48) — rev tadaima-00070-yuv

**Reporte (Ruben, app móvil; lo mismo en la Caja web):** "PREVENTA Booster bundle 30th" (catálogo id 1)
decía **Reservados 24 / 1**. Datos de prod: `preorder_limit=1`, `limit_per_customer=1`, `store_limits`
CENTRO 12 + MACRO 12, reservados 12 + 12 → el "Agotado" era correcto. El `24` sumaba todas las tiendas y
el `1` era `preorder_limit` ("Límite de unidades"), tope global viejo que el backend ya no aplica desde
2026-05-20. **No** era el límite por cliente. Cupo real = `store_limits`; por persona = `limit_per_customer`.

**Fix (solo frontend, sin migraciones)** — rama `fix/preventa-reservados-tienda`, commit `d24e338`, PR #48
mergeado a `main` (`fa80caf`):
- `landing/src/lib/presaleAvailability.ts` (+ pruebas): `storeAvailability()` (cupo de la tienda activa,
  "Sin asignar" si no tiene entrada) y `cartUnitLimit()` (`limit_per_customer`).
- `SellPage`: la tarjeta dice "Reservados {de esta tienda} / {cupo de la tienda}" + "Máx. por cliente N";
  el tope del carrito por línea usa `limit_per_customer` (antes `preorder_limit` con el aviso "Límite por
  cliente", que bloqueaba de más).
- `AGENTS.md` §5 Preventas.

**Pendiente:** la app móvil (`tadaima-app-pos`, `ExistenciasScreen` / `VentaScreen`) tiene el mismo bug
(`preorder_limit ?? …`); Ruben la corrige con la misma regla. Nunca usar `preorder_limit` como cupo.

**Verificado:** vitest 677, tsc sin errores nuevos en `SellPage` (383 = 383 contra main), lint limpio,
QA local (0/12, Máx. 2, tercera unidad bloqueada).

**Deploy (2026-10-09 ~14:30 Tijuana) — rev tadaima-00070-yuv (rollback `tadaima-00068-yil`).** Candidato
sin tráfico desde un worktree en `main` (Dockerfile): `Nothing to migrate`, `/`, `/caja`, `/transfers` y
`/tadaimaus/` 200, API 401 sin sesión, el bundle trae "Máx. por cliente". Promovido al 100%;
`tadaimamexico.com` sirve `index-nFPfvQfq.js`. Rollback:
`gcloud run services update-traffic tadaima --to-revisions tadaima-00068-yil=100 --project tadaimapos --region us-east1`.

### Sesión 2026-10-09 (2) — Caja: método de pago favorito + Traslados: detalle de productos (PR #46 y #47) — rev tadaima-00068-yil

**Pedido Joel:** (1) en Caja poder fijar UN método de pago favorito con un check, que se quede fijo;
(2) en Traslados la tarjeta solo decía "+12 más (13 SKUs)" sin decir cuáles productos van. Dos ramas
desde `main` en worktrees aparte (la de vista previa de borrado sigue sin commit en el checkout
principal): `feat/metodo-pago-favorito` (PR #46, `42727ee`) y `feat/traslados-detalle-productos`
(PR #47, `74be250`), mergeadas a `main` con `--no-ff`. **Solo frontend, sin migraciones.**

**Método de pago favorito** (decisión Joel: por usuario en esa PC, sin backend):
- `lib/favoritePaymentMethod.ts` (+14 pruebas): llave localStorage `tadaima-caja-metodo-fav:{userId}`,
  lectura tolerante a basura, `startingPayment`, `toggleFavorite`, `withFavoriteTerminal`.
- `SellPage`: el menú de método lista los 4 métodos (el activo "· actual") con un círculo-check a la
  derecha; insignia roja en la esquina del botón cuando el activo es el favorito. `clearCart` (tras
  cada cobro), `makeMesa` (mesa inicial y "+") y la hidratación de mesas vacías arrancan en el
  favorito. **Cambia la regla vieja** "tras cobrar SIEMPRE vuelve a Efectivo": ahora vuelve al
  favorito (Efectivo si no hay). Con Tarjeta guarda la terminal y `selectTerminal` la actualiza; si la
  terminal ya no existe, el efecto de terminal zombie la limpia y sale el aviso ámbar. Marcarlo no
  cambia la venta en curso; preventa / solo efectivo / precio socio siguen mandando.
- Guía in-app de Caja (callout) y `AGENTS.md` §5.

**Traslados — detalle de productos** (`GET /transfers` ya traía `items.product`):
- La tarjeta enseña "Ver N productos" (botón) → `components/transfers/TransferDetailModal.tsx`:
  origen/destino, quién lo pidió, fecha, nota, "N productos · M piezas", cada producto con foto, SKU y
  ×cantidad, buscador si hay más de 8. Pendiente + permiso: Recibir / Cancelar desde el popup
  (reusa `handleComplete`/`handleCancel`, que ahora regresan boolean y cierran el popup).
- `lib/transferItems.ts` (+9 pruebas), `getStatusInfo` movido a `components/transfers/transferStatus.ts`.
- Callout en la guía in-app de Inventario (Traslados). Ruta de la pantalla: `/transfers`.

**Verificado:** vitest 669 en `main` mergeado, tsc = base (459, sin errores nuevos), `vite build` OK.
QA local (SQLite): favorito Transferencia/Tarjeta+terminal en venta siguiente y mesa nueva, recarga,
desmarcar; popup de traslado, Escape, Recibir desde el popup, 375px sin scroll horizontal. Pendiente
en prod: probar con un cajero real y con un traslado de muchos productos (buscador).

**Deploy (2026-10-09 ~14:00 Tijuana) — rev tadaima-00068-yil (rollback `tadaima-00066-map`).**
Candidato sin tráfico desde un worktree de `main` (Dockerfile): `Nothing to migrate`, `/`, `/caja`,
`/transfers` y `/tadaimaus/` 200, API 401 sin sesión, cero 5xx; el bundle trae las dos mejoras.
Promovido al 100%; `tadaimamexico.com` sirve el mismo bundle (`index-Ina84SVe.js`). Rollback:
`gcloud run services update-traffic tadaima --to-revisions tadaima-00066-map=100 --project tadaimapos --region us-east1`.

**Limpieza:** worktrees viejos `beautiful-liskov-b50b79` y `friendly-dubinsky-bff8af` (limpios, ya en
`main`) borrados, igual que los de esta sesión y las ramas mergeadas; configs de dev de prueba
quitadas de `.claude/launch.json`.

### Sesión 2026-10-08 (4) — Paquetes: endurecimientos (depurar-tomos, traslados, candado de stock, PR #45) — rev tadaima-00066-map

**Pedido Joel:** cerrar tres follow-ups de la entrada de Paquetes (rev `tadaima-00064-yec`) dejando la
rama lista para PR; después (00:00) decidió mergear y deployar esta misma noche. Rama
`claude/keen-murdock-c92ea5` desde `main` (worktree), commit `863ad39` + MASTERLOG `334dd23`, PR #45
mergeado a `main` con `--no-ff` (`0366c5b`). Sin migraciones.

**Cambios** (solo backend + docs):
- `tadaima:depurar-tomos` deja los `product_type='bundle'` fuera del universo (un paquete con categoría
  de librería y sin stock ya no se borra ni se re-tipa: su composición quedaría huérfana). Hallazgo: la
  "exclusión de componentes" que ya existía solo los sacaba de la búsqueda de historial, no de la lista
  de borrado; el test nuevo reventó con `FOREIGN KEY constraint failed` (rollback total del comando).
  Ahora un componente con stock 0 nunca se borra ni se desactiva: sigue la ruta "con stock" (manga
  no-tomo → producto). Es un comando manual que no ha corrido en prod con paquetes.
- **Los paquetes no se trasladan**: `TransferService::assertNoBundles` (en el service, así cubre la app
  móvil) rechaza paquetes al solicitar y al recibir con 422 "Los paquetes no se trasladan («X»
  PAQ-0001): desármalo aquí y ármalo en la otra tienda". Una solicitud vieja con paquete no se recibe
  pero sí se cancela. Motivo: su stock solo cambia armando/desarmando y vive en Exhibición.
- **Candado de borrar / editar composición por fila**: `BundleService::stockLock()` / `hasStock()`
  bloquean si CUALQUIER fila de `inventory` del paquete es ≠ 0 (antes era suma > 0: +2 en una tienda y
  −2 en otra colaba el borrado); una sola fila negativa bloquea con mensaje propio. `composition_locked`
  usa el mismo candado (`withExists` en el listado). `BundleAvailability` trata el stock negativo de un
  componente como 0, igual que `assemble`, así "puedes armar N" vuelve a ser exactamente lo que acepta
  el armado (la UI suma esos campos).
- Docs: `backend/AGENTS.md` (ADR-018, tabla Paquetes, tabla Traslados), `AGENTS.md` §5 y un callout
  en la guía in-app de Paquetes. Tests nuevos: `TransferBundleTest`, `BundleStockLockTest`, caso en
  `DepurarTomosTest`.

**Verificado:** SQLite 763/763; Postgres 17 local 761/763 (los 2 son `CashReportRangeTest`,
preexistentes y por la hora: usa `now()->toDateString()` en UTC contra el día de Tijuana, falla de
17:00 a 24:00); vitest guías 26/26; `vite build` OK; Pint marca 4 archivos con las mismas reglas que
ya fallaban en `main` (no se reformateó).

**Deploy (2026-10-09 00:10 Tijuana) — rev tadaima-00066-map (rollback `tadaima-00064-yec`).**
Candidato sin tráfico desde un worktree temporal de `main` (Dockerfile): `Nothing to migrate`, index y
`/tadaimaus/` 200, `/bundles` y `/transfers` 401 sin sesión, login sin errores de consola, cero 5xx;
SELECT en prod sin cambios (0 paquetes / 0 componentes / 0 armados, 4,891 productos, 982 ventas, 144
migraciones). Promovido al 100%; `tadaimamexico.com` ya sirve el bundle nuevo. Antes de este deploy
prod estuvo en `00064-yec` (Paquetes) desde las 23:21 sin errores ni 5xx y sin que nadie usara
`/bundles` con sesión. Si Paquetes completo tuviera que salir: `--to-revisions tadaima-00062-kof=100`
(con paquetes armados: desarmar antes y no borrar productos ni ajustar stock de paquetes desde la
versión vieja).

**Para la prueba del equipo (mañana):** crear paquete (SKU `PAQ-0001` + código de barras) → armar N
en su tienda (Automático y forzando Bodega; el "Puedes armar" debe coincidir) → imprimir etiqueta →
vender en Caja (ticket; baja el stock del paquete, no el de las piezas) → cancelar esa venta (regresa el
paquete) → desarmar (piezas vuelven a Exhibición o Bodega, según se elija) → intentar borrar con armados
(debe negarse y mandar a desarmar). Reportar pantalla, tienda, qué esperaban y qué pasó. Pendientes
conocidos: cajero ve Editar/Borrar que dan 403; avisar a Ruben (`product_type` puede ser `bundle`);
follow-up frontend: `TransfersPage` muestra un toast genérico en vez del mensaje del 422 y su buscador
lista paquetes. Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-08 (3) — Caja: filtro por método de pago en el Historial del Día (PR #43) — rev tadaima-00062-kof

**Pedido Joel:** "revisa que los tipos de pago tengan filtros apropiados en Caja". La tienda pidió
filtrar transferencias el 2026-10-01 y se hizo solo en Ventas; el Historial del Día de Caja (botón
"Historial") solo tenía Todas/Canceladas y el buscador. Decisión (Joel): los mismos filtros de
Ventas en el Historial, con las preventas clasificadas por cómo se pagó el anticipo.

**Cambios** (solo frontend; rama `feat/historial-filtro-metodo` desde `main`, trabajada en un
worktree para no tocar `feat/paquetes`):
- `lib/paymentFilter.ts`: `historialEntryMatchesPaymentFilter` + `HISTORIAL_METHOD_OPTIONS` (sin
  "Varios"). Venta = igual que en Ventas; preventa = pagos del anticipo unidos a los de la venta
  emparejada cuando es un par mixto; sin anticipo solo entra en "Todos los pagos".
- `SellPage.tsx` (Historial): chips Efectivo / Tarjeta / Transferencia / Dólares / Mixto con contador.
  `historialView` (useMemo) aplica pestaña + método una sola vez para contadores y lista; las ventas
  emparejadas no se cuentan aparte (van dentro de su preventa). Combinables con Canceladas y con el
  buscador; estado vacío "Sin ventas con X hoy".
- Guía in-app "Historial de ventas": callout del botón Historial de Caja.
- Entró también `6b45282 test(backend)` (solo tests: suite Postgres determinista; sin cambios en app/).

**Verificado:** vitest 557 (+4 casos), eslint y tsc = base, `vite build` OK; backend SQLite 718 y
Postgres 17 local TODO verde (0 fallas). QA local con 5 ventas (Efectivo, Tarjeta, Transferencia,
Mixto E+T, Dólares) y una preventa con anticipo por Transferencia: Transferencia 3, Dólares 1, Mixto 2,
Tarjeta 1, Efectivo 3; Canceladas + Tarjeta → "Sin cancelaciones con Tarjeta hoy"; el buscador
filtra encima del método. Candidata sin tráfico: index y `/tadaimaus/` 200, API 401 sin sesión, login
sin errores de consola, bundle con el filtro y cero menciones de Paquetes. Luego se promovió al 100%.

**Deploy:** tadaima-00062-kof (rollback `tadaima-00060-viz`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-08 (2) — Filtro de método de pago server-side en Ventas (Ruben, PR #41) — rev tadaima-00060-viz

**Pedido Joel:** revisar si Ruben subió algo nuevo a `develop` y deployarlo. Paquetes sigue en
`feat/paquetes` sin tocar (Joel estaba editando `BundleList`/`BundlesPage`; el merge se hizo en un
worktree temporal de `main`, así que `feat/paquetes` todavía no trae este merge).

- **PR #41 `develop → main`** (1 commit de Ruben, sin migraciones): el filtro de método de pago de
  la lista de Ventas (`SalesController::index`, `SalesPage.tsx`) ahora viaja al backend como
  `payment_method_filter` y filtra en SQL antes de paginar (efectivo, tarjeta, transferencia,
  dólares, mixto). Antes se aplicaba en el cliente sobre las primeras 100 ventas: con rangos largos,
  las de Transferencia o Tarjeta en páginas no cargadas parecían no existir.
- Revisión: `whereRaw` con cadenas constantes y `LOWER()` (seguro e igual en Postgres); el valor del
  filtro solo entra por un `match` de casos fijos. Detalle sin efecto visible: el backend cuenta
  "dólar" como efectivo y el frontend lo separa, pero el filtro del cliente se sigue aplicando
  encima. Sin test propio.

**Verificado:** SQLite 718/718; Postgres 17 local: 5 fallas preexistentes (`PurgeNoStockProductsTest`
×4, `CategoryPivotRepairTest` ×1) + `CashReportRangeTest::test_expected_cash_usa_solo_dinero_fisico_y_no_tarjeta`,
que falla igual SIN este PR a esta hora (20:20 Tijuana = ya es otro día en UTC) y pasaba en la
mañana: depende de la hora, no de Ruben. Candidata sin tráfico: index y `/tadaimaus/` 200, `/sales`
401 sin sesión, login sin errores de consola, bundle con `payment_method_filter` y cero menciones de
Paquetes. Luego se promovió al 100%. Falta la revisión con sesión: Ventas → filtro de método con un
rango largo de fechas.

**Deploy:** tadaima-00060-viz (rollback `tadaima-00058-bek`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-08 — Filtros en Existencias por Tienda y Productos + reporte #7 + canceladas al cerrar caja (Ruben, PR #40) — rev tadaima-00058-bek

**Pedido Joel:** subir a prod lo nuevo de Ruben en `develop` sin tocar el módulo Paquetes. Paquetes
sigue en `feat/paquetes` (guardado como commit local `wip(paquetes)`, sin push); nada de Paquetes
entró a prod, ni migraciones ni endpoints ni menú.

- **PR #40 `develop → main`** (13 commits de Ruben, sin migraciones):
  - **Existencias por Tienda** (`StockSearchPage`, `InventoryController::productsStock`): filtro de
    stock por tienda con operador y cantidad libre (`<`, `=`, `>`) para la tienda primaria y la de
    comparación (`primary_stock_op/qty`, `compare_stock_op/qty`); filtro de categoría con buscador
    (`category_id`); preventas al final, ocultas con filtro de tienda activo y filtradas por cupo
    disponible; filtros rediseñados con estilos del sistema; se quitó "Más en tienda" y `sortDir`.
  - **Productos** (`ProductsPage`): filtro de categoría con buscador.
  - **Reportes** (`ReportsController`, `excelVentas.ts`, `excelTopTables.ts`): fix del filtro de
    ventas y Excel para Pier; reporte #7.
  - **Cerrar caja** (`CloseCashModal`): ventas canceladas en el resumen del día.

**Verificado:** SQLite 718/718 (712 base + 6 de Ruben); Postgres 17 local: tests de Ruben verdes
(`InventoryByProductTest`, `CashReportRangeTest`), las 5 fallas restantes son las preexistentes de
`PurgeNoStockProductsTest` / `CategoryPivotRepairTest` (harness de test, ya fallaban en `main`);
vitest 553/553. Candidata sin tráfico: index y `/tadaimaus/` 200, endpoints 401 sin sesión, login
carga sin errores de consola, bundle con `primary_stock_op`/`compare_stock_op` y CERO menciones de
Paquetes. Luego se promovió al 100%. Falta la revisión con sesión (Joel/equipo): Existencias por
Tienda, Productos y Cerrar caja.

**Deploy:** tadaima-00058-bek (rollback `tadaima-00056-siw`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-07 (3) — Módulo Paquetes (combos de productos con stock propio, PR #44) — rev tadaima-00064-yec

**Pedido Joel:** módulo nuevo en el menú para armar "paquetes" de 2+ productos (con cantidad), con su
propio nombre, foto, precio, SKU corto y código de barras imprimible; se vende en Caja como un producto;
armar consume stock de los componentes (ya no se venden sueltos) y el sistema dice cuántos se pueden
armar por tienda (admin ve todas; gerente/cajero la suya). Decisiones: nombre **Paquetes**, precio
manual con referencia (suma de sueltos + % de ahorro), origen Exhibición **o** Bodega por componente
(default Automático = Exhibición primero), etiqueta por ventana de impresión. Revisado en LOCAL.

**Decisión de diseño (ADR-018):** un paquete es una fila de `products` con `product_type='bundle'`
(como los tomos) + tablas nuevas `product_bundle_items` (composición) y `bundle_assemblies`
(bitácora). Así Caja, cobro, cancelaciones, reportes, imágenes y traslados funcionan sin tocarse: vender
descuenta solo el stock del paquete. Movimientos de armado = `inventory_movements` tipo
`transferencia` con `reference PAQ-{id}` (no se altera el CHECK de movimientos).

**Cambios backend** (`backend/`): migraciones `2026_10_07_000001` (extiende el CHECK de
`products.product_type` en Postgres; en SQLite recrea la tabla si el archivo es viejo; la base
`2026_05_19_000002` ya nace con 'bundle'), `000002` y `000003` (tablas nuevas);
`Services/BundleService` (CRUD, armar, desarmar, costo = Σ costo componente × qty),
`Services/BundleAvailability` ("puedes armar N" = min floor((exh+bod)/qty)), `Support/BundleCodes`
(SKU `PAQ-0001`, EAN-13 prefijo 200); `BundlesController` + 5 FormRequests + 2 Resources +
rutas `/bundles` (index, store, preview, show, update, destroy, assemble, disassemble, assemblies).
Toques: `ProductController` (`syncPrices` público, `stats.total_bundles`, candado de borrar
componente/paquete con stock), `MangaController::destroy`, `InventoryController` (rechaza ajustar
stock de paquetes a mano), `UpdateProductRequest` (no se re-tipa un paquete), purga de sin-stock
conserva paquetes. Docs: `backend/AGENTS.md` (tabla Paquetes + ADR-018) y `AGENTS.md` §5.

**Cambios frontend** (`landing/`, `packages/api`): `packages/api/src/bundles.ts` + `ProductType`
union; `hooks/queries/useBundles.ts`; libs puras con tests `lib/bundleMath.ts`, `lib/bundleDraft.ts`,
`lib/bundleLabel.ts`, `lib/barcode.ts` (+EAN-13 válido); `pages/BundlesPage.tsx` y
`components/bundles/*` (lista en tarjetas con semáforo "Puedes armar", asistente de 3 pasos con
lector y vista previa por tienda, diálogos Armar (origen por componente) / Desarmar (destino) /
Detalle con historial / Editar / Etiqueta con `jsbarcode`); menú "Paquetes" (`permisos.ts`,
`Layout.tsx`, router `/paquetes`); Caja: pill "Paquete" y guard de "Agregar stock"; tema de docs
`paquetes`. Dependencia nueva: `jsbarcode`.

**Tests (cierre 2026-10-08):** backend 5 archivos nuevos (`BundleCreateTest`, `BundleAssembleTest`,
`BundleStoreScopeTest`, `BundleCheckoutTest`, `BundleSearchTest`) → suite completa 755 verdes
(SQLite, 3,233 aserciones). Landing: 646 vitest verdes (52 archivos); `tsc -b` 459 errores (base de
`main` 460, cero en archivos de paquetes); eslint limpio; `vite build` OK; sin secretos ni
`console.log` en el diff.

**Verificado en local** (backend SQLite :8000 + landing :5174): crear paquete por lector/teclado,
"puedes armar" por tienda, crear y armar 2, armar 1 forzando Bodega, desarmar a Bodega, detalle con
historial, etiqueta EAN-13, Caja encuentra `PAQ-0001` con pill "Paquete" y lo mete al carrito.
Probado también como gerente (solo su tienda, 403 en tienda ajena) y en móvil (375 px). Lo que falta
para subir está al final de esta entrada ("Pendientes para la sesión de deploy").

**Revisión (agentes code-reviewer/typescript-reviewer) aplicada:** lock `FOR NO KEY UPDATE` en Postgres (evitaba
deadlock con el cobro), editar paquetes = admin/gerente, borrado atómico bajo lock, `components[].cost`
ya no sale como `{}` sin permiso, purga/depurar respetan componentes, `/inventory/move` rechaza paquetes;
front: menú ⋮ ya no se corta, detalle con clave de query por tienda, `parseMoney` estricto, lector
sin cierres obsoletos, borrador no se marca "restaurado" en falso.

**Iteración 2 (2026-10-08, feedback de Joel en local):** el paso 1 del asistente confundía
"piezas por paquete" con "cuántos paquetes armar" y pedía una tabla con checks. Ahora el paso 1
tiene dos zonas: "1. Elige los productos" (tabla con check, buscador que filtra en vivo, filtro de
categoría, switch "Solo con stock en {tienda}" por default, lector que marca o suma piezas) y
"2. Cada paquete lleva" (contador etiquetado **Piezas por paquete**, "Hay en tienda", "alcanza
para N"); el pie dice "Cada paquete: 1 × A + 2 × B" y "Con el stock de hoy: puedes armar N".
El paso 3 se renombró "¿Cuántos armar?" con el bloque "¿Cuántos paquetes armar ahora?" primero.
Archivos: `components/bundles/BundleProductTable.tsx` (nuevo), `BundleComponentPicker.tsx`
(reescrito), `lib/bundlePicker.ts` (+test), `lib/bundleDraft.ts` (`toggleComponent`,
`componentsSentence`), `useBundlePickerPoolQuery` en `hooks/queries/useBundles.ts`;
`BundlePickerResults.tsx` eliminado.

**Iteración 3 (2026-10-08, feedback de Joel):** borrar con armados mostraba "Sí, borrar" sin hacer nada →
ahora sale "Primero hay que desarmarlo" con botón "Ir a desarmar"; sin armados pide confirmación y borra.
Vista **Tabla** además de tarjetas (toggle persistido en `tadaima-bundles-view`, `BundleTable.tsx` con
encabezado fijo) y la barra de búsqueda/vista queda fija al hacer scroll.

**Cierre 2026-10-08 — aprobado por Joel en local ("me gusta, para mandar").** Se apagaron los
servidores locales, se borró la base SQLite local (`backend/database/local.sqlite`; se recrea con
`APP_ENV=sqlitelocal php artisan migrate:fresh --seed`); el WIP `ad27a46`, el merge `9fec3ab` y un
segundo merge de `main` (PR #41/#43, sin conflictos; suites re-verificadas sobre lo mezclado) se
aplanaron (`git reset --soft main`) en **un solo commit `feat(paquetes)` sobre `main`** en la rama
`feat/paquetes`, sin push. Revisión no aplicada (opcional, no bloquea): los diálogos Armar / Desarmar /
Editar reciben el paquete congelado en el estado `dialog` en vez de leerlo vivo de la lista por id, y
`bundlesQuery.isError` esconde la lista cacheada si falla un refetch (usar `isError && !data`).

**Deploy (2026-10-08 noche) — rev tadaima-00064-yec (rollback `tadaima-00062-kof`).** PR #44
`feat/paquetes → main` (merge `f56fa01`). Antes de subir, Joel pidió un check general: tres revisiones
de solo lectura (backend/migraciones, frontend/packages, pipeline de deploy) sin bloqueantes, más
SELECTs en prod: `product_type` solo `manga` 2,971 / `product` 1,920, CHECK exactamente
`('product','manga')`, sin tablas ni índices con los nombres nuevos. Fix previo `b15df57`:
`POST /bundles` con `catalog_visible=true` exige el flag de catálogo (un cajero podía crear el paquete
ya publicado en la tienda online); docblock de `InventoryController::bundleStockGuardError` corregido.
Suites sobre la rama: SQLite 755, **Postgres 17 local completa verde** (incluye la rama pgsql de la
migración del CHECK y el lock `FOR NO KEY UPDATE`), vitest 646. Candidato sin tráfico: las 3
migraciones `2026_10_07_*` en DONE (214 / 374 / 430 ms); en prod quedaron las 2 tablas y el CHECK con
`bundle` y los conteos no cambiaron (0 paquetes, 982 ventas); index y `/tadaimaus/` 200, `/bundles`
401 sin sesión, bundle con Paquetes, login sin errores de consola. Promovido al 100%.

**Pendiente:** prueba con sesión en prod (crear, armar, etiqueta, vender en Caja, desarmar); avisar a
Ruben (`products.product_type` ahora puede ser `bundle`; la app móvil lo tipa `'product'|'manga'` y
en runtime lo trata como producto normal). Follow-ups (chips): el cajero ve Editar/Borrar que el
backend rechaza con 403; `DepurarTomosCommand` no excluye `bundle` del conjunto que revisa; traslados
de paquetes sin candado; `lock_timeout` en migraciones futuras. **Rollback solo con `update-traffic`
(nunca `migrate:rollback`)**: si ya hay paquetes armados, desarmarlos antes y no borrar productos ni
ajustar stock de paquetes desde la versión vieja (no tiene los candados).

---

### Sesión 2026-10-07 (2) — Reportes por día-negocio + Excel 5 pestañas + comparar stock (Ruben, PR #39) — rev tadaima-00056-siw

**Pedido Joel:** subir a prod los cambios nuevos de Ruben en `develop`, con rollback.

- **PR #39 `develop → main`** (10 commits de Ruben, sin migraciones):
  - **Fechas en día-negocio Tijuana:** `GET /reports/sales` (ventas, pagos, preventas y desglose
    diario), traslados y apartados usan `DateRange::fromUtc/toUtc` en vez de `whereDate` (UTC).
    Antes una venta de la tarde-noche caía en el día siguiente del reporte.
  - **Excel de ventas:** 5 pestañas, sub-tabla Manga en Efectivo/Tarjeta/Transferencias
    ("TOTAL XX MANGA"), Costo/Utilidad en Resumen.
  - **Existencias por Tienda:** comparar stock entre dos tiendas (`primary_store_id`,
    `compare_store_id`, `sort_dir`; orden por exhibición con bindings).

**Verificado:** SQLite 712/712; Postgres 17 local: pruebas nuevas OK (las 7 fallas de
CashReportRange / PurgeNoStock / CategoryPivotRepair son preexistentes, fallan igual en `main`);
vitest 553/553. Candidata sin tráfico: index y `/tadaimaus/` 200, endpoints 401 sin sesión, bundle
con los cambios. Luego se promovió al 100%.

**Deploy:** tadaima-00056-siw (rollback `tadaima-00054-sev`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-07 (2) — Existencias por Tienda: filtros de comparación entre tiendas — pendiente deploy

**Pedido Ruben:** poder ver qué productos tiene una tienda con mucho stock mientras la otra tiene poco
o nada, y vice versa, para orientar al cliente a la sucursal correcta.

**Solución:** se extendió `GET /inventory/products-stock` con tres params nuevos (sin endpoint nuevo):
- `primary_store_id` — ordena por el stock de exhibición de esa tienda
- `compare_store_id` — ordena por la diferencia `stock_primary − stock_compare`
- `sort_dir=desc|asc` — desc = primary tiene más primero, asc = compare tiene más primero

Productos sin registro en una tienda cuentan como `0` (COALESCE) — nunca se excluyen.

**Cambios backend** (`InventoryController.php`): lógica de `orderByRaw` condicional con subqueries.
Tres modos: sin filtro (A-Z), una tienda (stock de esa tienda), dos tiendas (diferencia).

**Cambios frontend** (`StockSearchPage.tsx`): barra de filtros compacta encima del buscador con
dos selectores de tienda y un toggle. El toggle muestra el nombre explícito de la tienda
("Más en Centro" / "Más en Macro") para evitar ambigüedad sobre qué stock se está priorizando.
Solo aparece cuando hay más de una tienda activa.

**Tests:** 3 tests nuevos (15 total, todos pasan): sort desc por una tienda, sort desc/asc por
diferencia entre dos tiendas, verificación de orden correcto.

**Commits:** `aad52ec` (feat), `d66d293` (fix compacto), `5e5d22c` (fix label).
**Push:** `origin/develop` actualizado. **Pendiente:** deploy a producción.

---

### Sesión 2026-10-07 — Existencias por Tienda: lista paginada con stock embebido por sucursal — pendiente deploy

**Pedido Ruben:** la pantalla "Existencias por Tienda" solo consultaba un producto a la vez y estaba
limitada a la tienda del usuario. Cualquier cajero necesita ver el stock de TODAS las tiendas sin
restricción de rol, para indicarle al cliente dónde ir a recoger un producto.

**Decisión de diseño:** no tocar `GET /inventory` (usado por Caja, Traslados, Productos, Admin — todos
necesitan el filtro por tienda). Se crearon DOS endpoints nuevos exclusivos para esta pantalla:
- `GET /inventory/products-stock` — lista paginada de TODOS los productos con sus cantidades por
  tienda embebidas en el objeto (sin requerir que el usuario seleccione un producto primero).
- `GET /inventory/by-product/{productId}` — cross-tienda para un producto específico (lo usa
  `StoreStockBreakdown` cuando el usuario selecciona una fila).

Ambos endpoints: requieren autenticación, responden a cualquier rol, no exponen costo ni datos
financieros, solo nombre, SKU, imagen, tipo de almacén (exhibición/bodega), nombre de tienda,
teléfono y cantidad.

**Cambios backend** (`backend/`):
- `InventoryController.php`: dos métodos nuevos (`productsStock`, `byProduct`). Eager loading con
  `inventory.warehouse.store` y `images` (límite 1). Relación correcta: `inventory` (singular).
  Imagen: `$product->images->first()?->url` vía accessor de `ProductImage`.
- `routes/api.php`: rutas añadidas ANTES del wildcard `{productId}/{warehouseId}` para evitar conflicto.
- `tests/Feature/InventoryByProductTest.php` (nuevo, 12 tests, todos pasan): cajero ve todas las
  tiendas, no expone costo, 404 en producto inexistente, requiere auth, paginación, filtro de búsqueda,
  separación exhibición/bodega.
- `backend/AGENTS.md`: tabla de endpoints de Inventario actualizada.

**Cambios frontend** (`packages/api/`, `landing/`):
- `packages/api/src/inventory.ts`: tipos `ProductStockStore`, `ProductStockItem`, `ProductsStockParams`,
  `ProductsStockResponse`; funciones `getProductStockByStore` y `getProductsStock`.
- `landing/src/hooks/queries/useInventory.ts`: `useProductsStockQuery` (lista paginada, cache 60s,
  `placeholderData` para transición suave) y `useProductInventoryQuery` actualizado al nuevo endpoint.
- `landing/src/pages/StockSearchPage.tsx` (reescritura completa): la pantalla carga la lista de
  todos los productos al entrar (sin que el usuario busque primero). Cada fila muestra imagen,
  nombre, SKU y chips de stock por sucursal. Al seleccionar una fila, el panel derecho muestra
  `StoreStockBreakdown` con botones Llamar/WhatsApp. Búsqueda con debounce 300ms, filtro
  server-side, paginación con `last_page > 1`. La tienda del usuario se resalta ("Tu tienda").

**Fixes de TypeScript** (stricto `exactOptionalPropertyTypes`):
- `highlightStoreId?: number | null` → spread condicional en JSX para evitar asignar `null` a prop
  que solo acepta `number | undefined`.
- `stockParams` construido condicionalmente para evitar `search: undefined` en el tipo.

**Verificado:** 12 tests PHPUnit nuevos pasando; `npm run test` sin errores nuevos; tsc sin
regresiones en lo tocado (la base tiene ~450 errores preexistentes).

**Commits:** `7c18b71` (backend: endpoints + tests + docs) y `65a897a` (frontend: API + hook + página).
**Rama:** `develop`. **Pendiente:** push + deploy a producción.

---

### Sesión 2026-10-07 — Existencias por Tienda: listado cross-tienda (Ruben, PR #38) — rev tadaima-00054-sev

**Pedido Joel:** subir a prod lo que Ruben dejó en `develop`, con cuidado y con rollback.

- **PR #38 `develop → main`** (merge commit; commits `7c18b71`, `65a897a` de Ruben):
  - Backend: `GET /inventory/products-stock` (paginado, máx 200, `?search=`) y
    `GET /inventory/by-product/{id}`. Solo lectura y **cross-tienda a propósito**: cantidades
    Exhibición/Bodega + nombre y teléfono de la tienda, sin costos; cualquier rol autenticado.
  - Frontend: `StockSearchPage` lista todos los productos con su stock por tienda sin elegir uno primero.
  - Sin migraciones.

**Verificado:** SQLite 709/709; Postgres 17 local: `InventoryByProductTest` 12/12 (las fallas de
CashReportRange / PurgeNoStock / CategoryPivotRepair ya fallan igual en `main`, preexistentes);
vitest 553/553. Candidata sin tráfico: index y `/tadaimaus/` 200, endpoints nuevos 401 sin sesión,
bundle con la pantalla nueva. Luego se promovió al 100%.

**Deploy:** tadaima-00054-sev (rollback `tadaima-00052-jin`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-05 — Excel de Ventas en pestañas (Ruben, PR #37) — rev tadaima-00052-jin

**Pedido Joel:** subir a prod lo que Ruben dejó en `develop`.

- **PR #37 `develop → main`** (fast-forward, commit `d5c438a` de Ruben): el Excel de Ventas / corte
  ahora va en pestañas — Resumen · Efectivo · Efectivo Manga · Tarjeta · Tarjeta Manga ·
  Transferencias · Transferencias Manga · Preventas. Devoluciones a la derecha de Efectivo;
  descuentos/aumentos y Egresos en Resumen, que liga los totales de cada pestaña con fórmulas.
  Solo frontend (`landing/src/pages/reports/*`), sin migraciones.

**Verificado:** vitest 553/553. En la candidata: index y `/tadaimaus/` 200, API 401 sin sesión,
bundle con las pestañas nuevas. Pendiente: el PR #36 (PDF) toca reportes, puede pedir rebase.

**Deploy:** tadaima-00052-jin (rollback `tadaima-00050-haq`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-04 — Promos con varios productos sueltos + flechas de orden visibles — rev tadaima-00050-haq

**Pedido Joel:** poder crear promos eligiendo varios productos (solo esos), no solo por categoría.
Y en Productos, las flechitas de orden del stock "apenas se ven".

**Hallazgo:** elegir productos sueltos ya se podía desde la rev 00048 (pestaña "Buscar producto"),
pero no se notaba: abría en "Por categoría" y al cambiar la búsqueda no se veía lo elegido.

- **Promos — selector del paso 2 y "Agregar productos"** (`ProductPicker.tsx`, nuevos
  `PickerSearchPane.tsx` / `PickerChosenPane.tsx`, `resolveEnterPick` en `lib/promoProductPicker.ts`):
  tres pestañas "Elegir productos" (default), "Categoría completa" y "Elegidos (N)".
  - Enter / lector agrega por código de barras o SKU EXACTO, o por el único NOMBRE que coincide;
    nunca por código parcial y nunca desmarca. Avisa "Agregado", "Ya estaba elegido", "Ya está en la
    promo", "Hay N productos…" o "No encontramos". Con mouse el foco regresa al buscador.
  - El resumen nombra hasta 3 productos sueltos; con uno solo el nombre sugerido es "2x1 en {producto}".
  - Solo frontend: motor de cobro y backend sin cambios.
- **Productos / Tomos:** flecha de orden en píldora roja con flecha blanca + encabezado en claro
  cuando la columna está ordenada; ícono sin ordenar más grande (`SortIndicator` en `ProductsPage.tsx`).

**Verificado:** vitest 551, sin errores nuevos de tsc ni eslint en lo tocado; recorrido en local
(crear promo con 2 sueltos, lector, Elegidos, Agregar productos, 375 px) + revisión de código
aplicada. No se probó cobro en Caja local (caja demo vencida); el motor no cambió. En la candidata:
index y `/tadaimaus/` 200, API 401 sin sesión, bundle con ambos cambios.

**Deploy:** tadaima-00050-haq (rollback `tadaima-00048-tid`). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-03 — Rediseño de Promos "para abuelitos" + comentario por línea en Caja — rev tadaima-00048-tid

**Pedido Joel:** a las tiendas les cuesta la pantalla de Promos ("según yo ya es por categoría") y
quieren ver fácil qué productos trae cada promo. Además, en Caja, un comentario corto por línea
desde el menú ⋮ como recordatorio.

**Hallazgo:** las promos NUNCA fueron por categoría: una promo se cuelga de 1..N productos (pivote
`product_promotion_assignments`). Joel decidió que "por categoría" sea un **atajo** (marca los
productos que la categoría tiene hoy; los nuevos NO entran solos). Motor de cobro sin cambios.

- **Promos** (`/promos`, `components/promos/*`, lógica pura `lib/promo*.ts` con tests):
  - Una sola lista en tarjetas (adiós pestañas Gestión/Asignadas): frase llana, estado
    (Activa/Programada/Pausada/Terminó), vigencia en español, tienda, buscador y filtros.
  - "Ver los N productos" despliega por categoría con Compartir/Quitar y "Quitar los N de {cat}".
  - Asistente de 3 pasos (qué promo → qué productos [por categoría o buscando sin acentos] → cuándo).
    Agrega por lotes de 100; los que chocan con otra promo se saltan y se listan con su motivo.
  - Editar una promo terminada con fecha vigente la reactiva. El gerente ya no ve promos de OTRAS
    tiendas (solo generales + la suya).
  - Backend aditivo: `POST /promotions/{id}/products/detach` (lote) + `max:500` ids por envío.
  - `DemoSeeder` con 8 promos (varios productos y estados). Docs in-app y escenas de capturas al día;
    **pendiente recapturar** las imágenes de Promos (`npm run docs:capture`).
- **Comentario por línea** (`sale_items.comment`, migración `2026_10_03_000001`, máx. 80, exige
  `calc_version: 2`): opción "Comentario" en el ⋮, se ve junto al nombre en Caja, Historial y
  Ventas. **No** toca montos ni se imprime en el ticket (confirmado por Joel). Una pieza escaneada
  después no lo hereda; al pasar la mesa a preventa se limpia.

**Verificado:** backend 697 (SQLite), vitest 538, tsc igual a la base, `vite build` OK; recorrido
en local con datos demo (admin, gerente y cajero) y dos revisiones de código aplicadas. Postgres
local no estaba levantado (la migración es una columna nullable, sin SQL a mano). En la candidata:
páginas 200, bundle nuevo, y en Supabase la columna `comment` creada y las 15 promos intactas.

**Deploy:** tadaima-00048-tid (rollback `tadaima-00046-vov`; la columna nueva es nullable y la
revisión vieja la ignora). Pedir Ctrl+Shift+R / incógnito por la caché PWA.

---

### Sesión 2026-10-03 — Excel de ventas con la estructura de la app (Ruben) + la cancelación exige caja abierta — rev tadaima-00046-vov

**Pedido Joel:** bajar de `develop` los cambios de Ruben ("Reportes estructura para pier", hash
`1cf1153`, PR #35) y deployar. En Reportes gana su Excel.

- **Excel de ventas y del corte = réplica del Excel de la app** (`excelVentas`, `excelTopTables`,
  `excelBottomTables`, `excelSheet`; `exportExcel.ts` quedó delgado): tablas lado a lado 1 Efectivo ·
  2 Tarjeta · 3 Transferencias / Depósitos · 4 Preventas · 5 Devoluciones; renglón "📘 MANGA
  NACIONAL (incluido)" bajo cada TOTAL y cuadro "Manga Nacional" en el resumen; fórmulas con su
  valor guardado; tablas por ticket X.1 Descuentos y ofertas / X.2 Aumentos (el ajuste cae en el
  método PRINCIPAL de la venta — `discount_entries` / `surcharge_entries` con `bucket`); 6 Egresos.
  Ya no hay encabezados ni subtotales por categoría en el Excel (la pantalla sí sigue por categoría).
  El Excel del corte lleva el título "TADAIMA - CORTE DE CAJA".
- **Cancelaciones:** `Controller::refundSessionId()` — si el cliente no manda `cash_session_id` (la
  app móvil nunca la manda) la salida cae en la caja ABIERTA de quien cancela. Si hay efectivo que
  devolver y no hay caja, `SaleCancellationService` lanza y la cancelación entera se revierte
  ("Abre tu caja para registrar la salida de efectivo de esta cancelación"); el modal web
  deshabilita el botón. Ojo: un admin sin caja abierta ya no cancela ventas en efectivo desde la web.

**Verificado (antes de fusionar):** backend 687 (SQLite) y 78 de cancelación/ventas/preventas en
Postgres local; vitest 429; tsc igual a la base; `vite build` OK. El Excel generado se comparó
contra la muestra del equipo (`Tadaima_Reporte_2026-10-03.xlsx`): encabezados, posiciones,
combinaciones y fórmulas iguales.

**Nuestro PR #34** (misma función del Excel, hecha en paralelo) se cerró: gana la versión de Ruben.
De ahí solo se rescató el PDF con el mismo formato y la guía de Reportes → **PR #36, pendiente de
merge y deploy** (el PDF de prod sigue con el formato viejo, por categoría).

**Deploy:** tadaima-00046-vov (rollback `tadaima-00044-boy`). Sin migraciones. Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-03 — Costo de tomos: fix del modal (costo = precio) + homologación al 30% — rev tadaima-00044-boy

**Pedido Joel:** el equipo vio los "costos reales" de los tomos en 0. Investigar si alguien o un
update los bajó, arreglar lo que estuviera mal y homologar: costo = precio A × 0.70 (margen 30%;
ej. Tomo 19 MHA 159 → 111.30) en TODOS los tomos.

**Investigación (solo lectura):** nadie los bajó; los tomos nunca tuvieron costo. El POS viejo trae
costo 0 en todos (6 extractos) y el import lo deja NULL. Respaldos del 26 y 28 sep: 15-16 tomos
con costo de ~2,800-2,900; `system_logs` sin ningún tomo que pasara de costo a 0;
`pg_stat_statements` solo con UPDATE de una fila por id. El modal mostraba "Margen 100% / Costo
real $0.00" para un tomo sin costo.

**Bug encontrado y arreglado:** "Editar Tomo" con el campo Margen vacío (usuario sin
`can_view_cost`, o campo borrado) mandaba `profit_margin_percent: 0` → costo = precio (21 tomos).
- `App\Support\TomoCost`: regla única (`MARGEN_DEFAULT = 30`).
- `MangaController::update` → `resolveCostForUpdate()`: margen vacío/0 = conservar el margen del
  tomo (precio A igual → no toca; precio A cambia → el costo lo sigue). Base = `price_1` que queda
  guardado. Cubre a los bundles viejos en caché. `store()` sin cambio.
- `MangaCompatResource`: tomo sin costo → margen `null` (antes 100).
- `lib/mangaMargin.ts` + `MangaEditModal`: sin margen válido no se manda la llave; campo vacío con
  leyenda "Vacío o 0 = se conserva el margen actual"; badge "Costo real" sobre el precio normal.

**Datos (prod):** comando nuevo `tadaima:homologar-costo-tomos` (`--dry-run`, `--csv`,
`--revertir=<id del system_log>`; escribe por conjuntos, solo `products.cost` de `manga`).
Corrida real: 2,886 escritos (2,863 sin costo · 21 costo = precio · 2 otro costo), 39 ya en regla →
2,925/2,925 tomos en regla. Registro `system_logs` #3786 (guarda el costo anterior de cada tomo).
Respaldo previo: `~/Documents/JOEL/supabase-catalogo-pre-homologar-costo-2026-10-03.dump`
(products + product_prices). CSV y log en `MAcro Productos SQL/homologar-costo-tomos-20261003*`.

**Verificado:** backend 683 (SQLite) y los 36 nuevos también en Postgres local; vitest 419 (+7);
tsc y lint = base; `vite build` OK. QA local: gerente sin permiso de costos guarda un tomo y el
costo no cambia (también con el payload del bundle viejo). Revisión independiente sin altos;
corregidos 2 medios. En prod, antes vs después: productos normales, inventario, precios y
`sale_items` idénticos; únicos productos modificados: 2,886 tomos. `--revertir=3786 --dry-run`:
2,886 restaurables, 0 omitidos.

**Pendientes / ojo:** (1) después de cada import de .bak, volver a correr el comando (los tomos
nuevos entran sin costo). (2) El alta de tomos (`store`) aún acepta margen 0. (3) En "Editar Tomo"
el campo "Precio Público" no se guarda; el precio real es "Precio Normal". (4) En Postgres local
fallan 5 tests que ya fallaban antes (`PurgeNoStockProductsTest` ×4, `CategoryPivotRepairTest` ×1).
(5) Reportes de días pasados: las ventas de tomos sin costo congelado ahora toman el costo nuevo.

**Deploy:** tadaima-00044-boy (rollback `tadaima-00042-fik`). Rollback de datos:
`php artisan tadaima:homologar-costo-tomos --revertir=3786`. Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-03 — Reportes y Excel del corte agrupados por categoría A-Z — rev tadaima-00042-fik

**Pedido Joel:** en Reportes y en el corte de caja, ordenar/agrupar los productos por categoría A-Z,
con las mismas categorías que tiene cada producto en Productos.

- Backend: `GET /sales` trae `items.product.categories` (nombres en el orden del pivote) y
  `cancelled_items[].categories` (una venta cancelada completa ya no trae el producto en `items`).
  Sin migraciones.
- `reports/reportCategories.ts`: grupo = primera categoría (para no contar la venta dos veces);
  "Sin categoría" y "Preventas" al final. `buildGroupedProducts` ordena por categoría y luego como antes.
- Pantalla (Ventas por Producto): encabezado por categoría con piezas y venta + las categorías bajo
  cada producto. Excel (Efectivo y Tarjeta) y PDF: encabezado y "Subtotal {categoría}" por grupo.
  El Excel del corte usa el mismo armado. Totales sin cambio.

**Verificado:** backend 653 (+2 `SaleItemCategoriesTest`, también en Postgres local), vitest 412
(+8), tsc y lint = base. QA local: grupos en pantalla, venta cancelada cae en su categoría, Excel con
encabezado y subtotal, PDF generado. Revisión independiente sin altos; corregido: "MANGA"/"Manga" =
un solo grupo (no repite encabezados) y `cancelled_items` ya no consulta productos si no hay cancelaciones.

**Deploy:** tadaima-00042-fik (rollback `tadaima-00040-ceq`). Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-02 — Preview del total en dólares en el panel de cobro (Caja) — rev tadaima-00040-ceq

**Pedido Joel (captura):** junto a "PESOS RECIBIDOS", al lado del botón "$ Dólares", ver cuánto es el
total en dólares sin abrir la calculadora.

- `SellPage`: "≈ US$X" en verde (total ÷ TC, 2 decimales) a la izquierda de "$ Dólares". Oculto en
  Mixto (igual que el botón) y si el total es 0. Solo pantalla.

**Verificado:** vitest 404, tsc y lint = base. QA local: $399 / TC 15.50 → "≈ US$25.74"; tablet 768
sin desborde.

**Deploy:** tadaima-00040-ceq (rollback `tadaima-00038-tib`). Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-02 — Total en dólares en la calculadora "Dólares del cliente" (Caja) — rev tadaima-00038-tib

**Pedido de tienda (WhatsApp con foto):** en "Dólares del cliente" solo salía "TOTAL A PAGAR $4,578
MXN" y el cajero hacía la cuenta a mano para decirle al cliente cuánto es en dólares.

- `UsdCalculatorModal`: debajo del total, "EN DÓLARES US$269.29" (total ÷ TC, 2 decimales) en verde,
  mismo tamaño. Con pesos ya recibidos: "faltan US$X en dólares". Solo pantalla; el cobro no cambia.
- Guía in-app (Caja → dólares) actualizada.

**Verificado:** vitest 404, tsc y lint = base. QA local: $399 / TC 15.50 = US$25.74; con $100
recibidos, faltan US$19.29; móvil 375 px sin desborde.

**Deploy:** tadaima-00038-tib (rollback `tadaima-00036-fuy`). Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-02 — Las pantallas ya no se recargan solas (cargan al entrar y con "Actualizar") — rev tadaima-00036-fuy

**Reporte de tienda (gerente Centro, Reporte de Ventas):** la pantalla se refrescaba sola y perdían
su lugar. El botón global del 2026-10-01 solo se AGREGÓ; el polling (Ventas cada 20 s) y la recarga
al volver a la ventana seguían. PR joeldorado/tadaima-pos#29 (otra sesión), integrado junto con los
fixes del Excel en Chrome y del lector en Nuevo Producto.

- Sin `refetchInterval` en pantallas de datos: Ventas, Reportes, Productos/Tomos, Preventas,
  Inventario, Traslados, Insumos, Promos. `refetchOnWindowFocus: false` global.
- Siguen en fondo sin mover la pantalla: caja abierta, avisos, carritos de Caja, usuarios conectados.
- Botón "Actualizar" en verde y a la vista en la barra de filtros de Ventas y Reportes, con "hace X
  min". Regla en `AGENTS.md`: no volver a meter `refetchInterval` en pantallas de datos.

**Verificado:** sobre main integrado: vitest 404, tsc = base, build OK.

**Deploy:** tadaima-00036-fuy (rollback `tadaima-00034-gol`). Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-02 — El lector de códigos no escribía nada en "Nuevo Producto" — rev tadaima-00034-gol

**Reporte de tienda (video):** en Productos → Nuevo Producto escaneaban con el lector USB y no salía
nada. Joel sospechaba del borrador de 24 h: no es eso (se restaura una sola vez al abrir y solo
escribe). Causa: el modal abre con dos clics y el foco queda en `<body>`; el SKU no tenía foco y, a
diferencia de Caja, en Productos nadie escuchaba el lector → las teclas se perdían. Además, con un SKU
restaurado del borrador, escanear tras dar clic pegaba el código al final del viejo.

- `ProductModal`: monta `useBarcodeScanner` en la pestaña General → el escaneo REEMPLAZA el SKU esté
  donde esté el cursor (también el del borrador) y pasa a "Nombre" si está vacío.
- Alta nueva: el cursor arranca en SKU con lo restaurado seleccionado.

**Verificado:** vitest 401, tsc y lint = base. QA local con ráfaga simulada del lector: sin foco, con
foco en Nombre, con SKU restaurado del borrador; escribir a mano sigue igual; código repetido sigue
mostrando el aviso de duplicado.

**Deploy:** tadaima-00034-gol (rollback `tadaima-00032-naj`). Pedir Ctrl+Shift+R en esa laptop.

---

### Sesión 2026-10-02 — El Excel del corte no se descargaba en Chrome (en Edge sí) — rev tadaima-00032-naj

**Reporte de tienda:** una cajera en Windows + Chrome, en Caja → Cerrar Caja → "Descargar reporte
(Excel)", no recibió el archivo; en Edge sí bajó. Causa en el código (`exportExcel.ts`): la descarga
sale varios segundos después del clic (pide todas las páginas de ventas + genera el Excel), con un
`<a download>` fuera del DOM y el blob liberado en el mismo instante; además siempre decía "Excel
descargado correctamente". Chrome la trata como descarga automática y la puede bloquear en silencio
(icono en la barra de direcciones), según el estado de ese navegador.

- `lib/downloadFile.ts`: `downloadBlob` (anchor en el DOM, blob liberado hasta 60 s después) y
  `downloadWithRetry` (descarga + aviso "Archivo listo" con botón "Descargar otra vez", que es un
  clic nuevo y Chrome sí lo deja pasar).
- Aplicado al Excel del corte (turno y toda la tienda) y Reportes (`exportReportExcel`), Reporte del
  Día de Ventas (ahora con aviso de error) y descargar imagen en Promos.

**Verificado:** vitest 401 (+2 `downloadFile.test.ts`), tsc y lint = base. QA local: corte turno y
tienda, "Descargar otra vez" encima del modal (el corte sigue abierto), Reporte del Día.

**Deploy:** tadaima-00032-naj (rollback `tadaima-00030-zeq`). Pedir Ctrl+Shift+R en esa caja.

---

### Sesión 2026-10-01 — Botón global "Actualizar" (traer datos nuevos) en todas las pantallas — rev tadaima-00030-zeq

**Pedido Joel:** las pantallas cargan y se refrescan solas cada rato, pero no había un botón
visible para traer los datos nuevos en ese momento. Un solo botón y una función genérica, para
todos los usuarios. (Revierte la decisión del 2026-05-21 de quitar el "Actualizar" manual.)

- `lib/screenRefresh.ts`: `refreshScreen()` vuelve a pedir las queries montadas, marca las demás
  como viejas y corre las cargas manuales registradas; clics repetidos = un solo refresh.
- `RefreshDataButton` en el sidebar del Layout (arriba de Avisos) y flotante en Caja cuando el
  menú está oculto. Toast "Datos actualizados" / "No se pudo actualizar. Revisa tu conexión."
- Pantallas sin React Query enganchadas con `useScreenRefresh` (sin spinner de pantalla
  completa): Apartados, Tiendas, Admin → Inventario y Permisos, Ajustes → Logs.
- Se quitaron los botones apagados (`{false && …}`) de Ventas y Productos. Guía in-app
  (Primeros pasos) y regla en `AGENTS.md`.

**Verificado:** vitest 399 (+9 `screenRefresh.test.ts`, incl. sin red y red colgada), tsc y lint = base. QA local: Ventas,
Apartados, Admin Inventario y Caja (tablet y móvil, carrito intacto) vuelven a pedir datos; sin
backend sale el aviso de error; tema claro, menú colapsado y ancho. Revisión independiente:
sin altos; medios corregidos (sin internet ya no dice "actualizado"; tope de 25 s si la red se
cuelga) + el botón no roba el foco del campo de código en Caja y Apartados refresca el detalle abierto.

**Deploy:** tadaima-00030-zeq (rollback `tadaima-00028-tam`). Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-01 — "Borrar corte" (solo admin) para limpiar cortes de prueba — rev tadaima-00028-tam

**Problema:** Ruben prueba en PROD con la tienda "Tadaima Test #2" (id 4) y sus cortes de prueba
descuadran Cortes de Caja en "Todas las tiendas". Revisado en prod (solo lectura): cortes #3, #4,
#7, #13 de la tienda 4 (1 venta de $400); el **#13 abrió con $6,632,262,600** (error al teclear).
Las tiendas reales no tienen nada mezclado. Joel pide botón de admin para borrar con todo lo que
conecta + advertencia roja + tabla de lo que se borra. PR joeldorado/tadaima-pos#26 (`8906142`).

- `CashSessionDeletionService`: `GET /cash/sessions/{id}/delete-preview` + `DELETE
  /cash/sessions/{id}` (solo admin, `confirm: "BORRAR"`). Borra ventas (stock neto de cancelaciones
  regresa al almacén de donde salió; no duplica las devueltas con /return), folios de preventa
  creados en ese corte por ese cajero, movimientos de caja e insumos pagados de esa caja.
- Candados: bloquea folios con cobros en otros cortes o creados en otro momento; confirmar
  explícito si mueve otros cortes; el DELETE manda los conteos vistos (si cambió, no borra);
  locks; renglones completos en `system_logs` (`cash_session.deleted`).
- Fondo inicial al abrir caja: máximo $1,000,000.
- Cortes: botón rojo "Borrar corte" (solo admin) + modal (portal) con banda roja, tablas y BORRAR.

**Verificado:** backend 651 (+13 `CashSessionDeletionTest`), Postgres local 58, vitest 390, tsc y
lint = base. Revisión independiente: alto (modal recortado → portal) y medios corregidos. QA local
como admin: corte con 4 ventas borrado, stock 26→27 / 35→37 / 12→13, log escrito.

**Pendiente (Joel/admin, desde el botón):** borrar los cortes de prueba #3, #4, #7 y #13 de la
tienda 4. No se borró nada en prod a mano.

**Deploy:** tadaima-00028-tam (rollback `tadaima-00026-yug`). Pedir Ctrl+Shift+R.

---

### Sesión 2026-10-01 — Clientes: el buscador trae siempre también a los socios Tadaima — rev tadaima-00026-yug

**Reporte de tienda:** en Gestión de Clientes escribían al socio recién dado de alta y no salía.
La pantalla SÍ está conectada a socios (mismo `GET /external/customers` que Caja, sin candado de
rol), pero solo consultaba socios cuando NINGÚN cliente del POS coincidía, sin indicador de
"buscando", y el filtro local era sensible a acentos y a la frase completa. PR
joeldorado/tadaima-pos#25 (`f5c509e`), solo frontend.

- Con 2+ letras busca en socios siempre: arriba clientes del POS, abajo "Socios Tadaima" con
  "Buscando…" / "No se encontró". Socio que ya es cliente → botón "Abrir" (no se duplica); si no,
  "Agregar".
- `lib/customerSearch`: filtro local sin acentos y palabra por palabra (nombre, correo, teléfono,
  número de socio). Caja sin cambios.

**Verificado:** vitest 390, tsc = base, lint = base − 1. QA local (stub de socios): "ana" muestra
la local Ana Sofía Rivera y el socio Ana García; Agregar → cliente; "garcia" sin acento lo
encuentra y el socio pasa a "Abrir".

**Deploy:** tadaima-00026-yug (rollback `tadaima-00024-wev`). Pedir Ctrl+Shift+R en tiendas.

---

### Sesión 2026-10-01 — Cajero ajusta el tipo de cambio + filtro por Transferencia/Mixto en Ventas — rev tadaima-00024-wev

**Pedido de Joel:** quitar el flag para que los cajeros puedan editar el tipo de cambio. En Caja,
el botón de ajustes del TC (junto a Efectivo) era `active === "Efectivo" && isAdmin`; ahora lo ve
cualquier rol. PR joeldorado/tadaima-pos#23 (`c8a935f`), solo frontend + guía in-app.

- El ajuste cambia el TC de **esa pantalla de Caja** (estado local); se guarda en las ventas con
  dólares (`sales.exchange_rate`). La referencia global sigue en Configuración (admin) y la Caja
  se re-sincroniza cuando el admin la cambia. El backend no valida el TC.
- Aviso: un TC mal puesto por el cajero mueve el reparto pesos/dólares de su corte.

QA local como cajero: aparece el botón, TC 15.50 → 18.25 y la calculadora de dólares usa $18.25.

**Filtro por Transferencia y Mixto en Ventas** (PR joeldorado/tadaima-pos#24, `f68cdc6`): en tienda
piden filtrar por transferencias. El filtro de método de la Lista de Ventas no tenía Transferencia,
miraba solo el PRIMER pago (una mixta salía solo bajo su primer método) y "Dólares" buscaba el
método viejo (desde 2026-05-28 los USD van como Efectivo + `cash_received_usd`). Ahora
`lib/paymentFilter` revisa todos los pagos: Efectivo, Tarjeta, Transferencia, Dólares (USD
recibidos), Mixto y Varios/Preventas; el renglón de una mixta dice "Mixto". QA local: 4 ventas →
Transferencia #124+#125, Mixto #125, Dólares #126, Efectivo #125–#127.

**Verificado:** vitest 387, tsc = base (462), lint = base. Solo frontend, sin migraciones.

**Deploy:** tadaima-00024-wev (rollback `tadaima-00021-xew`). Pedir Ctrl+Shift+R en tiendas.

---

### Sesión 2026-09-30 — El cajero corrige ventas: tarjeta, toda la tienda y "Corregir pago" — rev tadaima-00021-xew

**Pedido:** el admin tenía que ir a arreglar ventas mal hechas; el dueño dio luz verde a que
el cajero pueda. Revisado (código + prod solo lectura): **no había validación de rol que
quitar** — cajeros ya cancelaban ventas en efectivo (CAJA MACROPLAZA, 28/09). Bloqueaban
4 cosas, las 4 confirmadas por Joel. PR joeldorado/tadaima-pos#22 (`440353e`), sin migraciones.

**Qué cambia** (decisiones de Joel):
- **Cancelar con tarjeta** (total/parcial), para todos: regresa stock y queda registro; NO sale
  efectivo del cajón (se devuelve en la terminal; la comisión queda como gasto). Preventas con
  tarjeta y el `/return` viejo siguen bloqueados. Transferencia ya se puede cancelar en Ventas.
- **El cajero ve toda su tienda** (Ventas y Caja → Historial, `whole_store=1`) con el nombre de
  quien cobró y filtro por cajero.
- **"Corregir pago"** (`PUT /sales/{id}/payments`): cualquier rol con la caja de la venta
  abierta; corte cerrado → solo admin. Misma suma, un método o Mixto (E+T), sin dólares, nunca
  con cancelaciones, motivo obligatorio; recalcula comisión y esperado del corte; log
  `sale.payment_changed`.
- **Revisión de seguridad:** pasar a efectivo una venta de la caja de OTRO solo su dueño /
  gerente / admin; la salida de una cancelación solo a una caja abierta de quien cancela
  (`refundSessionError`); locks en corrección y cancelación.

**Verificado:** backend 638, vitest 382, tsc = base (462). QA local como cajero: efectivo→tarjeta
(esperado $249→$0, tarjeta $399→$648, comisión $8.72, log), cancelar con tarjeta (sin salida,
stock regresa), ventas de otro usuario visibles, corte cerrado → 403.

**Pendiente aparte:** `GET /sale-cancellations` no filtra por tienda (tarea separada).

**Deploy:** tadaima-00021-xew (rollback `tadaima-00019-pal`). Pedir Ctrl+Shift+R en tiendas.

---

### Sesión 2026-09-30 — Socios sin acentos + traslados los recibe el destino + promo vs precio socio — rev tadaima-00019-pal

Un solo deploy con 3 cambios (PRs joeldorado/tadaima-pos#20 y joeldorado/tadaima-pos#21, sin migraciones):

**1. Traslados: los recibe la tienda destino** (PR #20, `017a119`). Mario (gerente de Macroplaza)
no tenía nada que aceptar de un traslado de Centro: solo el admin o el gerente ORIGEN podían
completarlo. Ahora `PUT /transfers/{id}/complete` lo hace el gerente de la tienda DESTINO (o
admin); botón "Recibir" + "Por recibir" en Pendientes; el origen ve "Enviado · esperando
recepción"; "Completar ahora" solo admin. Cancelar no cambia.

**2. Caja: promo y precio socio ya no se suman** (PR #20, `c299d33`). ETB $1,100 / socio $980 con
promo "2 x $1,800": con SOCIO cobraba $1,560 (los dos beneficios juntos). Regla nueva: si la
línea entra a una promo aplicada, toda la línea va a precio NORMAL y la promo encima ($1,800);
siempre gana la promo. Sin promo el socio conserva su precio. `saleCalc.ts` / `SaleCalculator.php`
re-precian el pool de la promo; `sale_items.price` guarda el precio efectivo. **Una Caja con el
bundle viejo recibe 422 en socio+promo hasta recargar (Ctrl+Shift+R).**

**3. Búsqueda de socios Tadaima: nombre completo y sin acentos** (PR #21, `2e22c1a`).

**Reporte de tienda:** dieron de alta a la socia "Andrea Lizarraga Navarro" y en Caja no salía
("Alondra aurora" sí). Revisado en la base de socios (Supabase de lealtad, solo lectura): sí
existe como **"Andrea Lizárraga Navarro", TAD51711150, ACTIVO**.

**Causas** (en `TadaimaMemberService::search`): el `ilike` de PostgREST no ignora acentos
("Lizarraga" ≠ "Lizárraga") y el texto COMPLETO se comparaba contra nombre, apellidos y
correo por separado (un nombre completo cruza nombre + apellidos y no empataba con ninguno).

**Qué cambia** (solo backend; la base de socios NO se toca):
- Por nombre se busca palabra por palabra: todas deben aparecer, en cualquiera de
  nombre/apellidos/correo (`and=(or(…),or(…))` de PostgREST).
- Primero tal cual lo escribieron (lo de siempre) y, si no llena los 10, se completa sin
  acentos: en palabras de 4+ letras cada vocal/ñ es comodín `_`; filtro final en PHP sin
  acentos (`app/Support/SocioSearchQuery.php`). Ese orden evita que el comodín ("_ndr__" =
  Alejandro, Sandra…) desplace a los resultados exactos.
- Número de socio (TAD…) igual que antes, solo con una palabra. Caché `socio:search:v2`.
  `socios!inner`: solo usuarios con membresía. Límite conocido: "Munoz" (sin ñ) no trae "Muñoz"
  (igual que antes); "Muñoz" sí trae "Munoz".

**Verificado contra la base real (solo GET):** "Andrea Lizarraga Navarro" y "andrea lizarraga"
→ Andrea Lizárraga; "Lizarraga" 2 → 3 (la agrega); "Andrea", "Muñoz", "Munoz", "Garcia",
"García", "Jose", "josé" dan exactamente lo mismo que antes.

**Pruebas del conjunto (main con #20 + #21):** backend 613, vitest 365, build OK.

**Deploy:** tadaima-00019-pal (rollback `tadaima-00017-pin`).

---

### Sesión 2026-09-30 — Altas: el borrador sobrevive al cerrar la ventana + "Limpiar datos" — rev tadaima-00017-pin

**Pedido de tienda:** si cerraban por error el Alta de Producto o de Tomos, perdían lo
capturado. El autoguardado (`useFormDraft`, rev 00165) ya existía, pero cerrar (X, Cancelar,
clic afuera) lo borraba a propósito. PR joeldorado/tadaima-pos#19 (`a38ae9d`).

**Qué cambia** (decisiones de Joel: fotos sí, por usuario, 24 h, las tres altas):
- Cerrar ya NO borra; el borrador se borra al crear con éxito o con el botón **"Limpiar
  datos"** (2 clics). Aplica a Alta de Producto, Alta de Tomos y Alta de Preventa.
- Fotos del borrador en IndexedDB (`lib/draftFiles`, store `tadaima-drafts`): la del
  producto, cada tomo del lote y la imagen de la preventa.
- Llave por usuario `{base}:{userId}`; migra una vez el borrador de la llave vieja.
- `useFormDraft`: sin captura no hay borrador ni aviso (`emptyValue`/`isEmpty`), escribe lo
  pendiente al cerrar y en `pagehide`, se pausa mientras se guarda.
- Producto: borrador borrado justo después de `createProduct` (no se duplica si reabren
  mientras sube foto/inventario). Cerrar bloqueado mientras se guarda en las tres altas.

**Verificado en local:** Producto (cerrar con clic afuera y recargar → restaura con foto;
Limpiar datos; crear → reabre vacío), Tomos (serie/vol/ISBN/foto restaurados) y Preventa
(nombre + imagen). vitest 358, type-check = base − 1 (462).

**Deploy:** tadaima-00017-pin (rollback `tadaima-00015-his`).

---

### Sesión 2026-09-29 (2) — Formularios: moverse entre campos con las flechas — rev tadaima-00015-his

**Pedido de tienda:** pasar de un campo a otro con las flechas (además de Tab) en todos
los formularios; además, en los campos numéricos ↑/↓ subían/bajaban el precio sin querer.
PR joeldorado/tadaima-pos#18 (`04d3176`).

**Qué hace:** un solo listener global (`hooks/useArrowFieldNavigation`, montado en
`Layout`, fase bubble → respeta `defaultPrevented`); reglas puras en `lib/fieldNav.ts`
(tests). ↓/→ siguiente campo, ↑/← anterior, dentro del mismo modal/formulario (alcance:
`[data-nav-scope]`, `role=dialog`, `form`, `position: fixed` o `<main>`); al llegar se
selecciona el valor. Números: todas las flechas mueven y ya no cambian el valor. Texto: ←→
solo saltan en la orilla. Textarea/select/checkbox/calendarios no se tocan; los select se
saltan como destino. Enter igual. Caja incluida (decisión Joel). `data-arrow-nav="off"`
excluye un campo/bloque. Guía in-app: Primeros pasos → "Moverte en los formularios".

**Verificado en local:** Editar producto → Precios (↓↑←→ recorren, ningún precio cambió),
texto (→ en medio mueve el cursor, en la orilla salta), Caja (escaneo, ↓ al efectivo, Enter
vacío cobra exacto y el cursor vuelve al código). vitest 346, type-check = base (463).

**Deploy:** tadaima-00015-his (rollback `tadaima-00013-zih`).

---

### Sesión 2026-09-29 — Caja: aumento de precio por línea + reembolso NETO al cancelar — rev tadaima-00013-zih

**Pedido del cliente:** en Caja, además de bajar el precio de una línea, poder SUBIRLO
libremente, con registro. PR joeldorado/tadaima-pos#17 (`7216ec4`, rebase a `main`).

**Aumento:** mismo modal "Descuento en línea" con toggle Descuento (−) | Aumento (+):
monto o %, por unidad o por línea, split de piezas, motivo (Precio especial / Escasez /
Envío / Otro) y nota. Línea = descuento O aumento; mercancía dañada no; % ≤ 100.
Datos ADITIVOS (migraciones `2026_09_29_000001/000002`, corren solas en el deploy):
`sale_items.surcharge_{kind,basis,value,amount,reason,note,authorized_by}` + `sales.surcharge`.
`total = subtotal − discount + surcharge`; `price` sigue siendo el de catálogo (guard de
precios intacto). Ticket del cliente con PRECIO FINAL (decisión Joel); Historial, Ventas,
Cortes y Reportes (pantalla/Excel/PDF, sección "6. Aumentos de precio") muestran motivo,
nota y cajero. Cualquiera que cobra puede aumentar (queda quién).

**Bug arreglado:** la cancelación devolvía `qty × precio` aunque la línea tuviera
descuento (devolvía de más, corte corto; en prod aún no había pasado). Ahora reembolso =
total antes − total después, con descuento/aumento/promo prorrateados por cantidad (legacy
prorratea `sales.discount`). Además "Por producto" en Ventas y `top-products` cuentan el
ingreso NETO por renglón (antes bruto/prorrateo por venta) → avisar a Ruben.

**Tests:** backend 596 (+26: `LineSurchargeCheckoutTest`, `CancellationNetRefundTest`, también
en Postgres 17 local), vitest 337, type-check = base (463). Verificado en local: aumento
+$101 → venta $1,500 (precio $1,399 + aumento con motivo/nota), ticket "1 × $1,500";
cancelar 1 de 2 piezas (línea con aumento + línea con descuento) estima y devuelve $408.

**Deploy:** tadaima-00013-zih (junto con #16). Rollback: `tadaima-00010-buj` (las columnas nuevas no
le estorban). Tras usar aumentos en tienda, preferir fix-forward.

---

### Sesión 2026-09-28 (4) — Tomos: el selector de almacén distingue piso y almacén — rev tadaima-00013-zih

**Reporte de la tienda:** al agregar stock a un tomo ya registrado (Editar Tomo →
Inventario), el dropdown mostraba "Tadaima MACRO" dos veces y no se sabía cuál era piso
y cuál almacén. **No era por rol**: el select pintaba solo `w.store?.name`, y cada tienda
tiene 2 almacenes (Exhibición `store` + Bodega `bodega`). Además, la fila de la Bodega
salía marcada como "Tienda".

**Arreglo** (`63ff8a4`): `lib/warehouse.ts` → `warehouseOptionLabel` ("Tadaima MACRO ·
Exhibición (piso)" / "· Bodega (almacén)") y `compareWarehouses` (Exhibición primero),
con tests. Aplicado en `MangaEditModal` (select "Agregar almacén" ordenado + filas con
su tipo y "se vende / no se vende en Caja"), en el filtro de Inventario de Admin y en la
revisión de Traspasos. Solo cambian etiquetas: el valor sigue siendo el id del almacén.
Verificado en local (el dropdown lista las 4 opciones distintas; al agregar, cada fila
queda en su almacén). vitest 305/305, type-check = base (463).

**Deploy:** PR joeldorado/tadaima-pos#16 mergeado (rebase) y deployado junto con #17 en tadaima-00013-zih.

---

### Sesión 2026-09-28 (3) — Caja: el lector agrega sin mouse y ya no cobra solo — rev tadaima-00010-buj

**Reporte de la tienda (primer día de prueba real):** (1) al escanear en el campo de
código el producto no se agregaba: había que elegirlo con el mouse y volver a clicar el
campo para el siguiente; (2) escaneando sin el cursor en el campo de código, la venta
**se cobraba sola**. Hoy hubo 3 ventas canceladas en prod (#1, #7, #18) que muy
probablemente fueron eso.

**Causa:** "Pesos recibidos" tenía `autoFocus` siempre (desde `0b3cfcd`, 24-jul; antes
solo en el flujo de dólares) → agarraba el cursor al abrir Caja y tras cada venta con
tarjeta. El detector del lector marcaba el Enter con `preventDefault` pero no detenía
la propagación, así que el Enter del campo de efectivo ("vacío = pago exacto") cobraba
en la misma tecla. En el campo de código, el Enter solo buscaba por SKU entre los ~200
productos cargados (sin código de barras ni servidor) y nada regresaba el cursor.
Reproducido en local antes del arreglo (se creó una venta sola).

**Arreglo** (`fe7ea8d`):
- Sin `autoFocus` en efectivo; el cursor vive en el campo de código (escritorio) y
  regresa ahí tras agregar (lector, Enter o clic en resultado), cobrar e imprimir
  (también cuando el ticket sale por el iframe de respaldo).
- `useBarcodeScanner`: Enter de escaneo detectado → `stopImmediatePropagation`; Enter
  tardío tras flush por tiempo se descarta (300 ms); el campo de código
  (`data-scan-target="product"`) resuelve su propio Enter.
- Enter del campo de código con término tipo código → `handleScannedCode` (SKU o código
  de barras, local y si no servidor). Nombres / SKUs cortos ("si", "carta") igual que antes.
- Enter en efectivo con un código (letras o 7+ dígitos, `lib/scanGuards.ts` + tests)
  agrega el producto y **no cobra**. Enter vacío = pago exacto se conserva.

**Verificado en local** (SQLite, simulando el lector): escaneo con cursor en efectivo
(rápido, lento, con letras, Enter tardío) → agrega, no cobra; escaneo en el campo de
código (barras y SKU) → agrega sin mouse y el cursor se queda; clic en resultado →
cursor regresa; cobro con monto + Enter y con Enter vacío → cobra y el cursor regresa.
vitest 302/302, type-check = base (463).

**Deploy:** `tadaima-00010-buj` al 100% (candidate → smoke: API, `/tadaimaus/`, bundle con el arreglo, 27 env idénticas → to-latest; rollback `tadaima-00008-ven`). Avisar a las cajas: Ctrl+Shift+R.

---

### Sesión 2026-09-28 (2) — Mangas "en 0" en Centro: stock rellenado desde el sistema viejo — SOLO DATOS + comando, sin deploy

**Reporte de la tienda:** los tomos (manga nacional y extranjero) salían con 0 de stock.
**Causa:** no se perdió nada; el POS tenía el stock de la última sincronización
completa (Macro 6-ago, Centro 17-ago) y las importaciones de esta semana no tocan el
stock de lo existente. Lo resurtido en el sistema viejo después quedó en 0. Medido:
Centro (.bak 27-sep) 103 mangas con stock que el POS tenía en 0 + 3 que no existían;
Macro (.bak 24-sep) 124. Además hay deriva en el otro sentido (cientos de productos
donde el POS tiene MÁS que el sistema viejo) — **no se tocó** (decisión de Joel: solo
mangas en 0).

**Comando** (`tadaima:import-macro`, 5 tests nuevos, fixture `manga-sync-sample.json`;
suite 570 + 25/25 en Postgres local):
- `--solo-manga`: filtra por categoría de manga del origen (`TomoRule::esCategoriaManga`).
- `--rellenar-ceros --intactos-desde=YYYY-MM-DD`: solo stock de productos existentes
  (match sku/barcode sin mayúsculas) que tienen 0 en TODA la tienda (Exhibición +
  Bodega) y sin movimientos ahí desde la fecha → toman la existencia del origen con
  `entrada`. No crea, no baja, no toca datos. Exclusivo con `--solo-nuevos`,
  `--pisar-ceros`, `--existentes-solo-stock`.

**Corridas en Centro** (staging del 27-sep; respaldo
`~/Documents/JOEL/supabase-catalogo-pre-sync-manga-centro-2026-09-28.dump`):
1. `--solo-manga --rellenar-ceros --intactos-desde=2026-09-28`
   (`--ref=sync-ceros-manga-centro-20260927`): **103 rellenados, 321 piezas**; 615 ya
   tenían stock, 0 movidos hoy. Verificado 103/103.
2. `--solo-manga --solo-nuevos --solo-con-stock` (`--ref=import-manga-faltante-centro-20260927`):
   3 dados de alta (Tomo Hoshi kamite, Tomo 1 Invincible, Art book boticaria), 6 pzs.
Resultado: tomos con stock en Centro 637 → 723; piezas Centro 231,903 → 232,230; 106
movimientos todos en Centro. Log y CSV: `MAcro Productos SQL/sync-manga-centro-20260927.log`,
`mangas-stock-corregido-centro-20260927.csv`.

**Pendiente Macro:** Joel pidió esperar un .bak nuevo de Macro (el del 24 tiene 3 días
de ventas del sistema viejo). Al llegar: extraer y correr las mismas dos corridas con
`--store="Tadaima MACRO"` e `--intactos-desde` = día del respaldo o posterior.

---

### Sesión 2026-09-28 — Borrar ventas de prueba + import de productos NUEVOS de Centro (.bak 2026-09-27) — SOLO DATOS, sin deploy

**1) Ventas de prueba borradas (11:52 PDT).** Tras la limpieza del 27, el equipo hizo
5 ventas de prueba en Macro (27-sep 5:31–5:45 pm, Diana y Mario) con 2 cortes.
Decisión de Joel: borrar ventas **y sus 2 cortes**, y **regresar las 5 piezas**.
Una transacción (`LOCK` + guardia de conteos): stock devuelto sumando los 5
movimientos `venta` (ids 4788–4792, luego borrados) → Pokeball tin 19→21, Gorra pkm
fosil 0→2, Set pin Megaman 10→11 (inventario total vuelve a 239,797 = post-limpieza
del 27). `DELETE` (no TRUNCATE: `pre_sale_orders`/`supply_movements` tienen FK hacia
estas tablas y no se tocan) de cancelaciones, pagos, partidas, ventas, borradores,
movimientos de caja y cortes; secuencias en 1. Lo demás idéntico (verificado).
Respaldo: `~/Documents/JOEL/supabase-ventas-prueba-2026-09-28.dump` (verificado). Log:
`~/Documents/JOEL/limpia-ventas-prueba-2026-09-28.log`.

**2) Import Centro** (`Tadaima-20260927.bak`, nombres lógicos `tadaima_dat/tadaima_log`).
`restore.sh` ahora lee los nombres lógicos con `RESTORE FILELISTONLY` (antes fijos en
`MiBD_*`). Staging 16,123 filas (400 códigos nuevos vs el .bak de agosto). Mismas
reglas que Macro el 26: `--desde-fecha=2026-01-01 --solo-con-stock
--libreria-sin-stock --solo-nuevos`. Del dry-run salió un staging **ajustado**
(`articulos-staging-centro-20260927-ajustado.json`):
- quitada `36319448` "Cartera totoro summer": casi seguro la misma que `36819448`
  (Macro): mismo nombre y precio, un dígito distinto → error de captura en una tienda.
- categoría `Blindbox` → `BLIND BOX` (ya existía; se iba a duplicar) y `.` → sin categoría.

Corrida real (`--ref=import-centro-20260927`): **106 nuevos** (90 con stock = 452 pzs
+ 16 tomos en 0; 33 tomos), **1,296 existentes omitidos** sin tocar datos ni stock, 2
categorías nuevas ("Funko pop 6\"", "funko ex"). Verificación: products 4,762 → 4,868,
tomos 2,872 → 2,905, inventario Centro 1,771 → 1,861 filas / +452 pzs, +90 movimientos
todos `entrada`, solo 106 productos modificados. Respaldo previo:
`~/Documents/JOEL/supabase-catalogo-pre-import-centro-2026-09-28.dump`. Log y CSV en
`MAcro Productos SQL/` (`import-centro-20260927.log`, `productos-nuevos-centro-20260927.csv`).
**Para el equipo:** 4 nuevos comparten nombre con otro producto pero son distintos
(códigos/precios diferentes): Booster box Palworld Chinese, Wall scroll Sephiroth,
Cartas premium $50 y $100 — marcados en el CSV. La cartera totoro de Centro no se creó:
si su código real es 36319448, corregir el SKU del existente o darla de alta a mano.

---

### Sesión 2026-09-27 (2) — Corte de Caja: botón "reporte de toda la tienda" + reportes sin tope de 100 ventas — DEPLOYADO rev `tadaima-00008-ven`

**Pedido:** en el modal "Corte de Caja" el botón existente baja el Excel del turno
(solo ese cajero); la tienda necesita otro con **toda la tienda ese día**.

**Cambio** (commit `a626204`):
- `CloseCashModal`: segundo botón "Descargar reporte de toda la tienda (Excel)"
  (`data-testid=close-cash-excel-store`); reusa `buildCashCloseReportParams` con
  `userId: null` → encabezado "Usuario: Todos". Archivos `…_turno.xlsx` / `…_tienda.xlsx`.
- Backend: `?whole_store=1` en `GET /sales` y `GET /supplies/movements` — el cajero
  deja de estar forzado a lo suyo, pero anclado a SU tienda (insumos por
  `supplies.store_id` del cajero, ignora el store_id del request). Sin el
  parámetro todo igual (el Historial de Ventas del cajero no cambia).
  `WholeStoreReportScopeTest` (5). Preventas ya daban toda la tienda.
- **Bug viejo arreglado:** `/sales` topa en 100 por página y tanto el reporte del
  turno como `ReportsPage` solo pedían la primera → con >100 ventas en el rango el
  reporte salía incompleto sin avisar. `landing/src/lib/fetchAllPages.ts` recorre
  todas las páginas. OJO: `/sales` manda la paginación ANIDADA
  (`data.pagination.last_page`), no plana como dice `PaginatedResponse` — el helper
  lee ambas (lo cachó la prueba en navegador; con el campo plano habría seguido
  cortando en 100). Devuelve la misma forma, compatible con `optimisticSale`.

**Validación:** PHPUnit 565 · vitest 297 (4 de fetchAllPages) · tsc 463 = base.
Navegador contra SQLite local (backend en 8031 — 8000/8020 son de AllTek; CSP de
`index.html` abierta solo para la prueba y revertida): como cajero, los dos botones
generan su archivo; el de tienda pide `whole_store=true` y trae la venta del admin
y la del cajero; con 107 ventas locales pidió `page=1` y `page=2`. Ventas de
prueba locales borradas.
**Deploy:** candidate sin tráfico → smoke (SPA/us-catalog/tadaimaus 200, auth y
/sales 401, bundle con el botón nuevo, envs idénticas, "Nothing to migrate") →
`--to-latest`. Dominio sirve `index-Bluyq4AW.js`. **Rollback:**
`update-traffic --to-revisions tadaima-00006-woc=100`.

---

### Sesión 2026-09-27 — LIMPIEZA DE PROD para la prueba real (28-sep) + cajeros ven los cortes de su tienda — DEPLOYADO rev `tadaima-00006-woc`

**1) Limpieza de datos en prod (Supabase), 14:55 PDT, a pedido de Joel ("ahora
mismo", aunque hubo venta en Macro a las 12:53).** Una sola transacción
(`psql --single-transaction`, `LOCK TABLE … ACCESS EXCLUSIVE` + guardia que
abortaba si los conteos cambiaban vs. el respaldo) con
`TRUNCATE … RESTART IDENTITY` sin CASCADE:
- Vaciado: sales 90, sale_items 111, payments 96, sale_cancellations 5,
  sales_drafts 90 (+117 items), cash_register_sessions 64 (5 abiertas),
  cash_movements 6, **preventas completas** (catálogos 14, límites por tienda 17,
  folios 25, partidas 25, anticipos 33, logs 40), supply_movements 2.
- `TadaimaTest01` (id 2) desactivada. **"Tadaima Test #2" sigue activa**: ahí vive
  la cuenta de revisión de Google Play (android@tadaima.mx, gerente); desactivar la
  tienda deja a sus gerentes/cajeros sin Caja.
- Conservado IDÉNTICO (verificado antes/después): products 4,762, users 20,
  stores 4 (3 activas), terminals 3, cash_registers 20, warehouses 8, customers 6,
  promos 10, supplies 5, inventory 3,656 filas / 239,797 pzs (el stock NO se
  regresó, decisión de Joel), inventory_movements 4,387, tokens 139, us_orders 1.
- Secuencias en 1: la próxima venta, folio, catálogo y corte son el #1.
- **Respaldos** (conteos verificados dentro de cada archivo):
  `~/Documents/JOEL/supabase-operaciones-pre-limpia-2026-09-27.dump` (las 16
  tablas tocadas), `~/Documents/JOEL/supabase-preventas-2026-09-27.dump` (solo
  preventas, "por si las quiere de nuevo") y `preventas-catalogos-2026-09-27.csv`
  (los 14 catálogos legibles). Log completo: `~/Documents/JOEL/limpia-prod-2026-09-27.log`.
- **Rollback / restaurar preventas:** `pg_restore --data-only` de esos dumps.
  OJO: si ya hay preventas nuevas, los ids chocan (las secuencias reiniciaron) →
  restaurar re-numerando, no directo; y `pre_sale_orders.linked_sale_id` apunta a
  ventas borradas → ponerlo en NULL al restaurar.

**2) Cortes visibles para toda la tienda** (commit `119ada3`): el cliente quiere
que los cajeros revisen los cortes de los demás para cerrar el día sin gerente.
`ReportsController::cash()` ya no fuerza `user_id` al cajero (sigue anclado a su
tienda) y `cashDetail()` ya no da 403 por corte ajeno de la misma tienda.
`/cash/movements` (caja viva de otro) sigue bloqueado. "Mis Cortes" del perfil
manda `user_id` para seguir mostrando solo los propios. Guía in-app (`caja.json`)
y AGENTS.md actualizados. Tests: `CashCutsVisibilityTest` (5); suite 560 verde.
Verificado por API local: cajero ve 5 cortes de su tienda (1 suyo + 4 del
admin), "Mis Cortes" 1, detalle ajeno 200, caja viva ajena 403.
**Tooling:** `phpunit.xml`/`phpunit.pgsql.xml` con `memory_limit=512M` — la suite
llegó a 127 MB y `php artisan test` tronaba con el default de 128 MB.
**Deploy:** candidate sin tráfico → smoke (SPA/us-catalog/tadaimaus 200, auth y
/reports/cash 401, envs idénticas, "Nothing to migrate") → `--to-latest`. Dominio
sirve `index-CaA_CQSN.js`. **Rollback:** `update-traffic --to-revisions tadaima-00004-pec=100`.

---

### Sesión 2026-09-26 (2) — Cerrar sesión con caja abierta = recordatorio (corte opcional) — DEPLOYADO rev `tadaima-00004-pec`

**Pedido de Joel:** el logout con caja abierta obligaba el corte (desde rev 00119,
julio) y no dejaba cambiar de usuario; que sea solo un recordatorio.

**Cambio** (commit `bcceb2a`): `handleLogout` en `layouts/Layout.tsx` ahora abre
`components/cash/LogoutCashReminder.tsx` — "Tu caja sigue abierta" con fecha de
apertura y tres opciones: **Hacer corte y salir** (flujo de siempre:
CloseCashModal "Corte antes de salir" → resumen imprimible → logout), **Salir
sin corte** (la caja queda abierta; cada persona tiene la suya, ADR-017; al
volver sigue igual) y **Cancelar**. Si la caja es de un día anterior avisa que no
podrá vender hasta su corte. El bloqueo backend `CASH_SESSION_STALE` y la pill
ámbar del menú NO cambian. Guía in-app (`primeros-pasos.json`) y `AGENTS.md`
actualizados.

**Bug viejo encontrado y arreglado:** `Layout` renderizaba `CashCloseSummaryModal`
sin la prop requerida `open` → el modal devolvía `null` desde julio: el corte al
salir se registraba, pero nunca salía el resumen ni se cerraba la sesión (el
cajero se quedaba dentro sin aviso). tsc no lo marcaba entre los ~460 errores de
fondo.

**Validación:** vitest 293/293 (incluye schema de la guía) · tsc 463 = base ·
navegador contra SQLite local, los 5 casos: recordatorio (con y sin aviso de día
anterior), Cancelar, Salir sin corte → login y al volver la caja sigue abierta,
Hacer corte y salir → resumen → login con caja cerrada, sin caja sale directo.
Monitor de `console.error` activo en todos los flujos: 0 errores.

**Deploy:** `--no-traffic --tag candidate` → smoke (SPA/us-catalog/tadaimaus 200,
auth 401, bundle con los textos nuevos y sin "Cierra tu caja para salir", envs
idénticas, "Nothing to migrate") → `update-traffic --to-latest`. Dominio sirve
`index-DAd1_FIo.js`. **Rollback:** `update-traffic --to-revisions tadaima-00002-pew=100`.

---

### Sesión 2026-09-26 — Import de productos NUEVOS de Macro (.bak Esmeralda 2026-09-24) — SOLO DATOS, sin deploy

Llegó `TADAIMA-20260924.bak` (178 MB). Es de **Macro** (nombres lógicos
`MiBD_dat/MiBD_log`, igual que el de julio; `restore.sh` sirvió tal cual).
Macro casi no usa el POS nuevo (29 ventas desde el 7-ago, última el 30-ago):
sigue operando en el sistema viejo, por eso allá hay altas nuevas.

**Reglas de Joel:** alta ≥ 2026-01-01 · con stock, o tomo aunque esté en 0
(regla de Centro) · **lo que ya existe no se toca, ni su stock**.

**Código:** `tadaima:import-macro --solo-nuevos` (commit `4f27ebd`, 5 tests,
suite 555 verde + 20/20 del comando en Postgres local). Con las opciones
previas, un SKU existente con existencia > 0 recibía el stock del origen como
ABSOLUTO en Exhibición (pisaba el inventario operado en el POS nuevo), incluso
con `--existentes-solo-stock`. `--solo-nuevos` descarta por completo lo que
coincide (trim + sin mayúsculas) con el sku o el barcode de un producto del
destino; nombres iguales con otro SKU solo se reportan. No se combina con
`--pisar-ceros` ni `--existentes-solo-stock`.

**Staging:** `articulos-staging-macro-20260924.json` (14,628 filas; 488
códigos no estaban en el .bak de agosto, todos de 2026). Dry-run → lista CSV
para Joel (`productos-nuevos-macro-20260924.csv`) → OK de Joel.

**Corrida real** (`--store="Tadaima MACRO" --user=1 --ref=import-macro-20260924
--desde-fecha=2026-01-01 --solo-con-stock --libreria-sin-stock --solo-nuevos`):
pasan filtros 1,234 → **955 existentes omitidos** (todos por SKU) + **279
nuevos** (269 con stock = 1,216 piezas + 10 tomos en 0; 65 tomos, 65 figuras,
42 cartas…), todos **sin costo** (el origen no lo trae; se venden igual, se
capturan en "Productos sin Costo"). 0 posibles duplicados por nombre. Categoría
nueva: "Vasos/Termos". Verificación del comando: 279/279 SKUs ✓, stock 1,216 =
staging ✓. **Verificación SQL independiente:** products 4,483 → 4,762, tomos
2,807 → 2,872, inventario Macro (wh 5) 1,527 → 1,796 filas / 6,832 → 8,048 pzs,
+269 movimientos todos `entrada` (0 ajustes → existentes intactos), solo 279
productos modificados y ninguno con alta previa a 2026; 269 activos con stock
en Exhibición → salen en Caja Macro.

**Respaldo previo:** `~/Documents/JOEL/supabase-catalogo-pre-import-macro-2026-09-24.dump`
(pg_dump 17, 7 tablas, verificado 4,483 products). **Log completo:**
`MAcro Productos SQL/import-macro-20260924.log` (untracked, como los JSON).
**Rollback:** borrar los productos con movimientos `import-macro-20260924` y
los 10 tomos en 0 de la lista, o restaurar el dump. Contenedor SQL Server
eliminado.

---

### Sesión 2026-09-25 (2) — Aviso de código duplicado en el alta + chips de stock en "Productos sin Costo" (PR #15) — DEPLOYADO rev `tadaima-00002-pew`

**Qué entró (PR #15, rama `claude/friendly-wright-oucvxd`, merge `f1df92b`):**
- Alta/edición de producto: mientras escriben o escanean el SKU, `GET /products/lookup`
  (match exacto contra SKU o código de barras, sin distinguir mayúsculas, máx 3) y un
  aviso con CUÁL producto ya lo tiene (foto, precio, stock) + botón "Editar ese
  producto" (admin/gerente). Reemplaza el 422 genérico; el 422 de respaldo ya sale en
  español. `handleSaveProduct` ahora decide alta/edición por el modal abierto, no por
  la página cargada.
- Modal "Productos sin Costo": chips Con stock / En exhibición / En bodega / Incluir
  agotados con contadores (`GET /products/missing-cost/summary`, requiere
  `can_view_cost`, no-admin anclado a su tienda), selector de tienda para admin,
  columna Stock (Exh/Bod por tienda) y orden `stock_desc`.

**Validación antes de mergear:** PHPUnit SQLite 550/550 · tests del PR + productos en
Postgres 17 local 48/48 (la suite PG completa tiene 5 fallas PREEXISTENTES en
`PurgeNoStockProductsTest`/`CategoryPivotRepairTest`, por prompts/conexión sqlite de
esos comandos — el PR no los toca) · vitest 293/293 · tsc 463 errores (baseline
465, ninguno en código nuevo) · vite build OK · prueba en navegador contra SQLite
local: chips/contadores/tienda, aviso con código en minúsculas y "Editar ese
producto" → carga el inventario real (no deja stock en 0).

**Deploy (primer deploy con el flujo seguro en us-east1):** `--no-traffic --tag
candidate` → smoke en candidate (SPA 200, rutas nuevas 401 = existen y piden
sesión, us/catalog 200, /tadaimaus/ 200, zip QZ 200, login falso 401) → envs
idénticas (23 + 4 secretos) → "Nothing to migrate" → `update-traffic --to-latest`.
Dominio sirve `index-DAxXq5QV.js`; 0 errores 5xx.
**Rollback:** `gcloud run services update-traffic tadaima --to-revisions tadaima-00001-jbm=100 --project tadaimapos --region us-east1`.

---

### Sesión 2026-09-25 — Tienda US caída desde la mudanza de región + AGENTS.md raíz — DEPLOYADO `tadaimaus-00004-z4c`

**Caída de tadaimausa.com (2026-08-31 → 2026-09-25):** `tadaimaus/Dockerfile`
horneaba `VITE_API_URL=https://tadaima-747134907044.us-central1.run.app`, el
servicio que se borró al mudar el POS a us-east1. Todas las llamadas de la
tienda (catálogo, login, checkout) daban 404. Fix: el ARG ahora es el dominio
`https://tadaimamexico.com` (CORS ya permitía tadaimausa.com; verificado 200 +
preflight 204). Redeploy del servicio `tadaimaus` (proyecto `tadaimaus`,
us-central1) → rev `tadaimaus-00004-z4c` al 100%. Verificado en navegador: el
bundle nuevo llama a `tadaimamexico.com/api/v1/us/catalog` (200) y pinta 55
productos.
**Rollback:** `tadaimaus-00003-77l` (pero apunta al host muerto — no sirve).

**Misma causa en la app móvil** (repo `tadaima-app-pos`): `eas.json` apuntaba
al mismo host muerto → fix `a0b9c19` en `desarrollo` + PR
joeldorado/tadaima-app-pos#1 (desarrollo → main, sin merge). Lección grabada en
AGENTS.md: **usar siempre el dominio, nunca un `*.run.app`**.

**AGENTS.md en la raíz** (lo leen solos Claude, Codex, Cursor, Copilot, Gemini):
qué es, estado de prod, reglas de oro de operación y reglas de negocio
verificadas contra el código. `CLAUDE.md` lo importa (`@AGENTS.md`) y ya no dice
MySQL. `backend/AGENTS.md`: fuera la credencial del admin de prod (repo
PÚBLICO), fuera "QA directo contra prod" y el proxy de Cloud SQL; Laravel 13.
MASTERLOG: contraseña de Pier tachada en 4 líneas. ⚠️ Sigue en el historial de
git → **hay que cambiar la contraseña de Pier** (y el default de
`PierFreshSeeder`).

**Hallazgo de infraestructura:** el servicio `tadaima` en us-east1 tiene
`traffic: latestRevision=true` — ya NO ancla tráfico ni tiene tag `ruben`
(eso era del servicio viejo). Un `gcloud run deploy` queda vivo al 100% de
inmediato; el flujo seguro documentado es `--no-traffic --tag candidate` →
smoke → `update-traffic --to-latest`.

---

### Sesión 2026-08-31 (5) — Cloud Run mudado a us-east1: API 5-8× más rápido — COMPLETADO (viejo borrado)

**Root cause de la lentitud general** (cobro ~5s, /auth/me ~1s, stats ~2.6s):
desde la migración a Supabase (2026-08-03) la DB vive en AWS us-east-1
(Virginia) y Cloud Run en us-central1 (Iowa) → ~33ms por query × decenas de
queries por request. Medido en logs de tráfico real: POST /sales 4.4-5.3s.

**Solución: mover el servicio junto a la base** (la base ni se toca):
- Servicio gemelo `tadaima` en us-east1 creado vía `services replace` con el
  YAML exacto del de us-central1 (misma imagen pineada por sha256, mismas
  env/secrets/minScale) + IAM allUsers.
- Verificado por URL directa: /auth/me 1.24s→0.26s · /products/stats
  2.60s→0.33s (5-8×). El cobro debe quedar <1s.
- Mapeos de dominio (tadaimamexico.com + www) movidos us-central1→us-east1.
  us-east1 SÍ soporta domain mappings; el DNS de GoDaddy no se toca (mismos
  ghs/IPs globales). Cero downtime observado: el edge siguió sirviendo del
  viejo mientras propaga el cambio de región (minutos a ~1h).
- Config actualizada: run/region=us-east1 en la config gcloud `tadaimapos`,
  deploy.sh, CLAUDE.md y backend/AGENTS.md. **Los deploys ahora van a
  us-east1**. Propagación confirmada en logs (~25 min: tráfico real del
  cliente aterrizando en east con /auth/me ~0.4s) y el servicio viejo de
  us-central1 BORRADO. El cliente no perdió ni un request (200 continuos
  durante todo el cambio); solo un PoP del edge (el de Joel) dio error SSL
  ~6 min tras el borrado y se auto-recuperó. Verificación final vía dominio:
  /auth/me 1.2s→0.55s · /products/stats 2.6s→1.0s (en sitio del cliente
  mejor aún). Pendiente natural: ver POST /sales en telemetría mañana.


### Sesión 2026-08-31 (4) — Impresión precalentada al entrar a Caja — DEPLOYADO rev `tadaima-00024-dg9`

Joel: "se puede ir preparando antes de imprimir y mandarlo en cuanto paguen".
- `warmUpQz(printer)` en `qz.ts`: al montar la Caja se abre el websocket,
  se cachea el certificado y se verifica la impresora (`warmUpTicketPrinting`,
  no-op sin config QZ, nunca lanza ni muestra toasts).
- `printHtmlViaQz` se salta el `printers.find` si esa impresora ya se
  verificó en esta conexión (un roundtrip + una firma menos por ticket);
  el caché se limpia al cerrarse el websocket.
- Al cobrar solo queda firmar el print y renderizar → ticket casi inmediato.
- CONFIRMADO por el cliente en caja Windows real: la impresión silenciosa
  del deploy 00022 imprime bien y con tamaño correcto. El "letras al doble +
  recorte derecho" que vio Joel es EXCLUSIVO de su Mac (bug conocido de QZ
  con pantallas Retina — captura al 2×); las cajas Windows no lo tienen.

vitest 283 (+2) · tsc 463 (baseline). Smoke: candidate → verificación en
vivo del warm-up (conexión QZ se abre sola al recargar /caja) → 100% + tags.


### Sesión 2026-08-31 (3) — Telemetría remota de impresión + "sin costo" exige stock — DEPLOYADO rev `tadaima-00023-fbb`

- **Telemetría QZ (Joel):** todo intento de impresión silenciosa (venta,
  reimpresión, corte y prueba del modal — los 4 pasan por `dispatchTicket`)
  reporta a `POST /logs` como `qz_print_ok` / `qz_print_error` con impresora,
  ancho, kind del error y mensaje → diagnóstico de cajas remotas sin ir
  físicamente (Admin → Logs, filtrar por acción). Fire-and-forget (el log
  jamás afecta la impresión); sin config QZ no reporta (flujo legacy sin
  ruido). Nuevo `createSystemLog` en `@tadaima/api`.
- **`?no_cost=1` + `stats.sin_costo` ahora exigen stock > 0** (Joel): la
  lista "Productos sin Costo" es para capturar costos de lo vendible; los
  agotados la inflaban (prod: 4,425 → 2,456). Solo backend — el modal y el
  chip del front consumen los mismos endpoints.

Verificación: vitest 281 (+4 de telemetría) · PHPUnit 534 · tsc 463
(baseline). Smoke candidate: `stats.sin_costo=2456` (exacto vs SQL directo
a la BD) + `qz_print_ok` presente en el bundle → 100% + tags.


### Sesión 2026-08-31 (2) — QZ: la impresión silenciosa NUNCA firmó (root cause) + densidad térmicas — DEPLOYADO rev `tadaima-00022-6nx`

**Root cause de "la impresión silenciosa no funciona" (desde 2026-07-30):**
`qz.ts` le pasaba a `setSignaturePromise` una arrow que DEVOLVÍA una Promise;
qz-tray espera un RESOLVER `(resolve, reject) => void` (o función `async` —
lo decide con `constructor.name === "AsyncFunction"`). Tronaba con
"Promise resolver is not a function" y NINGUNA llamada firmada (listar
impresoras, imprimir) salía al websocket → QZ pedía Allow por cada acción.
Los types de @types/qz-tray sí admiten la forma Promise (por eso compilaba).

- Fix: `signatureFactory: QzTypes.PromiseFactory` estilo resolver; conserva
  el `QzError("sign-failed")` para el toast correcto.
- Extra: `density: 203` + `interpolation` en la config de impresión —
  drivers genéricos (Anjet58 58mm → "STMicroelectronics USB Portable
  Printer") no reportan resolución y QZ rasterizaba el HTML gigante.
- Verificación en vivo (Mac de Joel + Anjet58 QIT581701, prod): parche por
  consola → printers.find/print salen FIRMADOS (openssl SHA512 "Verified
  OK" contra /qz/cert) y el ticket imprime. Smoke: bundle candidate con
  `density:203` → 100%.

**Setup por caja (no es código):** el cert de /qz/cert va como override.crt
en la carpeta de instalación de QZ (`/Applications/QZ Tray.app/Contents/
Resources/` en Mac — data dirs NO funcionan en QZ 2.2.5) para CERO diálogos.
En el Mac de Joel además la cola CUPS quedó con driver "Generic PostScript"
página Letter → tickets kilométricos que vacían el rollo; kit del driver
zj-58 compilado en `~/Documents/JOEL/anjet58-driver/` (instalar-anjet58.sh).


### Sesión 2026-08-31 — Alta de manga: código duplicado ya no truena con "Server Error" — DEPLOYADO rev `tadaima-00021-hzk`

**Bug (cliente vía Joel, video):** en Alta de Manga Nacional (lote), capturar un
ISBN/código que ya existía como SKU de otro producto reventaba con 500 "Server
Error" en el renglón del tomo, sin explicar nada. Causa: el `code` se guarda
como `products.sku` (UNIQUE) y ni `StoreMangaRequest` ni `UpdateMangaRequest`
validaban duplicados → QueryException.

- Backend: ambos requests validan el código ANTES de insertar y regresan 422
  nombrando al dueño: *"El código X ya está registrado en «Y». Usa otro código
  o edita ese producto."* Update ignora el propio tomo (guardar sin cambiar
  código sigue válido).
- Frontend: `MangaBatchModal.extractMsg` prefiere el detalle por campo del 422
  (`errors.code[0]`) sobre el genérico "Los datos enviados no son válidos".
- Tests: `MangaDuplicateCodeTest` (4 casos, 16 asserts). Suite 534 PHPUnit /
  277 vitest / tsc 463 (baseline).

Verificación: repro local del 500 antes del fix + E2E Playwright del modal
mostrando el mensaje en el renglón. Deploy: candidate → smoke en prod (login
pier, POST duplicado → 422 claro, sin insertar) → 100% + tags. Commit directo
a `main` (fix de Joel — sin PR; Ruben lo recibe al sincronizar `develop`).


### Sesión 2026-08-28 — Corte de caja: reporte Excel del turno + fix candado de costo (Ruben, PR #14) — DEPLOYADO rev `tadaima-00020-r5l`

**Ruben (`develop` → PR #14, commits `a6efd0e` + `185320c`, merge `f7eadc9`):**

- **Botón "Descargar reporte del turno (Excel)" en el corte** (`CloseCashModal`):
  genera el MISMO Excel de la pestaña Ventas de Reportes —mismas reglas de
  neteo, split por costo, prorrateo de preventas y descuentos v2— acotado al
  día del corte, la tienda de la sesión y el cajero dueño de la caja. No
  cierra la caja: se descarga, se revisa y luego se confirma.
- **Bloque "Cobrado en el turno"** en el modal: desglose efectivo / dólares /
  tarjeta / transferencia + total del turno, para que el cajero entienda por
  qué el esperado en cajón es menor a lo vendido (tarjeta/transfer no entran
  al cajón). Modal ahora con cuerpo scrolleable (header y acciones fijos).
- **Refactor**: la lógica pura de reportes sale de `ReportsPage.tsx` (−754
  líneas) a `pages/reports/buildReportData.ts` + `buildCashCloseReport.ts`,
  reusable fuera de la pantalla de Reportes.
- **Fix candado de costo al liquidar preventas** (seguimiento del PR #13): el
  candado evaluaba TODOS los items del folio; ahora solo `rawPending` (las
  partidas cuyo catálogo ya llegó — mismo alcance que `liquidate()`). Una
  partida de un catálogo que aún no llega ya no bloquea liquidar el resto.

Verificación: vitest 277 · tsc 463 (bajo el baseline). Deploy: el primer
build quedó atorado en QUEUED ~35 min (cancelado y relanzado) → candidate →
smoke (index 200, bundle nuevo con el botón, `/auth/login` 422 válido) →
100% + tags `candidate` y `ruben` en la 00020. Push de `main` (PR #14 merged).


### Sesión 2026-08-26 — Preventas: costo real obligatorio al liquidar (Ruben, PR #13) — DEPLOYADO rev `tadaima-00019-dlx`

**Ruben (`develop` → PR #13, commit `539ea8c`, merge):** entregar/liquidar una
preventa CONGELA el costo de la partida (ADR-015) — si nadie lo capturó, se
congelaba un vacío y el reporte mostraba utilidad = 100% de lo cobrado. Ahora:

- `PreSaleOrderService::liquidate` rechaza (DomainException → 422) si alguna
  partida pendiente de catálogo LLEGADO tiene costo null/0, nombrando los
  productos que faltan.
- Flag `has_real_cost` (NO sensible: dice si hay costo, no cuánto; visible a
  todos los roles) en `PreSaleCatalogResource` y `PreSaleOrderItemResource` —
  `cost` sigue gateado a admin/can_view_cost.
- UI: modal de aviso antes de "Producto llegó" sin costo (CTA "Capturar costo"
  para quien puede; "pídele a un admin" para quien no); en Caja, cargar un
  folio a liquidar se corta con toast si falta el costo.
- Migración `2026_08_26_000001` (backfill): partidas NO entregadas con costo
  null/0 toman el costo actual de su catálogo. En prod rellenó 1 (las otras 6
  sin costo tienen catálogos sin costo → quedarán bloqueadas al liquidar hasta
  capturarlo, que es la regla).

Tests: `PreSaleOrderCostSnapshotTest` ampliado (+266 líneas) + `PreSaleOrdersTest`.
Suite 530 PHPUnit / 277 vitest / tsc 463 (bajo el baseline 464). Deploy:
candidate → smoke (login, has_real_cost en folios/catálogos, corte Mario 0,
backfill verificado en DB) → 100% + tag `ruben`. Push de `main` (PR #13 merged).


### Sesión 2026-08-19 — Reporte: renglones por costo real (Ruben, PR #12) + fix flaky de barcode — DEPLOYADO rev `tadaima-00018-9qc`

**Ruben (`develop` → PR #12, commit `dd608f0`, merge `ebe61e0`):** en el
Reporte de Ventas, un producto vendido con **costos distintos** dentro del
rango (recibo a otro costo, corrección de costo) ya no se promedia en un
renglón: se parte en un renglón POR COSTO con badge "💲 COSTO $X". Solo aplica
con `canViewCost` (sin el permiso el reporte queda idéntico); el badge solo
sale cuando de verdad hubo >1 costo (`show_cost_tag`); las cancelaciones usan
la misma llave producto+costo (netean en el renglón correcto); el orden agrupa
las variantes bajo el producto base (compatible con el split `del:{nombre}` de
productos eliminados). Excel/PDF: `Producto · Costo $X` en Efectivo, Tarjeta y
Devoluciones. Archivos: `ReportsPage.tsx`, `reports/exportExcel.ts`,
`reports/exportPdf.ts`, `reports/reportTypes.ts`.

**Fix flaky (commit `02a1677`):** `generatePlaceholderSku` colisionaba a veces
dentro del mismo ms (solo 4 chars aleatorios) — el test "no repite valores en
1000 llamadas" fallaba al azar desde el 08-17. Ahora lleva contador monotónico
(`PEND-{time}-{seq}{rand}`, 6 chars finales); el único consumidor checa
`startsWith("PEND-")`. 5 corridas seguidas verdes; vitest 277 · tsc 464.

Deploy: candidate → smoke → 100% + tag `ruben`. Push de `main` (PR #12 merged).

---

### Sesión 2026-08-18 (2) — Eliminar producto CON ventas: snapshot nombre/SKU en la venta — DEPLOYADO rev `tadaima-00015-n94`

**Escenario (cliente vía Joel):** "hoy vendo 1 booster en $100, ya no tendré
más y no quiero el registro — borro el producto, pero la venta debe seguir en
el reporte semanal/mensual". Diagnóstico: la venta NUNCA se borraba
(`sale_items.product_id` es nullOnDelete), PERO (a) el Eliminar normal
bloqueaba con 422 si había ventas y (b) el "Borrar TODO" dejaba la línea
huérfana — sin nombre/SKU ("Artículo Desconocido") y fuera de Top Productos
(INNER JOIN).

**Fix — identidad congelada en la línea (extensión de ADR-015):**
- Migración `2026_08_18_000003`: `sale_items.product_name` + `product_sku`
  (nullable) + backfill idempotente desde `products` (subquery correlacionado,
  portable). Las líneas ya huérfanas de antes no tienen de dónde recuperarse.
- `CheckoutService` congela nombre/SKU en cada venta nueva (junto al `cost`).
- `ProductController::destroy`: las VENTAS ya no bloquean — asegura snapshot,
  null-out de promos compartidas (cinturón de forceDestroy) y borra; mensaje
  "Sus N venta(s) quedan en el historial". Solo APARTADOS bloquean (FK
  restrict, contrato vivo). Helper compartido `snapshotAndDelete()` usado
  también por `forceDestroy` y `MangaController::destroy` (los tomos ya se
  borran de verdad — antes degradaban a "desactivar").
- `SaleItemResource`: `product_name`/`product_sku` top-level (snapshot →
  producto vivo) + flag `product_deleted`. `reports/cash` (tickets del corte)
  y `reports/top-products` (LEFT JOIN + COALESCE con snapshot + col `deleted`)
  caen al snapshot. `SaleCancellationService`: cancela ventas de productos
  borrados sin tronar (skip restaurar stock, nombre del snapshot).
- Front: historial de Ventas, buscador, agrupados, Excel del historial,
  ticket reimpreso, CancelTicketModal y Reporte de Ventas caen a
  `item.product_name`; el nombre lleva sufijo "(eliminado)" y las llaves de
  agrupación usan `del:{nombre}` (dos borrados distintos no se mezclan y el
  neteo de cancelaciones cae al mismo renglón). Copys del modal Eliminar
  actualizados (Solo el producto = ventas intactas; Borrar TODO = + apartados).

Tests: `ProductDeleteWithSalesTest` (9: checkout snapshot, delete con ventas,
API flag, backfill de viejas, apartados bloquean, manga, top-products, corte,
cancelar post-borrado). Suite 513 PHPUnit · vitest 277 · tsc 464 baseline.

---

### Sesión 2026-08-18 (3) — "Al editar no deja varias categorías" → el equipo seguía en el servicio VIEJO; reparación + RETIRO de tadaima.poslite.com.mx — DEPLOYADO rev `tadaima-00016-b2v`

**Reporte:** crear producto sí deja varias categorías, editar no. **Reproducido:
falso en el POS nuevo** (PUT guarda `[A,B]`, al reabrir salen ambos chips).

**Causa real:** las altas/ediciones del equipo NO llegaban al servicio nuevo.
`tadaima.poslite.com.mx` seguía apuntando al servicio viejo (proyecto
`impusodigitaldorado`, rev `tadaima-00169-6s4`, código del 08-06) contra la
**misma Supabase**. Ese código no conoce categorías múltiples: escribe solo
`products.category_id` sin renglón en el pivote → el POS nuevo los pintaba
"Sin categoría", y su modal era el select único de antes. Evidencia: `#15529`
y `#15530` (creados anoche) con `category_id` y pivote vacío; sus `POST
/products` en los logs del viejo, cero en el nuevo. En 24 h el viejo recibió
52 POST / 20 PUT / 4 DELETE (13 ventas, 3 cancelaciones, 3 altas) — nadie ahí
tenía nada de lo deployado desde el 08-11 (fix corte de Mario, permiso
eliminar, categorías múltiples, snapshot ventas, filtro Sin categoría).

**Fix (PR #11, commit `9ce9683`):**
- `App\Support\CategoryPivotRepair` — producto con `category_id` y sin pivote →
  inserta ese id como única categoría; no toca los que ya tienen pivote;
  idempotente. Migración `2026_08_18_000004` (auto en cada deploy) + comando
  `tadaima:reparar-categorias` (local → Supabase, `--dry-run`). Prod reparado
  a mano (2 productos) y de nuevo por la migración al deploy. Tests
  `CategoryPivotRepairTest` (4). Suite 517 PHPUnit / 277 vitest / tsc 464.
- `CategoryMultiPicker`: panel de opciones en **portal** (posición fija
  anclada a la caja, voltea hacia arriba si no cabe, fondo opaco
  `--td-popup-bg`) — antes se recortaba contra el footer del modal y solo se
  veían ~3 opciones.

**Retiro del servicio viejo (decisión Joel, cuenta `doradoaguilusjoel@gmail.com`):**
respaldo YAML del servicio + domain-mapping + revisiones en
`~/Documents/JOEL/backups/tadaima-viejo-2026-08-18/`; `gs://tadaima-media`
(123 objetos) ⊂ `gs://tadaimapos-media` (135) — rsync sin faltantes; ninguna
`us_listings.image_url` ni `product_images` apuntaba al bucket viejo; se borró
el domain-mapping `tadaima.poslite.com.mx` y el servicio `tadaima` (el
servicio `pos` de ese proyecto es ajeno y NO se tocó). URL vieja → 404. Queda
un grant temporal de lectura para tadaima.devmx sobre `tadaima-media`
(archivo). `backend/AGENTS.md`: entornos actualizados (Supabase, tadaimamexico.com,
tadaimapos-media). **F7 de la migración: CERRADA.**

**Aviso al equipo:** todos entran por `https://tadaimamexico.com` (reinstalar
PWA / marcador; QZ Tray puede volver a pedir confianza al certificado la
primera vez).

Deploy: candidate → smoke (stats sin_categoria 16→14, #15530 = [Cartas],
corte Mario 0, bundle con el picker nuevo) → 100% + tag `ruben`.

---

### Sesión 2026-08-18 — Filtro "Sin categoría" en Productos + merge fix reportes de Ruben — DEPLOYADO rev `tadaima-00014-b55`

**Pedido (Joel):** (1) PR con la rama de Ruben (`develop`) y subir su cambio;
(2) en el dropdown de Filtros de Productos (junto a Por agotarse / Agotados /
Promos / Más vendidos) un filtro nuevo **"Sin categoría"** que liste los
productos sin NINGUNA categoría; (3) deploy + push.

**Ruben (`develop` → PR #10, merge `70e9481`):** `ReportsPage.tsx` — neteo de
cancelaciones del flujo NUEVO (ADR-016) en el Reporte de Ventas / Excel / PDF:
el positivo ya no existe en `sale.items`, así que restar el negativo lo contaba
doble (−$1,000 en vez de $0). Ahora solo se ajusta ingresos/costo/utilidad y el
renglón "(Devuelto)" cuando `isLegacyReturn`; los full-cancel solo se restan
al aislar la vista CANCELADOS. Sin conflictos con main.

**"Sin categoría" (commit `f004518`):**
- Backend `GET /products?no_category=1` → `whereDoesntHave('categories')` sobre
  el pivote de categorías múltiples (la caché `products.category_id` NO cuenta —
  misma semántica que la UI). Combina por AND con search/tienda/type.
  `GET /products/stats` agrega `sin_categoria` (NOT EXISTS sobre el pivote,
  respeta `?type`, no es dato de costo → lo ve cualquiera). Tests
  `ProductIndexFiltersTest` (+3) y `ProductStatsTest` (+1); suite verde.
- Front: `ProductsCatalogFilter += 'no_category'` (`buildProductsListParams`
  → `no_category:true`, test vitest); item "Sin categoría" (ícono FolderX,
  azul) con contador real de stats en el dropdown, visible en Productos y
  Tomos (en Tomos filtra client-side por `categories[]` vacío como los otros
  chips); label "N Sin Categoría"; docs in-app (Catálogo → Filtros) con la
  fila nueva. tsc 464 baseline · vitest 277 · PHPUnit verde.
- Prod al momento del deploy: 19 sin categoría (16 productos + 3 tomos).
- Local: `.claude/launch.json` ganó `backend-sqlite` (`APP_ENV=sqlitelocal
  php backend/artisan serve`) y `landing-dev-5174` (5173 lo ocupa el vite de
  tadaimaus) para verificar en el navegador.

Deploy: candidate → smoke (login, stats sin_categoria, ?no_category=1, total
sin flag, corte Mario = 0) → 100% + tag `ruben`. Push de `main` (cierra PR #9
y #10 como merged).

---

### Sesión 2026-08-17 (3) — Eliminar productos = permiso de ver costo — DEPLOYADO rev `tadaima-00010-jmb`

Mario (gerente con `can_view_cost`) no veía "Eliminar" en Productos/Tomos: el
UI lo gateaba solo a admin (y el API a cualquier gerente, incluso el borrado
total). Regla nueva (Joel): **eliminar = quien puede ver el costo real** —
admin siempre, gerente solo con `can_view_cost`. Ambas capas con la misma regla:
backend `Controller::canDeleteProductsError()` (`User::canViewCost`) en
`DELETE /products/{id}` y `/mangas/{id}`; `/products/{id}/force` ("Borrar
TODO", mata historial) pasa a `adminOnlyError`. Front:
`canDeleteProducts(roles, canViewCost)` en permisos.ts, botón Eliminar en
ProductModal + MangaEditModal, radio "Borrar TODO" solo admin. Tests:
`ProductDeletePermissionTest` (4) + permisos.test.ts (4). Suite 482 PHPUnit /
270 vitest / tsc 464 baseline. Commit `f7d6008` → rev `tadaima-00010-jmb`
(candidate → smoke → 100% + tag `ruben`).

---

### Sesión 2026-08-17 (6) — Categorías MÚLTIPLES por producto + borrar categoría desvinculando — DEPLOYADO rev `tadaima-00013-6ct`

**Pedido (Joel/equipo):** (1) un producto con N categorías, con UI nueva de
asignación en el alta/edición; (2) borrar una categoría aunque tenga
productos: mostrar cuáles, confirmar y desvincular. Decisiones de Joel: todas
las categorías iguales (sin "principal"), aplica a Productos **y** Tomos, y
al borrar los que se quedan sin ninguna pasan a "Sin categoría".

**Modelo:** tabla `product_category_assignments` (product_id, category_id,
position, unique) + backfill idempotente (patrón promotion_assignments) —
corrió solo al arrancar la rev: **4,461 filas = 4,461 productos con
categoría**. `products.category_id` se conserva SOLO como caché de compat (=
la primera del pivote; light resource, app móvil, SQL crudo). Único punto de
escritura: `Product::syncCategories()`. `ProductCategory::products()` es N:N
→ `products_count` cuenta vínculos.

**API:** `POST/PUT /products` y `/mangas` aceptan `category_ids[]` (compat:
`category_id` solo = [id]; PUT sin categorías las conserva); filtros
`?category_id=` de Productos, catálogo por tienda y tienda online matchean
CUALQUIERA; Resources exponen `categories[{id,name}]` (Product / MangaCompat /
catálogo público) y `category_ids[]` en el light; `GET
/categories/{id}/products` (nombre, SKU, other_categories_count) para el modal;
`DELETE /categories/{id}` desvincula, recalcula la caché y devuelve
`{unlinked, left_without_category}` + system_log. import-macro escribe el
pivote; depurar-tomos y purge-no-stock leen el pivote; CopyToPgsql incluye la
tabla; DemoSeeder sincroniza. Tests: `ProductMultiCategoryTest` (10) +
ajustes; **500 PHPUnit**.

**Front:** `CategoryMultiPicker` (chips + buscador sin acentos + "crear «x»"
inline; lógica pura `lib/categoryPicker.ts` con test) en ProductModal,
MangaEditModal y alta masiva de tomos (misma lista para todos los tomos).
`Producto.categoryIds[]` (verdad) + `categoria` = nombres unidos con " · ";
guardado con `category_ids`; se eliminó la resolución por nombre / `prompt()`.
Admin → Categorías: modal "Desvincular N y eliminar" con lista de vinculados
(SKU, tomo, "quedará sin categoría"), toast con conteos, invalida productos/
tomos. Caja (`productAdapter`/`ProductCatalogModal`/normalizer de SellPage) y
tienda online (`OnlineCatalogPage`): chips y filtros por CUALQUIER categoría
(un producto en 2 cuenta en las 2), con fallback a API vieja. tsc 464
baseline · vitest 275/276 (el que falla es `barcode.test.ts` flaky
pre-existente por aleatorio, archivo sin tocar) · build OK.

**Deploy:** commit `f6ea7b0` → rev `tadaima-00013-6ct` (backup previo
`~/Documents/JOEL/supabase-catalogo-pre-multicategoria-2026-08-17.dump`) →
candidate: migración aplicada, conteos/filtro/light/vinculados/tomos/tienda ✓,
round-trip real de escritura (Amiibo Promo → [amiibos, Hair clips] → conteos y
filtro reflejan ambas → restaurado) ✓, corte 0 ✓ → 100% + tag `ruben`.

**Pendiente menor:** `barcode.test.ts` › "no repite valores en 1000 llamadas"
es flaky (aleatorio) — ajustar el generador o el test.

---

### Sesión 2026-08-17 (5) — Categorías: products_count visible + motivo real al no poder eliminar — DEPLOYADO rev `tadaima-00012-4cf`

El equipo intentó borrar "amiibos" (3 productos) y "Hairclips" (2) y solo veía
"Error al eliminar categoría". Logs de Cloud Run: 5 `DELETE /categories` con
**422** (regla del back: FK `products.category_id`), no un 500. Dos fallas de
UI: (a) el front tragaba el motivo del 422 (`catch {}` genérico); (b)
`products_count` NUNCA llegaba — `ProductCategoryResource` lo emitía solo con
la relación cargada y el índice usa `withCount`. Fix (commit `52784ac`):
Resource emite el conteo con withCount o relación; `DELETE` responde 422 con
nombre + conteo; Admin → Categorías muestra badge "N productos"/"sin
productos", bote atenuado con tooltip, aviso con conteo antes de pegarle al
API y mensaje real del API en errores. `Btn` acepta `title`. Test
`ProductCategoryTest` (3); 490 PHPUnit / 270 vitest / tsc 464 baseline.
Deploy: candidate → smoke (products_count presente, 422 con motivo, corte 0)
→ 100% + tag `ruben`. Nota: "Hair clips" (id 4) es duplicado con 0 productos
— ese sí se puede borrar; los 2 de "Hairclips" se recategorizan primero.

---

### Sesión 2026-08-17 (4) — Depurado del módulo Tomos: "tomo = nombre empieza con Tomo" — SOLO DATOS + código (commit `3165ac0`)

**Contexto (Ruben vía Joel):** en el POS viejo, "manga nacional" (módulo
Tomos, `product_type='manga'`) eran SOLO los artículos cuyo **nombre** empieza
con "Tomo"; los tomos extranjeros/art books/box sets/kamite/revistas de las
mismas categorías van como producto normal. La migración de Macro (08-03)
mapeó por CATEGORÍA (Manga/Manga extranjero/kamite/SHONEN JUMP → manga) y
metió ~800 no-tomos a Tomos; el import de Centro (hoy) repitió el criterio
como "librería sin stock". Verificado en ambos .bak y en Supabase: NINGUNA
categoría empieza con "Tom" — la palabra está en el nombre.

**Regla nueva (Joel confirmó alcance "A + borrar B sin stock; Comics se quedan
Comics"):** `App\Support\TomoRule` — tomo = categoría de manga Y nombre
"Tomo…"; librería para importar sin stock = eso mismo. Universo revisado:
mangas + categorías manga/comic/libro/libret/librer/shonen/kamite. Tomo* → se
queda (Comics "Tomo Eternos"… siguen Comics); no-tomo CON stock → producto
normal (conserva categoría); no-tomo SIN stock → se borra (con historial se
desactiva; promos SET NULL antes). `product_manga_details` de los
reclasificados se dejan (todo Tomos filtra por product_type; borrarlos
perdería datos capturados).

**Ejecutado en prod (`tadaima:depurar-tomos`, backup previo
`~/Documents/JOEL/supabase-catalogo-pre-depurado-tomos-2026-08-17.dump`):**
200 a producto (kamite 114, Manga extranjero 83, Manga 2, Shonen Jump 1) ·
**680 borrados** (Manga extranjero 324, kamite 219, Libretas 68, Manga 50,
Comics 11, Shonen Jump 4, sin cat 3, Liquidación Manga 1) · 0 desactivados
(ninguno tenía historial). Products **5,150 → 4,470**; Tomos **3,603 → 2,803**
(0 mangas no-Tomo ✓). Inventario intacto (Centro 1,757 vendibles), promos 9 =
9, `GET /mangas` total 2,803. system_log `products.tomos_depurados`.

**Código (mismo commit):** import-macro `esManga`/librería → TomoRule (ya no
por categoría); purge-no-stock ya NO protege comics/libretas/kamite
(`PROTECTED_CATEGORY_PATTERNS` vacía, solo product_type manga); tests:
DepurarTomosTest (5) + fixtures/asserts de import y purga a la regla nueva
(487 PHPUnit). Deploy: commit `3165ac0` → rev **`tadaima-00011-n95`**
(candidate → smoke: corte 0, /mangas 2,803, us/catalog 200 → 100% + tag
`ruben`). Solo comandos locales; sin efecto funcional en la app.

---

### Sesión 2026-08-17 (2) — Fix corte: cancelación total restaba el efectivo DOS veces — DEPLOYADO rev `tadaima-00009-4m9`

**Bug reportado por Mario (Macro):** cobró por error $188 como Efectivo, canceló
el ticket completo y lo recobró con tarjeta — el "Debe haber" del corte quedó en
**−$188** en vez de $0 ("me regresa el doble").

**Causa (backend, `ReportsController::cash`):** `$salePaymentTotals` filtraba
`sales.status='completed'`. La cancelación total deja la venta en `returned`
SIN borrar sus `payments` y además registra el reverso como `cash_movement`
`salida` → el efectivo desaparecía del `cash_collected` Y se restaba la salida
(doble resta). La cancelación PARCIAL nunca tuvo el problema (la venta sigue
`completed`). El frontend no calcula nada: CloseCashModal, CashCloseSummaryModal,
Cortes y el Reporte del Día pintan `expected_cash` tal cual → un solo fix server
arregla las 4 pantallas. `/reports/sales` y ReportsPage NUNCA estuvieron mal
(netean con cancelled_amount, sin salidas). Ningún corte CERRADO histórico
afectado (la sesión de Mario seguía abierta; solo hay 2 cancelaciones totales
en la vida de prod).

**Fix:** contar cobros cash-like de ventas `completed` + `returned` (el reverso
ya resta vía `total_salidas`). `total_sales`/`sales_count` siguen solo
`completed`. TDD: 3 tests nuevos en `MixedPaymentCancellationTest` contra
`GET /reports/cash` (total efectivo → esperado=apertura; total mixta; regresión
parcial mixta) — RED reprodujo el −500/−300 exacto. Suite: 478 PHPUnit.

**Front (mismo commit):** `invalidateAfterSale` ahora invalida
`queryKeys.reports.cash()` + `['daily-report','cash']` — tras cancelar, Cortes y
el Reporte del Día mostraban el esperado viejo hasta 30 s (el CloseCashModal se
salvaba porque fetchea fresco al abrir). + `optimisticSale.test.ts` (266 vitest).

**Deploy:** commit `0dd455a` → rev real `tadaima-00009-4m9` (gcloud volvió a
imprimir el nombre viejo 00008-wd6 — trampa conocida) → tag candidate → smoke
(sesión 26 de Mario: `expected_cash=0`, `cash_sales=188`, `salidas=188` ✓;
login 401, SPA 200, us/catalog con items) → 100% + tag `ruben` movido. Verificado
en tadaimamexico.com. En el ticket impreso el renglón "Cancelación venta #27 ·
−$188" en MOVIMIENTOS es correcto (reverso real) — ahora el Esperado ya no lo
duplica. El corte de Mario al cerrar hoy debe cuadrar contra $0 físico.

---

### Sesión 2026-08-17 — Import catálogo + stock de Tadaima CENTRO (.bak Esmeralda 2026-08-17) — SOLO DATOS, sin deploy

Llegó `Tadaima-20260817.bak` (218 MB, mismo POS viejo Esmeralda S.I, "Sucursal
Centro"). Reglas de Joel: entran los artículos 2025-2026 **con stock**; mangas y
libros ("librería") entran aunque tengan stock 0; si el SKU **ya existe** no se
agrega ni se actualiza (nombre/costo/precio/categoría intactos), solo recibe su
stock en Centro; mapeo idéntico al de Macro. **No hubo deploy ni gcloud:** el
comando corre local → Supabase (`pgsql_target`), Cloud Run lee la misma DB.

**Pipeline reusado** (`MAcro Productos SQL/`): SQL Server 2022 en Docker +
`extract-staging.py`. OJO: este .bak trae nombres lógicos `tadaima_dat/tadaima_log`
(no `MiBD_*` como el de Macro) → el `RESTORE … WITH MOVE` se hizo a mano; ver
`RESTORE FILELISTONLY` antes de usar `restore.sh`. Staging:
`articulos-staging-centro-20260817.json` (15,725 filas, untracked).

**Comando `tadaima:import-macro` extendido** (opciones nuevas, TDD, 15 tests):
`--desde-fecha=YYYY-MM-DD` (fecha_alta ≥; aplica a todo), `--solo-con-stock`,
`--libreria-sin-stock` (librería = `PurgeNoStockProductsCommand::PROTECTED_CATEGORY_PATTERNS`,
ahora pública: manga/comic/libro/libret/librer/shonen/kamite — exenta SOLO del
filtro de stock), `--existentes-solo-stock` (existentes → únicamente paso 6 de
inventario; sus categorías no se crean; diferencias de precio solo se
reportan). Reporte del dry-run ampliado: descartados por filtro, librería
rescatada por categoría, existentes con precio distinto, filas de stock previo
del warehouse destino que cambian. `verify()` ya no cuenta SKUs con existencia
0 cuando NO se pisan ceros (el contrato es "0 no toca inventario"; antes daba
✗ falso). Notas de movimientos parametrizadas por tienda.

**Hallazgos del dry-run:** el filtro 2025-2026 no descartó nada — TODAS las
FechaA del .bak son ≥ 2025-05-31 (la BD de Centro se cargó masivamente ese
día: 11,389 filas en el mismo minuto). 3 SKUs genéricos concentran el stock:
`si` Sticker Individual 213,145 pzs · `carta` Cartas sueltas 9,702 · `club`
Tarjeta Tadaima 1,147 (Joel: se importan tal cual, el .bak es la verdad).

**Corrida real** (`--ref=import-centro-20260817`, `--user=1`, backup previo
`~/Documents/JOEL/supabase-catalogo-pre-import-centro-2026-08-17.dump`, pg_dump 17,
10 tablas): entran 4,390 = **1,173 nuevos** (781 con stock + 392 librería sin
stock) + 3,217 existentes (973 reciben stock, el resto no-op). 18 categorías
nuevas (Sleeves, Blindbox, Pokémon TCG, OP TCG, Magic TCG…), 1,172 precios,
328 existentes con precio distinto NO tocados. **Verificado:** 4,390/4,390 SKUs
✓, stock warehouse Centro 231,353 = staging ✓; products 3,975 → **5,150**
(mangas 3,100 → 3,603); inventory warehouse 1: 36 → 1,765 filas / **1,757
vendibles**; movimientos 1,729 entradas + 21 ajustes (4 bajaron: el .bak manda).
API prod: `GET /products?in_stock=1&store_id=1` → 1,757 ✓, búsqueda encuentra
los nuevos. Contenedor SQL Server eliminado. **QA:** 475 PHPUnit verdes.

---

### Sesión 2026-08-12 (3) — Política de Privacidad pública en el POS + DEPLOY TOTAL (cuentas de cliente incluidas)

Joel pidió publicar la **Política de Privacidad del Software POS** (texto que
él proporcionó, p.ej. para el listing de la app móvil) en tadaimamexico.com.

**Página:** `landing/src/pages/PrivacyPolicyPage.tsx` — pública (sin sesión),
mismo lenguaje visual del POS (fondo degradado oscuro del login, cards glass,
acento rojo, badges de fechas, íconos lucide). 12 secciones + callouts para
los "no hacemos" (sin GPS/publicidad/venta de datos). Placeholders resueltos:
responsable "Tadaima" (Tijuana, BC), nube "Google Cloud Platform", contacto
`tadaima@gmail.com` — si Joel quiere la razón social/domicilio fiscal exactos,
se editan las constantes al inicio del archivo.

**Rutas:** `/privacidad` (canónica) + alias `/politicas`, lazy-loaded (chunk
de 4.18 kB gz, no engorda el bundle principal). Sin cambios de backend: el
`try_files … /index.html` de nginx ya cubre rutas nuevas del SPA.

**DEPLOY:** `tadaima-00008-wd6` (candidate → smoke → 100% + tag `ruben`
movido) y `tadaimaus-00003-77l` INMEDIATAMENTE después (la ventana del
checkout viejo vs campos nuevos duró minutos, como estaba planeado). Este
deploy también puso EN VIVO todo lo de la sesión (2): cuentas de cliente,
checkout estilo Wix, guards Sanctum separados y throttle del POS. Smoke prod:
`/privacidad` y `/politicas` 200 con bundle nuevo · `us/auth/login` vivo ·
login POS OK · tadaimausa.com sirviendo checkout con password + login de
cliente. Commit `b1a2ba1`.

---

### Sesión 2026-08-12 (2) — TadaimaUS: cuentas de cliente + checkout estilo Wix + "My Orders" — DEPLOYADO en sesión (3): revs 00008-wd6 + tadaimaus-00003-77l

Joel mandó screenshots (b1–b7) del flujo del Wix viejo y pidió replicarlo pero
registrando TODO en el sistema: **al comprar, el cliente queda registrado con
cuenta (contraseña obligatoria en el checkout, SIN verificación de correo), la
orden se le liga y entra automáticamente a su panel** ("My Orders" +
Settings con cambio de contraseña). Decidido con Joel: SIN Google — login
simple con **email O teléfono + contraseña**.

**Modelo:** tabla `us_customers` (email unique, `phone` normalizado a solo
dígitos para login telefónico, dirección default) + `us_orders` ganó
`us_customer_id` (nullable, legacy OK) y snapshot `shipping_*` congelado.
La cuenta se crea EN LA MISMA transacción que el pedido (`UsOrderService`):
falla el pedido ⇒ no queda cuenta fantasma; email registrado ⇒ 422 con
`code: 'account_exists'` y el checkout pinta CTA "Sign in to continue".

**FIX DE SEGURIDAD (aprovechado de paso):** `config/auth.php` era stock — sin
guard `sanctum` declarado, Sanctum lo inyecta con `provider: null` y
`auth:sanctum` aceptaba CUALQUIER modelo tokenable (un token de cliente US
habría entrado a TODO el POS). Ahora: guard `sanctum` con provider `users`
explícito + guard `us` (provider `us_customers`) para las rutas de cliente —
tokens cruzados dan 401 (tests lo prueban en ambos sentidos). Además: los 5
gates de `Controller.php` son fail-closed con `instanceof User`,
`TouchLastSeen` solo toca Users, y el **login del POS ganó throttle**
(`pos-login` 10/min por ip+email — estaba SIN límite) + limiter `us-auth`
(5/min por ip+identifier).

**Endpoints nuevos:** `POST us/auth/login` (público) y grupo `auth:us`
`us/account/{me,orders,profile,password,logout}` (scoping por relación —
imposible ver pedidos ajenos; cambiar contraseña revoca los demás tokens;
email NO editable). `POST us/orders` extendido: dirección requerida,
`password` requerida solo si guest (auth opcional vía `$request->user('us')`
sin middleware), respuesta con `token` (auto-login) + shipping + customer.
La bandeja admin (`formatOrder`, deduplicado) expone `shipping` +
`us_customer_id` — ambos paneles (tienda y POS) muestran "Ship to"/"Enviar a"
con badge de cuenta; legacy sin dirección pinta aviso.

**Storefront:** `http.ts` con DOS slots de token (admin intacto + customer,
`as: 'customer'`), `customerApi.ts`, `CustomerAuthContext` (key
`tadaimaus-customer-token-v1`, `adoptSession` para el auto-login del
checkout). Rutas nuevas `#/login`, `#/account`, `#/account/settings` (guard →
redirect a login). El "Sign in" del header ahora es la sesión del CLIENTE
(logueado = menú My Orders/Settings/Sign out); **el panel de admin quedó solo
por URL `#/admin`**. Checkout estilo Wix: banner "Logged in as… — Log out",
Delivery details completos (logueado = resumen + Change, email fijo; invitado
= form + password), Delivery method "To confirm order — Free", Payment "Cash
on Delivery", confirmación con 3 columnas (dirección/método/pago) + botón
"View my orders". `Field` extraído a `components/forms/`, validación en
`checkoutValidation.ts`.

**QA:** PHPUnit **471** (14 nuevos en `UsCustomerAccountTest`: atomicidad,
account_exists, login email/tel, throttle 429, scoping, revocación de tokens,
cross-guard 401 en ambos sentidos, legacy) · vitest tadaimaus **71** · tsc
tadaimaus 0 · tsc landing 464 (baseline) · **e2e 47/47** (7 nuevos en
`tadaimaus-customer.spec.ts` con backend mockeado; ajustado el assert del
header-login a `#/login`) · **smoke REAL contra SQLite local 9/9** (checkout
→ auto-login → My Orders → cambiar contraseña → re-login con TELÉFONO →
admin tienda ve Ship to) + POS 3/3 ("Enviar a" + badge Cuenta). Gotcha de
tests anotado: dentro de un mismo test los guards cachean al usuario entre
requests — `$this->app['auth']->forgetGuards()` antes de re-probar tokens.

**Deploy pendiente (aprobación de Joel):** orden obligatorio backend
`tadaima` → servicio `tadaimaus` INMEDIATAMENTE después: el checkout viejo
truena contra el request nuevo (campos required) — la ventana real es solo
tadaimausa.com (el mount /tadaimaus/ del POS sube junto con el backend).
Fuera de v1: recuperar contraseña por email (no hay mailer — bloqueado =
soporte manual), Google, editar/cancelar pedidos, cambio de email, invitado.

---

### Sesión 2026-08-12 — TadaimaUS: botón "Agotado" (sold_out) + panel de Pedidos en el admin de la tienda — DEPLOYADO rev `tadaima-00007-l9s` / tienda `tadaimaus-00002-hlk`

Dos pedidos de Pier vía Joel: (1) poder marcar productos de la tienda US como
**agotados a mano** — no existía: `us_listings` solo tenía `visible` (oculta por
completo) y los custom (los 42 del Wix) no tenían forma de expresar agotado; y
(2) ver los **Pedidos** desde el admin de la tienda (`#/admin`), que solo tenía
Items y Leads (el POS ya tenía los 3 paneles).

**`sold_out` (columna nueva en `us_listings`, migración idempotente):** flag
MANUAL ortogonal a `visible` y al `in_stock` calculado. Semántica: el producto
**SÍ sale** en el catálogo con `sold_out: true` → la tienda pinta badge
"Sold Out" (carta y ficha), deshabilita Add to cart, `cart.ts` tiene guard
defensivo (carrito persistido en localStorage) y `UsOrderService::createOrder`
rechaza el item con 422 y mensaje en inglés con el nombre del producto (el
checkout lo muestra tal cual). **El auto-ocultado por sin-stock POS quedó
INTACTO** (decisión Joel: sin stock = oculto; sold_out gana solo si hay stock).
Toggle en LOS DOS admins: tienda (`ListingsPanel` botón Ban + badge "Sold out"
+ checkbox en `ListingModal`) y POS (`PublishedPanel` columna "Agotado";
`CustomListingModal` a propósito sin checkbox — se marca desde la tabla).

**Panel Orders en `#/admin` (tienda):** ruta nueva `#/admin/orders`
(`AdminSection` + SECTIONS), `OrdersPanel.tsx` nuevo (~330 líneas, patrón
fetch/useState de LeadsPanel, sin react-query): chips de filtro por status
(client-side, el endpoint no filtra), tabla folio/cliente (mailto:/tel:)/total/
fecha/badge, fila expandible con items (snapshot congelado), select de status
optimista con rollback y confirm al cancelar. `adminApi.ts` ganó el bloque
Orders (`listOrders`/`updateOrderStatus`/`mapOrder`, cap 200). El POS no
necesitó paneles nuevos (ya tenía Pedidos y Leads).

**QA:** 457 PHPUnit (3 tests nuevos sold_out: catálogo, orden mixta con
rollback, toggle admin) + 62 vitest tadaimaus (guard carrito, mapOrder, rutas)
+ tsc tadaimaus limpio + tsc landing 464 (baseline ~465, cero nuevos) + smoke
Playwright local (backend SQLite): 12/12 tienda+admin y 7/7 POS (toggle
Agotado ida y vuelta, Orders con cambio de status). OJO local: `php artisan
serve --env=sqlitelocal` NO carga el env file — usar
`APP_ENV=sqlitelocal php artisan serve`.

**Hallazgo al deployar:** existía una rev `tadaima-00006-ht5` (deploy de mediodía
del merge PR #8 "venta mixta desglose") con **0% de tráfico** — se deployó pero
nunca se promovió, así que el PR #8 NO estaba vivo en prod. Quedó superseded:
`00007-l9s` sale de main (que ya incluye PR #8) + sold_out, promovida al 100%
con smoke en candidate (catálogo 42 con sold_out ✓, /tadaimaus/ 200 ✓, login
401 Supabase ✓, us-img 200 ✓) y tag `ruben` movido. **Rollback:** `00005-hxz`
sigue deployada (`gcloud run services update-traffic tadaima
--to-revisions tadaima-00005-hxz=100`).

---

### Sesión 2026-08-11 — TadaimaUS consolidado + merge total a main — DEPLOYADO rev `tadaima-00004-hhp`

Todo el trabajo TadaimaUS de las sesiones 2026-08-08 → 11 (tienda v2 con hero slider,
custom listings, leads/newsletter, admin extendido, imágenes locales en
`backend/public/us-img/`, `tadaima:import-us-catalog`, servicio Cloud Run standalone con
`tadaimaus/Dockerfile` + `nginx.conf`) quedó en UN commit en `feat/tadaimaus` y pusheado a
GitHub — el PR #7 (`feat/tadaimaus` → `main`) se actualizó para revisión/bajada del hermano
de Joel. Verificación previa: 56 tests vitest (`tadaimaus/`) + 20 tests PHPUnit
(`UsStoreTest` + `UsLeadsTest`) en verde. Se agregaron a `.gitignore` `MAcro Productos SQL/`
(190 MB, .bak con datos de prod) y `tadaima App/` (zips de la app móvil). **El deploy a
prod quedó PENDIENTE a propósito** (Joel: solo GitHub).

**Integración total a `main` (misma sesión, más tarde):** Joel pidió mergear TODO con
rollback asegurado. `main` ahora contiene los 3 PRs: **#6** (`feat/productos-sin-costo-y-
ticket-bold`: re-import Macro 2.0 + purga + Caja solo-con-stock + instalador QZ/tab
Impresora), **#5** (fix de Ruben: reportes preventas, utilidad solo al liquidar) y **#7**
(TadaimaUS completo). TadaimaUS se decidió NO separar en rama aparte: el backend del POS
sirve sus endpoints, van juntos. Conflictos resueltos: imports de `PrinterConfigModal.tsx`
(unión: `useRef` de tadaimaus + `Download` del instalador QZ) y este MASTERLOG (orden
cronológico). **Rollback:** rama `backup/pre-merge-full-2026-08-11` (local + origin) apunta
al main pre-merge (`1f2c831`); receta: `git checkout main && git reset --hard
backup/pre-merge-full-2026-08-11` (+ `git push --force-with-lease` si ya se pusheó).

**Deploy a prod (misma sesión, cierre) — rev `tadaima-00004-hhp` al 100%:** con gcloud ya en
la cuenta nueva (`tadaima.devmx` / proyecto `tadaimapos`), `gcloud run deploy tadaima
--source .` desde main. **Trampa descubierta:** el servicio tenía el tráfico ANCLADO a
`00002` con un tag de staging **`ruben`** apuntando a `00003` — una revisión que la sesión
de mediodía deployó a MEDIA jornada (catálogo US vacío y `/tadaimaus/` cayendo al POS; código
intermedio jamás commiteado). El deploy nuevo creó `00004` con 0% de tráfico (gcloud incluso
reportó el nombre/URL del tag viejo — verificar SIEMPRE con `gcloud run revisions list`).
Flujo seguro: tag `candidate` → smoke tests contra la revisión directa (catálogo 42 ✓,
`/tadaimaus/` sirve la tienda US ✓, zip QZ 200 ✓, login 401 contra Supabase ✓, us-img 200 ✓)
→ promover 100% a `00004` + mover tag `ruben` a `00004` + quitar `candidate`. **Bonus:** el
SSL de `tadaimamexico.com` que quedó "en emisión" el 08-10 ya prendió — el dominio responde
200. **Rollback de prod:** `00002-vnj` sigue deployada — `gcloud run services update-traffic
tadaima --to-revisions tadaima-00002-vnj=100 --region us-central1 --project tadaimapos`.
El servicio `tadaimaus` (tienda US standalone) NO se redeployó: su código no cambió desde
su deploy del 08-10 noche (diff vacío vs main). Pier ya puede administrar TadaimaUS desde
el POS nuevo (tadaimamexico.com → Admin → TadaimaUS) o en la tienda (`#/admin`) — NO desde
tadaima.poslite.com.mx (servicio viejo, sin este código).

**Dominio `tadaimausa.com` (misma noche) — LA TIENDA US YA TIENE DOMINIO PROPIO:** Joel
compró `tadaimausa.com` (con "a" — el `tadaimaus.com` quedó preso en Wix) y agregó los A/AAAA
en GoDaddy; el mapeo raíz → servicio `tadaimaus` ya existía y el cert prendió a los ~20 min
(verificado: `https://tadaimausa.com` sirve la tienda con cert propio hasta 2026-11-10).
Se detectó y arregló el bloqueador real: **el dominio nuevo NO estaba en CORS** del backend
(cors.php traía `tadaimaus.com` del plan viejo; `CORS_ORIGIN` env solo trae la run.app de la
tienda y cors.php NO soporta lista en esa env) → commit `9ba8070` agrega
`https://tadaimausa.com` + `https://www.tadaimausa.com` a `allowed_origins` → deploy rev
**`tadaima-00005-hxz`** (candidate → smoke: ACAO correcto para raíz/www/run.app sin romper
nada, catálogo 42 → promovida al 100% + tag ruben). Verificación FINAL con Chromium real
contra `https://tadaimausa.com`: catálogo 200 desde el navegador, 18 productos pintados
(page size), 0 errores de consola. **Pendiente `www.tadaimausa.com`:** mapeo creado, cert en
emisión; el CNAME actual de www apunta a la raíz — Google pide `www CNAME
ghs.googlehosted.com.` (cambiarlo en GoDaddy si en ~1h no prende). La tienda NO tiene CSP ni
dominios hardcodeados (verificado) — solo CORS era el bloqueador.

---

### Sesión 2026-08-10 — Migración a cuenta gcloud nueva (tadaimapos) + tienda TadaimaUS en servicio propio + dominio tadaimamexico.com — SIN COMMIT

**Migración POS (F1–F5 en un día, cero downtime, cero migración de datos — la DB es Supabase
compartida).** Nueva cuenta `tadaima.devmx@gmail.com`, proyecto `tadaimapos`. Servicio `tadaima`
en us-central1: `https://tadaima-747134907044.us-central1.run.app` (1 vCPU / 1 GiB, min=1
siempre prendida, max=5). Rev 00001 desde main limpio; rev 00002 desde la rama feat/tadaimaus
(working tree). Los 4 secretos copiados por pipe con hash verificado (el APP_KEY JAMÁS se
regenera — descifra los `password_enc`); bucket `tadaimapos-media` copiado servidor-a-servidor
(123 objetos / 67 MB). El servicio viejo (`impusodigitaldorado`) queda intacto: el equipo sigue
trabajando en tadaima.poslite.com.mx hasta el corte (F7, con OK de Joel). **Trampa GCP 2026:**
en proyectos nuevos el compute SA nace SIN roles — hubo que dar `cloudbuild.builds.builder` +
`storage.objectAdmin` (bucket media) + `secretAccessor` (por secreto).

**TadaimaUS:** servicio propio `tadaimaus` (proyecto tadaimaus, rev 00001):
`https://tadaimaus-500621755497.us-central1.run.app` — nginx estático con la URL del backend
horneada en el build (ARG en `tadaimaus/Dockerfile`, nuevo junto con `nginx.conf` y
`.gcloudignore`), 1 vCPU / 256 Mi, min=1. CORS resuelto solo con la env `CORS_ORIGIN` en el
backend (config/cors.php ya traía tadaimaus.com). Los 42 artículos del Wix sembrados en Supabase
(`tadaima:import-us-catalog`, idempotente por slug, dry-run primero). E2E Playwright contra
prod: 42 ITEMS, fotos pintando, admin monta login, cero errores de consola.

**Dominio tadaimamexico.com** (GoDaddy, verificado en Search Console con tadaima.devmx): mapeos
raíz + www al servicio `tadaima`; DNS limpio y verificado punto por punto (4 A + 4 AAAA de
Google, TTL 600, sin CAA / DNSSEC / registros de parking). El primer intento de certificado
(17:04) falló por cachés del parking aún vivos — checklist completo de causas persistentes:
todas limpias; Google reintenta cada 15 min. **Al cierre de la sesión el SSL seguía en
emisión.** Al prender: actualizar `APP_URL` + `SANCTUM_STATEFUL_DOMAINS` al dominio (receta en
memoria). Detectado y reparado: `www` no estaba mapeado y el cert del raíz no lo cubre — el
clásico "SSL a medias".

Todo el trabajo del día quedó SIN commit en feat/tadaimaus (push de Joel).

---

### Sesión 2026-08-06 (2) — Instalador QZ descargable desde la app + tab Impresora en Settings — PENDIENTE DE DEPLOY

Pedido de Joel: el cliente (Windows) no sabe instalar QZ Tray — "¿hay un zip
con exe?" + "ponlo en settings" + "¿se puede subir a assets sin bucket?"
(commit `d2f494e`):

- **Zip instalador servido por la propia app** en
  `/descargas/tadaima-impresion-silenciosa.zip` (assets del frontend, sin
  bucket). Truco: el `.exe` de QZ (100MB, GitHub ni lo acepta) NO va en el
  zip — `instalar.bat` lo descarga del GitHub oficial de QZ 2.2.6, verifica
  SHA256 pineado, instala `/S`, copia `override.crt` (cert PÚBLICO — la
  llave privada nunca sale del backend) a Program Files y arranca QZ. El
  cliente: descomprimir → doble clic → aceptar admin. Fuentes + `build.sh`
  en `scripts/instalador-qz/` (regenerar el zip tras cambiar el .bat/cert).
- **PrinterConfigModal**: botón "Descargar instalador (Windows)" en el
  error de "Sin conexión con QZ Tray" — cada caja se auto-sirve.
- **SettingsPage** (admin): tab **Impresora** — descarga del zip + botón que
  abre el MISMO modal por-máquina de la Caja. La config sigue siendo
  localStorage por computadora; para cajeros el punto de entrada sigue
  siendo el botón de la Caja (Settings es solo admin).
- QA: tsc baseline 465 ✓, vitest 188 ✓, `vite build` con el zip en
  `dist/descargas/` ✓. OJO: `npm run build` local (tsc -b) truena por el
  baseline — el deploy usa vite directo, igual que el Dockerfile.
- También esta sesión: zip standalone en `~/Desktop/tadaima-impresion-
  silenciosa.zip` (versión con el exe adentro, 98MB, para mandar por
  WhatsApp sin esperar el deploy).

---

### Sesión 2026-08-06 — Re-import Macro (.bak 20260806) + purga sin-stock + Caja solo-con-stock — DEPLOYADO rev `tadaima-00167-2cm`

Cuatro pedidos de Joel en una sesión (commit `90af8ad`, trabajado en un
worktree aparte para no pisar la sesión paralela de Documentación 2.0):

**1. PR #5 de Ruben** (`develop`→`main`): fix de reportes de preventas —
abono va a neto, la utilidad se reconoce al liquidar; renglones "(Apartada)/
(Liquidada)" por producto. 5 archivos solo frontend, cero conflictos con
main. Pendiente de revisión de Joel; al integrarlo con esta rama revisar el
contrato de `/reports/pre-sales` vs `PresaleRow`.

**2. Re-import del .bak nuevo (Esmeralda 2026-08-06):** esta vez los scripts
del paso .bak→JSON quedaron guardados (`MAcro Productos SQL/restore.sh` +
`extract-staging.py` + venv pymssql; SQL Server 2022 en Docker, tabla
`dbo.articulos`, categoría viene en `idcatalogo`). Mejoras al comando:
`--ref` dinámico por corrida (era constante), `--pisar-ceros` (existencia 0
del origen pisa el warehouse destino — decisión Joel: "las ventas no son
reales, el .bak es lo actualizado"), `--force`, y updates/precios
**diff-aware** — el primer intento con 13,949 UPDATEs fila-por-fila murió a
media transacción en el pooler WAN (rollback limpio); con diff solo escribe
lo que cambió (23 products, 17 precios) y pasó en minutos. `verify()` ahora
compara staging vs inventario FINAL (por ref moría en re-imports).
**Resultado verificado:** 14,139 SKUs ✓, stock 6,744 pzs exacto ✓, 190
nuevos, 285 puestos en 0. Backup pre-import:
`~/Documents/JOEL/supabase-catalogo-pre-import-2026-08-06.dump` (pg_dump 17).

**3. Purga sin-stock (`tadaima:purge-no-stock`, comando nuevo):** borró
10,186 productos sin stock. Protegidos SIEMPRE: `product_type='manga'` +
categorías cuyo nombre contenga manga/comic/libro/libret/librer/shonen/
kamite (decisión Joel: "todo lo que se considere libros") + todo lo con
stock. Con historial de ventas/preventas/apartados se DESACTIVA en vez de
borrar (products no tiene soft-delete; sale_items es SET NULL y el histórico
perdería el nombre; layaways es RESTRICT) — en esta corrida fueron 0. Antes
del DELETE: `product_promotions.product_id = NULL` (su FK CASCADE mataría
promos multi-producto). **Resultado verificado:** 14,155 → **3,969**
productos (3,099 mangas + 22 Comics + 51 Libretas + lo con stock), 9 promos
vivas, muestra de borrados presente: 0 ✓.

**4. Caja solo-con-stock:** `GET /products?in_stock=1` (filtro opt-in; con
`store_id` cuenta SOLO Exhibición `w.type='store'` — paridad con lo que la
Caja deja cobrar; sin store_id, global). El pool de Caja
(`useProductsLightQuery`) lo manda; búsqueda server-side, fallback del
escáner y policy query NO — un SKU agotado se sigue encontrando y recibe
"Stock insuficiente"/"Agregar stock" en vez de "Sin coincidencias".
**Medido en prod (tienda Macro):** pool 1,424 productos / 536KB / 2.6s
(sin filtro post-purga: 3,969 / 1.5MB / 3.5s; el punto de partida del
problema era ~14k / ~5MB / 7.5s). Pendiente estructural que sigue vivo:
el override `per_page: 0` de `packages/api/src/products.ts`.

**QA:** 430 PHPUnit (17 nuevos: import --ref/pisar-ceros, purga, in_stock)
+ 188 vitest + tsc 465 baseline + build limpio. Contenedor SQL Server
eliminado al terminar.

---

### Sesión 2026-08-05 (4) — Pago mixto Efectivo + Transferencia en Caja — DEPLOYADO rev `tadaima-00166-8jl`

Petición de cliente vía Joel: cobrar UNA venta con parte en efectivo y parte
en transferencia. Modelo "split por monto" (patrón Square/Clover): se captura
lo transferido y el efectivo es el resto. Commit `d1466cb`.

**Hallazgo clave:** el backend YA soportaba N pagos por venta (tabla
`payments` 1:N, `CheckoutService` valida `Σ == total`, y el corte suma POR
RENGLÓN con `cashLikeSqlCondition` → solo la porción efectivo entra al
"Debe haber"). El trabajo real fue la UI de Caja + un bug de cancelación.

**Fix de backend (primero):** `SaleCancellationService` sacaba del cajón el
100% de `amount_refunded` sin importar el método — cancelar una mixta $300
efectivo + $200 transferencia habría sacado $500 (corte corto $200), y una
venta 100% transferencia cancelada por API generaba salida indebida. Ahora
la salida se prorratea a la porción cash-like (ventas Y preventas), con nota
"(efectivo $X de $Y)" en el movimiento. 6 tests en
`MixedPaymentCancellationTest` (prorrateo total/parcial, transferencia pura
sin salida, corte con mixto, preventa con anticipo por transferencia).

**Frontend (`SellPage.tsx` + lib nueva `mixedPayment.ts`):**
- Método "Mixto" en el dropdown (icono Split). Solo ventas regulares:
  deshabilitado con preventas/folios (los anticipos viajan con UN método).
- Input TRANSFERENCIA arriba del bloque de pesos (que se reutiliza tal
  cual); "Efectivo: $X" en vivo; Cambio/Falta contra la porción efectivo.
- Sin dólares en Mixto (el esperado USD del corte no distingue porciones).
- Gate de Cobrar: "Captura transferencia" si falta/inválido; `Faltan $X`
  contra la porción efectivo. Validación 0 < transfer < total
  (`computeMixedSplit`, 10 tests vitest — la suma SIEMPRE cuadra exacta
  con el total del payload).
- Ticket imprime desglose Efectivo/Transferencia (paymentBreakdown ya
  existía para >1 pago); el Historial de Caja ahora usa
  `buildPaymentSummary` (mixtas dicen "Mixto", antes leía `payments[0]`).

**QA:** 419 PHPUnit + 188 vitest en verde; tsc 465 (bajó 1 del baseline
466); E2E navegador vs SQLite local: venta $200 con transfer $50 → 2 pagos
exactos en BD, corte esperó $150 y reportó $50 en transfer, cancelación
sacó $150 (movimiento con nota). Cosmético conocido: en `by_payment_method`
una venta mixta cuenta 1 vez por método (montos correctos).

---

### Sesión 2026-08-05 (3) — Borrador en localStorage para altas (Productos, Tomos, Preventas) — DEPLOYADO rev `tadaima-00165-zqh`

Feedback de cliente vía Joel: al fallar el guardado de un alta se perdía lo
capturado y había que rellenar todo. Joel pidió explícitamente resolverlo con
**localStorage** (no una tabla) y extenderlo a Preventas y Tomos. Commit
`9864be5`.

**Qué se hizo:**
- Hook genérico nuevo `landing/src/hooks/useFormDraft.ts`: lee el borrador
  UNA vez al montar, escribe con debounce 400ms, envelope
  `{version, savedAt, data}` con invalidación por versión y maxAge 24h;
  try/catch silencioso (cuota llena / modo privado). 9 tests vitest
  (`useFormDraft.test.ts`) con localStorage mockeado en Map.
- Cableado en los 3 formularios de ALTA (solo creación, nunca edición):
  `ProductModal` (`tadaima-product-draft`), `MangaBatchModal`
  (`tadaima-manga-batch-draft`, filas `loading` → `idle` al restaurar) y
  `NewPreSaleCatalogModal` (`tadaima-presale-catalog-draft`).
- Regla de limpieza: se borra al GUARDAR con éxito o al CANCELAR/X/backdrop
  (abandono deliberado); NUNCA en unmount ni en error de guardado — recarga,
  crash o tab cerrada restauran todo con toast "Se restauró un borrador…".
- Nunca se persisten `File`/blob/`data:` URLs (imágenes quedan fuera a
  propósito — un base64 de 5MB reventaría la cuota del origen).
- Hueco real cerrado de paso: `NewPreSaleCatalogModal` no gateaba
  backdrop/X/Cancelar con `saving` — se podía cerrar a media petición y
  perder los datos; ahora los 3 controles se bloquean mientras guarda.

**QA:** 178 vitest en verde, tsc baseline 466 sin nuevos, build limpio, QA
navegador de los 3 flujos contra backend SQLite local (persistir → recargar
→ restaurar con toast → cancelar limpia).

---

### Sesión 2026-08-05 (2) — Perf: GET /products de ~3.7s a ~2.1s — DEPLOYADO rev `tadaima-00164-7ql`

Joel pidió investigar el hallazgo incidental de la sesión anterior (latencia
~3.5-3.8s en `GET /products`). Instrumentación temporal (`?debug_timing=1`,
opt-in, ya removida) reveló la causa real: la llamada ejecutaba **28
queries**, de las cuales **20 eran IDÉNTICAS** — la misma consulta de roles
del usuario autenticado, repetida una vez POR CADA producto de la página.
Commit `71093d2`.

**Causa raíz** (`app/Models/User.php`): `getRolesAttribute()` es un
accessor plano (`$this->roles`), NO una relación Eloquent — a diferencia de
las relaciones, Eloquent no cachea accessors automáticamente. Cada
`hasRole()`/`isAdminRole()`/`canViewCost()` volvía a pegarle a la BD.
`ProductResource::toArray()` llama `$user->hasRole([...])` una vez POR FILA
al serializar la colección → 20 filas = 20 queries idénticas, ~90ms cada una
(el "impuesto" fijo de round-trip al pooler de Supabase en
`aws-0-us-east-1.pooler.supabase.com` desde Cloud Run `us-central1`) — casi
la mitad del tiempo total de la respuesta.

**Fix:** `getRolesAttribute()` memoiza en `$rolesCache`, una propiedad de
instancia (dura solo mientras vive el objeto `User` de esa request, no un
caché externo/compartido). Verificado que no introduce datos stale:
`assignRole()`/`removeRole()` (los únicos dos endpoints que mutan
`model_has_roles`) ya devuelven/ahora devuelven `$user->fresh()` — una
instancia NUEVA sin caché — así que nunca sirven el estado de antes del
cambio.

**Resultado medido en prod:** `GET /products?per_page=20&with_meta=1` bajó
de ~3.7-3.9s (revisión anterior) a ~2.0-2.2s consistente — ~45% menos.
Total sigue en 13,965, orden por stock (sesión anterior) intacto. El
tiempo restante es esperable: ~9 queries × ~90-95ms de round-trip fijo al
pooler (categoría, proveedor, precios, imágenes, método de pago, promos,
roles, conteo y query principal) — mismo piso que ya mostraba
`/products/stats` (~1.6-2.3s). Reducir ESE piso (menos round-trips o
acercar la latencia de red al pooler) queda para otra sesión si se prioriza.

QA: 3 tests nuevos en `UserRoleAssignmentTest.php` (memoización dentro de
la misma instancia, `->fresh()` evita servir caché stale, `removeRole` HTTP
devuelve roles actualizados) — suite completa 413 PHPUnit en verde.

### Sesión 2026-08-05 — Productos: sin stock siempre al final del listado — DEPLOYADO rev `tadaima-00161-m6k`

Joel: tras el import Macro, de los ~13,965 productos solo ~1,541 llegaron
con stock real. La página Productos no tenía **ningún** `ORDER BY` por
default, así que Postgres devolvía las filas en el orden físico que le
convenía, mezclando productos sin stock al inicio. Pidió: no borrar los
productos sin stock, que salgan al final en cualquier vista (confirmado
explícitamente que aplica también a `?sort=top`/Más Vendidos — un producto
agotado por vender mucho igual se va al final), y que la carga siga rápida.
Commit `b1a9a9f`.

**`ProductController::index`** (`backend/app/Http/Controllers/Api/ProductController.php`):
- El SQL de stock que ya existía para el filtro `out_of_stock`/`low_stock`
  se hoisteó (se calcula una sola vez, antes de los filtros) para
  reutilizarlo también como criterio de orden — sin duplicar el SQL.
- Nuevo `orderByRaw` de stock=0 al final, aplicado ANTES que cualquier otro
  criterio (incluido el branch de `?sort=top`) — un producto agotado no se
  antepone a uno con stock aunque venda más.
- Tiebreak `id asc` nuevo en el listado default: antes no había ningún
  orden secundario, lo que hacía la paginación server-side no
  determinística con 10k+ filas (una fila podía repetirse o saltarse entre
  páginas).
- Se descartaron otras pantallas candidatas: el catálogo público (Tienda
  Online) ya excluye productos sin stock globalmente
  (`sellableStockExists()`), y el modal de Caja (`ProductCatalogModal.tsx`)
  ya resuelve esto client-side desde 2026-05-30 sobre su pool acotado.

QA: 3 tests nuevos en `ProductIndexFiltersTest.php` (orden mixto stock
primero, total sin cambio, `sort=top` respeta stock-primero incluso con
más ventas) — suite completa 410 PHPUnit en verde, sin regresiones.
`EXPLAIN ANALYZE` directo contra la Supabase de prod: el nuevo subquery de
orden usa el índice `inventory_product_id_warehouse_id_unique` y agrega
~30ms sobre las 13,965 filas — no es el cuello de botella. Smoke en prod:
`GET /products?per_page=20&with_meta=1` — primera página 100% con stock,
página 699 (última) 100% sin stock, total sigue en 13,965.

**Hallazgo incidental (no corregido, fuera de alcance de este fix):** el
mismo smoke reveló que `GET /products` con relaciones (categoría, proveedor,
precio, imágenes, promos) tarda ~3.5-3.8s consistentemente — confirmado
que YA existía en la revisión anterior (`tadaima-00160-jhm`, antes de este
cambio) vía logs de Cloud Run, así que no es una regresión de este fix.
Sospecha: múltiples round-trips secuenciales al pooler de Supabase por los
varios `with()`/`withSum()`/`withExists()` de la query (cada uno una
consulta aparte). Posible tarea futura si Joel la prioriza.

### Sesión 2026-08-04 (2) — Alta de producto sin SKU: ya no bloquea ni pierde datos — DEPLOYADO rev `tadaima-00160-jhm`

Reporte de cliente vía Joel: al dar de alta un producto sin llenar el SKU, el
sistema marcaba error y el modal se cerraba sin dejar corregir ni reintentar
— se perdía todo lo capturado. Necesitan registrar productos de forma
remota, antes de que el producto llegue físicamente, cuando aún no conocen
el SKU real. Instrucción de Joel: no quitar el SKU, sigue siendo obligatorio
y único en la BD. Commit `72c9da0`.

**Causa raíz** (`landing/src/pages/ProductsPage.tsx`): `handleSaveProduct`
cerraba el modal de forma SÍNCRONA, antes de llamar al backend — para
create Y update. Si el backend rechazaba por cualquier motivo (SKU vacío,
duplicado, o cualquier otro 422), el modal ya no existía y se perdía el
formulario completo. Bug genérico, no exclusivo de SKU.

- **`generatePlaceholderSku()`** nueva en `landing/src/lib/barcode.ts`
  (prefijo `PEND-`, distinto del `generateBarcode()` existente para no
  confundirse con un código de barras real). Si el usuario deja el SKU
  vacío al guardar, se autogenera y avisa con un toast — el backend sigue
  exigiendo `required+unique` sin cambios, solo que ahora nunca se lo pide
  directamente al usuario.
- **`handleSaveProduct` reestructurado** a `try/await/catch`: el modal
  SOLO se cierra tras confirmar éxito con el backend; si falla, se queda
  abierto con los datos intactos para corregir y reintentar.
- **`ProductModal` gana estado `saving`**: botón Guardar con spinner
  ("Guardando…"), Cancelar/X deshabilitados mientras el POST/PUT está en
  vuelo (evita cerrar a medio guardar).
- **Badge ámbar `SkuLabel`** (⏳ + SKU) en tabla y tarjetas cuando el SKU
  empieza con `PEND-`, para que el equipo recuerde reemplazarlo cuando
  llega el producto físico.

QA: 3 tests nuevos (`barcode.test.ts`), suites completas en verde (407
PHPUnit + 169 vitest), type-check en baseline (466, sin regresiones).
Navegador contra backend real (SQLite local): alta sin SKU → placeholder +
badge, sin bloqueo; fallo forzado (SKU duplicado) → modal se queda abierto
con nombre/SKU/categoría intactos, toast de error, reintento con SKU
corregido cierra y actualiza normal; edición exitosa normal sigue cerrando
al instante (sin regresión de velocidad). Smoke en prod: `/products/stats`
sin cambios, `POST /products` sin sku sigue devolviendo 422 (el backend no
se tocó — el auto-relleno es responsabilidad exclusiva del frontend).

### Sesión 2026-08-04 — Productos: contadores REALES + filtros y paginación server-side — DEPLOYADO rev `tadaima-00159-pnw`

Joel reportó dos problemas de la página Productos tras el import Macro (~14k):
los chips de arriba se amontonaban (8 hijos en una fila sin wrap) y sus
contadores mentían — "Productos sin Costo 84" cuando en realidad son ~13.9k,
porque **todos** los contadores (por agotarse/agotados/promos/sin costo/valor
invertido/más vendidos) se calculaban client-side sobre la única página
cargada (backend default 100 de 13,950). Pidió una "consulta inteligente"
que cubriera el catálogo completo sin repetir el problema de memoria de Caja
(rev 00157). Commit `f966420`.

**Backend** (`ProductController.php`, `routes/api.php`):
- Filtros server-side nuevos en `GET /products`: `no_cost`, `out_of_stock`,
  `low_stock` (+`threshold`, default 10), `has_promo`, `category_id` —
  COMBINAN por AND con `search`/`store_id` (antes los chips ignoraban la
  búsqueda por completo con un early-return).
- `?with_meta=1` (opt-in estricto): responde `{items, pagination:{total,
  per_page, current_page, last_page}}` con el TOTAL real. Sin el flag el
  shape histórico (array plano) queda intacto byte a byte — 7 consumidores
  existentes (Caja, Layout, StoreContext, TabPermisos, AdminPage×2,
  Layaways, Transfers) no se tocan.
- Nuevo `GET /products/stats` (ruta ANTES del apiResource, si no
  `products/{product}` capturaba "stats" como id): una pasada SQL
  (`SUM(CASE WHEN…)`, portable pgsql/mysql/sqlite — nada de `FILTER(WHERE)`)
  sobre `products LEFT JOIN` derivada agrupada de `inventory`. Scope de
  tienda fail-closed igual que Reportes (gerente/cajero anclados a la suya).
  `sin_costo`/`valor_invertido` solo viajan con `can_view_cost` (el resto
  sirve a cualquiera).
- Migración: índice en `inventory.warehouse_id` (Postgres no indexa FKs) +
  compuesto `warehouses(store_id, type)` — el JOIN por tienda de stats/filtros
  hacía scan completo sin esto.
- 19 tests PHPUnit nuevos (`ProductStatsTest`, `ProductIndexFiltersTest`),
  incluida regresión explícita del array plano sin `with_meta`.

**Frontend** (`ProductsPage.tsx`, `useProducts.ts`, `MissingCostModal.tsx`):
- Header de 8 elementos → 4: **"Productos sin Costo"** con contador REAL,
  SIEMPRE visible fuera del dropdown (pedido explícito de Joel — es la
  métrica que el equipo persigue mientras captura costos) · dropdown
  **"Filtros"** (Por agotarse/Agotados/Promos/Más vendidos, contadores
  reales de `/products/stats`) · Valor invertido · Alta de Producto.
- `activeFilter` único reemplaza 4 booleanos sueltos — de paso corrige que
  "Quitar Filtro" olvidaba apagar Promos.
- Tabla y Cuadrícula pasan a paginación server real: "Mostrando 1–20 de
  13,950" con página/tamaño reales (antes nunca pedía page=2, la Cuadrícula
  no paginaba). "Más vendidos" ahora ordena de verdad (`sort=top`,
  `recent_sales_count` 30 días) — antes `ventasTotales` estaba hardcodeado a
  0 y el filtro era un placebo (primeros 50 por id).
- `MissingCostModal` reescrito server-fed (`useInfiniteQuery`, lotes de 50 +
  búsqueda server-side) para alcanzar los ~13.9k sin costo reales, no solo
  los ~100 cargados en la tabla de afuera. Guardar un costo refresca en vivo
  el chip/stats de la página (queryKey del modal vive fuera de
  `['products']` + `staleTime: Infinity` para que la fila no se reordene
  bajo el capturista mientras trabaja).
- Tab Tomos: el bloque de chips de costo (Sin Costo/Más vendidos/Valor
  invertido) ya no se filtra ahí (bug: mostraba números de Productos);
  Por Agotarse/Agotados en Tomos leen stats con `type=manga`.

**QA:** 407 PHPUnit (388 baseline + 19 nuevos), 166 vitest (155 + 11 nuevos),
type-check en baseline exacto (466, sin regresiones), `npx vite build` limpio.
Navegador contra backend real (SQLite local con 122 productos sembrados):
dropdown, filtro+búsqueda combinados (AND confirmado), página 2, guardado de
costo con reflejo en vivo del contador externo, Cuadrícula paginada, tab
Tomos sin los chips de costo. Smoke en prod: `/products/stats` real (13,964
total, 13,932 sin costo, 12,402 agotados, 1,453 por agotarse, 6 con promo,
$167,207.80 invertido), filtro `no_cost` coincide exacto con stats, array
plano sin `with_meta` intacto, Caja (`light=1`) sin regresión.

### Sesión 2026-08-03 (7) — RESET de operaciones (arranque post-producción) + chips de categoría con nombre en Caja

**RESET a pedido de Joel** ("limpia todas las ventas históricas como si fuera
nuevo… saca cajas abiertas e históricos de sesiones"): backup previo en
`~/Documents/JOEL/supabase-operaciones-pre-reset-2026-08-03.dump` (pg_dump de
las 9 tablas) → en UNA transacción se vaciaron: sales (72), sale_items (112),
payments (72), sale_cancellations, cash_movements (8), cash_register_sessions
(46, incluidas 2 abiertas), sales_drafts(+items), supply_movements (9) — y
**secuencias reiniciadas** (la próxima venta/corte arranca en #1). SE CONSERVÓ:
preventas (6 folios + 7 anticipos; su linked_sale_id quedó NULL por FK SET
NULL), productos (13,963), inventario, tiendas, cajeros/usuarios,
cash_registers, supplies (catálogo), clientes, promos y tokens de sesión (nadie
se deslogueó). Smoke: sales vacío, session null, preventas intactas, todo 200.

**Preventa "que no sale" (hermano de Joel):** verificado en DB — la preventa de
hoy NUNCA llegó al servidor (último folio: #6 del 30-jul); coincide con la
ventana del 500 de Caja (hotfix rev 00157). Aclaración de producto: las
preventas NO aparecen en "Ventas" (módulo aparte); sus anticipos/liquidaciones
sí cuentan en el corte y el Reporte del Día (`ReportsController::cash` suma
`pre_sale_order_payments` por fecha+tienda). Con el reset, que la re-capture.

**Chips numéricos en el catálogo de Caja** (pregunta de Joel): el payload light
solo trae `category_id` y `productAdapter.toCartProduct` lo string-ificaba →
los chips del `ProductCatalogModal` salían "1, 10, 11…". Fix: `toCartProduct(p,
categoryNames?)` con mapa id→nombre (GET /categories, cache 24h) cableado en
los 3 call sites de SellPage. Suites: 466 baseline, vitest 155/155.

### Sesión 2026-08-03 (6) — HOTFIX: Caja en 500 por memoria (catálogo 14k) — rev `tadaima-00157-l86`

El equipo reportó "server error, no carga productos en Caja". Causa: la carga
completa de Caja (`/products?light=1&per_page=0&sort=top…`) serializa TODO el
catálogo — con los ~14k del import Macro, PHP reventó su `memory_limit` default
de 128M en `JsonResponse` ("Allowed memory size exhausted"). Primera Caja
fresca post-import; no lo causó el deploy de búsqueda.
- Fix: `memory_limit=512M` (`/usr/local/etc/php/conf.d/memory.ini` en el
  Dockerfile; el contenedor tiene 1Gi). Commit `208375f`.
- Verificado con el request exacto que fallaba: 200, ~439KB gzip, ~7.5s; los
  cajeros reales ya cargan en 200.
- **PENDIENTE estructural**: la carga de Caja es O(catálogo) — ~5MB raw y 7s
  por sesión fresca. Hay que pasarla a chunks (top primero + resto en
  background, la maquinaria de páginas ya existe en useProducts.ts) antes de
  que el catálogo crezca más.

### Sesión 2026-08-03 (5) — Búsqueda SERVER-SIDE en la tabla de Productos/Tomos — DEPLOYADO rev `tadaima-00156-dhg`

Duda de Joel destapó el gap: con el catálogo Macro (~14k), la página de Productos
solo cargaba/buscaba **los primeros 100** (default del backend + filtro
client-side). Commit `3577daf`:
- El término de búsqueda (2+ chars, debounce 300ms) viaja al backend
  (`scopeSearch` trigram sobre nombre/sku/barcode del catálogo COMPLETO,
  per_page 200) — `useProductsQuery`/`useMangasQuery` ganan opción `search`.
- Enter del scanner hace flush del debounce; el toast "no se encontró" solo
  dispara cuando el server ya respondió (antes daría falso negativo).
- Contexto: **Caja NO tenía este problema** (carga todo en modo light,
  per_page=0); la tienda online busca sobre páginas cargadas (por diseño).
- QA con sesión real vía token temporal + localStorage `tadaima_token`:
  producto Macro fuera de los 100 base aparece por nombre y por SKU exacto.
- CAVEAT conocido: los contadores Agotados/Sin Costo/badges de la página siguen
  calculando sobre lo cargado (~100) — mostrar totales reales requiere counts
  del server (pendiente si el equipo lo pide).

### Sesión 2026-08-03 (4) — TIENDA ONLINE v5: tema Corporativo claro (DEFAULT) + full pantalla + cards compactas + carrito por tienda — DEPLOYADO rev `tadaima-00155-2nb`

Rediseño de la tienda pública tras el import Macro (~13.9k productos sin foto).
Commit `3847355`. Decisiones de Joel: tema serio CLARO estilo GameStop/Best Buy ·
paquete completo en un click · popup de tienda al agregar. Tras el deploy se
activó el paquete en prod (`system_settings`: corporativo/solid/full) — la tienda
real abre en claro full pantalla (verificado en vivo; appearance del API ✓).

- **Tema `corporativo` (mode light) + fondo `solid` + layout `full`** — nuevos en
  las whitelists de los 5 sitios (CatalogConfigService, catalogThemes.ts, tipos
  packages/api, MCP themes+index+build). El modo claro sale de `data-theme` por
  tema (los tokens `--td-*` light de glass.css ya existían); los hardcodes oscuros
  de ProductCard/CartDrawer/pills/footer se movieron a vars nuevas del contrato
  `--cat-*` (card-bg/card-shadow/badge-bg/hover/good-dim/good-brd) con defaults =
  los valores viejos → los 6 temas oscuros pixel-perfect iguales (regresión
  verificada en navegador).
- **DEFAULTS de cadena → corporativo/full** (código + settings de prod). En admin
  y MCP `set_theme` es PAQUETE: corporativo ⇒ solid+full; tema dinámico ⇒
  background heredado + classic.
- **Cards sin foto = COMPACTAS**: sin cuadro de imagen (chips + nombre + precio +
  CTA, ~mitad de alto, `self-start` en el grid). Con foto → card clásica. Clave
  con el catálogo Macro que vino sin imágenes.
- **Layout `full`**: sin max-width, 2→8 columnas según monitor, header sticky con
  todos los filtros arriba (ya existía), FAB del carrito donde mismo.
- **Carrito por tienda (2 pedidos, 2 tiendas)**: popup "¿Dónde lo recoges?" al
  agregar productos multi-sucursal (`StorePickPopover`, pref recordada en
  localStorage `tadaima_store_pref` con chip "La usual"), `useCart.add(line, qty,
  storeId)`, drawer numera "Pedido N · Recoger en X" con un botón de WhatsApp por
  sucursal (el agrupado ya existía de v2). QA en navegador con mock multi-tienda:
  popup → pref → 2 pedidos → móvil 375 ✓.
- **QA:** vitest 155/155 (+7 de StorePickPopover), PHPUnit 388/388
  (CatalogConfigTest con slugs/defaults nuevos), type-check = baseline 466 (cero
  nuevos), vite build 1.28s con GalaxyBackground aún en chunk aparte.
- OJO PWA: los QA deben ver la tienda en incógnito/hard refresh tras el deploy.

### Sesión 2026-08-03 (3) — ADIÓS MySQL: base `tadaimaposlite` BORRADA de Cloud SQL — rev `tadaima-00154-7dc`

Joel pidió retirar la base vieja (la instancia `pos-lite-db` NO se borra: aloja
`punto_de_venta` de su otro proyecto — por eso su proxy vive en 3306 y el de
Tadaima usaba 3307):

- **Backup final** verificado (65 tablas, gzip OK) en
  `docs/output/tadaimaposlite-final-backup-2026-08-03.sql.gz` — protegido con
  `*.sql.gz` en `.gitignore` (data de prod NUNCA al repo). Copias adicionales del
  pre-cutover: `~/Documents/JOEL/tadaima-backup-pre-supabase-2026-08-03.sql.gz` y
  `gs://tadaima-media/backups/`.
- **`gcloud sql databases delete tadaimaposlite`** ejecutado; `punto_de_venta`
  intacta. OJO: esto NO baja el cobro de Google — la instancia sigue RUNNABLE por
  la otra base; solo libera su storage. El rollback a MySQL ya solo existe vía
  dumps (F6 burn-in quedó irrelevante: Supabase llevaba el día operando limpio).
- **Cloud Run sin amarre a Cloud SQL**: `--clear-cloudsql-instances` → rev
  `00154-7dc`, smoke 200, tráfico limpio.
- **Queda (F7 código):** borrar `CopyToPgsqlCommand` + conexión `pgsql_target` +
  bloque mysql del `.env` local (apuntar dev a Supabase o SQLite), retirar secret
  `tadaima-db-password`, borrar el usuario MySQL `tadaima_app` de la instancia
  (opcional, lo decide Joel), actualizar `backend/AGENTS.md`/docs.

### Sesión 2026-08-03 (2) — IMPORTACIÓN DEL CATÁLOGO MACRO (13,949 artículos del POS viejo) — EJECUTADA en Supabase

`MAcro Productos SQL/TADAIMA-20260717.bak` (164 MB) resultó ser el backup SQL Server
del POS viejo de la sucursal Macro (**"Esmeralda S.I"**, DB `MiBD`, SQL 2008 R2 —
tabla `dbo.articulos`). Pipeline completo el mismo día:

- **Extracción:** SQL Server 2022 en Docker (`--platform linux/amd64`, Rosetta),
  RESTORE + export por pymssql a staging JSON (13,950 filas → 13,949 válidas, 1 dup
  interno). El contenedor/imagen se borraron al terminar; el staging quedó junto al
  .bak (carpeta de Joel, untracked — NUNCA commitearla).
- **Mapeo validado contra ventas reales del origen (DetalleVtas):** lo cobrado
  SIEMPRE fue `Preciovta4` → `price_1` Normal; `Preciovta3` (~10% abajo) → `price_2`
  Socio; pv1/pv2 = niveles legacy 2022-2024, ignorados. `codigo` → sku Y barcode.
  `Precio` (costo) venía en 0 en el 99.9% → `cost = NULL` (los cura el modal
  "Productos sin Costo"). Categorías por nombre (73 nuevas); Manga/Manga
  extranjero/kamite/SHONEN JUMP → `product_type='manga'` + details.
- **Comando nuevo `tadaima:import-macro`** (`ImportMacroProductsCommand.php`):
  upsert por sku idempotente, lotes por el pooler (fila-por-fila = 25 min; en lotes
  = 80 s), guards estilo copy-to-pgsql, --dry-run, verificación integrada. En
  UPDATE el costo capturado en Tadaima NO se pisa si el origen trae 0. Stock solo
  con existencia>0 (absoluto + movimiento `entrada`/`ajuste`,
  ref `import-macro-20260717`). Test: `ImportMacroProductsTest` (8 tests, fixture
  de 8 filas) — suites **388/388** en SQLite Y en Postgres 17 local.
- **Decisiones de Joel:** stock del .bak → Exhibición de Tadaima MACRO (7,657
  piezas en 1,541 productos); SKUs existentes (16) se ACTUALIZAN; productos
  VISIBLES en tienda online (default).
- **Resultado en prod:** products 32 → **13,965** (3,028 mangas), 80 categorías,
  stock cuadrado 7,657/7,657 ✓, búsqueda trigram "goku" instantánea, tienda online
  200. Backup pre-import: `~/Documents/JOEL/supabase-catalogo-pre-import-2026-08-03.dump`
  (pg_dump custom de las 8 tablas de catálogo/inventario).
- **Pendiente operativo (Joel/equipo):** capturar costos reales (contador rojo
  ~13.9k), fotos para la tienda online, y limpiar códigos basura del POS viejo
  (skus `"."`, `"0"`, `@1582158@`).

### Sesión 2026-08-03 — CUTOVER A SUPABASE EJECUTADO (F5) — rev `tadaima-00153-lkf` — **PROD YA CORRE EN POSTGRES**

Joel dio luz verde ("dale has el switch ya") y se ejecutó el runbook completo de día,
con la tienda operando (ventana de copia ≈ 5 min; ninguna venta se registró en medio):

- **Backup doble pre-corte:** `mysqldump --single-transaction --set-gtid-purged=OFF`
  → `~/Documents/JOEL/tadaima-backup-pre-supabase-2026-08-03.sql.gz` (65 tablas,
  verificado con gzip -t + tail del dump) **y** `gcloud sql export sql` →
  `gs://tadaima-media/backups/pre-supabase-cutover-2026-08-03.sql.gz` (hubo que dar
  `roles/storage.objectAdmin` al SA de Cloud SQL sobre el bucket). OJO: el mysqldump
  moderno truena con "Access denied FLUSH_TABLES" por GTID → `--set-gtid-purged=OFF`.
- **Copia final:** `tadaima:copy-to-pgsql --fresh` — verificación FIEL: conteos
  idénticos en 57 tablas, $98,830.00 de ventas cuadrados, $98,830.00 de pagos,
  33 tokens Sanctum, 56 secuencias ajustadas.
- **Flip de env** (una sola revisión, sin rebuild): `gcloud run services update tadaima
  --update-env-vars DB_CONNECTION=pgsql,DB_HOST=aws-0-us-east-1.pooler.supabase.com,
  DB_PORT=5432,DB_DATABASE=postgres,DB_USERNAME=postgres.<ref>,DB_SSLMODE=require
  --remove-env-vars DB_SOCKET --update-secrets DB_PASSWORD=supabase-db-password:latest`.
  Boot limpio: "[entrypoint] DB conectada … Nothing to migrate … Seed omitido (COUNT:13)".
- **Smoke en prod (Supabase):** tráfico REAL en 200 al minuto del flip (`/auth/me` de
  un cajero logueado — los tokens sobrevivieron, nadie tuvo que re-loguearse). Smoke
  propio con token temporal (creado y borrado en DB): 13 endpoints en 200 — auth/me,
  products search (man=MAN=3, ILIKE ✓), reports/sales, **top-products** (selectRaw
  fix ✓), reports/cash, cash/session, pre-sale-catalogs, supplies, customers,
  notifications, stores, public/catalog (tienda online sin auth). Log sweep de la
  revisión: cero errores salvo el 502 transitorio del primer segundo de boot
  (race php-fpm/nginx, conocido).
- **Rollback disponible:** Cloud SQL `pos-lite-db` sigue RUNNABLE e intacta —
  regresar = flip de env inverso (mysql + DB_SOCKET + tadaima-db-password).
  `--clear-cloudsql-instances` NO se tocó a propósito.
- **Queda:** F6 burn-in (24-48h vigiladas → `gcloud sql instances patch pos-lite-db
  --activation-policy NEVER` → ~1 semana de gracia) y F7 limpieza (Joel borra la
  instancia manualmente; retirar `CopyToPgsqlCommand`/`pgsql_target`/secret viejo,
  rotar password MySQL, actualizar AGENTS.md/CLAUDE.md/docs).

### Sesión 2026-07-30/31 — MIGRACIÓN A SUPABASE Fases 0-2 — DEPLOYADO rev `tadaima-00152-7s6` (neutro, aún MySQL)

Arrancó la migración Cloud SQL MySQL → **Supabase Postgres** (proyecto `punto_de_venta`
ref `yndrdteeuljxsovvgyue`, plan Pro). Plan completo de 8 fases en el plan file; commit
`824b470`. Hecho hoy:

- **F0:** MCP de Supabase agregado a `.mcp.json` (junto a tadaima-catalog). PENDIENTE
  Joel: autenticar (`claude /mcp` en terminal), DB password → secret
  `supabase-db-password`, y host exacto del **Session pooler** (Dashboard → Connect).
- **F1 (bi-driver):** Dockerfile con `pdo_pgsql` (conserva pdo_mysql → rollback = flip
  de env); `docker/entrypoint.sh` reescrito con sonda agnóstica al driver y **seed
  fail-closed** (`ALLOW_DB_SEED` — el viejo `catch → '0'` podía seedear sobre datos
  reales); 4 migraciones enum con rama pgsql DROP/ADD CHECK (antes tronaban con
  `MODIFY...ENUM` o dejaban `pre_sale_catalogs_status_check` sin
  'arrived'/'completed'); migración `2026_07_31_000001` pgsql-only (índices pg_trgm en
  products + UNIQUE parcial "una caja abierta por usuario" — repone los gap locks de
  MySQL que Postgres no tiene, ADR-017); `whereLike(caseSensitive:false)` en TODAS las
  búsquedas (en Postgres LIKE es case-sensitive; en MySQL no cambia nada);
  `ReportsController` :623/:644 literales con comillas dobles → simples (escapadas
  `\'product\'` dentro del selectRaw single-quoted); `SuppliesController` groupByRaw del
  COALESCE; conexión `pgsql_target` (env `POS_PG_*`, solo local) + comando
  **`tadaima:copy-to-pgsql`** (orden FK-safe 57 tablas, ciclo users↔companies↔stores
  vía DEFERRABLE, cast de 31 booleans, TRUNCATE --fresh, setval de secuencias,
  verificación counts+sumas de dinero; los tokens Sanctum se copian → sobreviven el
  cutover). Tablas sessions/cache/jobs NO se copian (efímeras).
- **F2 (deploy neutro):** rev `00152-7s6` — imagen bi-driver corriendo sobre MySQL.
  Boot verificado en logs: "Esperando conexión (mysql)… DB conectada … Seed omitido
  (COUNT:13)". Smoke prod: login, products, search (whereLike), top-products (selectRaw
  fix), logout — todo 200. Suite backend **380/380**.
- **F3 HECHA (2026-08-03):** 122 migraciones aplicadas a Supabase (65 tablas, Postgres
  17.6 vía Session pooler `aws-0-us-east-1.pooler.supabase.com:5432`, user
  `postgres.<ref>`); auditoría de los 19 CHECKs ✓ (pre_sale_catalogs CON
  arrived/completed); hardening: REVOKE total a anon/authenticated + ALTER DEFAULT
  PRIVILEGES (0 grants — verificado). Secret `supabase-db-password` creado con binding.
- **F4 HECHA (2026-08-03):** (a) **Ensayo de copia REAL** `tadaima:copy-to-pgsql
  --fresh` — 57 tablas, verificación fiel: $98,830.00 de ventas cuadrados, 31 tokens
  Sanctum vivos, 56 secuencias ajustadas. OJO operativo: el cloud-sql-proxy de Tadaima
  va en puerto **3307** (el 3306 lo ocupa otro proxy de Joel) y con `--token
  "$(gcloud auth print-access-token)"` (las ADC están vencidas / invalid_rapt).
  (b) **E2E contra Supabase**: artisan serve local apuntando al pooler — login con hash
  copiado + 13 endpoints críticos en 200 (top-products incluido) + ILIKE verificado
  (%man% = %MAN% = 3). (c) **Suite completa en Postgres 17 local (brew): 380/380** —
  primera corrida de la historia sobre el motor destino; único hallazgo: el Postgres
  local corre en TZ Tijuana y desfasa CURRENT_TIMESTAMP (falso rojo en 2 tests de
  corte) → `ALTER DATABASE tadaima_test SET timezone 'UTC'` (Supabase ya es UTC — en
  prod no aplica). `phpunit.pgsql.xml` commiteado (088cc7c).
- **Queda F5-F7:** cutover (~15-20 min nocturno, Joel agenda la ventana; runbook en el
  plan: aviso → mysqldump doble → copy --fresh → flip env → smoke → monitoreo; rollback
  por env en minutos), burn-in (STOP de pos-lite-db ~1 semana), limpieza final (Joel
  borra la instancia; retirar comando/conexión/secret viejo; docs). Cloud SQL intacta
  hasta el final; el Supabase de loyalty (`tfbhysypjuoadgnwjaba`) NO se toca.

### Sesión 2026-07-30 — Corte en PESOS Y DÓLARES + Log de pagos por mesa + Reportes de Ruben — DEPLOYADO rev `tadaima-00146-4st`

+ rev `tadaima-00151-zpk` (mismo día, commit `37eb5bd`): **IMPRESIÓN SILENCIOSA (QZ Tray)
+ borrar entradas del log de pagos.** (a) Decisor único
`landing/src/lib/ticketPrint.ts::dispatchTicket` en los 3 sitios de impresión (venta
`doPrintTicket`, reimpresión SalesPage, corte `printCashCut`): con QZ configurado imprime
directo a la térmica SIN diálogo; si no/falla, cae al flujo clásico de ventana (extraído
VERBATIM a `lib/ticketWindow.ts` — logo, botones, iframe fallback). `print-timeout` NO
hace fallback (el job pudo encolar → evita ticket doble). (b) Firma backend:
`QzSigningController` (`GET /qz/cert` + `POST /qz/sign`, SHA512withRSA, 7 tests) bajo
auth:sanctum; llaves en env `QZ_CERTIFICATE_B64` + secret `qz-private-key` (agregadas con
`services update` merge — 22→24 env; .pem/.crt FUERA del repo en
`~/Documents/JOEL/tadaima-qz-keys/`, cert válido a 2036, se instala como `override.crt`
en cada caja Windows). (c) `PrinterConfigModal` (botón 🖨 en header de Caja): estado de
conexión, lista de impresoras, ancho 58/48mm, switch, imprimir prueba — config POR
MÁQUINA (`tadaima_qz_printer`). (d) Guía Windows en Documentación → "Impresión
automática". (e) **payLog:** botón ✕ por entrada — borrar un billete RESTA su monto del
recibido (QA: $400→$300), borrar los dólares los quita (RECIBIDO $455→$300); capturas e
informativas solo borran el renglón (`removePayEntry` + `amount` en PayLogEntry).
`qz-tray` 2.2.6 npm en chunk lazy (~9kB gzip). Tests: vitest **150/150** (+19), backend
**380/380** (+7), type-check baseline 466, build OK. Bundle `index-7v3o8WLG.js`
verificado (4 marcadores) + `/qz/cert` sirviendo el PEM en prod. QA físico con la
Xprinter pendiente del equipo (cajas Windows) siguiendo la guía in-app.

+ rev `tadaima-00149-l94` (mismo día, commit `bc94019`): bloque **"DEBE HABER EN EL
CAJÓN"** en el modal de corte (pedido Joel: "el cajero ocupa ver cuánto debe haber, sin
inputs, solo texto"). `CloseCashModal` consulta `/reports/cash` sobre la sesión ABIERTA
al montar (el endpoint ya las incluye — cero cambio de backend) y muestra el desglose
`inicial + ventas efectivo en pesos (cash_collected − usd_mxn_equiv) + entradas −
salidas (insumos señalados) ± ajustes` con los objetivos grandes por moneda: Pesos
(`expected_cash_mxn`) y Dólares (`expected_usd`). Filas en cero se ocultan; si el fetch
falla, el bloque se omite y el corte sigue. QA local con venta mixta ($200 = US$10 ≈$155
+ $100 pesos → "Ventas en efectivo (pesos) +$45", insumo restado). Bundle
`index-BXxmn1T4.js` verificado (3 marcadores), 0 errores.

+ rev `tadaima-00148-mvm` (mismo día, commit `e3d1bd4`): panel de cobro SIN AMONTONAR
(feedback Joel con screenshots — "no veo el total, se pierde; info repetitiva; para
señores de 80 años"). Causa raíz: los presets `aspect-square` crecieron a ~155px c/u al
ensanchar el sidebar y empujaban el Total fuera de vista. (a) **TOTAL A PAGAR fijo**
arriba del sidebar, fuera del scroll (con Subtotal/Descuentos/Comisión). (b) **Presets
h-12** sin microlabel MXN. (c) **Un solo recuadro de estado**: el chip verde "US$X
recibidos" se fusionó al desglose del RECIBIDO — única mención USD con TC y
Editar/Quitar inline. (d) **"Pagos de esta venta" COLAPSADO por default** (`=== "1"`),
lista max 140px con scroll propio, header sin nombre de mesa. (e) **Fix flexbox**:
`justify-end` desbordaba por ARRIBA (inalcanzable — por eso "no puedo abrir dólares de
nuevo" con el log expandido) → `mt-auto` en el primer hijo. QA navegador: todo cabe sin
scroll con log colapsado; expandido scrollea normal. Bundle `index-CjNuCZuK.js`
verificado (4 marcadores).

+ rev `tadaima-00147-8gz` (mismo día, commit `e802489`): iteración UX sobre la Caja tras
verla Joel en prod. (a) **Menú ⋮ por línea del carrito**: Desc./Borrar dejan de ocupar
ancho fijo — un botón de tres puntos abre el dropdown (Descuento/Eliminar), punto rojo
cuando la línea ya trae descuento, click-fuera cierra; aplica en vista normal y compacta.
(b) **Panel de cobro más ancho**: 380/450/510px (md/lg/xl, antes 360/420/460).
(c) **El histórico de pagos DEJA DE FLOTAR**: PayLogPanel ahora vive PEGADO abajo del
resumen Recibido/Falta como sección colapsable "Pagos de esta venta (N)" (mismo
`tadaima-caja-paylog`; visible con cualquier método). Confirmado a Joel: el histórico es
POR VENTA/mesa (se limpia al cobrar), NO global — lo global es Historial/corte. Bundle
`index-BUBpPZe5.js` verificado (5 marcadores), 0 errores.

Tres frentes en una sesión. Bundle `index-BFQQu6ES.js` verificado en vivo (7 marcadores);
migración `2026_07_30_000001` corre sola en el arranque; 0 errores en la rev. Tests:
backend **373/373** (+6), vitest **131/131** (+5), build OK, type-check en baseline (466).
Commits `1853575` (corte USD) + `4dca0db` (log de pagos); PR #4 (Ruben) mergeado a main
y main mergeado a la rama (sin conflictos).

**(0) PR #4 — Reportes de Ruben (`develop` → `main`).** Desglose de promos/descuentos en
el Reporte de Ventas + exports PDF/Excel, "Reporte Bonos" (docs/reporte.md) y filtro
`?user_id` en `GET /supplies/movements` (quién registró la compra — aditivo, 3 líneas,
⚠️ NO QUITAR documentado en backend/AGENTS.md). Viaja en este deploy.

**(1) CORTE EN PESOS Y DÓLARES.** Pedido Joel: "el cliente ocupa ver cuánto dinero tiene
que haber tanto en dólar como en pesos". Premisas corregidas en la exploración: los
insumos de caja YA restaban del esperado (auto-balanceados vía cash_movement salida,
Fase 2) y NO existe registro por denominación — el desglose USD es POR VENTA
(`sales.cash_received_usd` + `exchange_rate`).
- **Modelo:** los dólares recibidos se quedan ÍNTEGROS en el cajón (el cambio siempre se
  da en pesos) → `expected_usd = Σ cash_received_usd` y
  `expected_cash_mxn = expected_cash − Σ(usd × tc por venta)`.
- **Datos:** `cash_register_sessions.closing_cash_usd` (nullable);
  `closing_cash` pasa a ser SOLO pesos cuando se captura el campo nuevo.
- **API:** `/cash/close` acepta `closing_cash_usd`; `/reports/cash` expone por sesión
  `expected_cash_mxn / expected_usd / usd_mxn_equiv / closing_cash_usd / difference_mxn /
  difference_usd`. COMPAT: cortes sin dólares capturados conservan la `difference` de
  siempre; con captura, `difference = dif_mxn + dif_usd × tc_prom` (tc promedio de la
  sesión, fallback settings). `cashDetail.tickets[]` ahora trae
  `cash_received_usd/exchange_rate/cash_received/change_amount`.
- **UI:** CloseCashModal con DOS campos (Pesos contados / Dólares contados);
  CashCloseSummaryModal con desglose por moneda (Esperado·Pesos / Esperado·Dólares ≈MXN /
  contados / 3 diferencias con tag Cuadra-Falta-Sobra) + **dropdown "ver entradas"**
  (hora · Ticket #N · US$X @ TC, lazy del detail) + print 58mm desglosado;
  CashCutsPage y CortesModal muestran USD e insumos (antes: nada de USD).
- **Tests:** `CashCutUsdSplitTest` (6 casos RED→GREEN): split, cierre con USD, legacy sin
  captura, insumo resta UNA vez y solo del lado MXN, validación, detail por ticket.
- **QA real navegador (SQLite local):** venta $200 pagada $350 tecleados + US$10 → cajón
  545+US$10; corte capturando 545/10 → **diferencias 0 / 0 / 0** contra /reports/cash.

**(2) LOG DE PAGOS POR MESA (ventanita flotante).** Pedido Joel con screenshot del POS
viejo: "quieren un log de cuánto pusieron para que no se confundan". Eligió ventanita
flotante sobre el carrito (tapa items, decisión explícita).
- `Mesa.payLog` (`lib/payLog.ts`: `pushPayEntry` inmutable, tope 20, captura tecleada
  consecutiva REEMPLAZA — teclear no spamea; 5 tests). Persiste gratis vía
  `mesasSnapshot`/`tadaima-cart-draft`; POR MESA; `clearCart` lo vacía al cobrar. Solo UI.
- `PayLogPanel` (arriba-derecha del carrito, debajo de la barra de info): eventos con
  hora ("Billete +$200", "Capturado $350", "Dólares US$10 ≈ $155", "Se quitaron los
  dólares (eran US$10)", "Método → Tarjeta") + pie Recibido/Cambio-Faltan EN VIVO +
  toggle Ocultar ⇄ pill "Pagos (N)" persistido (**`tadaima-caja-paylog`**, default
  visible). Solo aparece con venta en curso.
- Instrumentación: presets MXN, blur del input de pesos (ref anti-doble-log con presets),
  onApply/Quitar de UsdCalculatorModal, setPayment. QA navegador: los 6 eventos en orden,
  toggle persiste, cobro limpia panel y pill.

**Pendiente detectado:** e2e `insumos.spec.ts` IN-03 está OBSOLETO (busca un `<select>`
que ya no existe — la página Insumos usa autocompletado de texto desde un rediseño
anterior); IN-01/IN-02 (API + esperado del corte) pasan. Chip de tarea creado.
El diálogo de impresión de Chrome en las cajas se quita con `--kiosk-printing`
(configuración por equipo, no es código — instrucciones dadas a Joel).

---

### Sesión 2026-07-23/24 — PROMOS GENERALES mix & match + Calculadora USD + Corte SOLO efectivo — DEPLOYADO rev `tadaima-00142-822`

Deploy 2026-07-24 (el intento de la noche anterior se cortó con la sesión y nunca creó
revisión — detectado porque Joel no veía el botón en prod). Bundle `index-Bf0rAh4a.js`
verificado en vivo (6 marcadores de las 3 features); las 3 migraciones `2026_07_25_*`
corrieron DONE en el arranque (pivote + nullable + backfill); 0 errores en la rev.
+ rev `tadaima-00143-qmx` (mismo día): las tarjetas de vigentes de PromosPage → tabla
compacta "Vigentes por producto" (pedido Joel: mucho scroll con la Gestión arriba);
Compartir por fila y Modo TV intactos. Bundle `index-C1RTIZ_L.js` verificado.
+ rev `tadaima-00144-xhq` (mismo día): PromosPage con TABS ("Gestión de promos" ·
"Asignadas a productos") + scroll propio en la lista de gestión (56vh); el tab Promos del
editor de producto pierde "Nueva promo" — solo "Asignar promo" (las promos nacen únicamente
en Promos → Gestión; "Personalizar para mi tienda" intacto). Bundle `index-IYMf6t8A.js`.
+ rev `tadaima-00145-jf9` (mismo día, commits `0b3cfcd`+`d994320`): paquete UX "manos
grandes". (1) CALCULADORA USD en modal (UsdCalculatorModal): botón "$ Dólares" → modal
gigante con TC visible, BORRAR fijo, respuesta en vivo "LE ALCANZA — CAMBIO $X"/"FALTAN
$X"; nada aplica hasta "Sí paga con dólares"; chip Editar/Quitar; el flujo USD inline del
panel de cobro (toggle+presets+simulación) SE FUE; Cambio/Falta siempre MXN;
usdPrimaryMode legacy. (2) MODO FULL CAJA: LayoutChromeContext (primer canal
página→Layout), botón "Pantalla completa" en el top bar, aside oculto reusando el patrón
overlayMode, logo flotante abre drawer; `tadaima-caja-fullscreen`. (3) VISTA COMPACTA del
carrito ("Compactar", `tadaima-caja-densidad`): filas ~54px, dinero más grande, íconos.
(4) INVENTARIO con red: "guardado: N" fijo + delta "antes X → Y" + semáforo del total
(mover vs agregar/quitar) + control Mover Bodega⇄Piso (total intacto) + Restablecer +
BACKUP post-guardado ("Regresar a como estaba", `tadaima-inv-backup`). (5) Asignar
productos a promos: tabla de UN click con buscador y filtros. Bundle `index-BbmcF8Z0.js`
verificado (8 marcadores); 0 errores en la rev; type-check BAJÓ a 466.

Tres pedidos de Joel en una sesión. Tests: backend **367/367** (+30), vitest **126/126** (+12), build OK, type-check en baseline (470).

**(1) PROMOS GENERALES (mix & match).** La promo deja de vivir bajo un producto: es entidad
propia (menú Promos → "Gestión de promociones") asignable a 1..N productos, y es COMBINABLE
entre productos (decisión Joel): 1 pieza de A + 1 de B disparan el 2x1 asignado a ambos.
- **Datos:** pivote `product_promotion_assignments` (UNIQUE promo+producto); `product_id`
  legacy pasa a nullable (rastro, como `tiers`); backfill idempotente (cada promo vieja → 1
  asignación = caso degenerado idéntico al comportamiento anterior). Hook `created()` en el
  modelo: crear con `product_id` auto-asigna al pivote (puente para shim/fixtures/rollback).
- **API:** CRUD top-level `/promotions` + attach batch TODO-o-NADA (422 detalla qué producto
  choca) + detach (anula el puntero legacy — una revisión vieja no debe seguir aplicándola).
  Los anidados `/products/{id}/promotions` quedan como SHIM para PWA rezagada (POST = crear
  + asignar + escribir legacy; DELETE = des-asignar, borra solo si queda sin productos).
  Validaciones POR PRODUCTO sobre asignaciones (dup/tope 2/exclusividad/pago) extraídas a
  `PromotionService`. Force-delete de producto anula punteros legacy ANTES de borrar (sin
  eso el FK cascade mataría una promo multi-asignada).
- **Motor mix & match** (`assignPoolBenefits`, gemelo exacto en `SaleCalculator.php` y
  `saleCalc.ts`): pool por promo con unidades enteras combinadas; NxM regala las MÁS BARATAS
  (desempate clavado: precio asc → product_id NUMÉRICO asc → índice posicional asc); mayoreo
  combina qty para el mínimo y descuenta por pieza con clamp por línea; greedy por promo
  (ahorro desc → priority desc → id asc), pool completo consumido al aplicar (una línea =
  una promo); skip saca la línea y recalcula; override local sigue POR PRODUCTO (separa
  pools). Snapshot por línea beneficiada; contribuyentes sin snapshot. CAMBIO DE SPEC §8:
  líneas split del MISMO producto ahora SÍ combinan (si A+B combinan, A+A también).
  Tabla de PARIDAD S1..S12 con los MISMOS números en `MixMatchCheckoutTest.php` y
  `saleCalc.test.ts` — si tocas un caso en uno, tócalo en el otro.
- **UI:** PromosPage gana Gestión (crear/editar/pausar/eliminar/asignar con buscador);
  ProductPromotionsTab es PICKER (asignar/quitar de las existentes; con producto SIN guardar
  bufferea `pendingPromoIds` y ProductsPage las asigna tras el create — muere el "guarda el
  producto y regresa"); "Personalizar para mi tienda" = clonar a promo local + attach. Caja:
  badge "(combinada)", tag "Cuenta para {promo}" en contribuyentes, "Cobrar sin promo" ahora
  skipea el POOL completo (si no, el beneficio saltaría a la siguiente línea barata).
- QA navegador: promo creada y asignada por UI a 2 productos; en Caja 1+1 disparó el 2x1
  (badge combinada + tag + total $200 de $350) y el cobro pasó AL PRIMER intento; snapshot
  por línea verificado en DB (applied_promotion_id/promo_amount solo en la beneficiada).
- RIESGO CONOCIDO (ventana de rollout): un bundle PWA viejo calcula por línea; con una promo
  MULTI-producto el server (pool) puede diferir → 422 hasta recargar. Mitigación operativa:
  crear las primeras promos multi-producto unas horas después del deploy.

**(2) CALCULADORA USD en Caja (simulación).** El monto en dólares tecleado arranca como
SIMULACIÓN (badge ámbar "aún no cuenta" + "si da US$X ≈ $Y, quedarían/cambio $Z"): NO cuenta
como recibido ni viaja al checkout hasta confirmar. "✓ Sí los recibí" aplica (flujo de
siempre); "✗ No — a pesos" limpia y regresa como si nada. Enter = confirmar y, si cubre,
cobrar (mismas teclas que antes). Chip persistente en el resumen si regresa a pesos con la
simulación viva. Nuevo `Mesa.usdApplied` + ref (`usdAppliedRef`) porque Enter aplica y cobra
en el MISMO evento; TODOS los snapshots del checkout gateados por el ref (incluyendo el
guard del anticipo de preventa). Backend intacto. QA: simulación no resta; "No" limpia;
"Sí" + cobro → DB con `cash_received_usd=20, exchange_rate=15.5, cash_received=310,
change_amount=110`.

**(3) CORTE DE CAJA SOLO EFECTIVO.** El esperado del cajón excluía solo `%tarjeta%` — las
TRANSFERENCIAS contaban como billetes (faltante fantasma). Ahora la clasificación es de
INCLUSIÓN (`PaymentMethod::isCashLike()`: efectivo/dólares); un método futuro ("Depósito")
queda fuera solo. Desglose nuevo `total_card`/`total_transfer` en `GET /reports/cash` (por
sesión y summary), fila "Fuera de caja" en CashCloseSummaryModal + impresión 58mm + celda en
CashCutsPage; copy del CloseCashModal ahora dice "SOLO el efectivo del cajón (pesos y
dólares)". Test RED con Transferencia primero (fallaba: la incluía). OJO: `expected_cash` se
recalcula al LEER → cortes históricos con transferencias cambian su Diferencia (hacia
cuadrar; el faltante fantasma desaparece). QA: fondo 500 + venta efectivo 200 + venta
transferencia 150 → esperado 700, transfer fuera como informativa, diferencia $0.
> Actualizado: 2026-06-30 (**DEPLOY rev `tadaima-00110-9lg` — Caja: FIX descuento que NO se restaba del total (cobraba de más) + promo con % en ticket/historial + ticket legible en térmica + cierre de caja visible + etiquetas MXN.**) Bloque de la sesión (revs 00107→00110, deploys iterativos; commit `92bad87` en `main` consolida el código). Deploy `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, SIN flags de env, **desde la raíz**). rev 100%, bundle nuevo `index-Cs9YCb2H.js` vivo (verificado: "Promo ("×2, "Descuento (", "Cerrar caja ahora", " MXN"×5); `vitest` promo **13/13**, `vite build` OK, 0 errores tsc nuevos. **(1) FIX descuento (foto 4r.png):** el panel de cobro mostraba "TOTAL A PAGAR/COBRAR" SIN restar la promo (subtotal $360 con promo −$60 cobraba $360) → el cajero pedía de más al cliente, aunque el backend SÍ cobraba bien ($300 vía `total`/`totalBeforeComm`). Causa: `currentPayAmount` (alimenta el total grande + FALTA/CAMBIO) en la rama de venta regular/mixta sumaba `regularSubtotal + catalogDeposit` y **NO restaba `discountAmt`**. Fix: helper puro `computeRegularChargeAmount` en `landing/src/lib/promo.ts` (resta + clamp ≥0) consumido por `currentPayAmount`; tests en `promo.test.ts`. Solo display, backend intacto. **(2) Promo con % (pedido Joel):** el descuento se guarda como MONTO absoluto (`activeMesa.discount`/`sales.discount`); el % se DERIVA (`discountPct(discount, subtotal)`, redondeado) y se muestra en: ticket de venta ("Promo (17%) −$60"), reimpresión desde Historial (antes ni mostraba el descuento), fila del Historial (chip ámbar "−17%") y detalle expandido ("Descuento (17%)"). Si la promo fue por precio final, el % puede salir redondeado (16.7→17). **(3) Ticket legible en térmica (00107-00108):** los grises `#555/#888` salían lavados en la Xprinter → todos a NEGRO + jerarquía (nombre 11px bold) en los **3** puntos de impresión (`doPrintTicket`, `SalesPage::printTicket`, `CashCloseSummaryModal`). **(4) Cierre de caja visible (00108):** botón "Cerrar Caja" prominente (ámbar sólido + ícono Scissors, separado de "Cortes" que es solo historial) + **banner** cuando la caja quedó abierta de días anteriores (`isStaleSession` vía `toLocalYmd`/`getTodayLocal`, zona Tijuana) + indicador "Abierta {hora}". Contexto: la tienda dejó la caja abierta 4 días sin cortar y no hallaba cómo cerrarla; el botón existía pero se confundía con "Cortes". **(5) Panel USD/MXN (00109):** se quitó el "Total a cobrar" repetido de la caja verde y se etiquetaron los pesos con "MXN" (`fmtMXN`) para distinguir de US$. **Incluye** el módulo promo/descuento backend (discount en checkout, `SaleDiscountTest` 4 tests) + ajustes de reportes. **OJO deploy:** correr SIEMPRE desde la raíz del repo (usa Dockerfile); desde `landing/` cae a Buildpacks y FALLA. **CACHÉ PWA:** probar en incógnito/hard refresh. Ver [[project_promo_descuento]], [[project_ticket_print]], [[project_corte_caja_ux]].
> Actualizado: 2026-06-29 (**DEPLOY rev `tadaima-00106-rgp` — Ticket: LOGO de Tadaima + ajuste 58 mm CSP-safe.**) Deploy `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, SIN flags de env). Commit `e859d69` en `main` (solo `landing/src/pages/SellPage.tsx`); **NO se tocó `dev/qa-handoff`**. rev sirviendo 100%, Home=200, bundle nuevo `index-DQEhjXK3.js` (con `img.logo`+`tadaima-logo.jpeg`) vivo; `vite build` OK, 0 errores tsc nuevos. **Contexto:** Joel mandó foto del ticket impreso con texto **cortado a la derecha**; resultó ser un **bundle VIEJO servido por el caché del PWA** (layout columnar "Artículo/Cant Total", título "Ticket #18"), NO el 00105 — verificado: el bundle vivo tenía `tadaima_ticket` y NO `Cant Total`, y el 00105 ya envolvía el nombre y cabía en 58 mm. **(1) Logo en el ticket:** se agregó `landing/public/tadaima-logo.jpeg` como **data URI** (patrón `fetch→blob→readAsDataURL` de `ReportsPage:1413`, cacheado a nivel módulo + `useEffect` al montar) en el encabezado de `doPrintTicket`, con `filter:grayscale(1) contrast(1.18)` → sale oscuro/nítido en térmica (no rojo desvaído). Fallback al `<h2>TADAIMA</h2>` de texto si el data URI no está listo. Se borró el placeholder muerto `const tadaimaLogo = null`. **(2) Impresión CSP-safe:** el CSP (`script-src 'self'`, sin unsafe-inline) bloquea scripts/`onclick` inline en la ventana `about:blank` (hereda el CSP del opener), así que `window.print()` y los botones Imprimir/Cerrar se disparan/cablean desde el PADRE con `addEventListener` (los `onclick` inline del 00105 estaban muertos por CSP; el data URI sí pasa por `img-src ... data:`). El print espera a que el logo pinte (`img.onload` + fallback 1200 ms). **Verificado** con `chrome --headless --print-to-pdf` a 58 mm: logo arriba, nombre largo envuelve a 2 líneas, importes alineados, "Efectivo"/"$180.00" completos (nada cortado). **CLAVE caché PWA:** Joel debe probar en **incógnito**/hard refresh (el SW sirve el bundle viejo); auto-update del PWA queda pendiente aparte. Ver [[project_ticket_print]].
> Actualizado: 2026-06-29 (**DEPLOY rev `tadaima-00105-pkj` — Caja: Cambio/Falta en la MONEDA ACTIVA (USD/MXN) + Ticket imprime VERTICAL.**) Deploy `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, SIN flags de env). Commit `81b344b` en `main` (solo `landing/src/pages/SellPage.tsx`; backend sin cambios); **NO se tocó `dev/qa-handoff`** (pedido de Joel). rev sirviendo 100%, Home=200, bundle nuevo `index-B-AMFts6.js` vivo; `vite build` OK, 0 errores tsc nuevos (baseline ~447 pre-existentes). **(1) Caja — Cambio/Falta sigue el toggle de moneda:** el cálculo ya existía (`cambio`/`faltaCubrir`); ahora el número grande del resumen de cobro usa la moneda activa (`usdPrimary = showUsdInput`): en modo dólares sale en **US$** (con `≈ $MXN` chiquito), en pesos en **MXN** (con `≈ US$` chiquito). Se agregó `faltaUsd` y se quitó la condición `receivedUsd>0` de `cambioUsd` para que el USD aplique aunque aún no teclee. No cambia el cobro guardado (sigue en MXN: `cash_received`/`change_amount`). Pedido de Joel: que el cajero vea cuánto falta/sobra en la moneda que está usando (zona Tijuana, USD común). **(2) Ticket — impresión vertical:** el ticket de venta (`doPrintTicket` en `SellPage.tsx`) salía GIRADO 90° en la Xprinter porque imprimía con un **iframe oculto 0×0** → Chrome ignoraba el `@page 58mm` y rotaba. Se reemplazó por una **ventana real** `window.open("","tadaima_ticket")` (mismo método que el corte de caja `printCashCut`, que ya imprimía bien) con barra **Imprimir/Cerrar** (clase `.no-print`) para ver el detalle o reimprimir, y CSS 58 mm anclado en `@media print`. Nombre de ventana fijo → no se acumulan. Fallback al iframe anterior solo si el popup está bloqueado (para no perder el auto-print bajo `--kiosk-printing`). QZ Tray (RAW ESC/POS sin Chrome) queda como escalación futura si alguna caja siguiera girando. El sistema viejo imprimía bien porque no usaba Chrome.
> Actualizado: 2026-06-27 (**DEPLOY rev `tadaima-00104-wlb` — Catálogo Online v1→v3 + cambio de Ruben "gerentes gestionan usuarios de su tienda" + cierre de FUGA de escalada de privilegios.**) Deploy `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, SIN flags de env → env/secrets intactos); rev sirviendo 100%, `/catalogo`=200, API viva. **(1) Catálogo Online (commit `29f70b9`):** catálogo de cadena público en `/catalogo` por inventario — endpoint global `GET /api/v1/public/catalog` (productos activos con stock vendible/exhibición en alguna sucursal + desglose `stores[{store_id,qty,whatsapp}]` por tienda + total); carrito client-side → checkout WhatsApp **POR TIENDA** (un mensaje a cada sucursal; número `catalog_settings.whatsapp_number ?? stores.phone`); flags de visibilidad GLOBALES en `system_settings` (`catalog_*`); permiso `can_edit_catalog` (flag-based, espejo de `can_view_cost`); rediseño glass premium (skills ui-ux-pro-max "Liquid Glass" + premium-library): filas por categoría tipo Netflix + tabs Mangas/Productos, tipografía Space Grotesk+Inter, `HoverCard` spotlight, `ImageWithFallback` (placeholder de marca para productos sin foto). Cerró fuga de seguridad del `CatalogController` (6 rutas admin sin gate → `catalogEditError`+`storeScopeError`) + hardening `UpdateCatalogSettingsRequest` (whatsapp/slug vacío→null, unique slug `ignore` propio). **(2) Cambio de Ruben (cherry-pick `98d5002` "Gerentes pueden crear usuarios-gerentes y cajeros" — traído SOLO ese commit de `origin/develop`, NO los 2 de reportes `80b19bf`/`8a8b95f` que revertirían el fix `a7b2dae` de Utilidad Neta):** gerente gestiona usuarios de SU tienda; frontend (`AdminPage`/`DashboardPage`) limita (no ofrece rol admin ni otra tienda). **(3) FUGA de escalada cerrada (commit `10c05cd`):** `UserController::store()` y `assignRole()` NO tenían gate → cualquier token (cajero/gerente) podía crear o promover a ADMIN por API directa. Ahora: solo admin libre; gerente (rol real, NO el proxy `can_view_cost`) crea/cambia usuarios SOLO de su tienda y NUNCA rol admin (helper `roleIsAdmin`); proxy 'manager' endurecido a `hasRole(gerente/manager)` en update/destroy/avatars. Tests: **210 backend** (CatalogOnlineTest 18, UserManagementEscalationTest 8) + **35 vitest**, vite build OK.)
> Actualizado: 2026-06-25 (**DEPLOY rev `tadaima-00100-5sf` — MÓDULO DE REPORTES (utilidad/costo para gerentes) de Ruben bajado a `main` + cierre de FUGA de "Utilidad Neta" a usuarios SIN permiso.** Cherry-pick `3eef6b4` (commit de Ruben "Reportes utilidad validacion gerentes", traído desde `origin/develop` —NO desde QA `dev/qa-handoff`— donde Ruben lo pusheó; `develop` = `main` de hoy **+ ese 1 commit** → entró por ENCIMA de 00098/00099, **0 conflictos, nada perdido**) + fix `a7b2dae`; ambos en `main`. Deploy `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, sin Docker local, **SIN flags de env** → env/secrets intactos); revisión sirviendo 100%, ambas URLs=200, SPA `/`=200. Solo frontend (`landing/src/pages/ReportsPage.tsx`). **(1) Lo que trajo el commit de Ruben:** en Reportes→tab Ventas, costo+utilidad por producto (`total_cost`/`total_profit` en `GroupedProduct`, `unitCost = item.cost ?? item.product?.cost`), columna/tarjeta **"Utilidad Neta"** (= utilidad − comisión − IVA) en tabla, PDF y Excel **gateadas por `canViewCost = isAdmin || user.can_view_cost`**, costo de preventa (Opción B: solo descuenta costo el día de entrega/liquidación) y selector de usuario en encabezados PDF/Excel. **(2) FUGA cerrada (fix `a7b2dae`):** en la **tabla principal** (no la del modal) el **TOTAL de "Utilidad Neta"** y la **tarjeta resumen** se pintaban SIN `canViewCost &&` → un **gerente sin permiso veía la ganancia total** aunque las columnas por-fila sí estaban ocultas. Gateados ambos (espejo de la tabla del modal, que ya estaba bien); grid de tarjetas **6→5 columnas** sin permiso (sin hueco). Regla final: **con permiso "ver costos" → costo+utilidad; sin permiso → NADA (ni costo, ni utilidad por fila, ni total, ni tarjeta).** El Corte del Día (`SalesPage`, prop `isAdmin` que en realidad recibe `canViewCost`) YA estaba bien, no se tocó. **(3) Limpieza de tipos:** se corrigieron los 2 errores `tsc` que traía el commit (`sale.cancelled_items` posible undefined → `(… ?? [])`; `item.catalog?.cost` **inexistente** → la preventa usa `item.cost`, el fallback al catálogo nunca existió) → `ReportsPage.tsx` **0 errores** (724→722, baseline pre-existente sin tocar). **⚠️ OJO Ruben (preventa):** como `item.catalog.cost` no existe, **si el backend NO manda `cost` en items de preventa entregados, la utilidad de preventa sale inflada (costo 0)** — falta confirmar que llegue `cost`. **Pendiente:** los commits de código ya están en `main` y DEPLOYADOS; el **push de este masterlog** (y la sync opcional de `dev/qa-handoff` por ff) queda en pausa hasta el QA de Joel (decisión: no propagar por si truena algo). **NOTA caché PWA:** QA por rol en incógnito NUEVO o hard refresh.)
> Actualizado: 2026-06-25 (**DEEP CHECK + DEPLOY rev `tadaima-00099-xjs` — cierre de CRUCE DE DATOS ENTRE TIENDAS (11 endpoints) + endurecimiento de ESCALA + resiliencia Supabase.** Commit `0ba6992` en `main` (+ `dev/qa-handoff` ff). Backend **184 tests / 622 assertions verdes** (`StoreScopeEnforcementTest` 12→17). Deploy `gcloud run deploy --source .` con flags de escala (SIN flags de env → **22 env/secrets intactos**, 3 secretRef verificados). Reporte completo: `docs/DEEP_CHECK_2026-06-25.md`. Contexto: **una empresa (Tadaima), varias tiendas** → el riesgo es cruce entre TIENDAS. **(A) CRUCE DE DATOS ENTRE TIENDAS (lo que más preocupaba):** ~10 endpoints confiaban en `store_id`/`warehouse_id`/`session_id` del request sin validar → un gerente/cajero de la tienda A podía VER/EDITAR datos de la B (inventario+costo, apartados, movimientos de caja+montos, precios por tienda, usuarios/PII, config de tienda/bodega/terminal). Cerrado reusando `storeScopeError`/`canActOnStore` + nuevo `adminOnlyError`: **Inventory** index/movements (filtra por bodegas de su tienda), **Layaway** (index/byProduct/store/show/update/status/addPayment/payments), **CashRegister** movements (valida tienda **Y** dueño de la sesión; cajero solo la suya) + open, **User** index (PII por tienda), **Product** updateStorePrices/removeStorePrices (admin/gerente + scope), **SalesDraft** store/show/cancel; **Store/Warehouse/Terminal** config → **admin-only**; **Category/Supplier** editar/borrar → admin/gerente (**crear queda abierto** para NO romper el alta de producto del cajero). `Sales`/`Reports`/`Transfers`/`PreSaleOrders` YA estaban bien. **Falsos positivos descartados:** métodos de `SalesDraft` addItem/updateItem/removeItem/extend/reserved-stock están comentados (ADR-014). Tests nuevos (gerente/cajero de A → **403** en inventario/apartados/caja/config de B; admin OK) + fix de 2 tests que usaban un "admin" SIN rol y un cajero abriendo caja en otra tienda (revelado por el guard). **(B) ESCALA (techo ~20 → ~200 concurrentes):** Cloud Run `cpu` 1→2, `memory` 512Mi→1Gi, `max-instances` 2→10 (`deploy.sh` + flags del deploy); PHP-FPM `pm.max_children` 10→20 (`Dockerfile`); **rate limit** `throttle:120,1` por usuario en el grupo `auth:sanctum` (`routes/api.php`). **(C) RESILIENCIA SUPABASE (CRÍTICO):** las llamadas síncronas sin timeout colgaban el worker 30s (cascada a 503) y, si faltaba la config, servían **socios FALSOS `@stub.local` en silencio** (incidente jun-15). Ahora `TadaimaMemberService`: `timeout(4)` + `retry(0)` + **cache** (lookup 60s / search 30s) + `safeGet` (no truena en timeout) + **GUARD DE PRODUCCIÓN** (si falta `TADAIMA_SUPABASE_URL/KEY` en prod → log + vacío, NUNCA stubs falsos). **(D) Persistencia:** auditada, limpia (proveedor/categoría ya estaba resuelto). **(E) Código muerto:** mínimo (`components/ui/sonner.tsx` sin uso). **Pendientes (siguiente nivel, requieren infra):** Redis para session/cache/queue + Supabase a job async; quitar/implementar `POST /external/customer` (hoy stub, el front no lo usa). Verificado prod: `cpu=2`/`memory=1Gi`/`maxScale=10`, 22 env (3 secretRef) intactos, SPA `/`=200, login=422. **NOTA caché PWA:** QA por rol en incógnito NUEVO.)
> Actualizado: 2026-06-25 (**DEPLOY rev `tadaima-00098-92v` — Caja: bloqueo de precio socio para socio INACTIVO + Tipo de Cambio visible en el cobro.** Commit `c033dde` en `main` (+ `dev/qa-handoff` sincronizada por ff). `vite build` OK; `tsc` 453=baseline. Solo frontend (`SellPage.tsx`), sin backend. **(1) Socio inactivo no vende a precio socio (QA Joel, captura w2):** un socio **inactivo** ya mostraba el badge "SOCIO INACTIVO · PRECIO NORMAL" y `setCustomer` forzaba los ítems a Normal, PERO el dropdown de nivel del ítem seguía ofreciendo "Socio" y `changeLevel` no validaba → el cajero podía re-elegir "Socio" a mano y cobrar el descuento. Ahora la opción **"Socio" (b)** del `<select>` queda **deshabilitada** (sufijo "· inactivo") cuando `customerIsSocio && !customerSocioEligible`, con **guard de respaldo en `changeLevel`** (toast "Socio inactivo — no aplica precio socio"). Cliente normal (override manual) y socio activo sin cambios. **(2) Tipo de Cambio visible:** el `tc` (de `system_settings` vía `useExchangeRateQuery`) solo se veía en modo dólares; en modo **PESOS recibidos** vivía en un `title`/tooltip oculto. Nuevo chip **"TC $X.XX"** (emerald) junto al toggle ⇄, visible en **ambos** modos (pesos y dólares). Display-only (editar el TC sigue en el engranaje/popover existente). **OJO QA:** el socio **inactivo** solo se prueba **en prod** (Supabase real); el stub local solo da socios activos. **NOTA caché PWA:** incógnito NUEVO o hard refresh.)
> Actualizado: 2026-06-25 (**DEPLOY rev `tadaima-00097-9xb` — SOCIOS TADAIMA (estatus+precio socio), TICKET 58mm VERTICAL, TOASTS CRISTAL.** Commit `435ebf7` en `main`. Backend **179 tests / 602 assertions verdes** (incl. 2 suites de socio); `vite build` OK; `tsc` **453 = baseline, 0 nuevos**. Deploy `gcloud run deploy tadaima --source . --region us-central1` SIN flags de env (preserva las 22 env/secrets). 1 migración **ADITIVA** (columnas nullable `member_*` en `customers`) corre sola. **Verificado SIN impresora** con render headless (Playwright/Chrome): ticket a 219px(=58mm)×314px → VERTICAL, con fila "Cambio". **(1) SOCIOS — fix 422 "Los datos enviados no son válidos" al agregar socio:** el nivel de membresía de Supabase (`nivel_membresia`="b") se mandaba como `loyalty_tier` (enum Bronce/Plata/Oro/Leyenda) → 422 en los 4 puntos de alta (Caja×3 `addExternalToDb`/`confirmAssignCustomer`/`handleAddExtCust` + ClientsPage); ahora va a **`member_level`** (campo nuevo, separado del tier de gamificación). **(2) SOCIOS — snapshot local del estatus:** migración `2026_06_25_000001` agrega `customers.member_status`(ACTIVO/INACTIVO)/`member_level`/`member_expires_at`/`member_debt`(reservado, sin uso)/`member_synced_at`; antes se perdía el estatus de Supabase al importar. Modelo `$fillable`/`$casts`, Store/UpdateCustomerRequest (reglas), CustomerController (`only()`+`member_synced_at=now()` en alta), CustomerResource (expone `member_*`) y tipos `packages/api` cableados. **(3) SOCIOS — refresh contra Supabase (SOLO LECTURA):** `App\Services\TadaimaMemberService` (extraído de `ExternalCardController`, DRY: `lookup`/`search`/`mapSocio`/stubs) + endpoint **`POST /customers/{id}/refresh-member`** que actualiza solo `member_*`+`synced_at` (no pisa name/phone/email locales; 404 de Supabase NO borra el snapshot, queda "stale"). `refreshMember()` en `packages/api`. Frontend refresca al **abrir** la ficha (ClientsPage, effect por `selectedId`) y al **asignar** un socio en Caja (await en local con spinner; externo ya viene fresco; nunca bloquea si Supabase falla). **(4) SOCIOS — precio socio solo si ACTIVO (decisión Joel):** se separó **etiqueta** (`Mesa.customerIsSocio`) de **precio** (`Mesa.customerSocioEligible` = socio && `isSocioEligible`); el reprice a nivel `b` (en `setCustomer`/`addToCart`/`setPayment`) solo aplica si `member_status==='ACTIVO'`; socio inactivo cobra normal + toast "se cobra precio normal". Helper `SOCIO_ELIGIBILITY{checkExpiry:false,checkDebt:false}` listo para sumar vigencia/adeudo a futuro (un punto). Gating client-side/advisory (ADR-014, carrito client-authoritative). Socios importados antes de esto tienen estatus NULL → se auto-curan al 1er refresh. **(5) SOCIOS — separación en Clientes:** filtro **Todos/Socios/Normales** + badge de estatus (verde activo/rojo inactivo) por fila + bloque de socio en la ficha (estatus/nivel/vigencia/última sync + botón "Actualizar estatus") + stat "Socios". Badges de estatus también en las filas del modal "Asignar cliente" de Caja. Tests: `CustomerSocioUpsertTest` (+2: snapshot persiste con `member_synced_at`, `loyalty_tier:'b'`→422 vs `member_level:'b'`→201) y nuevo `CustomerRefreshMemberTest` (4, con `Http::fake`: refresh actualiza, no-socio→422, Supabase vacío→404 sin borrar snapshot). **(6) TICKET 58mm — sale VERTICAL (no horizontal):** `doPrintTicket` (`SellPage`) tenía `@page{...orientation:portrait}` (declaración INVÁLIDA en `@page` — la orientación va dentro de `size`) → caía al papel por defecto de la impresora y salía de lado; ahora `@page{size:58mm auto;margin:0}` limpio, anchos en `mm` (no px), `table-layout:fixed`+`word-break:break-word` (correo/USD se PARTEN, no se cortan ni fuerzan landscape). **Impresión por IFRAME OCULTO** en vez de popup `window.open` → sin ventana emergente (no la bloquea el navegador, no deja preview-popup), y apto para impresión **silenciosa/automática** (Chrome `--kiosk-printing` + impresora por defecto + pref "auto"). Impresora **JP-58H aún no en mano** — se entregó verificado a PDF/PNG. **(7) TOASTS — cristal on-brand:** el `<Toaster>` (sonner) en `App.tsx` no seguía el tema (fondo hardcodeado `#1e293b`) ni tenía botón cerrar y "se perdía a la derecha"; nuevo componente **`AppToaster`** con `theme` del `ThemeContext` (dark/light reales), **`closeButton`** ✕, estilo cristal con tokens `--td-popup-bg/--td-text-hi/...`, sombra fuerte y, en `styles/toast.css`, **acento de color por tipo** (verde éxito/rojo error/ámbar aviso/azul info) + ✕ arriba-derecha + margen seguro responsive. Arregla ~298 toasts (de 307) desde un solo lugar; las ~9 con estilo inline propio conservan su look y ganan el ✕. **NOTA caché PWA:** QA en incógnito NUEVO o hard refresh.)
> Actualizado: 2026-06-24 (**DEPLOY rev `tadaima-00096-ldt` — LOTE DE 6 FIXES/FEATURES POS (productos, caja, clientes, recibo, bodega).** Commit `ceef7bf` en `main` (rama de prod). Backend **174 tests / 588 assertions verdes** (incl. 2 suites nuevas); `vite build` OK (el Dockerfile usa `npx vite build`, salta tsc → los ~453 errores `exactOptionalPropertyTypes` PRE-EXISTENTES no bloquean; verificado **0 nuevos** por diff contra baseline). Deploy `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, sin Docker local, SIN flags de env → preserva las 22 env/secrets). 1 migración **ADITIVA** corre sola (`add_supplier_id_to_products`, columna nullable + FK). Verificado prod: SPA `/`=200, `POST /auth/login` (body vacío)=422 (backend vivo + BD sana tras `migrate --force`). **(1) PRODUCTOS — proveedor + categoría persisten:** el proveedor NUNCA se guardaba (no existía la relación) → nueva columna `products.supplier_id` (nullable FK a `suppliers`, que ya existía para preventas), `Product::supplier()`, `StoreProductRequest`/`UpdateProductRequest` (`exists:suppliers,id`), `ProductResource` expone `supplier {id,name}`+`supplier_id`, `ProductController` lo persiste y eager-loadea. Frontend `ProductsPage`: mapa `proveedorIdByName`, mapeo de vuelta `proveedor: p.supplier?.name`, y **`handleSaveProduct` ahora resuelve/crea el id de categoría Y proveedor de forma síncrona ANTES de enviar** (`resolveCategoryId`/`resolveSupplierId`: si el nombre recién tecleado con "+" aún no está en el cache, lo crea on-the-fly) → arregla el bug de timing por el que la **categoría se perdía** (`onAddCategoria` era fire-and-forget; `categoriaIdByName.get()` daba null al guardar rápido). **(2) PRODUCTOS — drag & drop de imagen** en el modal (HTML5 nativo, sin librería; estado `isDragging` + `applyImageFile` compartido con el `<input file>`). **(3) CAJA — PRECIO SOCIO automático (decisión Joel):** al asignar un socio Tadaima (cliente con `external_member_id`, = los que viven en Supabase) los items pasan a **precio socio (nivel `b`)**; si se paga con **Tarjeta** bancaria revierten a normal (`a`) — la tienda absorbe la comisión, sin descuento; **preventa excluida** (usa anticipo, no priceLevel). `Mesa.customerIsSocio`; helper `repriceForSocio` (togglea a↔b, respeta overrides mayoristas c/d/e, deja en `a` si no hay `price_b`); enganchado en `setCustomer`/`clearCustomer`/`setPayment`/`selectTerminal`/`addToCart`/`addScanToCart` + reset en `clearCart` y los "cliente nuevo manual"; badge "Precio socio aplicado / Precio normal · tarjeta" en el panel de cobro. **(4) CLIENTES — fix "no se puede agregar socio":** al elegir un socio de Supabase, `createCustomer` reventaba contra el `unique` de `external_member_id` (si ya se había importado antes) o de `phone` nulo → toast "No se pudo asignar". `CustomerController::store` ahora hace **`updateOrCreate` por `external_member_id`** (idempotente); `StoreCustomerRequest`: phone `unique` con `whereNotNull` (varios nulos OK) y sin `unique` en `external_member_id`. `CustomerSocioUpsertTest` (3). **(5) RECIBO/CORTE — sale vertical:** los 3 puntos de impresión (`SellPage::doPrintTicket`, `SalesPage::printTicket`, `CashCloseSummaryModal::printCashCut`) ahora `@page{size:58mm auto;orientation:portrait}` (faltaba `orientation`). **(6) BODEGAS — fix rename no persistía (efecto colateral del rev `00089`):** `WarehouseResource` devolvía `name = store->name` cuando la bodega tenía tienda (cambio para selectores de Traslados) → renombrar una bodega "se guardaba" (toast OK) pero la UI mostraba SIEMPRE el nombre de la TIENDA. Ahora `name = $this->name` (real); `TransfersPage` (resúmenes origen/destino + proyección post-traslado) y el selector de `AdminPage` usan `store?.name ?? name` / `warehouseTypeLabel(type)` para seguir mostrando la tienda igual que antes; `ReportsPage` NO se tocó (usa su propio query con `warehouses.name`/`stores.name` separados). `WarehouseRenameTest` (2). **NOTA caché PWA:** QA en incógnito NUEVO o Cmd+Shift+R.)
> Actualizado: 2026-06-24 (**LIMPIEZA DE BD PARA HANDOFF AL CLIENTE + QA PREVIA.** Joel pidió dejar prod listo para que el cliente arranque de cero con un admin. **(0) QA previa (sin tocar datos):** suite backend completa **158 tests / 530 assertions verdes**; verificado por código + datos que el flujo "admin crea tienda/terminal/usuarios desde cero" NO truena: `StoreController::store` auto-crea las 2 bodegas (Exhibición `store` + Bodega `bodega`); el checkout valida métodos de pago contra el catálogo **GLOBAL** (`PaymentMethod::whereIn`), no `store_payment_methods` (probado: prod tenía 0 store_payment_methods + 99 ventas OK); el front carga métodos vía `GET /payment-methods` global; `CashRegisterService::open` **auto-crea la caja por usuario** (`firstOrCreate store_id+owner_user_id`, ADR-017) → no requiere caja pre-sembrada. **(1) Backup full** de prod vía `mysqldump --single-transaction` → `backups/tadaima_prod_PRE-CLEAN_2026-06-24_104056.sql` (220K, 60 tablas + datos, marcador de cierre OK). **(2) Limpieza:** `TRUNCATE` de las 60 tablas excepto `migrations` (`SET FOREIGN_KEY_CHECKS=0`), preservando el esquema deployado (NO `migrate:fresh`, cero riesgo de drift). **(3) Reseed** con `PierFreshSeeder`: 1 empresa (Tadaima), 3 roles (admin/gerente/cajero, guard `api`), 4 métodos de pago, **1 admin `Pier` <pier@tadaima.mx / [contraseña retirada del repo]>** (store_id null, can_view_cost true) — SIN tiendas/terminales/productos/ventas. **(4) Verificación:** estado prístino confirmado (companies=1, roles=3, payment_methods=4, users=1, model_has_roles=1, migrations=98; todo lo transaccional=0); **login real contra prod** `POST tadaima.poslite.com.mx/api/v1/auth/login` → **HTTP 200, success:true, roles:['admin'], token emitido** (502 inicial = cold start de Cloud Run). Tokens/sesiones de prueba limpiados → 0. **Sin cambios de código, sin deploy** (solo data en prod). El cliente entra como Pier y crea tienda → terminales → usuarios desde la UI.)
> Actualizado: 2026-06-22 (**SESIÓN GIT/MERGE + DEPLOY rev `tadaima-00089-7wm` — UNIFICACIÓN DE RAMAS Y CIERRE DEL TRABAJO DE PROD SIN COMMITEAR.** Diagnóstico inicial: el hermano (Ruben) "hacía pull y no veía los cambios" → la causa era que TODO el trabajo de prod rev `00083`→`00088` (Bodega/Exhibición, USD en caja, límite de preventa por cliente, cambio de contraseña, default proveedor/categoría) estaba **desplegado en prod pero SIN commitear** (solo working tree + imagen de Cloud Run), y además Joel (`dev/qa-handoff`) y Ruben (`develop`) estaban divergidos. **(1) Commit del working tree de prod** → `7677ef6` en `dev/qa-handoff` (67 archivos, escaneo de secretos limpio), pusheado. **(2) Merge `dev/qa-handoff` → `develop`** (`edca333`, backup en rama `backup/pre-merge-qa-into-develop-2026-06-22`): merge de 3 vías (base `bb62445`); ÚNICO conflicto `TransfersPage.tsx`; verificado que el resto auto-mergeó conservando AMBOS lados (el selector de usuario en Reportes de Ruben + el USD de Joel conviven, nada se perdió en silencio). `develop` ya contenía 26 commits nuevos de Ruben (reportes para gerentes, selector de usuario, transferencias/traslados para gerentes, reportes de ventas canceladas) que NO estaban en prod. **(3) Fix `TransfersPage.tsx`** (`3b2b7aa`): la versión de Ruben agrupaba traslados POR TIENDA (asumía 1 bodega/tienda) → incompatible con el modelo de 2 stocks y desalineada con su propio backend (que transfiere por `warehouse_id`); reescritos `availableOriginWarehouses`/`destinationWarehouses` a **nivel-bodega** (elige Bodega/Exhibición específica, etiquetas "Tienda · Bodega/Exhibición" vía `warehouseTypeLabel`) **CONSERVANDO el RBAC de gerentes de Ruben** (`canCompleteTransfer`, gerente origen completa/cancela) y el preview de items. El movimiento intra-tienda Bodega↔Exhibición sigue por `POST /inventory/move` (QuickStockModal), NO por Traslados. **(4) `develop` = RAMA OFICIAL** (decisión Joel); ambos trabajan ahí (Ruben: `git pull origin develop`). `dev/qa-handoff` queda como snapshot histórico; `main` sigue atrasada. **(5) Verificación prod-ready:** `vite build` OK; **155 tests backend** (515 assertions) incl. migraciones de ambos en DB fresca + `TransferRbacTest`; ~450 errores `tsc` PRE-EXISTENTES (exactOptionalPropertyTypes) en TODAS las ramas que NO bloquean prod (el Dockerfile usa `npx vite build`, salta tsc) — el fix NO introdujo errores nuevos (verificado por diff contra baseline). **(6) DEPLOY a prod `tadaima-00089-7wm`** vía `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, **sin Docker local** — pedido de Joel): respaldo previo de la config de Cloud Run (`--format=export`); deploy SIN flags de env para **PRESERVAR** las env/secrets → verificado **22/22 intactas** (APP_KEY, DB_PASSWORD, Supabase key, DB socket Cloud SQL, GCS, Sanctum); migraciones no-op (cero nuevas vs prod, diff vacío); health `/`=200 en 0.32s. **Este deploy subió a prod por PRIMERA VEZ los 26 commits de Ruben** → pendiente QA de esos módulos. **NOTA caché PWA:** QA en incógnito NUEVO o hard refresh.)
>
> Actualizado previo: 2026-06-20 (**SESIÓN QA EN VIVO — 6 DEPLOYS rev `00083`→`00088` (frontend+backend). Backend 155/155, `vite build` OK en cada paso. ⚠️ TODO desplegado vía `gcloud run deploy --source .` desde el working tree — el código NO está commiteado/pusheado (sigue solo local + en prod); backup del working tree en `backups/working-tree-pre-ruben-2026-06-19.tar.gz`. Joel prueba y avisa.** **(00083) Push del lote 06-17 (Bodega/Exhibición + límite preventa por cliente) — corrieron solas las 3 migraciones (enum `bodega`, backfill bodegas, `limit_per_customer`) + esta sesión:** (1) **Caja = CTA primario del nav** — movida del último lugar a la **2ª posición** (bajo Inicio) con la marca roja Tadaima SIEMPRE encendida; resto de items neutros (refactor `NavItemLink` en `Layout.tsx`). (2) **Cambiar contraseña self-service** en el menú del avatar (los 3 roles): `POST /auth/password` con verificación de contraseña ACTUAL (`Hash::check`, min 8, distinta) + `ChangePasswordModal` (toggle ver/ocultar, validación inline). **🔴 Fix de seguridad CRÍTICO de paso:** `UpdateUserRequest::authorize()` devolvía `true` sin guard → cualquier token podía cambiarle la contraseña a CUALQUIER usuario; ahora `UserController::update` solo deja a admin editar a otros y a un no-admin tocar su propia cuenta (sin auto-asignarse tienda/costo/estado). `ChangePasswordTest` (5). (3) **Tipo "Manga Nacional"** (antes "Libro / Manga", "Alta de Tomos", "Manga · Lote", tab "Tomos / Manga"); las UNIDADES siguen siendo "Tomos". (4) **Preventa: límite de retiro sugerido 10→7 días** (`PICKUP_DAYS_AFTER_ARRIVAL`). (5) **Caja: método de pago vuelve SIEMPRE a Efectivo tras cobrar** (reset en `clearCart`) + **dropdown de método crece al hover** (alto 44→60, ícono/texto, vuelve al salir). (6) **Merge selectivo de `origin/develop` (Ruben) — módulos Reportes/Traslados/Existencias:** `ReportsPage`, `TransfersPage`, `StockSearchPage` + backend ADITIVO (`product_type`/`product_id` en `SaleResource`/`SaleItemResource`/`PreSaleOrderItemResource` + eager-load en `PreSaleOrdersController`, backward-compatible, NO rompe Ventas/Caja → no hizo falta separar endpoints); `types.ts` mergeado a mano (sin perder bodega/preventa). Excluido: SellPage/SalesPage de Ruben (no-op + pisaría la sesión), package.json/lock (`motion` ya existía), `patch_reports_negative.js` (basura), LoginPage (logo). El ReportsPage de Ruben CONSERVÓ el polling 20s + preventa por fecha de pago de Joel. **(00084-00086) LÍMITE PREVENTA POR CLIENTE — diagnóstico y UX:** QA de Joel "me deja vender 2 veces" → investigado contra prod (API admin, solo lectura): **el feature SIEMPRE funcionó** (`reservedCountForCustomerIds` cuenta bien entre folios; test `test_per_customer_limit_blocks_when_exceeded` lo prueba con 2 POST separados) — **la causa real era que NINGÚN catálogo tenía `limit_per_customer` configurado (todos null = sin límite)**. Joel siempre probó en "Preventa Admin" (#1, null). Se pusieron #1 y #6 en límite 2 vía API para QA. Mejoras UX deployadas: (00084) chequeo en vivo del límite **al AGREGAR** la preventa al carrito (`addCatalogToCart` async, antes solo al asignar cliente/cobrar); (00085) **card deshabilitada + label rojo** en el modal de preventas (flujo cliente-primero); (00086) **banner rojo persistente en el carrito** — cubre el flujo real "clic catálogo → asignar cliente que ya pasó el tope" donde `confirmAssignCustomer` rechazaba la asignación con solo un toast (`customerLimitWarning`, visible aunque no se asigne, con X). **(00087) Alta de producto: placeholder "Elige categoría" / "Elige proveedor"** (antes el select sin opción vacía mostraba la 1ª aunque el valor fuera ""). **(00088) GUARDAR DÓLARES RECIBIDOS EN CAJA (pedido Joel — antes NO se guardaba, solo el MXN equivalente):** columnas nuevas `sales.cash_received_usd` + `sales.exchange_rate` (snapshot, ADR-015), migración corre sola; `CheckoutRequest`/`SalesController`/`CheckoutService` (threading a checkoutDirect→checkout) + `SaleResource`; 0 USD → null. Agregación en el Corte (`/reports/cash` suma `total_usd_received` por sesión + summary). **3 vistas:** (a) Historial/Ventas → chip verde "N USD" por ticket; (b) Corte → fila "Dólares recibidos" en pantalla + impreso; (c) Reporte del Día → tarjeta "Pago en efectivo" muestra "incluye N USD recibidos". `SaleUsdReceivedTest` (3). **NOTA caché PWA:** entre deploys el bundle viejo persiste; QA en incógnito NUEVO o Cmd+Shift+R.)
>
> Actualizado previo: 2026-06-17 (**SESIÓN BODEGA/EXHIBICIÓN + LÍMITE PREVENTA POR CLIENTE — TODO LOCAL, SIN deploy. Backend 147/147, `vite build` OK, 0 errores tsc nuevos (baseline 447 pre-existentes). Joel hace push + QA mañana.** [DEPLOYADO 2026-06-20 en rev 00083] Pendiente al deployar: corren solas 3 migraciones nuevas (enum `bodega`, backfill bodegas, `limit_per_customer`). **(A) MODELO DE 2 STOCKS POR TIENDA (decisión Joel):** cada tienda = **Exhibición** (`warehouses.type='store'`, el front, VENDIBLE en Caja) + **Bodega** (`type='bodega'` NUEVO, backstock atrás, NO vendible). Migración ALTER enum `warehouses.type` (+`'bodega'`, solo-MySQL en prod; el `create_warehouses` ya lo incluye para SQLite/fresh) + backfill idempotente que crea la Bodega (en 0) de cada tienda existente — el stock actual se queda en Exhibición → todo sigue vendible (cutover seguro, sin ventana de "nada vendible"). `StoreController::store` + seeder ahora crean los 2 almacenes; **quitado el `createWarehouse` duplicado de `StoresPage`** (bug: la alta por `/stores` creaba 2 Exhibiciones). `CheckoutService::reserveStock` vende SOLO de Exhibición (`where type='store'`); si falta avisa "hay N en bodega, muévelo". `SaleCancellationService::restoreInventory` regresa a Exhibición. **Endpoint nuevo `POST /inventory/move`** (Exhibición↔Bodega misma tienda, guard de tienda, `InventoryMovement` tipo transferencia). `ProductController` GET /products con `store_id` desglosa `stock_exhibicion`/`stock_bodega`; Caja (light) ve SOLO Exhibición + `stock_bodega` para el badge. Tests `BodegaExhibicionTest` (6). **Frontend:** Productos con columnas Exhibición/Bodega/Stock(suma) cuando hay tienda en scope; **`QuickStockModal` rediseñado** (pedidos de Joel iterando con screenshots): tienda en el HEADER (chip gerente / dropdown admin, scopea todo el modal), **TABS** "Existencias" (editor 2 columnas Exhibición|Bodega, input directo + Vaciar) y "Mover stock" (toggle de dirección Exhibición→Bodega / Bodega→Exhibición + preview "old → new" + el Mover GUARDA solo, optimista con rollback si truena, sin esperar refetch); badge "N en bodega · surtir" en el catálogo de Caja cuando Exhibición=0; `StoreStockBreakdown` muestra Exhib/Bodega; AdminPage Bodegas con opción Exhibición/Bodega/Central. Helper `lib/warehouse.ts` (labels/colores). **(B) PREVENTA — rename cosmético:** el "Stock" por tienda del catálogo (`store_limits.limit_qty`, el cupo por tienda) → **"Unidades por tienda"** en `NewPreSaleCatalogModal` (tab + label + total) y `PreSaleCatalogsPanel` (header) para no confundir con el stock real nuevo; el "Límite de unidades" global queda igual. **(C) LÍMITE DE UNIDADES POR CLIENTE EN PREVENTA (decisión Joel):** columna nueva `pre_sale_catalogs.limit_per_customer` (null=sin límite). Por catálogo e independiente (ej #34=5 y #35=3 no se suman); **de por vida** (cuenta folios pending+ready+delivered, NO cancelados; como al `arrived` ya no se vende preventa, el conteo cierra solo); **BLOQUEA** (422). Identidad amplia del cliente: mismo `id` ∥ teléfono normalizado(10díg) ∥ socio Tadaima `external_member_id` → registros duplicados de la misma persona cuentan juntos (la tarjeta TD es UNIQUE → en la práctica el teléfono es el que atrapa duplicados). `Customer::sameIdentityIds()` + `PreSaleCatalog::reservedCountForCustomer/Ids()` + validación en `PreSaleOrderService::createOrder` (tras el check de cupo-por-tienda). Endpoint `GET /pre-sale-catalogs/{id}/customer-usage?customer_id=` → `{used,limit,remaining}`. La venta del producto regular post-llegada (otro id) NO cuenta (se cuenta por `pre_sale_order_items.pre_sale_catalog_id`). Tests `PreSaleCustomerLimitTest` (7). **Frontend:** input "Límite por cliente" en el tab General del catálogo; Caja consulta `customer-usage` al asignar cliente (los 3 caminos: local, socio TD, cliente nuevo) y **bloquea con aviso** "ya tiene X/N de '...'" — el backend igual valida al cobrar. NO se reusó `preorder_limit` (es el tope global, otra semántica).)
>
> Actualizado previo: 2026-06-16 (**SESIÓN REPORTES — DEPLOY rev `tadaima-00082-7nj`.** (1) **Polling live en Reportes** (pedido de Joel: "que cargue rápido/live mientras esté en esta pantalla"): `refetchInterval: 20_000` (`LIVE_POLL_MS`, mismo ritmo que Ventas/Caja/Productos) en las 6 queries del Reporte (`salesReportQuery`, `salesListQuery`, `preSaleOrdersQuery`, `invQuery`, `topQuery`, `custQuery`). Cada query ya estaba `enabled` por tab → **solo la pestaña activa hace polling**, no las 4 a la vez; React Query pausa el intervalo en background (`refetchIntervalInBackground` default false) → live solo mientras se está EN la pantalla. Se mantiene `staleTime: 30s` + skeletons/indicador "Actualizando…" honestos → el refetch de fondo es invisible. (2) **Refactor de preventa en el Reporte (sin commitear de la sesión previa de hoy, se empaquetó en este deploy)**: `preSaleOrderToSyntheticSales` → `presalePaymentsInRange`; cuenta anticipos/liquidaciones por su FECHA DE PAGO espejando el filtro backend `payment_from`/`payment_to`. (3) **Deploy vía Cloud Build `gcloud run deploy tadaima --source . --region us-central1`** (Docker local NO estaba corriendo; `--source .` además **preserva** las env vars/secrets/Cloud SQL de Cloud Run — más seguro que `deploy.sh` que con `--set-env-vars` las reemplaza, causa del incidente Supabase del 06-15). Verificado en prod: Home `/`=200, `POST /api/v1/auth/login`=422 (backend vivo, Supabase preservado). Commit `d9a1503` en `dev/qa-handoff`. **Backend sin cambios** (frontend-only). **Nota:** quedan 4 errores `tsc -b` pre-existentes en `ReportsPage.tsx` (helpers de fecha + Popover, líneas 62/86/1399) que NO bloquean `vite build` ni runtime — pendiente limpieza opcional.)
>
> Actualizado previo: 2026-06-15 (QA) (**SESIÓN QA — 4 DEPLOYS rev `00078`→`00081` (frontend+backend) + FIX INFRA Supabase.** (1) **Puente Supabase de socios estaba CAÍDO en prod** (Clientes→buscar no traía socios): Cloud Run había perdido `TADAIMA_SUPABASE_URL`/`SERVICE_KEY` → el backend caía al stub (devolvía datos `@stub.tadaima.local`). Causa raíz: **bug de llave `}` en `deploy.sh`** (presente desde el commit inicial de Supabase `87ac7dd`, 2026-05-05) → la expansión se tragaba ambas vars en el patrón de `SANCTUM_STATEFUL_DOMAINS` y `--set-env-vars` (que REEMPLAZA todas) las borraba en cada deploy. Fix: `deploy.sh` corregido + service key movida a **Secret Manager** (`tadaima-supabase-service-key`, como APP_KEY/DB_PASSWORD) + IAM accessor a la SA de runtime; Cloud Run restaurado vía `--update-secrets` (rev `00078`). Verificado local+prod: socios reales (`q='ma'`→10). Ya NO se vuelve a perder en deploys. (2) **Logo Tadaima** en el sidebar del dashboard (imagen `tadaima-logo.jpeg` traída de `origin/develop` —commit de Ruben— con fallback a texto) — rev `00079`. (3) **Buscador de Caja no se recorta** (rev `00080`): el dropdown de resultados era `absolute left-0 right-0` y al achicarse el área de Caja recortaba las 3 columnas de precio (Normal/Socio/Mayorista); ahora `minWidth 620 + maxWidth 90vw + z-110` → ancho fijo, no se encoge con la caja. (4) **Liquidaciones de preventa ahora SÍ salen en el Reporte, por FECHA DE PAGO** (rev `00081`): el Reporte (de Ruben) solo leía `/sales` y perdía las liquidaciones (una liquidación sola no crea `Sale`; liquidar un folio existente no lo liga al sale de productos — `linked_sale_id` solo se pone al CREAR folio nuevo). Ahora cuenta los cobros de preventa **por pago** y por **fecha de pago** (anticipo y liquidación cada uno en su día); a las ventas reales se les vacía `pre_sale_orders` para no doblar el conteo. Backend: `/pre-sale-orders` acepta `payment_from`/`payment_to` (folios con un pago en el rango, por fecha de pago — trae liquidaciones del día aunque el folio se creara antes; antes filtraba por `created_at`). (5) **RBAC cajero — solo ve lo suyo en preventa** (rev `00081`): `/sales` y `/reports/cash` ya forzaban cajero a su `user_id`; faltaban los movimientos de preventa en la Lista de Ventas. `/pre-sale-orders` acepta `mine=1` (folios creados o cobrados por el usuario: `user_id` ∥ `payments.cashier_id`); SalesPage lo manda para cajero. **Opt-in**: Caja NO lo manda → el cajero sigue pudiendo liquidar folios de otros. (6) **Confirmado sin cambio:** el scan/búsqueda de Caja ya filtra por la tienda del usuario (`ProductController` `whereHas('inventory'...store_id)`). Suite backend **134/134** (+2 tests: payment-date filter, mine filter). Branch `dev/qa-handoff` y prod sincronizados en `d7a3784`.)
>
> Actualizado previo: 2026-06-15 (noche) (**SESIÓN UI MASCOTAS POKÉMON + GIT/MERGE RUBEN — LOCAL, sin deploy (Joel deploya manual con `gcloud run deploy tadaima --source . --region us-central1`).** (1) **Loaders Pikachu**: nuevo componente reutilizable `landing/src/components/ui/PikachuLoader.tsx` (gif `public/pikachu-loading.gif`, `image-rendering:pixelated`) reemplaza el spinner circular `Loader2` de `ProtectedRoute` → el loader principal al cargar páginas ahora es Pikachu corriendo. (2) **Caja cerrada**: el cuadro con icono `ShoppingBag` del estado sin sesión en `SellPage` ahora es Pikachu sobre Pokébola (`public/pikachu-caja.gif`) con glow rojo de marca. (3) **Fondo del carrito en Caja**: Charizard (`public/charizard-bg.gif`) detrás de la lista de items (`isolation:isolate` + `z-index:-1`, NO tapa filas); **baja con la cantidad de items** (`translateY(min(items*56,360))`); **nítido/visible sin items** (blur 0, opacity .95), **blur sutil con items** (blur 7px, opacity .18). **Efecto vuelo**: `td-charizard-in` (entra desde `-500`, overshoot, aterriza, 1 vez) + `td-charizard-hover` loop (baja `44px` y regresa a la base) — keyframes en `<style>` inline para NO tocar `glass.css`. (4) **FIX build**: Codex dejó SIN COMMITEAR un ternario roto en `SellPage.tsx` (`${requireCustomerFlash ? "..." }` sin rama `:`) que tronaba `vite build`; corregido con `: ""`. (5) **GIT — lote del día**: commit `9a61088` (sesión preventas + lote local de Codex Reportes/Cash/Dashboard) → push a **`origin/main`** (lo de Joel, ANTES del merge). Luego SOLO `ReportsPage.tsx` de Ruben (`origin/develop`, "Reporte Excel", frontend only, NO requiere backend) → commit `57dfdac` → push a **`origin/dev/qa-handoff`**. Backup previo: rama `backup/pre-ruben-merge-2026-06-15_175616` + tarball en `backups/`. **⚠️ Codex edita `SellPage.tsx` EN PARALELO (el archivo cambió varias veces entre lectura y edición) — riesgo de pisarse; coordinar.** **Las mascotas Pikachu/Charizard siguen SIN commitear.** **🔴 PENDIENTE: bloquear el LOGOUT / cierre de sesión cuando el usuario tiene CAJA ABIERTA** — no debe permitir salir si hay sesión de caja activa; primero cerrar corte (o avisar/confirmar).)
>
> Actualizado previo: 2026-06-15 (**SESIÓN QA PREVENTAS GERENTE + CANCELACIÓN EN VENTAS — LOCAL, SIN deploy. Backend 132/132.** (1) **Panel Catálogos de Preventa por tienda para el gerente**: la columna apretada `vendidos·entregados·límite` mostraba `sold_count` (= apartados+liquidados) como "vendidos" y confundía (un apartado contaba como venta) → **4 columnas limpias**: **Stock** (disponible/tope = `store_limits[tienda]` − `reserved_by_store[tienda]`; "Sin asignar" rojo si no hay entrada), **Apartados** (`reserved_by_store[tienda]`), **Liquidados** (`delivered_by_store[tienda]`); "Límite de unidades" (`preorder_limit` global) **OCULTO al gerente** (su límite real es el tope de Stock). Antes Apartados mostraba el GLOBAL → el gerente veía 27 (suma de 3 tiendas) cuando la suya tenía 1. (2) **Acciones → dropdown Radix** (`@radix-ui/react-dropdown-menu`) en vez de fila de 3-4 botones. (3) **Indicador de Stock en el modal** (tab General, junto a "Límite de unidades") verde/rojo + salto al tab Stock. (4) **Cancelación de preventa visible en Ventas**: la query de folios trae `cancelled`, se pinta fila roja distinta (`Ban`, −$reversado, "Cancelación") sin contaminar revenue/reportes (filtran por status). (5) **Backend**: `delivered_by_store` (espejo de `reserved_by_store`) y `cancelled_amount` (suma de `SaleCancellation.amount_refunded`; en full-cancel se borran payments → `paid_amount` inservible) en los resources; el index carga `deliveredOrderItems.order:id,store_id` y `cancellations`. Tests nuevos `delivered_by_store` + `cancelled_amount index`. (6) **Polling 20s** en el panel de Catálogos + `invalidateAfterSale` con `refetchType:'all'` en `preSaleCatalogs` (al cancelar en Caja, el panel del gerente se quedaba en 49 stale). **Este commit también empaqueta el lote local de Codex (Reportes/Cash/Dashboard, backend+front) que estaba sin commitear.** Estrategia de push: estado actual → `origin/main` (queda lo de Joel, ANTES del merge); luego se trae SOLO `ReportsPage.tsx` de Ruben (`origin/develop`, "Reporte Excel" — solo frontend, NO requiere backend) → `origin/dev/qa-handoff`.)
>
> Actualizado previo: 2026-06-13 (**SESIÓN QA RUBEN — 5 DEPLOYS rev `00073`→`00077`, SOLO frontend (landing); backend sin cambios desde 00072.** Verificado en prod tras cada deploy (Home 200, login 422). (1) **FIX stock de tomos no bajaba en Productos/Tomos** (rev `00073`): el tab Tomos lee la query `['mangas']` (distinta de `['products']`) y ni `invalidateAfterSale` ni `decrementProductStockInCaches` la tocaban → Existencias bajaba 5→4 (lee `['inventory']`) pero Tomos seguía en 5 (cache viejo, staleTime 5min). Ahora `invalidateAfterSale` invalida `['mangas']` y el optimista camina también ese cache (el id del tomo == `product_id`, mismo `decrementDeep`). Era cache, NO el backend (descuenta bien con `Inventory::decrement`). (2) **Historial del Día con max-height de viewport** (rev `00074`): nuevo hook `useViewportMaxHeight` (callback ref) mide el top real del contenedor vs `window.innerHeight` → topa la lista de tickets con scroll interno garantizado, sin depender solo de la cadena flex; reactivo a resize. (3) **Calendarios react-aria** (rev `00074`): nuevo `SingleDatePicker` (Calendar single, SIN rango) reemplaza los `<input type=date>` del catálogo de preventa — el "límite de retiro" usa `minValue = fecha de llegada` (deshabilita días anteriores a la llegada) y se habilita solo tras elegir la llegada; nuevo `DateRangePicker` (RangeCalendar 2 meses, estilo de Ventas, popover portea a body) reemplaza los inputs nativos del rango en `CortesModal` y `CashCutsPage`. (4) **Badge de restricción de pago** (rev `00075`): nuevo `PaymentRestrictionBadge` (ámbar **Solo Efectivo** / azul **Solo Tarjeta**) + helper `getPayRestriction` (deriva de `payment_restriction` + flags `allow_cash`/`allow_card`); pill GRANDE bajo el SKU en el catálogo de Caja (antes el catálogo no mostraba ninguna restricción) y reemplaza el "Solo Efectivo" suelto del carrito agregando además "Solo Tarjeta". (5) **Cancelación de preventa sin elección de modo** (rev `00076`): `CancelTicketModal` ya NO da 2 opciones — liquidada (delivered) → SOLO rollback (cancela la venta del día, folio vuelve a "Listo · Liquidar", regresa stock entregado, reversa solo el cobro de la liquidación, MANTIENE el anticipo); solo anticipo → cancelación completa (regresa anticipo + stock). Quitados los `ModeButton` + componente muerto; backend sin cambios (ya soportaba `liquidation_rollback`, ADR-016). (6) **Ocultar cancelar en preventas liquidadas** (rev `00077`): el botón de cancelar del historial solo aparece para folios con anticipo pendiente (pending/ready); en delivered/cancelled se oculta → una liquidación ya NO se puede cancelar. **NOTA — bug LOCAL de Ruben (no prod):** su SQLite tronaba al cerrar caja por `no such column: local_date` — no había corrido `php artisan migrate` en su DB local; prod (MySQL) ya tiene la columna desde 00072. Branch `dev/qa-handoff` y prod sincronizados en `269f503`.)
>
> Actualizado previo: 2026-06-12 (**DESPLEGADO rev `tadaima-00072-6bk` — TODO el lote acumulado 06-10→06-12 ya en prod + merge UI transferencias de Ruben.** Ver sesión en §11. (1) **Backup a `main`**: commit `0d0d8bd` con el lote completo (48 archivos) pusheado a `dev/qa-handoff` Y fast-forward a `main` ANTES de traer lo de Ruben; sacados del repo `pos-app/` (repo propio) y `backend/tadaimaposlite` (SQLite accidental) → `.gitignore`. (2) **Cherry-pick `e7e8e7b` de `origin/develop`** (Ruben, solo `TransfersPage.tsx`): solo admin/gerente entran a Transferencias, gerente solicita viendo stock de TODAS las tiendas, solo admin completa, cancela admin o gerente creador + responsive. SIN traer: commit `2146837` (logo en Layout+Login) — decisión pendiente de Joel. (3) **Backend de transfers alineado al flujo nuevo** (la UI sola habría tronado: `store()` daba 403 al gerente con origen ajeno; complete/cancel solo se bloqueaban en UI): cajero 403 al crear, gerente origen libre pero su tienda debe ser origen o destino, `complete()` admin-only, `cancel()` admin o gerente creador. `TransferRbacTest` (5). (4) **`local_date` en cortes**: la UI manda la fecha local al cerrar caja (`closeSession(amount, getTodayLocal())`), columna nueva `cash_register_sessions.local_date` (migración ya aplicada a prod), `/reports/cash` filtra por ella cuando existe (legacy/abiertas caen al traslape) — el corte de las 11:30pm ya NO se va al día siguiente; corte #17 backfileado a 06-11; fallback backend zona negocio. `CashReportRangeTest` +3. **Suite 129/129.** Verificado en prod: login ✓, `/transfers` 200, corte #17 sale en 06-11 y NO en 06-12, `cancelled_amount` en `/sales`, bundle nuevo con strings de Ruben, `/cortes` 200.)
>
> Actualizado previo: 2026-06-11/12 noche (**SESIÓN QA VENTAS/REPORTE + TZ TIJUANA — LOCAL, SIN deploy, se suma al lote pendiente. Backend 121/121 tests.** (1) **Fix calendario de rango en Ventas** (react-aria-components 1.18): el trigger era `<button>` nativo dentro de `DialogTrigger` y el press nunca llegaba (PressResponder solo lo consume el `Button` de la lib) → popover muerto + error en consola; ahora `AriaButton`. Popover con **bg sólido** `--td-popup-bg` (el glass se transparentaba sobre la tabla) y día activo con número centrado (`flex items-center justify-center`). **Loading al elegir rango**: spinner en el chip + "Actualizando…" en el footer del popover (`isFetching` de sales+preSales). (2) **Toast "Error al cargar datos financieros" arreglado**: con el polling de 20s un refetch de fondo fallido (red/sleep/timeout) disparaba el toast aunque hubiera data en pantalla; ahora solo avisa si la falla deja la pantalla SIN datos y dice QUÉ falló y por qué (mensaje del ApiError). (3) **Home del gerente rediseñado**: card de perfil del gerente (avatar editable + badge + tienda) arriba junto a Cajeros conectados, Cortes de hoy abajo; FUERA los 4 stats (Sesiones/Ventas/Entradas/Salidas — ya viven en Ventas/Reportes) y FUERA "Acciones rápidas" (el sidebar ya tiene Caja/Productos); `ActionCard` muerto eliminado. (4) **Tabla Tarjeta del Reporte = espejo del Excel de corte del gerente** (analizado `ejemplo corte Tadaima.xlsx`): columnas **Comisión** (repartida POR FILA desde el snapshot `commission_amount` — cada terminal su % p.ej. Banorte 6% vs 16%, pill con % efectivo), **IVA s/comisión** e **Venta real** = Venta − Comisión − IVA; **Utilidad de tarjeta corregida** = Venta real − Costo (antes no restaba comisión/IVA); fórmulas visibles en el subtítulo de Efectivo y Tarjeta; footer "Comisión terminal" con copy claro (el 16% es IVA SOBRE la comisión, no % de comisión). **IVA s/comisión editable en el header del Reporte** (chip ámbar, persiste en localStorage por dispositivo, recalcula tabla+exports al vuelo). Costo $0 guardado ahora también pinta ROJO + flag "sin costo" (antes solo null). (5) **Expand/colapso animado** de las tablas gemelas (Efectivo|Tarjeta y Apartados|Liquidaciones): botón ⛶ expande una a todo el ancho empujando la otra (transición `grid-template-columns` 0.45s); <xl se apilan y no aplica. (6) **TZ NEGOCIO → `America/Tijuana` (cierra #117, decisión Joel)**: a las 11pm Tijuana el "Hoy" brincaba de día (medianoche CDMX) y Ventas quedaba vacío; `BUSINESS_TZ` en `lib/date.ts` + backend `DateRange`/`config/app.business_timezone` (env `BUSINESS_TIMEZONE`). (7) **Fix filtro de Cortes (`/reports/cash`)**: comparaba `whereDate(opened_at)` en UTC crudo Y solo por fecha de apertura → corte nocturno desaparecía y una caja abierta varios días no salía; ahora rango zona-negocio→UTC + **TRASLAPE con la vida de la sesión** (`CashReportRangeTest` 3 tests: corte nocturno, cruza medianoche sale en ambos días, caja abierta de días sigue saliendo). (8) **Scroll del historial de Caja**: cadena de alturas explícita (`height:100%` + `minHeight:0`) + barra ROJA visible 10px (`.td-scroll-visible` en glass.css — la global de 5px parecía "sin scroll"); verificado EN VIVO con Playwright (lista 656px, 2,264px de contenido, scrollea). **Nuevo pendiente #135**: corte final debe sumar retiros de caja al efectivo total del día. **⚠️ TODO el lote backend sigue SIN deploy** — hasta deployar, los cortes/ventas cerca de medianoche se ven corridos 1h (front Tijuana vs prod CDMX).)
>
> Actualizado previo: 2026-06-12 madrugada (**SESIÓN QA CORTES + CANCELACIONES — LOCAL, SIN deploy, se suma al lote pendiente. Incluye BACKEND (118/118 tests).** Ver sesión en §11. (1) **Página "Cortes" (`/cortes`) en el menú** para cajero/gerente/admin (RBAC del backend en `/reports/cash`) con detalle INLINE expandible: resumen abrió/cerró/descuadre + tabla de TODOS los tickets del corte + preventa + movimientos + imprimir 58mm; pestaña "Cortes de Caja" removida de Reportes. (2) **Historial de Caja full-screen** (patrón catálogo) con buscador ticket/folio/cliente/producto/SKU/método. (3) **Fix IVA s/comisión:** `Number(null)=0` hacía que arrancara en 0 en vez de 16; input ahora se puede borrar (string local, placeholder 0) y el 0 no se persiste. (4) **Apartados del Reporte con Venta/Abono/Resta + Costo/Utilidad** (gate `canViewCost`, snapshot ADR-015, fórmulas visibles) en pantalla + print/PDF/Excel. (5) **Cancelaciones −$X simbólico:** `SaleResource` expone `cancelled_amount` + `cancelled_items` (la venta editada in-place queda en $0 y no decía cuánto se regresó) → Lista de Ventas e historial muestran **−$2,400 en rojo + detalle de lo cancelado** SIN tocar sumas (el total ya lo descuenta); fix KPI sección H que sumaba total=0. (6) Historial: label "Tarjeta" corto + botón cancelar OCULTO si hay pago tarjeta (regla 06-10, backend ya bloqueaba).)
>
> Actualizado previo: 2026-06-12 noche (**SESIÓN PERF + UX QA — todo LOCAL, SIN deploy, se suma al lote pendiente.** Ver sesión 2026-06-12 noche en §11. **(1) Veredicto NO Redux** (2 agentes: arquitecto + auditoría RQ): el dolor era latencia de Cloud Run (300ms–2s por refetch), no la librería; migrar costaría 12–20 días con riesgo alto. Palanca correcta: **escritura optimista al cache** — nuevo `lib/optimisticSale.ts` (`prependSaleToSalesCaches`, `prependPreSaleOrderToCaches`, `patchPreSaleOrderInCaches`, `decrementProductStockInCaches`): tras el POST exitoso la venta aparece en Ventas y el stock baja en Caja AL INSTANTE; la invalidación reconcilia en bg; sin rollback (solo se escribe lo confirmado). **(2) `invalidateAfterSale()` centralizada** (3 checkouts + cancelación + devolución usaban copias divergentes) + **fix gap: KPIs del Dashboard nunca se invalidaban** tras vender/cancelar/devolver. **(3) Polling casi-live 20s SOLO en ventana activa + tab enfocada** (opción `refetchIntervalMs` en hooks): Ventas (admin/gerente; cajero excluido — ya es optimista), Productos/Tomos por tab, panel Folios; cajero solo con modal Catálogo/Preventas ABIERTO. Indicadores de refetch solo con `isPlaceholderData` → el polling es invisible (la lista de Ventas se atenuaba y bloqueaba clicks en cada fetch). **(4) Validación inline tel/correo** (regex de `lib/validation.ts`) con label rojo + botón bloqueado en alta de cliente ×3: popup de Caja, form preventa, modal Clientes. **(5) Fix crash `hasCashOnly is not defined`** al abrir el menú de método de pago (variable fantasma desde 06-10) → ahora `itemAcceptsMethod` por opción (bloquea Tarjeta con items cash_only/preventa Y Efectivo con items solo-tarjeta). **(6) Footer Caja:** iconos por método (Banknote/CreditCard/ArrowLeftRight/DollarSign), terminal como icono compacto 📱+✓ verde / ⚠ ámbar (nombre en tooltip — antes apretaba todo), botón outlined "Buscar terminales" en el modal. **(7) Ticket formato clásico 2 líneas:** nombre / `cant × precio unit` + importe (antes "×2 $800" se leía como precio por pieza) — impreso 58mm + reimpresión + preview. **(8) Ventas:** método "Tarjeta débito/crédito" → display "Tarjeta" (`shortMethodName`). **(9) Reporte (tab renombrado, 2ª posición):** sub-tabs 5→3 — "Ventas" = Efectivo|Tarjeta 2 columnas y "Preventas" = 1·Apartados|2·Liquidaciones, títulos centrados; **desglose por P. Unit** (agrupación producto+fecha+precio unitario: mismo tomo a $400 y $1,000 = filas separadas); columna **Costo $0 + flag rojo "sin costo"** (también costo $0 guardado) + contador en footer; texto 12→14px; **paneles de altura FIJA** (`calc(100vh-430px)`, CSS puro) con body scroll y fila Total anclada al fondo en banda aparte (colgroup compartido + table-layout fixed → columnas alineadas, las 2 columnas terminan parejas); gate de costos `canViewCost` (admin ∥ flag — antes solo admin); subtítulos fuera; desc del reporte + Imprimir/Excel/PDF movidos AL FONDO. `vite build` OK en cada paso. Exports print/PDF/Excel sin tocar (siguen emitiendo las 5 tablas).)
>
> Sesión previa mismo día (referencia): (**SESIÓN QA EN VIVO gerente+cajero Macro — DEPLOY rev `tadaima-00071-6lt` + LOTE LOCAL PENDIENTE DE DEPLOY.** Ver sesión 2026-06-11/12 en §11. **Deployado en 00071:** (1) stock que no refrescaba — la devolución en Lista de Ventas solo invalidaba `sales` (ni products, ni inventory, ni historial) y NINGÚN flujo de venta/cancelación invalidaba `['inventory']` (Existencias) → invalidaciones agregadas en checkout×3, CancelTicketModal y handleReturn + polling 30s en el desglose por tienda; (2) `volume_number` en payload light (`ProductLightResource` + eager-load mangaDetails, `ProductLightVolumeTest` 2 tests) → pill "Tomo N" en catálogo de Caja, fila de búsqueda y Existencias; (3) cards sin foto compactos en catálogo de Caja (franja con badges en vez de cuadro 1:1, `CardMedia`); (4) tab Productos ya NO muestra mangas (GET /products trae todo y los tomos salían duplicados como producto normal); (5) staleTime catálogos productos/tomos 24h→**5min** (cross-máquina no hay invalidación; gerente creaba tomo y el cajero no lo veía hasta 24h). **PENDIENTE DE DEPLOY (working tree, sin commit):** (a) **FIX CRÍTICO heartbeat `TouchLastSeen`** — Carbon 3 hace diffs CON SIGNO → `$now->diffInSeconds($pasado)` negativo → el dedupe nunca re-escribía `last_seen_at` tras el primer touch + el middleware corría antes de `auth:sanctum` (user null con bearer) → "Cajeros conectados" SIEMPRE vacío (verificado contra prod); ahora toca después de `$next` (`TouchLastSeenTest` 2 tests); (b) Alta de Tomos exige stock (cada tomo pendiente cantidad>0 en ≥1 tienda; paso "Stock" en checklist — antes se creaban tomos sin existencias); (c) Precio Normal se autollena con Precio Público (sync hasta que el user lo edite a mano); (d) sidebar: chip **#tienda + iniciales + rol** (Cajero azul/Gerente ámbar/Admin rojo) bajo el logo para QA multi-ventana; (e) fix menú del avatar tapado por el Dashboard (aside z-10→z-20; las secciones del Dashboard son z-10 y venían después en el DOM). Backend **117/117 tests**. **QA aclarados (no eran bugs):** `gcentro@gmail.com` es gerente de tienda 3 Test1-Joel-Centro, NO de Macro → RBAC correcto al no ver cajas de tienda 4 (el gerente de Macro es `gmacro@gmail.com`); el tomo "creado como producto" era el duplicado visual del punto 4.)
>
> Sesión previa 2026-06-11 (referencia): (**SESIÓN QA + DEPLOY rev `tadaima-00069-c95`→`00070` — se deployó TODO lo acumulado de la sesión 06-10 + lo de hoy.** Backend 113/113 tests, `vite build` OK. Ver sesión 2026-06-11 en §11: preselección de tienda única en inventarios, toasts/skeletons honestos al crear producto, "Sin asignar + Avisar" en preventas de Caja (endpoint `presale-assign-alert`, fix gerente por `store_id`), fechas inteligentes y anticipo $100 en catálogo de preventa, labels Normal/Socio/Mayorista centralizados con colores en Caja, perf de Ventas (keepPreviousData + sin bloquear por products) y Preventas (debounce folios, staleTime catálogos 24h→2min), **fix crítico `reserved_by_store` aplanado por JsonResource (`array_values` en keys numéricas → cast `(object)`)**.)
>
> Sesión previa 2026-06-10 (referencia): (**SESIÓN GRANDE LOCAL — deployada el 2026-06-11.** Branch `dev/qa-handoff`. Backend 106/106 tests, `vite build` OK. **(1) Bug QA company_id:** usuarios creados por UI nacían con `company_id=NULL` → no podían crear tiendas/bodegas (422) ni ver settings reales. Fix: `UserController::store` deriva company del creador (o de la tienda) + migración backfill idempotente `2026_06_10_000001` (**YA aplicada a prod vía proxy** — los 8 usuarios quedaron company=1). Tests `UserCompanyDerivationTest`. **(2) Forms:** validación regex teléfono (10 díg, +52 opcional) y email en Nueva/Editar Sucursal y Nuevo/Editar Usuario (`lib/validation.ts` + vitest); listas de Usuarios y Sucursales con buscador + alto máximo + scroll (`ListSearchBar`/`LIST_SCROLL` reutilizables en `AdminPage`). **(3) MODELO DE ROLES (auditoría con 3 agentes + fixes):** gerente = TODO de SU tienda; admin = dropdown; cajero igual. **Guards server-side cross-tienda** (`User::canActOnStore` + `Controller::storeScopeError`, 403): ajuste de stock y movimientos de inventario (valida tienda de la BODEGA), manga-inventory, folios (crear con store_id del body validado + pagos/status/deliver/cancel), ventas (checkout directo, show, return, cancel). **Reportes anclados por rol** (`ReportsController::scopedStoreId`): sales/inventory/top-products/customers/pre-sales ignoran el store_id del request para no-admin (solo cash lo hacía; fail-closed sin tienda → -1). **Costos:** gate central `User::canViewCost()` (admin ∥ flag) usado por TODOS los resources — tapada fuga de `cost`/`margin_percent` en `PreSaleCatalogResource` (iba a cajeros) y `SaleItemResource`/`PreSaleOrderItemResource` ya respetan el flag. **Catálogo:** editar/borrar productos y mangas requiere admin/gerente (`adminOrManagerGateError`); cajero solo crea. **Gerente auto-costo (decisión Joel):** crear/promover gerente CON tienda → `can_view_cost=true` automático (admin lo revoca en Permisos de Precios); `GerenteAutoCostTest`. **UI:** TabPermisos sin la sección "Acceso a Precios por Tienda" (Existencias ya cubre stock cross-tienda); `PreSaleOrdersPanel` gerente SIN dropdown de tiendas (usaba `includes("admin"/"gerente")` frágil → helper `isAdmin` de permisos); `StoreContext` fail-closed (no-admin sin store_id ya NO ve todas las tiendas — pendiente del plan QA 06-08); `SellPage` isAdmin detecta owner/dueño. **Datos:** user 12 `gerenteMacro` reparado en prod → rol gerente + tienda Macro (2) + can_view_cost. Tests `StoreScopeEnforcementTest` (12). **(4) CRÍTICO QA RESUELTO — método de pago por producto:** los useMemo del catálogo de Caja NO mapeaban `allow_cash/allow_card` (la API sí los manda) → producto solo-efectivo se cobraba con Tarjeta. FE: mapeo en topProducts/products, `payBlocked` REAL (estaba muerto) vía `itemAcceptsMethod` en disabled de COBRAR + guard en `handleCheckout` (cubre atajos Enter). BE: `CheckoutService::assertPaymentMethodsAllowed` (clasifica por nombre vía `PaymentMethod::isCard()`; cubre pagos mixtos) → 422 aunque la UI falle (protege también a la app móvil). **(5) Tarjeta NO cancela/devuelve (decisión Joel — la tienda pierde la comisión):** `assertNoCardPayments` en `cancelSale` y `cancelPreSaleOrder` (full=todos los pagos; rollback=solo la liquidación) + bloqueado el endpoint legacy `POST /sales/{id}/return`. `PaymentRestrictionTest` (9). **(6) Auditoría de cancelaciones vs spec Joel: CUMPLE** — stock regresa (mov. `devolucion`), utilidad baja (edit-in-place), salida de caja con desglose en snapshot, cancelar anticipo LIBERA el cupo del catálogo (reservedCountForStore solo cuenta pending/ready), rollback de liquidación reversa SOLO el pago y el folio vuelve a `ready` (apartado NO se libera; stock físico se re-incrementa simétrico para re-liquidar). **(7) Cortes de caja DETALLADOS:** nuevo `GET /reports/cash/{session}/detail` (tickets con items+pagos+cancelado, cobros de preventa por cajero+ventana del corte, movimientos de caja; RBAC igual que cash) + `CashCloseSummaryModal` con sección "Desglose del corte" (sirve en Reportes→Cortes Y ventana Cortes de Caja) + impresión 58mm con desglose completo. **(8) Plan QA 06-08 5/5 COMPLETO:** scanner lock (causa real: `preventDefault` retroactivo es no-op → el código quedaba tipeado en el input y se re-procesaba; fix: limpiar input vía setter nativo + lock 500ms misma lectura), "restante por apartar" en tab Stock del catálogo (`reserved_by_store`), saldo restante en ticket de preventa (Total preventa/Anticipo/SALDO RESTANTE; liquidación = "$0 ✓ LIQUIDADO"; 3 sitios incl. reimpresión). **(9) UI Caja precios:** niveles 1/2/3 renombrados **Normal/Socio/Mayorista** (`PRICE_LEVEL_LABELS` central, pills del carrito incluidas) y el catálogo muestra **un row grande por nivel asignado** (antes labels de 8px). **Pendientes:** TZ #117, catálogo online C-E, SMTP, unificar helpers permisos restantes (SalesPage/ReportsPage inline + packages/permissions duplicado), exigir tienda al asignar rol gerente/cajero.)
>
> Actualizado: 2026-06-09 (**DESPLEGADO rev `tadaima-00068-8t2`** — **preventa en la Lista de Ventas + pre-warm de React Query Caja→Ventas.** (1) El tab **"Lista de Ventas"** (`SalesPage.tsx`) antes mostraba solo `/sales`; un **anticipo o liquidación standalone NO crea registro en `/sales`** (es un `pre_sale_order`) → era invisible. Ahora la lista **mezcla movimientos de preventa como filas**: **Anticipo** (folio `pending`/`ready`, badge ámbar) y **Liquidación** (folio `delivered`, badge verde), ordenadas por fecha junto a las ventas, expandibles (items + total/pagado/saldo), buscables por folio/cliente/método/producto. Nuevo componente `PreSaleMovementRow` + helper `getPreSaleMethodName`. **Sin doble conteo:** se excluyen folios con `linked_sale_id != null` (ya salen como hijas de su `SaleRow` en cobro mixto). Stats del header del tab y el contador incluyen los movimientos. (2) Backend `PreSaleOrdersController::index` ahora eager-loadea `payments.paymentMethod` → la fila muestra el método de pago real (no "—") sin N+1. (3) **React Query Caja→Ventas:** las 3 ramas del checkout (`SellPage.tsx`) pasaron de `invalidateQueries` default (`refetchType:'active'`, solo refetchea queries montadas → SalesPage desmontada solo se marcaba stale y al navegar se veía cache viejo ~1s) a **`refetchType:'all'`** en `sales.all`/`preSaleOrders.all` → la lista se pre-calienta en background desde Caja y al ir a Ventas ya está fresca. (4) `.gcloudignore`: excluidos ~560MB de basura local (`CSP_502m_app.pkg`, `everything-claude-code-main`, `tienda-T*`, zips) del contexto de Cloud Build. Verificado en prod: `/`=200, `/api/v1/auth/login`=422. **Decisión de producto resuelta:** la abierta "preventa en Lista de Ventas (by-design preventa≠venta)" — Joel decidió mostrarlas. **Sigue pendiente el plan QA de 5 fixes:** método de pago [CRÍTICO FE+BE], hardening StoreContext, saldo ticket preventa, restante por apartar, scanner lock.)
>
> Actualizado: 2026-06-08 (**SESIÓN DE ANÁLISIS QA — sin cambios de código, sin deploy.** Joel entregó 3 PDFs de QA (Admin, Gerente, Cajero). Análisis a fondo con agentes (arquitecto + exploradores) contra el código local de `dev/qa-handoff`. **Hallazgos:** (1) **PDF Admin = QA contra versión vieja**: los 6 bugs reportados (#106 selects ilegibles, #112 abrir caja, #118 generador de código, #119 costo librería, #121 precios D/E en modal de edición, #122 categorías/proveedores desde backend) **YA están fixeados y completos** en rev `00067`. NO requieren acción. (2) **CRÍTICO nuevo (Cajero): Caja vende con tarjeta un producto que solo acepta efectivo.** Causa raíz: los `useMemo` `topProducts` (`SellPage.tsx:402-431`) y `products` (`:504-530`) NO mapean `allow_cash`/`allow_card`/`payment_restriction` → `itemAcceptsMethod` (`:1483`) y `payBlocked` (`:1704`) siempre pasan; además `payBlocked` no está en el `disabled` del botón COBRAR (`~:5292`); y falta guard server-side en `CheckoutService`. (3) **Gerente Mario ve datos/cortes de Centro siendo de Macro = bug de DATOS, no de código.** El RBAC del backend filtra correcto por `user.store_id` (`SalesController::index:60-66`, `ReportsController::cash:211-223`, `CashRegisterController::activeSessions:90-95`, `UserController::online:39-44`). Mario tiene `users.store_id` apuntando a Centro → reasignar en BD. Agravante latente: `StoreContext.tsx:37` deja a un no-admin sin `store_id` ver TODAS las tiendas (endurecer). (4) Bugs FE menores nuevos: ticket de preventa sin saldo restante (`SellPage.tsx:~2340`), tab Stock del catálogo sin "restante por apartar" (`NewPreSaleCatalogModal.tsx`, dato `reserved_by_store` ya en API), scanner doble-conteo 1ª lectura (`useBarcodeScanner.ts`). El filtro por cajero en SalesPage YA existe (caveat: admin sin tienda no lo ve). **PLAN DE 5 FIXES armado y PENDIENTE de aplicar** (todo local): 1) método de pago [CRÍTICO, FE+BE], 2) hardening StoreContext [FE], 3) saldo ticket preventa [FE], 4) restante por apartar [FE], 5) scanner lock [FE]. **Decisiones abiertas de Joel:** preventa en "Lista de Ventas" del cajero (hoy by-design preventa≠venta), transferencias gerente elegir sucursal origen, buscar preventa por nombre de cliente.)
>
> Actualizado: 2026-06-05 (**DESPLEGADO rev `tadaima-00067-68l`** — todo lo de la sesión 2026-06-04/05 ya en prod (commit `73b0e4e`): caja por store_id, fix Clock, historial+TZ negocio, costo de librería, generador de código, categorías/proveedores desde backend, precios D/E, corte del gerente con 5 tablas tipo Excel + fecha, skeletons/perf en Productos/Preventas/Reportes, preview de impresión con preventa, toggle dólar⇄pesos. Login en prod verificado. **TODO pendiente: TZ por tienda (#117).** El bundle usa same-origin — el AVISO de `VITE_API_URL` en deploy.sh es cosmético.)
>
> Actualizado: 2026-06-04 (**probado en local contra prod vía proxy** antes del deploy 00067. 5 fixes de QA: (#112) **admin no podía abrir caja** — deadlock huevo-gallina: tras el reset no hay `cash_registers` y las tiendas creadas por UI solo crean warehouse, pero el front exigía caja pre-existente del dropdown → fix: **abrir por `store_id`**, el backend crea la caja personal al vuelo (ADR-017); (#113) **crash "Clock is not defined"** al abrir caja — icono lucide sin importar en el botón "Cortes"; hallazgo: el typecheck del landing usa `tsc --noEmit` sobre un tsconfig solo-`references` → **no chequea nada**, el correcto es `tsc -b`; (#114) **historial no mostraba ventas del día** — queryKey sin fecha + (#115) **"hoy" usaba la TZ del dispositivo** (Mac de Joel en Tijuana UTC-7 vs backend MX UTC-6) → ventas pasada la medianoche MX "desaparecían"; fix: anclar "hoy" a la TZ del negocio (`America/Mexico_City`) y meter la fecha en la queryKey; (#116) **historial abre instantáneo** (`keepPreviousData` + indicador sutil "actualizando"). **⚠️ TODO mañana:** decidir TZ negocio-fija vs TZ-por-tienda si abren en otra zona (#117). Setup local: backend con `.env.sqlitelocal`/SQLite o contra prod vía proxy; `.env` de prod intacto.)
>
> Actualizado: 2026-06-03 (**DESPLEGADO rev `tadaima-00066-szd`** — **backfill de bodegas + docs backend**: (1) **Tiendas legacy sin warehouse** — las 2 tiendas creadas por UI ANTES del fix 00065 quedaron sin su almacén `type='store'` (el auto-create solo aplica a tiendas nuevas) → seguían invisibles en alta de producto pese al deploy. Migración idempotente `2026_06_03_000001_backfill_missing_store_warehouses` crea la bodega faltante a toda tienda sin ella; corre sola en el arranque (entrypoint `migrate --force`). Verificado en logs de prod: migración DONE. Test `test_backfill_migration_creates_warehouse_for_legacy_stores` (creación + idempotencia). (2) **Docs para la IA del hermano**: `backend/AGENTS.md` (entrada: de qué trata el proyecto, stack, ADRs, cómo correr/test/deploy, **referencia completa de los ~110 endpoints** agrupados por dominio) + `backend/CLAUDE.md` → `@AGENTS.md`.) Previa rev `tadaima-00065-bwf` — **fixes QA Ruben/hermano (admin)**: (1) **selects ilegibles** — texto blanco sobre el fondo blanco del menú nativo del SO hacía invisibles roles/tiendas/etc. en los 15 `<select>` de la app; fix con regla CSS global `select option { background: var(--td-popup-bg); color: var(--td-text-hi) }` en `glass.css` (sirve light+dark). (2) **`assignRole` aditivo** → ahora sincroniza (borra + inserta en transacción): cambiar el rol ya no acumula admin+cajero. (3) **`/users/online` crasheaba** con `with('roles')` sobre un accessor (User NO tiene relación Eloquent `roles`, solo `getRolesAttribute`) → quitado el eager-load roto. (4) **Tienda nueva no aparecía en alta de producto** — el selector lista *warehouses*, no stores; el seeder crea 1 warehouse por tienda pero `StoreController::store` (alta UI) no lo hacía → tiendas creadas post-reset quedaban sin bodega. Fix: crear tienda ahora **auto-crea su warehouse `type='store'`** (en transacción) + frontend invalida `['warehouses']` al crear tienda. Tests nuevos: `UserRoleAssignmentTest` (2) + `test_create_store_auto_creates_default_store_warehouse`. 71/275 verdes. Confirmado: NO había bug de invalidación RQ ni de seed de roles.) Previa rev `tadaima-00063-gwt`: **corte del gerente en Reporte del Día**: IVA 16% sobre comisión de terminal (solo tarjeta; efectivo/transfer no tienen comisión → IVA 0), **tablas detalladas de preventa** (anticipos + liquidaciones por folio con utilidad REAL = venta − costo; `cost` admin-gated agregado a `PreSaleOrderItemResource`), **export a Excel** (.xlsx vía exceljs con import dinámico/chunk lazy), y **ventana de Cortes en Caja** (`CortesModal`, reúsa `CashCloseSummaryModal` + `/reports/cash`, RBAC por rol). También: **`pos-app` ahora es repo propio** `tadaima-app-pos` con docs de handoff (BACKEND_API, FASE_1_PLAN, RUBEN_WORKLOG). **Nota:** historial de sesiones anteriores a 2026-05-14 archivado en git history para mantener el log ligero.)
>
> Actualizado: 2026-06-02 (**App móvil reiniciada como `pos-app/`** — Expo SDK 56 standalone fuera del workspace npm, StyleSheet sin tailwind, sin router. **Login + Home funcionando** en Expo Go contra prod. La vieja `apps/mobile` (NativeWind) tronaba por hoisting del monorepo → archivada en `backups/apps-mobile-archivado-2026-06-02`.)
>
> Actualizado: 2026-05-30 (**DESPLEGADO rev `tadaima-00062-l6m`** + **PROD RESETEADA a cero para pruebas**: solo admin Pier <pier@tadaima.mx> + roles + métodos de pago base; sin tiendas/productos/ventas. Respaldo en `backups/tadaima_prod_2026-05-30_211356.sql` (local, gitignored). Incluye: **ADR-017 caja "una caja por persona"** + naming {usuario}·{tienda}, **guard de precios server-side**, fixes QA Ruben (stock al cancelar, gris, orden), y QA E2E. Login de Pier verificado en prod.)
>
> Actualizado: 2026-05-28 (sprint largo cierre del día: **ADR-016 Fases 1-4 COMPLETAS** (cancelación de ventas + log auditable + admin tab), Aceternity UI piloteado en Dashboard, refactor Caja a 2 columnas Square-style, presets cuadrados, USD híbrido refinado, historial → React Query persist + invalidate, default pesos por mesa, perf RQ acotada — quitado polling preventas y prefetch productos)

---

## ESTADO ACTUAL DEL PROYECTO (resumen rápido para nuevas sesiones)

| Componente | Estado | Notas |
|-----------|--------|-------|
| Backend API (Laravel) | ✅ En producción | revision **`tadaima-00089-7wm`** (2026-06-22: deploy de la rama UNIFICADA `develop` — todo el trabajo de prod 00083-00088 ya commiteado + los 26 commits de Ruben + fix de Traslados a nivel-bodega; env/secrets 22/22 preservadas, 155 tests backend OK, sin Docker local. Ver entrada 2026-06-22). Previa **`tadaima-00082-7nj`** (2026-06-16: deploy frontend-only — polling live 20s en Reportes + refactor preventa por fecha de pago en el Reporte; backend sin cambios desde 00081). Previa **`tadaima-00081-fxh`** (2026-06-15 QA: liquidaciones de preventa en el Reporte por FECHA DE PAGO —`/pre-sale-orders` con `payment_from`/`payment_to`— + RBAC cajero solo ve lo suyo en preventa —`mine=1`, `user_id`∥`payments.cashier_id`—; suite 134/134. Antes en esta sesión: rev `00078` restauró las env vars de Supabase en Cloud Run vía Secret Manager —`deploy.sh` tenía un bug de llave que las borraba—, `00079` logo del dashboard, `00080` dropdown del buscador de Caja). Previa **`tadaima-00077-qlh`** (2026-06-13: lote QA Ruben — SOLO frontend, backend sin cambios desde 00072: fix cache de tomos, calendarios react-aria en preventa/cortes, badges Solo Efectivo/Solo Tarjeta, cancelación de preventa determinística + ocultar cancelar en liquidadas). Previa **`tadaima-00072-6bk`** (2026-06-12: TODO el lote 06-10→06-12 deployado — Cortes en menú, capa optimista RQ, heartbeat, `local_date` en cortes, RBAC transfers alineado a UI de Ruben; backend 129/129). Previa `tadaima-00071-6lt` (2026-06-12: `volume_number` en payload light + fixes de invalidación de stock del frontend). Lote que incluyó: fix heartbeat `TouchLastSeen` (Cajeros conectados) + alta de tomos exige stock + precio Normal autollenado + chip sidebar + capa optimista RQ/polling 20s/validación clientes/ticket 2 líneas/Reporte fusionado (sesión 06-12 noche) **+ página Cortes en menú (`/cortes`, 3 roles) + historial Caja full-screen con buscador + fix IVA s/comisión (default 16) + Apartados con Venta/Resta/Costo/Utilidad + `cancelled_amount`/`cancelled_items` en SaleResource con −$X rojo simbólico en listas + tarjeta sin botón cancelar (sesión 06-12 madrugada — backend 118/118)**. Previa `tadaima-00070-bmp`/`00069` (2026-06-11, sesión QA preventas). Previa `tadaima-00067-68l` (2026-06-05, **sesión QA 2026-06-04/05**: caja por store_id, costo de librería derivado del margen, categorías/proveedores desde backend + category_id, corte del gerente con 5 tablas tipo Excel, fixes de impresión/historial de preventa). Previa `tadaima-00066-szd` (2026-06-03, **backfill de bodegas para tiendas legacy** vía migración idempotente + `backend/AGENTS.md` con referencia completa de endpoints para handoff). Previa `tadaima-00065-bwf` (2026-06-03, **alta de tienda auto-crea su warehouse `type='store'`**; `assignRole` sincroniza en vez de acumular; `/users/online` sin eager-load roto). Previa `tadaima-00063-gwt` (2026-06-03, expone `cost` admin-gated en preventas para utilidad real del corte). Previa `tadaima-00062-l6m` (2026-05-30, ADR-017 + guard de precios + fixes QA). **DB de prod RESETEADA a cero 2026-05-30** (solo admin Pier — fase de pruebas; respaldo previo en `backups/`). URL: tadaima-987277625193.us-central1.run.app. **`min-instances=1`** desde 2026-05-21 (~$8-10/mes, elimina cold starts de 5-37s). **ADR-015 (2026-05-22): cost_at_sale** — sale_items/pre_sale_order_items/layaways tienen columna `cost` snapped al INSERT. Reportes históricos inmutables aunque admin re-precie productos. **Cash session conflict (2026-05-25)**: `CashSessionConflictException` + `POST /cash/sessions/{id}/force-close` admin-only + `cash/registers` embed `active_session`. |
| Landing / Web (React) | ✅ En producción | Email folio, historial mixto, Tarjeta/Transferencia, checkout mixto. **Fix global de contraste en `<select>`** (`glass.css` → `select option/optgroup` con `--td-popup-bg`/`--td-text-hi`): el menú nativo del SO ya no muestra letra blanca sobre blanco en ningún selector (roles, tiendas, etc.). **ADR-014 (2026-05-18): client-authoritative cart**. Dashboard gerente con Cajeros conectados + Cortes de hoy. **Tab "Reporte del Día"** en /sales (admin/gerente) con secciones A-H + Imprimir + **PDF + Excel (.xlsx)**: incluye **IVA 16% sobre comisión** (solo tarjeta) y **tablas detalladas de preventa** (anticipos + liquidaciones con utilidad real, admin-only). **Ventana de Cortes** en Caja (botón "Cortes" → lista por rango + detalle, RBAC: cajero propios / gerente tienda / admin todo). **Helpers de fecha local** en `lib/date.ts` (`getTodayLocal`/`useTodayLocal`/`daysAgoLocal`/`toLocalYmd`) eliminan bug UTC stale en todos los filtros "Hoy". |
| App móvil (Expo) | 🟡 Login OK | **`pos-app/`** (Expo SDK 56, standalone FUERA del workspace, StyleSheet sin tailwind, sin router). Login + Home funcionando contra prod (2026-06-02). Falta paridad de features. La vieja `apps/mobile` (NativeWind) se archivó en `backups/` por hoisting hell del monorepo. |
| Deploy / Cloud Run | ✅ Operacional | `gcloud run deploy --source .`, región us-central1. Build remoto en Cloud Build (no requiere Docker local) |
| DB Producción | ✅ Operacional | MySQL `pos-lite-db` en us-west1, vía Cloud SQL Proxy en local o `DB_SOCKET` en Cloud Run |
| Bucket GCS | ✅ Configurado | `gs://tadaima-media`, FILESYSTEM_DISK=gcs en producción |
| Dominio custom | ✅ Activo | `tadaima.poslite.com.mx` mapeado a `tadaima` us-central1 |
| Loyalty Supabase | ✅ Activo en prod | `TADAIMA_SUPABASE_URL` + `SERVICE_KEY` configuradas en Cloud Run `tadaima` us-central1. Lookup de socios funciona end-to-end (verificado 2026-05-15) |
| Servicio duplicado | ✅ Borrado | `tadaima` us-west1 eliminado 2026-05-15. Solo queda `tadaima` us-central1 (real) y `pos` us-west1 (otro cliente) |

---

## BACKLOG PRIORIZADO — actualizado 2026-06-03

> Qué hay para trabajar, en orden de valor/impacto.

### ✅ Completado recientemente

| # | Área | Feature | Sesión |
|---|------|---------|--------|
| 154 | Caja | **El ticket sale directo, sin preguntar. DEPLOYADO rev `tadaima-00140-29m`** (bundle `index-UG8kbDdd.js`). El cliente pidió quitar el modal "¿Imprimir ticket?" que salía al cobrar: que el ticket se mande a imprimir solo. **Desactivado comentando, no borrando** — el JSX del modal (~L7500) queda intacto e inalcanzable, listo para revivir descomentando el bloque de `triggerPrintFlow`. **La trampa:** comentar únicamente `setShowPrintModal(true)` habría roto las ventas paralelas — `closePendingMesa()` (el que cierra Venta 2..5 tras cobrar) **vivía solo en los botones del modal**, así que sin modal esas mesas se quedarían abiertas para siempre. Por eso el flujo cae al camino de impresión directa, que sí lo llama. **Se ignora `tadaima_print_pref` a propósito:** un cajero que alguna vez marcó "no preguntar de nuevo" + OMITIR tiene `'never'` guardado y **hoy no imprime nada**; respetarlo dejaría esa caja sin tickets justo cuando el cliente los pidió. Se arregla en un solo lugar porque las 3 ramas de cobro (venta regular, liquidación de folio, anticipo mixto) pasan todas por `triggerPrintFlow`. **QA en navegador, contra el backend local:** sin modal; **una** ventana de ticket y **un** `print()` por venta (instrumentando `window.open` y `print` — se descartó el doble ticket); con `pref="never"` puesto a mano **igual imprime**; y cobrando desde una Venta 2 la mesa **se cierra sola** (`[CAJA PRINCIPAL]` → `+` → `[CAJA PRINCIPAL, VENTA 2]` → cobrar → `[CAJA PRINCIPAL]`). Cazado de paso en el QA: `addMesa` se niega a abrir mesa si la actual está vacía (por eso el primer intento del test no creaba la Venta 2 — era el test, no el código). Verificado en el bundle vivo: las únicas 2 lecturas de `tadaima_print_pref` que sobreviven están **dentro del JSX del modal** (la condición del link "Restablecer preferencia"), no en el flujo. vitest 114/114 · build OK · tsc en baseline 470 | 2026-07-20 |
| 153 | Caja | **El carrito ya no se queda con promos y precios muertos. DEPLOYADO rev `tadaima-00139-xtc`** (bundle `index-CEru5bqj.js`; verificado en vivo: "Cambiaron las promociones de", `cart-sync-promos`/`cart-sync-flags`, "El precio de", "fuera del catálogo", `ids:n,active:!0` en el bundle, y `GET /products?ids=1` → 401 = la ruta existe). Joel borró una promo 2x1 y creó una de mayoreo; **Caja siguió mostrando y cobrando con la borrada**. No era el cache de React Query (la invalidación del tab de Promos sí corre): **cada línea del carrito guarda una COPIA del producto** —con `active_promotions` adentro— persistida a localStorage por zustand, y **nada la refrescaba jamás**; la hidratación al montar solo renombra mesas y rellena `lineId`. **El bug real no es cosmético, es un callejón sin salida:** al cobrar el server recomputa con las promos vivas y rechaza (`"Los pagos (150) no coinciden con el total (200)"`), el handler invalida productos y pide "revisa el total y cobra de nuevo" — **pero el total nunca cambia porque la línea sigue congelada**. Única salida: borrar la línea y re-agregarla. **El mismo callejón existía con precios y era peor**: `assertPricesMatchCatalog` rechaza con "Precio $X fuera del catálogo" y `handleCheckoutError` **no tenía rama para ese mensaje** → toast genérico, sin refetch ni explicación. Decisión de Joel: la línea toma el precio nuevo sola, con aviso. **`lib/cartSync.ts` (nuevo, puro, 29 tests):** sincroniza promos, flags de pago y `price_a..e`. **Ausencia en el índice = no-op** (el pool encoge cuando el cajero borra la búsqueda: vaciar promas por "no lo encontré" sería peor que el bug). **`promoSignature` compara la MATEMÁTICA, no los ids** — una promo se edita conservando su id (−$100 → −$50) y comparando sets de ids ese cambio pasaría en silencio. Devuelve **la referencia de entrada** si nada cambió → bailout de React. **Excluye** líneas de preventa (`price_a` prorrateado / entregadas en $0 — resucitarles el precio de catálogo sería el peor caso) y el precio de las dañadas (lo gobierna `damagedPrice` y el server salta el guard); **incluye** los splits (padre e hija comparten `product.id`; excluir una las desincroniza contra el zip posicional del server). `active` NO se sincroniza: es **inobservable**, los 3 hooks mandan `active:true` y el controller filtra, así que un producto desactivado desaparece del payload y nunca llega como `false`. `stock` tampoco: churn constante y ya tiene su propia ruta de recuperación. **`?ids=` en `ProductController`:** el pool de Caja es `sort=top` capado a 200 — un ORDER BY, **no un filtro** — así que un producto de poca venta caía fuera y su snapshot no tenía contra qué compararse; sin esto el arreglo funcionaba "solo para los populares", justo lo que Joel no podía verificar con su producto de prueba. Hereda el `forStore()` del embed; **no se usó `ProductController::show`**, que carga `activePromotions` SIN scoping y traería promos de otras sucursales. **`lib/productAdapter.ts` (nuevo):** un solo `ProductLight → Product` con tipo de retorno anotado y **cero cast**. Los tres `as Product` que había son exactamente lo que dejó pasar campos faltantes en silencio: la ruta de búsqueda perdía `active_promotions` y **la de escaneo además `allow_cash`/`allow_card`/`product_type`** → un producto solo-efectivo escaneado fuera del top 200 **no disparaba el bloqueo de Caja** (el chequeo es `=== false` y llegaba `undefined`) y el rechazo aparecía hasta el checkout: **regresión viva de la restricción de pago de la rev 00138**. Quitar el cast destapó de inmediato un error real de `exactOptionalPropertyTypes` (resuelto con spreads condicionales, no con otro cast). **Bug de QA cazado en el navegador:** el aviso salía **3 veces** porque el efecto leía `mesasRef`, que se actualiza un commit más tarde, y las 3 queries que alimentan el índice resuelven en momentos distintos → las corridas 2 y 3 veían el carrito viejo. Fix: depender de `mesas` (el estado real) — no hay bucle porque la corrida extra ya no encuentra nada que cambiar — más ids fijos de toast. **`PromosPage`** usaba `["promos-products"]`, fuera del namespace `['products']`, así que ninguna invalidación la alcanzaba (dependía de su interval de 60s); el sufijo `'global'` de la key nueva evita colisionar con las de Caja, que sí van store-scoped (le daría promos de otras sucursales). **QA en navegador, flujo real por la UI (no por API):** $150 → **$200** solo, badge "Buen Fin 2026 · −$100", **un** aviso, y **cobro aceptado al primer intento**; el total viejo ($150) el server lo rechaza — que era el bucle. 40s moviendo cantidades: cero avisos, total quieto. Precio $150→$175: la línea lo toma con aviso ámbar y cobra. Tests **335/335** (+4) · vitest **114/114** (+29) · type-check en baseline (470, sin errores nuevos). **Hueco conocido:** editando desde OTRA máquina, Caja tarda hasta 60s o hasta que se enfoque la ventana; desde la misma es inmediato | 2026-07-19 |
| 152 | Promos / Caja | **Restricción de método de pago POR PROMO + fin del bloqueo mudo. DEPLOYADO rev `tadaima-00138-wz6`** (bundle `index-BaS4_8TY.js`; verificado en vivo: las 2 promos vivas convertidas a −$100 c/u — Buen Fin 2 pzas = −$200, Promo 3x2 3 pzas = −$300 —, `tiers` ya no viaja en el payload, y los marcadores de UI presentes). **Este deploy trajo también las migraciones del mayoreo (#151), que nunca habían corrido en prod.** Le piden a Joel que una promo pueda ser solo-efectivo o solo-tarjeta. Decisión suya: **BLOQUEA el cobro** igual que hoy lo hace la restricción del producto (no "se cae el descuento"), con aviso claro, y con una salida: **"Cobrar sin promo"** por línea. **Esa decisión evitó rehacer los motores**: como el bloqueo es *consumidor* del cálculo y nada retroalimenta el monto, NO hubo que meterle el método de pago a `recalculateSale`/`calculate`, ni canal de "promo rechazada", ni columna en `sale_items`, ni reordenar `CheckoutService` (con la alternativa descartada sí habría hecho falta todo eso). **Datos:** `allow_cash`/`allow_card` en `product_promotions`, espejo de `product_payment_methods`. **Guard backend:** `$calc` es local de `checkoutDirect()` y el guard corre en `checkout()` — otro método; lo que cruza es `$v2Lines`, que ya lleva `applied_promotion_id`, así que se **enriquece con los flags de la promo donde `$activePromos` ya está en memoria** (0 queries) y `assertPaymentMethodsAllowed` gana índice posicional. **Solo bloquea si la promo REALMENTE aplicó** (`applied_promotion_id != null`): la restricción es propiedad del beneficio otorgado, no del producto — con 1 pieza y un 2x1 que no disparó, no hay nada que restringir. `$v2Lines` es null en la ruta clásica (calc_version != 2) y ahí no restringir es correcto. **Validación** `promoPaymentConflictError()` en el CONTROLLER, no en el FormRequest, porque tiene que re-correr en cada update (los flags del producto cambian después de crear la promo): promo solo-efectivo sobre producto que no acepta efectivo = invendible, y ambos flags en false = nunca cobrable. La regla `boolean` no es cosmética: sin ella un `"false"` string llega a Eloquent, `(bool)"false" === true` y la restricción se guarda AL REVÉS. **FIN DEL BLOQUEO MUDO (lo de más valor):** el botón Cobrar se apagaba gris diciendo "Cobrar" sin decir por qué, y el único mensaje que lo explicaba vivía en el `onClick` — **inalcanzable, porque un botón `disabled` no dispara clic**. Ahora: label `"No se puede con {método}"` + `title`; **banner fijo SIN X** (el `customerLimitWarning` lleva X porque es un evento pasado; esto es una condición viva y cerrarla devolvería el estado mudo) que nombra al culpable y da la salida; `title` en las opciones deshabilitadas del menú (antes solo un triángulo de 11px); botón "Separar venta" **siempre visible** con bloqueo (antes se escondía justo en el carrito mixto = Caja muerta); auto-switch **simétrico y nombrando el producto** (la rama de escaneo cambiaba el método EN SILENCIO, y solo-tarjeta no disparaba nada en ninguna — importa porque cambiar de método dispara `repriceForSocio`, o sea mueve precios). **Simplificaciones:** se borró `payment_restriction` (string derivado, menos expresivo que los flags — no podía representar solo-tarjeta — y causa raíz del auto-switch asimétrico; queda solo como normalización en la frontera legacy); el `items.some(!itemAcceptsMethod)` que se recalculaba en 4 sitios con 4 copys distintos se colapsó en **un memo `blockedItems`**; los 2 badges ad-hoc por línea (uno ni cubría Transferencia) se fusionaron en uno derivado que además distingue producto de promo. Tests **331/331** (+9) · vitest 85/85 · QA en navegador: botón "NO SE PUEDE CON TARJETA", banner nombrando la promo, tooltip correcto en la opción deshabilitada, y "Cobrar sin promo" dejando el total en $450 exacto | 2026-07-18 |
| 151 | Promos | **Mayoreo — reemplaza "Descuento por cantidad". DEPLOYADO junto con #152 en rev `tadaima-00138-wz6`**. Joel pidió "a partir de N piezas, −$X a CADA una" (5 pzas = −$500, 7 = −$700, 10 = −$1,000). El tipo `qty_discount` existente hacía algo DISTINTO: cobraba **por grupo** (`tiers=[{qty:2,amount:100}]` = −$100 por cada par, y las piezas sueltas no recibían nada → 5 pzas daban −$200). Decisión de Joel: **reemplazar** (no un tercer tipo) y **un solo escalón**, sin escalera. **Se conserva el slug `qty_discount`** — cambió la matemática, no el identificador — para no migrar el `type` de las filas vivas ni tocar las uniones TS duplicadas en 4 archivos. **Datos:** columnas `min_qty` (smallint) + `discount_per_unit` (decimal 10,2 como todo el dinero; se descartó (10,4) porque divorciaría la etiqueta del cobro), en 2 migraciones separadas (esquema + backfill, precedente `2026_06_03_000001`). El backfill toma el `amount` viejo **TAL CUAL como descuento por pieza** (`per_unit = amount`, corregido 2026-07-23 tras revisión de Joel: él siempre leyó "2 → −$100" como −$100 a CADA una). Sus promas vivas por tanto descuentan MÁS que con el modelo por grupos — Buen Fin 2 pzas: $100 → **$200**; Promo 3x2 3 pzas: $100 → **$300** — y eso es lo buscado. La primera versión dividía (`amount/qty`) para "conservar el total"; se descartó porque además de no ser lo pedido, **ni siquiera lo conservaba**: 100 ÷ 3 = 33.33 y 3 pzas daban $99.99. Las **multi-escalón se PAUSAN y se loguean** en vez de convertirse mal (tomar el escalón menor parte a la mitad el descuento del mayor; tomar el mayor lo dispara — no hay conversión honesta). Idempotente por `whereNull('min_qty')`, no solo por la tabla migrations. **`tiers` NO se dropea de la DB** (hace real el `down()` y es el único rastro para reconfigurar las pausadas) pero **sí se quita del payload** de los 3 resources — dejarlo sería renderizar un precio con la matemática vieja. **Motor** (gemelos PHP/TS): `mayoreoAmount(minQty, perUnit, qty)` = `floor(qty) × perUnit` si `floor(qty) >= minQty`; `floor` en umbral Y multiplicador (la API acepta fraccionarios, media pieza no gana descuento), clamp al bruto con la qty REAL. **Dos bloqueadores cazados en la planeación:** (1) el `only(['name','buy_n','pay_m','tiers','priority'])` del controller (L65 y L109) habría dejado las columnas nuevas en NULL — promo que existe, se ve y **nunca descuenta, en silencio**; (2) `tiers=>prohibited` + `min_qty=>required` rompían pausar/reanudar desde un bundle rezagado (`toggleStatus` reenvía el objeto completo) → **presencia condicional por método** (`required` al crear, `sometimes` al actualizar) y `tiers` aceptado-e-ignorado. Se destapó además un bug latente: `update()` usaba `$request->promoType()` cuyo default es 'nxm', así que un PUT parcial comparaba contra el tipo equivocado. **UI:** el repetidor de escalones (con su tope de 5, `parsedTiers`, botón "Agregar escalón") se fue; quedan 2 inputs + ejemplo calculado en vivo. Pill roja **"Sin configurar"** con toggle deshabilitado para las que pausó el backfill (no hay pantalla de edición: se borran y se rehacen). `promoLabel` ahora dice **"3+ pzas −$50 c/u"** — el "c/u" corrige una deshonestidad viva: decía "2+ pzas −$100" cuando eran $100 por PAR. **Bug vivo arreglado:** `PromosPage` hardcodeaba `${buy_n}x${pay_m}` en 3 lugares (nombre del PNG, título del share y subtítulo del modal) → con las 2 promos `qty_discount` de prod imprimía literalmente **"Promo nullxnull"**; se colapsó también `promoDisplay`, la 4ª copia paralela de la lógica de etiquetas. Tests **322/322** (+9, incl. la migración: single→convertida, multi→pausada, idempotencia) · vitest 84/84 · QA en navegador: Caja mostró **$150 / $300 / $700** para 1/3/7 pzas y el pill "Promo 3+ pzas −$50 c/u". Riesgo de bundle viejo re-calibrado: el SW **no cachea el bundle** (`globPatterns: []`) y el server rechaza con 422 si el pago no cuadra con su recálculo → nunca cobra mal, a lo más "no me deja cobrar" durante el deploy | 2026-07-18 |
| 150 | Tienda Online | **Catálogo v5 — top manual arrastrable + previews de apariencia. DEPLOYADO rev `tadaima-00137-k94`** (bundle `index-C-H-ob7j.js`; verificado en vivo: `x-frame-options: SAMEORIGIN`, `PUT /catalog/featured-order` → 401 (existe), `catalog_position` en el payload público, los 5 marcadores de UI en el bundle, y `GalaxyBackground-D18vl-xx.js` 55.8 kB servido aparte con 0 ocurrencias de `galaxyfield` en el bundle principal). (1) **Top manual**: `featured` solo decía SI un producto sale primero; entre destacados mandaba `id DESC` y el admin no elegía el orden. Nueva columna `products.catalog_position` (nullable, **sin índice** a propósito: el ORDER BY va sobre la expresión `(catalog_position IS NULL)`, que MySQL no resuelve por índice, y el `whereExists` de stock ya impide el escaneo ordenado). Helper `applyCatalogOrder()` compartido por `publicCatalogGlobal` y `productFlags` → `orderByRaw('(products.catalog_position is null) asc')` + posición + featured + `id DESC` de cierre; el truco `IS NULL` es el portable (**`NULLS LAST` no existe en MySQL 8**) y el `id DESC` final garantiza orden TOTAL, que es lo que necesita el "Cargar más" acumulativo para no duplicar ni perder items. Endpoint `PUT /catalog/featured-order` con body `{order:[ids]}` (posición = índice), en **ruta aparte** de `product-flags/` porque `product-flags/reorder` chocaba con el binding implícito de `{product}`; filtra ids que ya perdieron la ★ y **devuelve la lista canónica** (el front reemplaza su estado con ella — toda la reconciliación necesaria para 2 pestañas, sin locks). Quitar la ★ limpia la posición (`wasChanged('featured')` + `forceFill`); `catalog_position` **NO va en `$fillable`** para que ningún `update($request->validated())` futuro la toque. (2) **UI**: botón "Ordenar" en el panel Productos → modo aparte con `Reorder.Group/Item` de **`motion/react`** (ya instalado y ya en el bundle del admin — **cero dependencias nuevas**; se desinstalaron `react-dnd`/`react-dnd-html5-backend`, huérfanas con cero imports). Guardado optimista en `onDragEnd` (NO en `onReorder`, que dispara decenas de veces durante el arrastre) con rollback al último orden confirmado. Carga **todas** las páginas de destacados antes de habilitar el arrastre: el PUT desacomoda lo no enviado, así que ordenar con media lista cargada borraría posiciones en silencio. Línea divisoria tras el puesto 20 contando solo filas con `in_public_catalog` (campo nuevo: `productFlags` no filtra por active/visible/stock, así que un destacado agotado sale ahí pero no en la tienda). (3) **La tienda abre con el top** aunque `default_sort` sea "Más nuevos" (si no, acomodar no se notaría); se autocorrige porque los acomodados sin stock no llegan en el payload. (4) **Preview antes de publicar**: modal con `<iframe>` a `/catalogo?preview_theme/_bg/_layout` (la página real, no una maqueta) + toggle escritorio/celular 390px. Requirió `docker/nginx.conf` **`X-Frame-Options: DENY` → `SAMEORIGIN`** — **verificado empíricamente contra el build**: con DENY el iframe carga 0 chars (preview en blanco en prod) y con SAMEORIGIN 219k; `vite dev` no manda ese header, así que el bug solo se veía en producción. `createPortal` a `<body>` **obligatorio**: `PanelCard` usa `backdrop-filter` (GLASS) y eso crea bloque contenedor para `fixed` — sin portal el modal se anclaba al panel (bug real encontrado en QA). (5) **Tira 16:9 en vivo** del fondo seleccionado (`ShaderBackground`/`GalaxyBackground` ganan `contained` + `ResizeObserver` sobre `clientWidth` en vez de `window.innerWidth`); una sola tira y no 3 miniaturas vivas porque el shader compone con `min(ancho,alto)` → a 200×56 mostraría un recorte distinto, mentiría igual que el gradiente falso pero gastando GPU. Tests **313/313** (+7) · vitest 83/83 · 0 errores tsc nuevos · chunk `GalaxyBackground-*.js` sigue fuera del bundle principal (verificado por grep) | 2026-07-18 |
| 149 | Tienda Online | **Catálogo v4 — 3 fondos × 3 layouts. DEPLOYADO rev `tadaima-00136-6kl`** (bundle `index-SIwynlDK.js`; API de prod ya expone `appearance.background/layout`; chunk `GalaxyBackground-DhAOIGq9.js` 55.8 kB servido aparte y ausente del bundle principal — verificado por grep). La apariencia pasa de un solo eje (tema) a **tres independientes que se combinan libremente**: color × fondo × diseño. **Fondos** (`catalog_background`): `shader` (la nebulosa de siempre), `gradient` (degradado quieto, nuevo `gradientBg` por tema porque tadaima tenía el `--cat-page-bg` liso) y `galaxy` (**GalaxyField** de la FX library de Joel, teñido con `galaxyColors` por tema). **Layouts** (`catalog_layout`): `classic`, `sidebar` (aside `hidden lg:block` + chips del header `lg:hidden` → en móvil cae al clásico, **una sola rama de render, cero JS de media query**) y `masonry` (CSS `columns`, `imageAspect="natural"` en ProductCard). Compat total: `background` sin configurar hereda `theme.defaultBackground`, así que lo publicado se ve idéntico. **3 huecos de GalaxyField resueltos en el wrapper** (`backgrounds/GalaxyBackground.tsx`): (1) no verifica WebGL y `ogl` deja `gl` en null sin lanzar → probe previo, si falla o hay reduced-motion no monta; (2) escuchaba `pointermove` sin `pointer-events:none` → **se comía los clics de las tarjetas**, ahora wrapper `aria-hidden` + `pointerEvents:none` (se sacrifica el parallax); (3) presupuesto móvil 10k estrellas/dpr 1.5. `React.lazy` obligatorio: `OnlineCatalogPage` es import **eager** en el router, un import estático metía `ogl` (55 kB) en el bundle de todos los cajeros → verificado chunk aparte `GalaxyBackground-*.js` 55.8 kB (17.4 gzip). Extraídos `CategoryList`, `ProductGrid`, `CatalogBody` + `CATALOG_CONTAINER` (el `max-w-5xl` estaba literal en 4 archivos). Admin: Apariencia con 3 pickers y **miniaturas de fondo teñidas con el tema activo** (elegir a ciegas era mala UX) + "Abrir tienda". MCP: `set_background`/`set_layout` (11 tools). Tests **306/306** (+2 whitelist) · vitest 83/83 · 0 errores tsc nuevos (baseline 461 igual con y sin cambios) | 2026-07-18 |
| 148 | Cancelaciones | **Ocultar cancelar en preventas liquidadas** — el botón de cancelar del historial solo sale en folios con anticipo pendiente (pending/ready); en delivered/cancelled se oculta (una liquidación ya no se puede cancelar). Deployado rev 00077 | 2026-06-13 |
| 147 | Cancelaciones | **Cancelación de preventa sin elección de modo** (`CancelTicketModal`) — liquidada → SOLO rollback (cancela la venta del día, mantiene el anticipo); solo anticipo → cancelación completa. Quitados los 2 `ModeButton` + componente muerto. Backend ya soportaba el modo (ADR-016). Deployado rev 00076 | 2026-06-13 |
| 146 | Caja/UX | **Badge de restricción de pago** (`PaymentRestrictionBadge` + `getPayRestriction`): Solo Efectivo (ámbar) / Solo Tarjeta (azul); pill grande bajo el SKU en el catálogo de Caja (antes no se mostraba) + carrito con "Solo Tarjeta" agregado. Deployado rev 00075 | 2026-06-13 |
| 145 | Cortes/UX | **DateRangePicker react-aria en Cortes** (`CortesModal` + `CashCutsPage`) reemplaza los `<input type=date>` nativos por el RangeCalendar (2 meses, estilo Ventas, popover a body). Deployado rev 00074 | 2026-06-13 |
| 144 | Preventa/UX | **SingleDatePicker react-aria en catálogo de preventa** — Calendar sin rango; el límite de retiro usa `minValue=llegada` (deshabilita días previos) y se habilita tras elegir la llegada. Deployado rev 00074 | 2026-06-13 |
| 143 | Caja/UX | **Historial del Día con max-height de viewport** (`useViewportMaxHeight`) — mide el top real vs `window.innerHeight` → scroll interno garantizado sin depender de la cadena flex. Deployado rev 00074 | 2026-06-13 |
| 142 | Perf/Data | **Fix cache de tomos no bajaba tras venta** — el tab Tomos lee `['mangas']`; `invalidateAfterSale` + el optimista ahora tocan ese cache (antes solo `['products']`/`['inventory']`). El backend sí descontaba. Deployado rev 00073 | 2026-06-13 |
| 141 | Reportes/Corte | **Tab "Reporte" (2ª pos) + sub-tabs fusionados** (Ventas = Efectivo\|Tarjeta y Preventas = Apartados\|Liquidaciones, 2 columnas títulos centrados) + **desglose por P. Unit** (producto+fecha+precio = filas separadas) + **Costo $0 + flag rojo "sin costo"** con contador en footer + paneles **altura fija** con Total anclado al fondo (parejo) + gate `canViewCost` + texto 14px + desc/acciones movidas abajo. Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 140 | Caja/Tickets/UX | **Ticket 2 líneas** (`cant × precio unit` + importe; antes "×2 $800" confundía) en impreso/reimpresión/preview + **fix crash `hasCashOnly`** (menú métodos de pago; ahora `itemAcceptsMethod` por opción) + iconos por método + terminal compacta ✓/⚠ + botón "Buscar terminales" + Ventas muestra "Tarjeta" (no "Tarjeta débito"). Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 139 | Clientes/Forms | **Validación inline tel/correo en alta de cliente ×3** (popup Caja, form preventa, modal Clientes): label rojo + borde + botón bloqueado; regex compartido `lib/validation.ts`. Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 138 | Perf/Data | **Polling casi-live 20s solo ventana activa + tab enfocada** (`refetchIntervalMs` opcional en hooks): Ventas admin/gerente, Productos/Tomos por tab, panel Folios, Caja solo con modal Catálogo/Preventas abierto. Indicadores solo con `isPlaceholderData` → polling invisible (la lista de Ventas se atenuaba/bloqueaba en cada fetch). Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 137 | Perf/Data | **Capa optimista post-checkout** (`lib/optimisticSale.ts`): venta/folio/liquidación/stock escritos directo al cache RQ tras el POST (visible al instante, refetch reconcilia) + **`invalidateAfterSale()` centralizada** (5 copias divergentes) + **fix: KPIs Dashboard nunca se invalidaban**. **Veredicto NO Redux** (latencia de red, no estado; 12–20 días de migración por nada). Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 134 | Dashboard/Presencia | **FIX CRÍTICO heartbeat `TouchLastSeen`** — Carbon 3 (diffs con signo) hacía que `last_seen_at` nunca se re-actualizara tras el primer write + el middleware corría antes de `auth:sanctum` (user null con bearer) → "Cajeros conectados" siempre vacío (verificado live contra prod). Toca después de `$next` + dedupe con `$previous->diffInSeconds($now)`. `TouchLastSeenTest` (2). Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 133 | Librería/UX | **Alta de Tomos exige stock** (cada tomo pendiente cantidad>0 en ≥1 tienda; paso "Stock" en checklist) + **Precio Normal se autollena con Precio Público** (sync hasta edición manual). Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 132 | Sidebar/UX | **Chip #tienda + iniciales + rol bajo el logo** (Cajero azul/Gerente ámbar/Admin rojo; tooltip = nombre completo) para QA multi-ventana + **fix menú del avatar tapado** por las secciones z-10 del Dashboard (aside z-10→z-20). Deployado rev 00072 (2026-06-12) | 2026-06-12 |
| 131 | Caja/Inventario | **Stock que no refrescaba al vender/cancelar/devolver** — devolución en Lista de Ventas solo invalidaba `sales`; ningún flujo invalidaba `['inventory']` (Existencias). Invalidaciones en checkout×3 + CancelTicketModal + handleReturn, polling 30s en desglose por tienda, staleTime catálogos 24h→5min (cross-máquina). Deployado rev 00071 | 2026-06-11 |
| 130 | Librería/Caja | **Pill "Tomo N"** en catálogo de Caja, búsqueda y Existencias (`volume_number` en `ProductLightResource`, `ProductLightVolumeTest`) + **cards sin foto compactos** (`CardMedia`) + **tab Productos ya no muestra mangas** (salían duplicados). Deployado rev 00071 | 2026-06-11 |
| 128 | Reportes/Corte gerente | **"Reporte del Día" rediseñado como corte detallado tipo Excel** — Joel: el gerente trabaja por PRODUCTO, no por ticket. Se quitó el resumen ejecutivo (KPIs/método/top/cajeros/cancelaciones) del tab y se reemplazó por **5 tablas simples agrupadas por producto con sub-tabs**, espejo del Excel de corte real: (1) Ventas normales efectivo/transfer, (2) Ventas con tarjeta, (3) Abonos preventa, (4) Preventa liquidación, (5) Preventa vencidas. Columnas Producto·Cantidad·Venta·Costo·Utilidad (Costo/Utilidad admin-only) + fila Total. Export **Excel/PDF/Imprimir** regenerados para emitir las 5 tablas tal cual. Visible admin+gerente (`canSeeFinancials`). Query de preventas ampliada a `pending,ready,delivered,expired` para alimentar tablas 4/5 (filteredPreSales re-filtra a pending/ready, no afecta otras vistas). Decisiones: venta→tarjeta si algún pago es tarjeta; abono repartido proporcional a venta del item; preventa usa `catalog.product_name` + `subtotal`. **Pendiente deploy** | 2026-06-04 |
| 127 | Reportes/Perf-UX | **Carga de Reportes: skeleton + staleTime + indicador sutil** — antes mostraba spinner centrado en CADA `isFetching` (parpadeaba aun con cache). Nuevo `ReportsSkeleton` (KPIs + bloque) que sale SOLO cuando no hay datos (1ª carga / cambio de filtro o tab); el refetch de fondo con datos en pantalla muestra "Actualizando…" en el botón sin tapar el contenido. `staleTime: 30s` en las 6 queries (ventas/inventario/productos/clientes/cortes) → revisitar tab dentro de 30s es instantáneo. **Pendiente deploy** | 2026-06-04 |
| 126 | Preventas/Perf-UX | **Carga de Preventas: skeleton + keepPreviousData** (mismo patrón que Productos #123) — los 4 paneles (Folios, Disponibles, Catálogos, Vencidos) mostraban spinner "Cargando…" en la 1ª carga. Nuevo `PreSalesSkeleton` (variantes `cards`/`rows`) reemplaza el spinner; `placeholderData: keepPreviousData` en `usePreSaleOrdersQuery`/`usePreSaleCatalogsQuery` → cambiar filtro/página/tienda no parpadea. Recargas siguientes ya eran instantáneas (cache 24h catálogos / 5min folios + IndexedDB). **Pendiente deploy** | 2026-06-04 |
| 124 | Ventas/Reportes/TZ | **Filtros de fecha de Ventas y Reportes anclados a zona del negocio** — Joel: "Ventas no cargó nada (eran las 11:50) y ni '7 días' trae la venta". Causa: `SalesPage` tenía su propio `localDateISO` con `new Date()` del DISPOSITIVO (Tijuana UTC-7 = 4-jun) en vez del helper de negocio; la venta del 5-jun (hora MX) quedaba en el FUTURO del rango (que terminaba "ayer") → ni "hoy" ni "7 días" la traían. Fix: `SalesPage` (presets today/week/month + activePreset) y `ReportsPage` (firstOfMonth + presets ayer/7/30/mes pasado/año) ahora usan `getTodayLocal`/`daysAgoLocal`/`toLocalYmd` (zona `America/Mexico_City`). Verificado: la venta del 5-jun aparece en "Hoy" y "7 días". Cierra el resto del riesgo de #115. **Pendiente deploy** | 2026-06-04 |
| 125 | Reportes/Dashboard/TZ | **Display y agrupación de fechas en zona del negocio** — además del filtro (#124), ReportsPage (a) agrupaba ventas por día con `.split("T")[0]` = fecha UTC → ventas de madrugada MX caían en el día equivocado del gráfico; ahora agrupa con `toLocalYmd` (MX). (b) `fmtDate`/`fmtTime`/tickets del día/sesiones renderizaban en zona del DISPOSITIVO; ahora con `timeZone: BUSINESS_TZ`. Mismo fix de display aplicado a `SalesPage` (`fmtDateTime`) y `DashboardPage` (timeAgo, "Abrió caja HH:MM", sesiones). `BUSINESS_TZ` ahora exportado de `lib/date.ts`. **Pendiente deploy** | 2026-06-04 |
| 123 | Productos/Perf-UX | **Carga de Productos: skeleton + prefetch de librerías** — la 1ª carga (sin cache) tapaba toda la página con un spinner full-screen "Cargando catálogo…" (lento contra el proxy de prod). Fix: (a) `ProductsSkeleton` que imita la estructura (toolbar/buscador/grid o tabla) → sensación de carga progresiva; (b) `placeholderData: keepPreviousData` en `useProductsQuery`/`useMangasQuery` → cambiar de tienda no parpadea; (c) **prefetch de tomos en background** (`enabled: tab==='tomos' || productsQuery.isSuccess`) → al dar clic en "Tomos" ya están en cache. Recargas siguientes ya eran instantáneas (cache 24h + IndexedDB). **Pendiente deploy** | 2026-06-04 |
| 122 | Productos/Catálogo | **Categorías y proveedores desde el backend (no hardcodeados)** — QA #2/#3: aparecían categorías ("Funko Pop, Naruto, Dragon Ball…") y proveedores ("Funko Corp, Panini…") que nadie creó, y una categoría nueva ("Pokemon TCG") no aparecía. Causa: `ProductsPage` tenía las listas HARDCODEADAS en `useState` y **nunca mandaba `category_id`** al guardar. Fix: `useQuery` a `/categories` + `/suppliers`, mapa nombre→id, `createCategory`/`createSupplier` al agregar (con invalidación), y `handleSaveProduct` ahora manda `category_id` en create+update. Proveedor queda cosmético (productos no tienen `supplier_id` en backend). Verificado: `/categories` ya devuelve "Pokemon TCG", `/suppliers` vacío. **Pendiente deploy** | 2026-06-04 |
| 121 | Productos/Precios | **Precios D y E en alta/edición de producto** — QA #4: faltaban 2 niveles de precio. El backend ya soporta `price_1..5`; el form solo exponía A/B/C. Agregados inputs Precio D/E + se mandan `price_4`/`price_5` en create+update + se muestran en el detalle. **Pendiente deploy** | 2026-06-04 |
| 119 | Librería/Costo | **Costo real de librería se guarda (derivado del margen)** — QA: al registrar/editar un tomo el costo quedaba NULL. Causa: el front manda `public_price`+`profit_margin_percent` pero `MangaController` guardaba `cost = data['cost'] ?? null` (nunca llega `cost`). El diseño original (migración `2026_04_09_000013`) ya calculaba `cost = public_price × (1−margen/100)` en backend; se perdió en la unificación a `products`. Fix: helper `MangaController::resolveCost` deriva y persiste el costo en store + update. Ahora lo leen caja, reportes de utilidad y el snapshot ADR-015. 2 tests `MangaCostTest` (store + recálculo en update). 76/76 PHPUnit. **Pendiente deploy** | 2026-06-04 |
| 118 | Productos/Librería | **Generador de código (sin lector) en alta de producto y tomos** — QA #5: el "auto generador de código" del producto normal no servía (usaba `mockSku` sin `type="button"` → podía submitear el form) y en librerías el icono de scan solo hacía `focus` (no generaba nada). Fix: helper compartido `lib/barcode.ts` (`generateBarcode` → 13 dígitos, prefijo interno "200"), botón con `type="button"` en SKU de producto + iconos de scan de `MangaBatchModal`/`MangaEditModal` ahora generan código. Útil para test sin scanner físico. **Pendiente deploy** | 2026-06-04 |
| 116 | Caja UX/Perf | **Historial del día abre instantáneo** — `useTodayHistorialQuery` con `placeholderData: keepPreviousData` (no blankea al cambiar de tienda/día) + spinner grande solo en primera carga sin cache; refresco en background se muestra como indicador sutil "actualizando" en el header (no tapa la lista). Pedido de Joel: "que quede en memoria y nomás cuando se actualice se vea un loading abajo". **Pendiente deploy** | 2026-06-04 |
| 115 | Fechas/TZ | **"Hoy" anclado a la zona del NEGOCIO (`America/Mexico_City`)** — `lib/date.ts` (`getTodayLocal`/`toLocalYmd`/`daysAgoLocal`) ahora calcula el día en la TZ del negocio vía `Intl.DateTimeFormat`, NO la del dispositivo. Antes usaba la TZ del navegador → un equipo en otra zona (Mac de Joel en Tijuana UTC-7 vs backend MX UTC-6) pedía el día anterior y una venta hecha pasada la medianoche MX "desaparecía" del historial. Ahora frontend y backend (`App\Support\DateRange`) siempre coinciden. **Pendiente deploy. ⚠️ Ver TODO de TZ en backlog** | 2026-06-04 |
| 114 | Caja/Historial | **Historial no mostraba ventas recién hechas (queryKey sin fecha)** — la key `['historial','today',storeId]` no incluía el día → al cruzar medianoche el cache persistido (IndexedDB) del día anterior enmascaraba el nuevo. Ahora la fecha local va en la key (`useTodayLocal`, reactivo a medianoche) → refetch fresco al cambiar de día. **Pendiente deploy** | 2026-06-04 |
| 113 | Caja/UI | **Crash "Clock is not defined" al abrir caja** — el botón "Cortes" (toolbar de Caja) usaba `<Clock>` de lucide sin importarlo → `ReferenceError` tumbaba todo el render de Caja. Agregado al import. **Hallazgo de fondo:** el typecheck del landing (`tsc --noEmit`) NO chequea nada porque el `tsconfig.json` solo tiene `references`; el comando correcto es `tsc -b`. Por eso un icono sin importar llegó a "prod". **Pendiente deploy** | 2026-06-04 |
| 112 | Caja | **Admin (y todos) no podían abrir caja — deadlock huevo-gallina** — tras el reset de prod no hay `cash_registers`, y las tiendas creadas por UI solo crean su warehouse (no caja). El frontend exigía elegir una caja pre-existente del dropdown → si la tienda no tenía caja, no se podía abrir. Fix: **abrir por `store_id`** (la UI siempre lo conoce) y el backend crea la caja personal `"{usuario}·{tienda}"` al vuelo (ADR-017, `firstOrCreate`). `register_id` queda como atajo opcional. Backend: `CashRegisterService::open(?registerId, cash, userId, ?storeId)` + `OpenCashSessionRequest` (`required_without`) + controller. Frontend: `openSession({storeId, registerId}, monto)`. +2 tests en `CashSessionConcurrencyTest` (abrir sin caja previa + validación). 76/76 PHPUnit. **Pendiente deploy** | 2026-06-04 |
| 111 | Docs/Handoff | **`backend/AGENTS.md` + `backend/CLAUDE.md`** — doc de entrada para la IA del hermano: de qué trata el proyecto, stack, ADRs (014/015/016/017 + guard de precios), cómo correr/test/deploy y **referencia completa de los ~110 endpoints** agrupados por dominio (generada de `routes/api.php`). `CLAUDE.md` → `@AGENTS.md` para auto-carga | 2026-06-03 |
| 110 | Tiendas/Inventario | **Backfill de bodegas para tiendas legacy** — el auto-create del 00065 solo cubre tiendas NUEVAS; las 2 creadas antes del fix quedaron sin warehouse `type='store'` → seguían invisibles en alta de producto pese al deploy. Migración idempotente `2026_06_03_000001` crea la bodega faltante a toda tienda sin ella (corre sola en arranque). Verificado en logs de prod. Test cubre creación + idempotencia | 2026-06-03 |
| 106 | QA/UI | **Selects ilegibles (fondo blanco + letra blanca)** — el menú nativo del SO pintaba los `<option>` con fondo blanco mientras heredaban el texto claro del input (`--td-input-text`) → roles y tiendas invisibles en los 15 `<select>` de la app. Fix con 1 regla CSS global `select option, select optgroup` en `glass.css` (legible en light y dark). Reportado por Ruben/hermano | 2026-06-03 |
| 107 | RBAC | **`assignRole` ahora sincroniza** — antes hacía INSERT idempotente sin borrar el rol previo → al cambiar de rol el usuario quedaba con ambos (admin+cajero). Ahora borra todos sus roles y reinserta el nuevo en transacción (el form solo permite 1 rol). Test `UserRoleAssignmentTest` | 2026-06-03 |
| 108 | Backend | **`/users/online` ya no crashea** — hacía `->with(['roles:id,name'])` pero `User` NO tiene relación Eloquent `roles` (solo el accessor `getRolesAttribute`) → `RelationNotFoundException` rompía "Cajeros conectados" del dashboard. Quitado el eager-load; el accessor ya entrega los datos. Test cubre el endpoint | 2026-06-03 |
| 109 | Tiendas/Inventario | **Alta de tienda auto-crea su bodega `type='store'`** — el selector de alta de producto lista *warehouses*, no stores; el seeder crea 1 warehouse por tienda pero `StoreController::store` (UI) no lo hacía → tiendas creadas post-reset no aparecían para asignar stock. Fix en transacción + frontend invalida `['warehouses']` al crear tienda. Test `test_create_store_auto_creates_default_store_warehouse`. **Descartado: NO había bug de invalidación RQ (ya funcionaba) ni de seed de roles** | 2026-06-03 |
| 101 | Reportes | **IVA 16% sobre comisión de terminal** en Reporte del Día (solo tarjeta; efectivo/transfer → IVA 0). Pantalla + impresión + PDF + Excel. Const `IVA_COMISION_RATE`, columna "IVA com." + KPI | 2026-06-03 |
| 102 | Reportes | **Tablas detalladas de preventa** (sección C) — anticipos + liquidaciones por folio, **utilidad REAL = venta − costo** (cost admin-gated agregado a `PreSaleOrderItemResource` + tipo en packages/api). Joel rechazó la fórmula del gerente (costo − abono) que inflaba utilidad | 2026-06-03 |
| 103 | Reportes | **Export a Excel (.xlsx)** del Reporte del Día — `exportDailyReportXlsx` con **import dinámico de exceljs** (chunk lazy, no infla bundle inicial) | 2026-06-03 |
| 104 | Caja | **Ventana de Cortes** (`CortesModal`) — botón "Cortes" en toolbar → lista cortes por rango + detalle (reúsa `CashCloseSummaryModal` + `/reports/cash`). RBAC backend: cajero propios / gerente tienda / admin todo. No requiere caja abierta | 2026-06-03 |
| 105 | App móvil | **`pos-app` repo propio** `git@github.com:joeldorado/tadaima-app-pos.git` (separado del monorepo) + docs de handoff: `BACKEND_API.md`, `FASE_1_PLAN.md`, `RUBEN_WORKLOG.md`. Login verificado contra prod | 2026-06-03 |
| — | — | _(Filas anteriores a 2026-05-14 archivadas — ver git history. Hitos clave preservados en ADRs §7 y arquitectura.)_ | — |
| 22 | Caja | **Fix admin "Sin tiendas asignadas"** — StoreContext defensivo | 2026-05-14 |
| 23 | Productos | **Fix 422 mensaje genérico** — toast con field errors de Laravel | 2026-05-14 |
| 24 | Productos | **Fix modal Productos↔Tomos/Mangas se cerraba** — modal fuera del fragmento | 2026-05-14 |
| 25 | Mangas | **Fix TypeError 'length' al ver inventario** — doble unwrap en getMangaInventory | 2026-05-14 |
| 26 | Preventas | **Swap anticipo/precio en columna catálogos** + copy dinámico toggle "Publicar ahora" | 2026-05-14 |
| 27 | Caja | **Imágenes en catálogo de productos** (ratio 1:1, objectFit contain) | 2026-05-14 |
| 28 | Caja | **Fix carrito no sincronizado en Caja 2+** — rollback optimistic en changeQty | 2026-05-14 |
| 29 | Caja | **Item de preventa muestra anticipo (no precio)** en lado derecho del carrito | 2026-05-14 |
| 30 | Permisos | **Permisos de costo se respetan** — gerente/cajero ven costos solo si admin activa flag | 2026-05-14 |
| 31 | Reports | **Ganancia bruta gateada por canViewCost** — no visible a usuarios sin permiso | 2026-05-14 |
| 32 | Loyalty | **Supabase activado en Cloud Run prod** — `TADAIMA_SUPABASE_URL` + `SERVICE_KEY` configuradas, lookup de socios funcional end-to-end | 2026-05-15 |
| 33 | Infra | **Borrado duplicado `tadaima` us-west1** — sin tráfico desde 2026-05-02, sin dominio. Solo queda servicio real us-central1 | 2026-05-15 |
| 34 | Preventas | **Eliminado flujo legacy de PreSalesPage** — tab "Gestión" removido, página reducida 2,172 → 110 líneas, borrados 8 modales/paneles legacy (`LiquidateModal`, `PreSalesOpsPanel`, `NewPreSaleModal`, `EditPreSaleModal`, `ArrivalModal`, `ProductFormModal`, `CreateProductFromPreSaleModal`, `AdminStoreFilter`), borrado `preSales.ts` de `packages/api` + 7 tipos legacy, borrado `lib/presales.ts`+test. Solo quedan Catálogos/Folios/Difusión. | 2026-05-15 |
| 35 | Backend | **Drop completo de esquema legacy `pre_sales`** en MySQL prod — tablas borradas: `pre_sales`, `pre_sale_items`, `pre_sale_payments`, `pre_sale_logs`. Borrado: `PreSalesController`, 4 modelos, 3 FormRequests, 3 Resources, `PreSaleService`, rutas `/pre-sales`, UNIONs legacy de `ReportsController` (sales+pre-sales), relación `Supplier::preSales()`. Migración `2026_05_15_000001_drop_legacy_pre_sales_tables`. 27/27 tests PHPUnit pasan. | 2026-05-15 |
| 37 | Caja | **Escaneo de folios y SKU en SellPage** — lector USB HID global (`useBarcodeScanner` hook con heurística de ráfaga rápida) + modal de cámara (`CameraScannerModal` con `html5-qrcode`, soporta QR + Code128 + EAN13). Routing automático: `PREV-\d+` → `searchByFolio`, SKU exacto → `addToCart`, sino → rellena input. | 2026-05-15 |
| 38 | RBAC | **Gating por rol en UI** — `lib/permisos.ts` extendido con `isAdmin/isManager/isCashier/primaryRole/canAccessPage/canEditProducts`. Nav lateral (`Layout.tsx`) ahora distingue 3 roles (antes admin vs todo). `ProtectedRoute` con prop `requiresPage` redirige a `/` si el rol no tiene acceso (router protege sales/products/transfers/clients/pre-sales/reports/settings/stores/admin). ProductsPage: cajero solo "Alta de Producto", no editar filas (`canEdit = admin\|gerente`). 18/18 tests permisos pasan, `vite build` ✓. | 2026-05-15 |
| 39 | Admin | **Borrar usuario desde UI** — `TabUsuarios` (`AdminPage.tsx`) ahora tiene botón Trash2 rojo al lado del Edit. Llama `deleteUser(id)` (soft-delete backend: `UserController::destroy` ya existía, desactiva sin borrar físicamente). Modal de confirmación con estilo glass del sistema (`AlertTriangle` rojo + nombre del usuario + descripción). Guard: el admin no puede borrarse a sí mismo (botón disabled + tooltip + toast si llega a dispararse). Durante request: botón Cancelar disabled, spinner en botón Eliminar. Cierra modal automáticamente al éxito. `vite build` ✓. | 2026-05-15 |
| 40 | Caja | **UX cliente reforzada en SellPage** — bloque “Paso 1 · Cliente de la preventa” en la misma zona superior, estado visual `Requerido/Cliente asignado`, tabs “Buscar existente / Dar de alta”, helper copy, resumen compacto del cliente (nombre/teléfono/correo) y espejo breve junto al total. Ticket y reimpresión ahora incluyen nombre + teléfono + correo cuando existan. | 2026-05-15 |
| 41 | Perf | **React Query + IndexedDB + multi-tab broadcast** — migración completa del data layer: `QueryClientProvider` global, IndexedDB persister (via `idb-keyval`) que sobrevive entre tabs/reloads, `BroadcastChannel` para sincronizar invalidaciones entre Caja 1/2/3/N. 15 hooks dedicados (`hooks/queries/`). Páginas migradas: Productos, Clientes, Reportes, Traslados, Inicio, Admin (6 tabs), Caja, Preventas (3 paneles), Ventas, Settings. Strategy: 24h productos/catálogos/TC, 60s folios, 30s default ventas/reportes/clientes. Polling eliminado (era cada 30s). Botones manuales "Sincronizar" en Caja, "Buscar nuevos" en Productos (gerente/cajero), "Actualizar" en Reportes. | 2026-05-15 |
| 42 | Perf | **Catálogo optimizado para 8000+ productos** — endpoint `GET /products?light=1` (`ProductLightResource`, ~60% menos payload), `?sort=top` (orden por sale_items últimos 30 días). Migración FULLTEXT index en `products(name, sku, barcode)` + `Product::scopeSearch` usa `MATCH AGAINST BOOLEAN MODE` con tokens prefijo cuando term ≥ 3 chars (fallback LIKE para SQLite y términos cortos). Búsqueda ~5-10ms vs ~200ms LIKE table scan. Patrón híbrido: top 200 prefetched al login (Layout), background pages 2-6 (1000 más) en `requestIdleCallback`, server search debounced 250ms, scanner USB hits backend directo sin debounce cuando SKU no está en cache. Tipo de cambio cache 24h, refetch explícito al `handleOpenCash` (cajero abre caja → fresh rate). Reducción de tráfico Cloud Run del orden 95-98% vs setup con polling. | 2026-05-15 |
| 43 | Caja | **ADR-014: client-authoritative cart** — refactor mayor: carrito vive 100% en memoria + localStorage (zustand snapshot), backend solo se entera al detonar el cobro. Endpoint `POST /sales` acepta `items[]` directos. Cero requests por `+`/`-`. Stock validado solo al cobrar (`reserveStock` con `lockForUpdate`). Si conflicto, auto-ajusta qty en UI y muestra toast. | 2026-05-18 |
| 44 | Backend | **Stock fixes críticos** — `reserveStock` ordena por `product_id` para evitar deadlock entre cajeros simultáneos. Validación nueva resta drafts open de otros cajeros + scoping por tienda (antes vendía a negativo). `checkStock` ahora filtra inventario por store del draft. | 2026-05-18 |
| 45 | Caja | **Dropdown UP método de pago** — grid 2×2 reemplazado por botón único del activo + menu hacia arriba con inactivos. Comisión oculta a no-admin (3 sitios). Terminal cambiable mientras Tarjeta activa. Total en USD prominente cuando Dólares + cambio bilingüe USD/MXN. Overlay full-screen bloqueante durante checkout. | 2026-05-18 |
| 46 | Caja | **Acceso rápido a Clientes** — modal del toolbar con buscador + tabla expandible (tickets/preventas). Botón "Cliente" toolbar con popup asignar (manual + scan TAD\d+ auto-detect socio Tadaima vía `lookupCardCode`). Form "+ Crear cliente nuevo" inline. Auto-abre popup al agregar preventa sin cliente. Cache RQ `useCustomersAllQuery` (1h, 500 clientes) con filtro client-side instantáneo + leyenda "Buscando en socios Tadaima..." cuando cae a Supabase. Nueva columna footer muestra datos del cliente asignado (📞 ✉️ 🏅 con iconos lucide). | 2026-05-18 |
| 47 | Perf | **Cache de imágenes 3 capas** — A: bucket GCS con `Cache-Control: max-age=31536000, immutable` (17 objetos existentes + futuras subidas vía `filesystems.php`). B: `vite-plugin-pwa` con Service Worker `CacheFirst` para `storage.googleapis.com/tadaima-media/*.{png,jpg,webp}` (2000 entries, 1 año). C: `loading="lazy" decoding="async"` en `ImageWithFallback` + `ProductThumb`. Cache busting automático vía filename hash. | 2026-05-18 |
| 48 | Caja | **Reducción de tráfico backend en Caja** — preventas (catalogs + orders) ahora cacheadas con `usePreSaleCatalogsQuery` + `usePreSaleOrdersQuery` (antes refetch en cada apertura del modal). Botones "Actualizar" granulares dentro de modales Catálogo y Preventas (en lugar del global del toolbar). Notificaciones polling apagado (no había escritores backend). Cliente popup busca local instantáneo + Supabase fallback. | 2026-05-18 |
| 49 | Caja | **UX polish del footer** — copy "Carrito" → "Venta" (consistente con POS profesionales). "Cancelar Venta" condicional (solo visible con items) ubicado junto a Escanear. Columna unificada Total+Dropdown (Col 1+2) + nueva columna cliente cuando hay asignado. Más espacio horizontal (`min-w-[300px]`). Botón "Buscar Preventa" del footer comentado (folio se carga via scanner o modal Preventas → Apartadas). Bloque "Cliente del Ticket" oculto en venta regular (visible solo en preventa). Warning "Quedan N disponibles" en items cuando stock ≤5. | 2026-05-18 |
| 50 | Reportes | **Filtro de fechas pro** — 7 presets (Hoy, Ayer, 7 días, 30 días, Este mes, Mes pasado, Este año), preset activo auto-detectado. Labels Inicio/Fin con icono Calendar dentro. Constraints `max={to}` y `min={from} max={today}` impiden rangos inválidos | 2026-05-18 |
| 51 | Preventas | **Imagen del producto en catálogo** — endpoint `POST/DELETE /pre-sale-catalogs/{id}/image` (5MB, GCS, borra previa). Resource expone `image_url`. Modal de catálogo con zona 140×140 (preview + cambiar/quitar). Thumbnail rápido visible en panel admin (lazy) y en CatalogCard de Caja (solo si tiene imagen, sin reservar espacio sin) + en items del carrito vía `addCatalogToCart` que propaga image | 2026-05-18 |
| 52 | Preventas | **Stock por tienda (cambio de schema)** — nueva tabla `pre_sale_catalog_store_limits` (`catalog_id`, `store_id`, `limit_qty`). Modelo + relación + helpers `limitForStore()` / `reservedCountForStore()`. Validación en `createOrder` respeta store_limits, fallback a `preorder_limit` global. Tab nuevo **"Stock"** en modal de catálogo: selector "Agregar tienda" (filtra ya asignadas) + qty editable inline (Editar/Eliminar) + footer suma. Migración `2026_05_18_000003` | 2026-05-18 |
| 53 | Preventas | **CatalogCard "Agotado"** — calcula `remaining = preorder_limit - reserved_count`, bloquea click y muestra badge rojo cuando ≤0. Botones de precio individuales disabled. `openPreSalesModal` invalida preSaleCatalogs+preSaleOrders al abrir → reserved_count fresh. `handleCheckoutError` parsea error de preventa y auto-ajusta qty del item (preserva proporción del depositAmount) | 2026-05-18 |
| 54 | Caja | **Bug crítico stock global vs por tienda** — `useProductsLightQuery(activeStore?.id)` (antes `null`). El endpoint `/products?light=1` retornaba stock global cuando no se mandaba `store_id`, así que UI mostraba 10 y backend rechazaba con "0 disponible" en otra tienda. Fix también aplicado a `useProductsSearchQuery`, `useBackgroundProductsPrefetch` y scanner directo. Auto-invalida `products.all` al abrir modal Catálogo → siempre stock fresh | 2026-05-18 |
| 55 | Caja | **Idempotencia addCatalogToCart** — doble click en catálogo ya no duplica fila; suma quantity + acumula depositAmount. Respeta preorder_limit | 2026-05-18 |
| 56 | Productos | **Modal QuickStockModal** — botón "📦 Stock" en columna acciones (tabla) y flotante en grid card (hover). Selector "Agregar tienda" + qty + edit inline + 🗑. Diff vs estado inicial al guardar → PUT por cada cambio en paralelo (registra movimiento de ajuste en backend). Reusa endpoint existente `PUT /inventory/{productId}/{warehouseId}` | 2026-05-18 |
| 57 | Productos / Avisos | **Avisos de stock RBAC + detalle solo lectura para cajero** — `ProductsPage` ahora permite a cajero abrir detalle de `Productos` y `Tomos/Librerías` sin editar (nombre, foto, código, categoría/editorial/género/volumen, precios, métodos de pago, pieza única, stock de su tienda). Acción rápida `Avisar`: cajero notifica a gerente de su tienda + admins; gerente notifica solo a admins. Backend `POST /notifications/stock-alert` hace upsert por `store + product + recipient` para actualizar stock/mensaje y evitar duplicados. UI pinta el botón en verde `Avisado` después de enviar. | 2026-05-21 |
| 58 | Dashboard | **Dashboard del gerente** — secciones "Cajeros conectados · [tienda]" (avatar + tiempo + badge "En caja #N" + dot verde) y "Cortes de hoy · [tienda]" (4 KPIs: Sesiones/Ventas/Entradas/Salidas + lista expandible). Unión de `/users/online` (filtrado a rol cajero) + sesiones abiertas hoy → presencia robusta incluso con tabs en background (timer del heartbeat throttled). Click en sesión abre `CashCloseSummaryModal` (reusable). Auto-refresh 30s + botón manual. KPIs admin se ocultan para gerente (repetitivos con las secciones nuevas), queries deshabilitadas para ahorrar 3 requests por carga. | 2026-05-22 |
| 59 | RBAC | **Restricciones de menú gerente** — ocultos del nav: "Tiendas" (gestiona solo la suya), "Reportes" (info financiera global solo admin). Tab "Catálogos" en Preventas ahora solo admin (data maestra de proveedor); gerente ve "Disponibles" (read-only). Defensa en profundidad: `PAGE_ACCESS` + `NAV_BY_ROLE` + `ProtectedRoute requiresPage` redirige a `/` si tipea URL directa. | 2026-05-22 |
| 60 | Productos | **Stock limit a tienda del gerente** — `QuickStockModal` y tab Inventario de `MangaEditModal` ahora filtran warehouses a `user.store_id` cuando no es admin. Si solo hay 1 tienda asignada: select preseleccionado y deshabilitado con icono 🔒. Stock de otras tiendas no entra al state → no se renderiza ni se manda en el diff al guardar. | 2026-05-22 |
| 61 | Auditoría | **Logs de mutaciones product/manga/inventory** — migración `2026_05_22_000001_extend_system_logs_with_entity_and_meta` agrega `entity_type` + `entity_id` (indexed) + `meta` JSON a `system_logs`. Helper `SystemLog::write($action, $description, $userId?, $entityType?, $entityId?, $meta?)` usa `Auth::id()` automático. Inserciones inyectadas en `ProductController` (store/update/destroy/forceDestroy con diff de campos), `MangaController` (store/update/deactivated/deleted con diff incluyendo detalles), `InventoryController::update` (ajuste con `{old, new, delta}`). Tablas de log dedicadas son out of scope — `system_logs` es genérica para futuras entidades (clientes, traslados, etc.). UI para visualizar pendiente — solo escritura por ahora. | 2026-05-22 |
| 62 | Reporte | **Tab "Reporte del Día" en /sales** — accesible para admin/gerente. 6 secciones: A) Resumen ejecutivo (ventas brutas, descuentos, neto, comisión terminal, ticket promedio, TC del día), B) Desglose por método de pago con comisión + neto, C) Preventas (anticipos cobrados vs liquidaciones), D) Movimientos de caja (apertura, entradas, salidas, esperado, declarado, descuadre — usa `/reports/cash`), E) Top 10 productos, F) Tabla por cajero (tickets/cobrado/comisión/neto/descuadre — cruza con sesiones). Ganancia Bruta (sección extra) SOLO admin con margen %, banner ámbar si productos sin cost. Botones Imprimir (HTML print-friendly) + Exportar PDF (jsPDF + autoTable). KPI row admin (Ingresos/Por Cobrar/Tot/Arts) oculto para gerente. Tab "Flujo de Caja Semanal" reubicado como tab. Tab "Por Producto" + "Lista de Ventas" con scroll interno (`max-h: 60vh`). Columna "Vendedor" en cada fila con icono User. | 2026-05-22 |
| 63 | Backend | **`SaleResource` expone `user: {id, name}`** — `SalesController::index/show` eager-load `user:id,name`. Frontend `SaleDetail.user` mostrado en lista de ventas para que gerente vea quién vendió cada ticket. RBAC del backend ya scopea ventas a tienda del gerente. | 2026-05-22 |
| 64 | Backend | **ADR-015: cost_at_sale (snap del costo al INSERT)** — 3 migraciones nuevas: `sale_items.cost`, `pre_sale_order_items.cost`, `layaways.cost` (decimal 12,2 nullable). 5 write paths inyectados: `CheckoutService::checkout` snap de `$draftItem->product?->cost` (eager-loaded, sin query extra), `CheckoutService::checkoutDirect` hereda via delegación, `PreSaleOrderService::createOrder` snap del `products.cost` si vinculado, fallback `catalog.cost` si pre-arrival, `LayawayService::create` snap al apartar (momento contable correcto), `LayawayService::deliver` propaga `layaway.cost` al `sale_items.cost` resultante (cadena de snaps). Read paths: `SaleItemResource` expone `item.cost` admin-gated; legacy `product.cost` queda como fallback. Frontend `dailyReport.gananciaBruta` prioriza `item.cost ?? item.product?.cost`. 10 tests TDD nuevos (`CheckoutCostSnapshotTest` + `PreSaleOrderCostSnapshotTest` + `LayawayCostSnapshotTest`) protegen invariante load-bearing: mutar `products.cost` después de la venta NO afecta `sale_items.cost`. 40/40 tests pasan. Fix lateral: migración legacy `drop_legacy_pre_sales_tables` ahora limpia FK `payments.pre_sale_id → pre_sales` también en SQLite (antes solo MySQL). | 2026-05-22 |
| 65 | UX | **Helpers de fecha local** (`lib/date.ts`) — `getTodayLocal()`, `toLocalYmd(Date)`, `useTodayLocal()` (hook con setInterval 60s detecta cambio de día), `daysAgoLocal(n)`. Reemplazan 7 usos del patrón `new Date().toISOString().split("T")[0]` que daba el día siguiente para usuarios MX (UTC-6) después de 6pm hora local. También arregla "tab abierta cruzando medianoche queda stale". Aplicado en: `DashboardPage` (KPIs admin + Cortes gerente reactivos), `SalesPage` (Reporte del Día), `ReportsPage` (today + 7 presets: Ayer/7 días/30 días/Este mes/Mes pasado/Este año), `SellPage` (min del input fecha de apartado). | 2026-05-22 |
| 66 | Mangas | **Margen % siempre visible** en MangaEditModal y MangaBatchModal (tab Precios). Antes gateado por `canViewCost`. Decisión Joel 2026-05-25: en librería el cost se deriva del margen sobre precio público y todos los roles que abren el modal (admin+gerente) necesitan ver/editar ese cálculo. NO afecta productos regulares. | 2026-05-25 |
| 67 | Caja | **OpenSessionConflictModal** — 409 estructurado al abrir caja cuando hay sesión activa que bloquea. 3 escenarios: (a) propia + misma caja → botón verde "Continuar sesión" (reanuda sin crear nueva); (b) propia + otra caja → "Cerrar y abrir nueva"; (c) ajena → muestra quién/cuándo, admin ve "Forzar cierre". Selector de cajas en el modal de abrir muestra "Ocupada por X · #N" (ámbar) o "Tu sesión activa" (verde). Backend: `CashSessionConflictException` + `POST /cash/sessions/{id}/force-close` admin-only con audit log; `GET /cash/registers` ahora embed `active_session`. | 2026-05-25 |
| 68 | Caja | **Quitar cliente asignado a la venta** — botón ✕ en chip del footer (venta regular) + botón "Quitar" rojo en header (preventa) ahora usan función única `clearCustomer()`. Disponible para todos los roles mientras vende. Bloqueado solo cuando la venta es PREVENTA cargada de un folio existente (desincronizaría con `pre_sale_orders.customer_id` del backend). | 2026-05-25 |
| 69 | QA | **Fixes ronda 5 del PDF de QA**: (a) **Scanner no suma** — nueva función `addScanToCart()` separada de `addToCart()`, nunca suma. Si producto ya está en venta, toast info y salida; solo +/- manual incrementa. Dedup window 1.5s → 3s. (b) **MangaEditModal permite agregar tienda nueva** al inventario (portado de QuickStockModal). (c) **Volumen visible en lista de Tomos** como badge rojo "Vol. N" al lado del nombre. (d) **Search no devuelve todos** — Enter ya no borra el input (causaba sensación "regresa todos los productos"); muestra toast "No se encontró 'XXX'" cuando filtered está vacío. Escape limpia. (e) **Gerente sin "Completar ahora"** en transfers — botón solo visible para admin, gerente queda con "Solicitar". | 2026-05-25 |
| 70 | Permisos | **Fix permiso de costo no se respetaba (QA ronda 6 de Ruben)** — `ProductResource:28`, `MangaResource:14`, `MangaCompatResource:27` gateaban con `hasRole(admin) && can_view_cost`. Bug: cajero/gerente con `can_view_cost=true` nunca veía el costo porque AND requería ser admin además. Fix: cambiar `&&` → `||` (admin/master siempre; cualquier rol con flag delegado también). `SaleItemResource` queda admin-only a propósito (reportes de ganancia son admin). Nuevo `tests/Feature/CostPermissionTest.php` con 4 tests (admin / cajero sin flag / cajero con flag / gerente con flag). 44/44 PHPUnit pasan. | 2026-05-27 |
| 71 | UX | **Stock por tienda en detalle de producto/tomo** + **costo real visible** — `ProductDetailModal` y `MangaDetailModal` ahora aceptan `canViewCost` y `highlightStoreId`. Nuevo campo "Costo real" gateado por el flag. Nueva sección "Stock por tienda" via componente reusable `StoreStockBreakdown.tsx` (en `components/inventory/`) + hook `useInventory.ts` (`useProductInventoryQuery` con cache 30s). Backend: `InventoryController::index` eager-loads `warehouse.store`; `InventoryResource` expone `warehouse.store: {id, name, phone}`. Type `InventoryItem` en `packages/api` actualizado. | 2026-05-27 |
| 72 | Nav | **Nueva página "Existencias" (`/buscar-tiendas`)** — admin/gerente/cajero. Buscador de productos cross-tienda con `useProductsSearchQuery` (debounce 250ms) + scanner USB integrado vía `useBarcodeScanner` (auto-selecciona match exacto por SKU/barcode o cuando hay 1 solo resultado). Click en producto → panel con `StoreStockBreakdown showContact` que lista cantidades por sucursal + botones **Llamar** (`tel:`) y **WhatsApp** (`https://wa.me/52…` antepone 52 a números MX de 10 dígitos) usando `store.phone`. PageKey `stock_search` agregado a `lib/permisos.ts` + Layout (label corto "Existencias" — Joel feedback "no cabe el título"). Icono `PackageSearch`. Fila resaltada en verde cuando es "Tu tienda". | 2026-05-27 |
| 73 | RBAC | **Gerente: catálogos de preventa "gestión completa, solo su tienda"** — reversa decisión #59 (2026-05-22). Frontend: `PreSalesPage` agrega "gerente" a tab Catálogos y mueve "Disponibles" a cajero-only. `NewPreSaleCatalogModal` acepta `restrictedStoreId`: filtra el selector y oculta asignaciones de otras tiendas al gerente. Backend: `PreSaleCatalogsController::syncStoreLimits` con nuevo param `?int $restrictToStoreId` — cuando se manda, solo toca esa tienda y PRESERVA intactas las asignaciones de otras sucursales (no replace-all). Helper `storeLimitScope(Request)` infiere scope desde el rol del request. Admin sigue con replace-all. Migra invariante "ganancia/asignaciones ajenas no se filtran al gerente". | 2026-05-27 |
| 74 | Caja | **Fix cliente persistente entre ventas (defensivo)** — Joel reportó en prod que tras liquidar una preventa, al crear otra el cliente anterior aparecía asignado. Audité los 3 paths de checkout (liquidación, mixto, regular) y todos llaman `clearCart()`. Bug real probable: estado residual del popup `assignCustomerPopup` o del input `customerSearch` no se limpiaban en clearCart. Fix: `clearCart()` ahora también resetea `assignCustomerPopup=null`, `showCustDrop=false`, `requireCustomerFlash=false` + `cashReceived=""` en el update de la mesa. | 2026-05-27 |
| 75 | Caja | **`cashReceived` ahora por mesa (no global)** — antes era `useState("")` global; cambias entre Caja Principal / Venta 2 / Venta 3 y se perdía lo ingresado en la anterior. Agregado `cashReceived?: string` (+ `cashReceivedUsd?: string`) a interface `Mesa`. Wrapper derivado: `cashReceived = activeMesa.cashReceived ?? ""` + `setCashReceived` que llama `updMesa`. `updMesa` movido arriba (línea ~460) para estar disponible donde se necesita. Cada mesa conserva sus inputs al cambiar de tab. Snapshot zustand persiste a localStorage también. | 2026-05-27 |
| 76 | Caja | **Botón "Mover artículos a otra caja"** — split por método de pago. Helper `itemAcceptsMethod(item, method)` considera: preventa (no Tarjeta), `payment_restriction=cash_only`, flags `allow_cash`/`allow_card`. Helper `methodForItems(items)` infiere método target. Handler `splitToOtherMesa()`: encuentra mesa vacía (o crea Venta N nueva) → mueve los items conflictivos + copia cliente + asigna método correcto al destino. Items `isFromPreSale` (de folio cargado) se PRESERVAN en la mesa actual (no se pueden mover sin romper liquidación). Banner ámbar arriba del dropdown de método se muestra solo cuando hay items movibles conflictivos. | 2026-05-27 |
| 77 | Caja | **Dólares fuera del dropdown + input híbrido USD+MXN dentro de Efectivo** — métodos ahora: Efectivo / Tarjeta / Transferencia. Migración automática: mesas hidratadas con `paymentMethod="Dólares"` se normalizan a `"Efectivo"` al cargar. Bloque primario "Pesos recibidos" + presets $50/100/200/500. Toggle "+ Dólares (TC X.XX)" revela bloque verde con USD + presets US$10/20/50/100. Cálculo: `total = pesos + USD × TC`. "≈ X MXN" inline. Cambio/Falta siempre en pesos. Ticket impreso muestra desglose `· Pesos · Dólares (US$X ≈ $Y)` cuando hubo USD. `CompletedSaleData.amountReceivedUsd?` agregado para preservar el dato en el comprobante (no requiere cambio de schema en backend — `payments[].amount` sigue siendo MXN total). Botón editar TC ahora visible siempre para admin en Efectivo. | 2026-05-28 |
| 78 | UX | **Textos más grandes en caja** — Ruben/cliente reportó "muy chicos". Bumps targeted en carrito (sin tocar layout): nombre producto `text-sm`→`text-base` (14→16px), SKU `text-[10px]`→`text-[11px]` opacidad subida, cantidad +/− `text-sm`→`text-base`, precio por línea `text-sm`→`text-base`, "de $X" anticipo `text-[9px]`→`text-[11px]`, nombre cliente footer `text-sm`→`text-base`. Label método pago `text-[11px]`→`text-xs`. | 2026-05-28 |
| 79 | Caja | **Fix display historial — preventa al 100% resalta + monto correcto** — bug Joel reportó: en historial, una preventa nueva con $0 anticipo de $1000 mostraba "$1000" en grande aunque cobraste $0. Causa: `SellPage.tsx:6521` mostraba `order.total` (valor preventa) en vez de `paid_amount` (lo cobrado hoy). Fix: monto grande = `paid_amount` para no-mixtas (mixto sigue con `grandTotal`). Status `delivered` muestra badge verde resaltado "**Liquidada · $X cobrado**" en lugar de etiqueta tenue. Estados pending/ready: "Anticipo $X / Sin anticipo / Pendiente $X". Tooltip preserva valor total de la preventa. | 2026-05-28 |
| 80 | ADR-016 Fase 1 | **Visibilidad de cancelaciones (sin backend nuevo)** — tabs "Todas/Canceladas" en historial de caja + badges rojo vivo "Cancelada" (full) y ámbar "Cancelada parcial" + total tachado con opacity. Sección H "Cancelaciones" en Reporte del Día con KPIs (count, monto cancelado, brutas, netas reales). Lee `sales.status='returned'` y `pre_sale_orders.status='cancelled'` ya existentes. | 2026-05-28 |
| 81 | ADR-016 Fase 2 | **Backend cancelación (edit-in-place + log)** — migración `2026_05_28_000001_create_sale_cancellations_table` agrega `cancellation_status` + `last_cancelled_at` a `sales` y `pre_sale_orders`, crea tabla `sale_cancellations` con snapshot JSON (items + cost_at_sale preservado), `cash_movement_id`, `cash_session_id`, motivo y `cancelled_by`. Modelo `SaleCancellation` con constantes de modo (full/partial_items/liquidation_rollback) + 5 motivos. `SaleCancellationService` con `cancelSale()` (full o partial, edita sale_items in-place) y `cancelPreSaleOrder()` (modo `full` o `liquidation_rollback` — devuelve folio delivered → ready con saldo nuevo). Stock restaurado vía `InventoryMovement` type='devolucion'. Cash reversado como `cash_movements` type='salida' en sesión activa. 2 endpoints: `POST /sales/{id}/cancel` + `POST /pre-sale-orders/{id}/cancel`. 6 tests PHPUnit (`SaleCancellationTest`) — invariante stock + cost_at_sale preservado + double-cancel rechazado. 50/50 PHPUnit pasan. `SaleResource` + `PreSaleOrderResource` exponen `cancellation_status`. | 2026-05-28 |
| 82 | ADR-016 Fase 3 | **UI de cancelación** — `CancelTicketModal.tsx` (en `components/cancel/`): para sales checkbox por item + qty editable + dropdown motivo (5 opciones) + notas opcionales; para preventas botones de modo (Rollback liquidación si delivered / Cancelar folio completo). Footer con salida estimada en rojo. Botón **XCircle** rojo por fila en historial (sale + preventa, oculto si ya cancelada). State `cancelTarget` + render del modal en SellPage. Z-index 500 (encima del historial z-400). Onsuccess invalida historial + cancellations + sales + preSaleOrders. | 2026-05-28 |
| 83 | ADR-016 Fase 4 | **Sección H detallada + tab admin** — backend: `GET /sale-cancellations` con filtros (from/to/store_id/reason_code/cancelled_by) paginado, eager-loads cancelledByUser + sale + preSaleOrder. `SaleCancellationResource` con snapshot completo. Frontend: `useSaleCancellationsQuery` hook (cache 30s). Sección H del Reporte del Día rediseñada — lee del log real (no del filtro de status que rompía con parciales); 4 KPIs (eventos / monto reversado / ventas brutas = netas + cancelado / ventas netas reales); breakdown table por **motivo** con % + breakdown table por **cajero**. **Tab "Cancelaciones" en AdminPage** (`TabCancelaciones.tsx`): tabla full-screen con filtros (rango fechas default 30d, motivo, cajero, tienda, search), columnas Fecha/Tipo/Referencia/Modo badge/Motivo/Cajero/Monto, expand por fila con notas + snapshot completo de items (qty/price/cost) + ref a cash_movement y sesión. Paginación. | 2026-05-28 |
| 84 | Perf | **Historial del día → React Query con persist + invalidate-on-event** — `useTodayHistorialQuery` hook (`hooks/queries/useHistorial.ts`), cache 30s persistido en IndexedDB. QueryKey `historial.today(storeId)`. Antes `useState` global con `fetchHistorial()` manual; ahora apertura instantánea del modal + background refetch tras checkout/cancelación. MixedPairs (preventa↔venta) recomputado vía useEffect reactivo. Invalidaciones en los 3 paths de checkout + en `onSuccess` del CancelTicketModal. Multi-tab sync vía BroadcastChannel ya configurado. | 2026-05-28 |
| 85 | Perf | **Acotar llamados RQ (decisión Joel)** — (a) `usePreSaleOrdersQuery`: quitado `refetchInterval: 60_000` → ahora cache 5min + invalidate-on-event + refetchOnWindowFocus. Trade-off: cross-máquina pierde sync en tiempo real (requiere focus o refetch manual). (b) `useExchangeRateQuery`: `staleTime` 5min → 24h, `refetchOnWindowFocus: false` → solo refetch al abrir caja (handleOpenCash invalida) o cuando SettingsPage cambia TC. (c) Quitado `useBackgroundProductsPrefetch` (traía pgs 2..6 = 1000 productos extra al abrir caja). Solo top-200 + búsqueda server-side bajo demanda. (d) `useMangasQuery`: agregado cache 24h + persist + refetchOnFocus (antes era bare, refetch cada mount). | 2026-05-28 |
| 86 | UX | **Aceternity UI piloteado en Dashboard** — primer uso de la librería copy-paste estilo Aceternity. Creados `components/aceternity/BackgroundBeams.tsx` (32 SVG paths con gradient animado motion, terminal en `#E0221A` rojo Tadaima) y `HoverCard.tsx` (wrapper con blob blur + spotlight radial que sigue al cursor). Integrados en DashboardPage: BackgroundBeams para admin/gerente (cajero excluido), HoverCard en cards de "Cajeros conectados" (verde si tienen caja abierta, rojo Tadaima si no) y "Cortes de hoy" (color del status: verde cuadra / rojo falta / amber sobra / naranja abierta). Secciones con `relative z-10` para layering sobre los beams. | 2026-05-28 |
| 87 | Caja UX | **Layout Caja → 2 columnas side-by-side (estilo Square POS)** — refactor del SellPage por agente UI/UX. **Izquierda `flex-1`**: items del carrito con scroll propio + toolbar header. **Derecha `<aside w-[420px] xl:w-[460px]`**: sidebar vertical pinned con border-l glass-dark. Sidebar contiene scroll wrapper (`flex-1 overflow-y-auto justify-end` — crece de abajo hacia arriba) con secciones apiladas (Total centrado / Cliente con avatar 40px + nombre text-lg / Cash input híbrido USD+MXN). **Footer sticky** (`shrink-0` border-top) con grid 12-cols: Método de pago `col-span-4` (chip discreto sin glow, abre dropdown HACIA ARRIBA) + Cobrar `col-span-8` (CTA dominante rojo). Mobile (<md) sidebar oculto. Floating multi-mesa shortcuts movidos a bottom-left. Decisión Joel: "Total a Pagar centrado, que crezca de abajo para arriba", "Efectivo hace ruido", "baja esa parte al footer". | 2026-05-28 |
| 88 | Caja UX | **Presets cuadrados con todas las denominaciones** — antes 4 chips horizontales pequeños; ahora **6 botones cuadrados (3×2 grid, `aspect-square`)** con label de moneda arriba (MXN/US$) + número grande (text-2xl) abajo. Pesos: $20, $50, $100, $200, $500, $1000 (todos los billetes MX). USD: $1, $5, $10, $20, $50, $100 (todos los billetes US). Tap targets ~120×120px, números legibles sin equivocaciones. | 2026-05-28 |
| 89 | Caja | **Default pesos por mesa (no más USD residual)** — `showUsdInput` migrado de `useState` global a campo `usdPrimaryMode?: boolean` en `Mesa` interface (default false en `makeMesa`). Wrapper derivado `showUsdInput = !!activeMesa.usdPrimaryMode`. Cada venta nueva o post-checkout inicia en pesos. `clearCart` lo resetea. Bug previo: una venta con USD heredaba el modo a la siguiente. | 2026-05-28 |
| 90 | Caja | **Input híbrido USD+MXN refinado + cambio dual currency** — input number text-4xl con tabular-nums, padding y border-2 (más presencia). "Efectivo" eliminado del dropdown (solo en input híbrido dentro de Efectivo). Modo USD primario: pesos se oculta hasta que USD no cubre → auto-aparece banner "Completa con pesos · faltan $X" + input pesos con autoFocus. Cambio en MXN principal + "≈ US$X" debajo cuando se cobró con dólares (útil para devolver cambio físico en USD si decide). Botón gate Cobrar arreglado: antes solo contaba pesos → bloqueaba "Falta efectivo" aunque USD cubriera; ahora cuenta `pesos + USD × TC`. | 2026-05-28 |
| 91 | UX | **Form rápido nuevo cliente en popup asignar** — footer sticky abajo (antes vivía al final del scroll → en listas largas no se veía). Botón "+ Crear cliente nuevo" siempre visible. Al expandir, form compacto: Nombre full-width grande arriba + Teléfono y Email lado a lado (grid 2-col) + botón único "Crear y asignar". Enter en cualquier campo dispara submit. Cancelar reducido a "✕ Cancelar" pequeño arriba a la derecha. Pre-rellena nombre con `search.trim()`. | 2026-05-28 |
| 92 | Caja | **Auto-open popup cliente al cobrar preventa sin cliente** — `handleCheckout` validation muestra toast amber "Falta cliente para la preventa" Y abre `assignCustomerPopup` en modo manual automáticamente. Antes solo enfocaba el search del header (poco visible). Ahora el cajero ve el form directo y puede buscar/crear sin navegar. Toast queda encima del popup (sonner portal). | 2026-05-28 |
| 93 | Caja UX | **Iconografía cancelación: XCircle en vez de Trash2** — feedback Joel: Trash2 confunde (parece "borrar permanente"). Lucide `XCircle` es el equivalente del Material `cancel` (círculo con X). Aplicado en: botón cancelar venta/preventa en historial + modo "Cancelar folio completo" en CancelTicketModal + botón confirmar. Tamaños subidos a 15-18px. Trash2 conservado solo en "Quitar cliente" y "Quitar carrito" (semánticamente remover, no cancelar). | 2026-05-28 |
| 94 | Caja UX | **Botones Cambiar/Quitar cliente legibles** — feedback Joel: texto invisible (white/70% sobre bg claro = ilegible). Fix: colores sólidos `#10b981` verde para Cambiar y `#ef4444` rojo para Quitar, border 40% opacity, text-[11px] (era text-[9px]), icon 13px. Contrastan en light y dark mode. | 2026-05-28 |
| 95 | Caja UX | **Tamaños tipográficos del sidebar** — Total a Pagar `text-[2rem]` → `text-[2.5rem]` (40px) con tabular-nums. Cliente avatar 28→40px + icon 13→18px, nombre `text-base`→`text-lg`. Botón EFECTIVO `h-[44px] text-xs icon14` → `h-[52px] text-sm icon16`. "≈ X MXN" inline en input USD `text-[11px] opacity 80` → `text-base opacity 100`. Label CLIENTE `text-[10px]`→`text-[11px]` con opacity más alta. | 2026-05-28 |
| 96 | Caja (ADR-017) | **Caja multi-usuario "una caja por persona"** — Joel reportó que si un cajero abría caja, el gerente/admin/otro cajero no podían vender ("Esta caja está abierta por otro usuario"). Causa raíz: 1 sola caja física por tienda + lock de 1 sesión por caja (`KIND_FOREIGN`) + apropiación de sesión por tienda en `activeSession`. Aclaración Joel: hay varios devices (incluso celulares), cada device/persona es una caja; **corte por PERSONA** (mismo user en 2 devices = 1 corte, el 2º reanuda). **Fix (Modelo A):** (a) `open()` ya NO lanza `KIND_FOREIGN`; se conserva `KIND_OWN` (1 corte activo por persona). (b) `activeSession()` devuelve SOLO la sesión propia (eliminada la apropiación por tienda). (c) **Caja personal por usuario:** migración `2026_05_30_000001_add_owner_user_id_to_cash_registers` (FK nullable + index `(store_id, owner_user_id)`); `open()` hace `firstOrCreate` de la caja del usuario en la tienda y la nombra **"{usuario} · {tienda}"** (refresca el nombre si cambió). La caja física "Caja 1" legacy queda owner=null. (d) Frontend: modal "Tu Caja" muestra `{user} · {tienda}`, quitado aviso "Ocupada por X" + query/import muerto `useCashRegistersWithSessionQuery`; quitadas redundancias de nombre en SellPage (tooltip/panel sesiones) y DashboardPage (Cortes de hoy / "En caja"). Reportes intactos: `ReportsController::cash` agrupa por `register_session_id`. 4 tests `CashSessionConcurrencyTest` (incluye verificación del naming). 54/54 PHPUnit + tsc landing OK. **Pendiente deploy.** | 2026-05-30 |
| 97 | QA Ruben + Caja | **Ronda QA 2026-05-30 (catálogo de Caja)** — (a) **Bug stock no refresca tras cancelar:** al cancelar una venta el catálogo seguía mostrando "1 disp." cuando ya eran 2 (otros lados sí actualizaban). Era staleness de cache: el `onSuccess` de `CancelTicketModal` no invalidaba `products.all`. Fix: agregadas invalidaciones `products.all` + `preSaleCatalogs.all` (backend ya restauraba stock vía `InventoryMovement` 'devolucion'). (b) **Productos sin stock al final** (pedido Joel) — `ProductCatalogModal.filtered` ordena con sort estable: stock efectivo `=== 0` va al final, conserva orden original dentro de cada grupo. (c) **Sin stock en escala de gris** — tarjetas agotadas con `filter: grayscale(1)` + opacity 0.5 (ambos renders: normal y preventa). (d) Badge verde header "CAJA 1 — TIENDA 1" inconsistente con cajero/tienda → ya resuelto por ADR-017 (`cashSession.register.name` = "{usuario} · {tienda}" en sesiones nuevas). tsc landing OK. **Pendiente deploy.** | 2026-05-30 |
| 98 | QA | **QA automático end-to-end del flujo de ventas** — `tests/Feature/FullSalesQATest.php` (13 tests E2E vía HTTP, 96 assertions, SQLite aislado, no toca prod). Cubre: caja multi-usuario, venta efectivo/tarjeta, comisión absorbida por tienda, consistencia precio→reporte, cancelación total/parcial, preventa anticipo→liquidar→rollback, snapshot de costo (ADR-015) + gating admin, y edge cases (descuento>subtotal, pagos no cuadran, oversell, price levels). **67 tests / 259 assertions verdes.** Resultado: sin bugs de backend en precios/caja/costos/cancelaciones/reportes. | 2026-05-30 |
| 100 | Seguridad/Precios | **Guard de precios server-side** — cierra el riesgo #99. `CheckoutService::checkoutDirect` ahora valida cada item NO dañado: el `price` debe coincidir (±0.01) con un nivel del catálogo del producto para esa tienda (precio base `product_prices.price_1..5` o `product_store_prices` override). Fuera de catálogo → 422 "Precio $X fuera del catálogo...". Items con `is_damaged=true` permiten precio manual (mercancía dañada, flujo legítimo). Threading: `CheckoutRequest` valida `items.*.is_damaged`, `SaleDirectItem` (packages/api) + `SellPage` (3 puntos de checkout directo) mandan `is_damaged`. Sin precios definidos → no valida (defensivo). Layaways y preventas-catálogo no afectados (usan precio del servidor). Tests: `FullSalesQATest` i5 (rechazo + dañado permitido) + i6 (precio por tienda). 68/68 PHPUnit + tsc landing OK. **Pendiente deploy.** | 2026-05-30 |
| - | Deploy | **Dominio custom activo** `tadaima.poslite.com.mx` | 2026-05-05 |

### 🟡 Media prioridad (mejora flujo o datos)

| # | Área | Feature / Fix | Detalle |
|---|------|--------------|---------|
| 135 | Caja/Cortes | **⏳ PENDIENTE (Joel 2026-06-11) — corte final debe SUMAR los retiros de caja al total de efectivo** | En la operación real el cajero hace **retiros de caja** (salidas) durante el día para no acumular efectivo en el cajón. Hoy el corte compara `esperado = apertura + ventas efectivo + entradas − salidas` contra lo declarado en el cajón — correcto para cuadrar el CAJÓN, pero el **corte final del día** debe además mostrar el **total de efectivo que ENTRÓ** (cajón declarado + retiros sumados de vuelta) para que "lo que fue el corte de efectivo" dé bien: `efectivo del día = declarado al cierre + retiros del turno`. Falta: línea "Retiros del turno" + "Efectivo total del día" en `CashCloseSummaryModal`, impresión 58mm del corte y Reporte del Día (sección D). Distinguir retiros (type `salida` con motivo retiro) de otras salidas (gastos) si se quiere granularidad. |
| 117 | Fechas/TZ | **TZ por tienda — fase 2 (opcional)** | 2026-06-11: Joel decidió y se aplicó **negocio anclado a `America/Tijuana`** (frontend `lib/date.ts` BUSINESS_TZ + backend `DateRange`/`config/app.business_timezone`, env `BUSINESS_TIMEZONE`). Queda como fase 2 OPCIONAL: TZ por tienda (`stores.timezone`) solo si algún día abren sucursal en otra zona horaria. |
| 41 | Tienda Online | **Fase catálogo público por tienda** | Plan en `docs/PLAN_FASE_CATALOGO_ONLINE_2026-05-15.md`. **Estado:** ejecución iniciada (Bloque A+B). Ya existe cliente API `packages/api/src/catalog.ts` y ruta web pública `/catalogo/:catalogUrl` + `/tienda-online/:catalogUrl` con `OnlineCatalogPage` base. Pendiente Bloques C-E (integración completa, CTA WhatsApp, QA). |
| - | Email | **Activar envío real de emails** | `MAIL_MAILER=log` en producción. Configurar SMTP/Mailgun cuando haya cuenta de correo |

### 🟢 Baja prioridad (deuda técnica / cleanup)

| # | Área | Feature / Fix | Detalle |
|---|------|--------------|---------|
| 11 | App móvil | **Paridad de features Expo** | La app móvil en `apps/` no tiene flujo de caja, preventas ni ventas. Prioritario si hay usuarios en campo. |
| 12 | Tests | **E2E post-refactor** | Los TCs del Bloque 12 (TC-78→TC-85) no cubren el historial mixto ni el ticket de impresión. Agregar casos. |
| 20 | Tests | **E2E checkout mixto** | Cubrir el escenario nuevo: folio cargado + producto regular + catálogo nueva preventa en una sola transacción. |
| 21 | Infra | **Secretizar Supabase keys** | Mover `TADAIMA_SUPABASE_SERVICE_KEY` de env var plana a Secret Manager. |
| 36 | Tests | **Borrar Bloque 5 E2E legacy** | TC-23 a TC-26 cubrían el endpoint `/pre-sales` y modales viejos ya eliminados. Borrar de `tests/e2e/tadaima.spec.ts` o reescribir contra el esquema único actual. |

---

## 1. Visión general del sistema

**Tadaima POS** es un sistema de punto de venta multi-sucursal diseñado para tiendas de electrónica y accesorios. El núcleo del negocio es el flujo de **preventas (pre-órdenes)**: los clientes reservan productos que aún no han llegado a la tienda, pagando un anticipo.

### Stack técnico

| Capa | Tecnología |
|------|-----------|
| Backend API | Laravel 11, PHP 8.3, MySQL (producción) / SQLite (tests) |
| Frontend web | React 18 + TypeScript + Vite + Tailwind CSS |
| App móvil | Expo (React Native) — en desarrollo |
| Paquetes compartidos | Monorepo con Turbo.js (`packages/api`, `packages/auth`, etc.) |
| Testing E2E | Playwright |
| Testing backend | PHPUnit con RefreshDatabase |

### Estructura del monorepo

```
Tadaima/
├── backend/          → Laravel 11 API (PHP 8.3)
├── landing/          → React 18 web app (lo que llamamos "la landing" / SellPage)
├── apps/             → Expo React Native mobile app (pendiente de desarrollo)
├── packages/
│   ├── api/          → Cliente HTTP compartido (preSaleCatalogs, preSaleOrders, etc.)
│   └── auth/         → Lógica de autenticación compartida
├── tests/e2e/        → Playwright E2E tests
└── docs/testcases/   → QA cases manuales
```

### Entornos

| Entorno | Frontend | API |
|---------|----------|-----|
| Desarrollo | http://localhost:5173 | http://localhost:8000/api/v1 |
| Tests E2E | http://localhost:5173 | http://localhost:8000/api/v1 |
| Producción | Docker (listo para deploy) | Docker (listo para deploy) |

---

## 2. Arquitectura del sistema

### Base de datos — tablas principales (64 migraciones)

```
Organización
  companies → stores ← users (circular dep resuelta con FK diferida)
                    ↓
               warehouses (no usados en seed actual)

Usuarios y acceso
  users → roles (Spatie: model_has_roles, role_has_permissions)
  Roles: admin | gerente | cajero

Catálogo de productos (inventario)
  product_categories → products → product_prices | product_store_prices
                               → product_images

Inventario
  inventory (product × warehouse × store)
  inventory_movements

Caja
  cash_registers → cash_register_sessions → cash_movements
  payment_methods ← store_payment_methods → stores

Ventas
  sales_drafts → sales_draft_items → sales
  sale_items | payments

PREVENTAS (ADR-010) — esquema único actual
  pre_sale_catalogs   ← admin define producto disponible para reserva
  pre_sale_orders     ← cajero crea folio cuando cliente reserva
  pre_sale_order_items
  pre_sale_order_payments
  pre_sale_order_logs
  (esquema legacy `pre_sales`+items+payments+logs eliminado 2026-05-15)

Apartados (Layaways)
  layaways | layaway_payments | layaway_logs

Soporte
  customers | customer_credit
  suppliers | mangas
  system_settings | system_logs
  notifications | point_transactions
```

### Backend — controladores activos

| Controller | Ruta base | Notas |
|-----------|-----------|-------|
| AuthController | `/auth` | login, logout, me |
| PreSaleCatalogsController | `/pre-sale-catalogs` | catálogos admin |
| PreSaleOrdersController | `/pre-sale-orders` | folios PREV-XXXXX |
| SalesController | `/sales` | ventas finales |
| SalesDraftController | `/sales-drafts` | borrador de venta |
| CashRegisterController | `/cash` | sesiones de caja |
| LayawayController | `/layaways` | apartados |
| CustomerController | `/customers` | — |
| ProductController | `/products` | — |
| ReportsController | `/reports` | ventas, inventario, caja |
| StoreController | `/stores` | — |
| UserController | `/users` | — |
| RoleController | `/roles` | — |
| PaymentMethodController | `/payment-methods` | — |
| InventoryController | `/inventory` | — |
| SystemSettingController | `/settings` | — |

### Frontend — páginas

| Página | Ruta | Estado |
|--------|------|--------|
| SellPage | `/sell` | ✅ Esquema único de preventas (catalogs+orders) |
| PreSalesPage | `/pre-sales` | ✅ Shell de 3 tabs (Catálogos/Folios/Difusión) — legacy eliminado 2026-05-15 |
| SalesPage | `/sales` | ✅ Activo (migrado a `getPreSaleOrders`) |
| ReportsPage | `/reports` | ✅ Activo |
| ProductsPage | `/products` | ✅ Activo |
| ClientsPage | `/clients` | ✅ Activo |
| LayawaysPage | `/layaways` | ✅ Activo |
| DashboardPage | `/dashboard` | ✅ Activo |
| AdminPage | `/admin` | ✅ Activo |
| StoresPage | `/stores` | ✅ Activo |
| SettingsPage | `/settings` | ✅ Activo |
| LoginPage | `/login` | ✅ Activo |
| TransfersPage | `/transfers` | ✅ Activo |

---

## 3. Evolución del módulo de preventas

### Por qué cambiamos la arquitectura

El módulo original (`pre_sales`) mezclaba en una sola tabla:
- El catálogo del producto (nombre, imagen, precio)
- La reserva del cliente (customer_id, anticipo, folio)

Esto creaba problemas:
1. Un mismo producto disponible para varias personas requería duplicar filas del catálogo
2. No había control real de cuántas unidades se podían reservar (`preorder_limit`)
3. Los precios se congelaban en creación pero el catálogo no era una entidad independiente
4. La vista de cajero mezclaba "qué está disponible para reservar" con "qué ya está reservado"

### La solución — dos tablas separadas (ADR-010)

```
pre_sale_catalogs
  Admin crea UN registro por producto disponible
  Tiene precio, anticipo mínimo, límite de reservas, fecha llegada
  Status: draft → published → closed | cancelled

pre_sale_orders (Folios PREV-XXXXX)
  Cajero crea UN registro por cliente que reserva
  Referencia al catálogo, tiene customer_id, anticipo pagado, saldo
  Status: pending → ready → delivered | cancelled | expired
```

### Flujo del nuevo esquema

```
Admin
  1. Crea pre_sale_catalog (draft)
  2. Publica → visible en modal de caja
  3. Cuando llega mercancía → PATCH status: "ready" en los folios

Cajero
  1. Abre modal "Preventas" en SellPage
  2. Ve CatalogCards (tab "Disponibles")
  3. Selecciona catálogo → agrega al carrito de preventa
  4. En checkout → createPreSaleOrder (folio + anticipo opcional en una sola llamada)
  5. Al liquidar → addPreSaleOrderPayment + updateStatus "delivered"
```

### Migraciones del nuevo esquema

| Migración | Descripción |
|----------|-------------|
| `2026_04_22_200001` | `create_pre_sale_catalogs_table` |
| `2026_04_22_200002` | `create_pre_sale_orders_table` |
| `2026_04_22_200003` | `create_pre_sale_order_items_table` |
| `2026_04_22_200004` | `create_pre_sale_order_payments_table` |
| `2026_04_22_200005` | `create_pre_sale_order_logs_table` |
| `2026_04_22_200006` | `migrate_pre_sales_to_catalogs` (data migration) |

---

## 4. Estado actual del seed (ambiente limpio)

Hay **dos** seeders, para dos propósitos distintos:

### PROD — `PierFreshSeeder` (estado real de producción)

Estado actual de prod tras la **limpieza para handoff al cliente (2026-06-24)**.
Comando: `php artisan db:seed --class=PierFreshSeeder --force` (sobre BD truncada).

| Entidad | Valor |
|---------|-------|
| Empresa | Tadaima (id 1) |
| Roles | admin, gerente, cajero (guard `api`) |
| Métodos de pago | Efectivo, Tarjeta Débito, Tarjeta Crédito, Transferencia |
| **Admin** | **Pier — `pier@tadaima.mx` / `[contraseña retirada del repo]`** (store_id null, can_view_cost true) |

**No hay** (lo crea el cliente desde la UI): tiendas, terminales, bodegas, usuarios
extra, productos, inventario, clientes, cajas, ventas, preventas, traslados.
El admin entra → crea tienda (auto-genera Exhibición + Bodega) → terminales → usuarios.

### DEV — `DatabaseSeeder` (demo local, NO usar en prod)

Comando: `php artisan migrate:fresh --seed`. Siembra 2 tiendas (Centro/Macroplaza),
admin + 2 gerentes (`*@tadaima.mx` / `devaccess`), 1 caja + 1 terminal (3.5%) por
tienda, métodos de pago por tienda y warehouses Exhibición/Bodega. Solo para
desarrollo local con datos de ejemplo. **No** incluye productos ni ventas.

---

## 5. API Package — funciones exportadas por módulo

### Nuevo esquema (usar estas)

```typescript
// packages/api/src/preSaleCatalogs.ts
getPreSaleCatalogs(params?)          → PreSaleCatalogListResponse
getPreSaleCatalog(id)                → PreSaleCatalog
createPreSaleCatalog(input)          → PreSaleCatalog
updatePreSaleCatalogStatus(id, input)→ PreSaleCatalog

// packages/api/src/preSaleOrders.ts
getPreSaleOrders(params?)            → PreSaleOrderListResponse
getPreSaleOrder(id)                  → PreSaleOrder
createPreSaleOrder(input)            → PreSaleOrder     ← folio + anticipo en una sola llamada
addPreSaleOrderPayment(id, input)    → PreSaleOrderPayment
updatePreSaleOrderStatus(id, input)  → PreSaleOrder
markPreSaleOrderItemDelivered(orderId, itemId, status) → PreSaleOrderItem
```

> Módulo `packages/api/src/preSales.ts` y todos sus exports legacy fueron eliminados 2026-05-15. Si ves referencias en sesiones históricas, son del flujo viejo ya borrado.

---

## 6. Tests — estado actual

### Tests E2E (Playwright) — `tests/e2e/tadaima.spec.ts` (1,866 líneas)

| Bloque | TCs | Cobertura |
|--------|-----|-----------|
| Login / Setup UI | TC-01, TC-02 | Auth, empresa |
| Bloque 1 — Setup API | TC-03 a TC-08 | Sucursales, bodegas, categorías, métodos de pago |
| Bloque 2 — Usuarios y Roles | TC-09, TC-10, TC-12 | Cajero, gerente, rol supervisor |
| Bloque 3 — Productos e Inventario | TC-13 a TC-16 | Crear producto, stock, precios por tienda |
| Bloque 4 — Caja y Ventas | TC-18 a TC-21 | Selector tienda, sesión caja, venta API |
| Bloque 5 — Pre-ventas (legacy) | TC-23 a TC-26 | ⚠️ Obsoletos — el esquema y endpoint que cubrían fue eliminado 2026-05-15. Pendiente borrar/migrar. |
| Bloque 6-11 | TC-27 a TC-77 | Layaways, transfers, reports, UI flows |
| Bloque 12 — Preventas | TC-78 a TC-85 | Catálogos, folios, límites, toggle ítem (esquema único actual) |

### Tests backend (PHPUnit)

| Archivo | Tests | Assertions |
|---------|-------|-----------|
| `PreSaleCatalogsTest.php` | 7 | ~30 |
| `PreSaleOrdersTest.php` | 10 | ~35 |
| Total | 17 | ~65 |

### Test cases QA manuales/documentados

| ID | Archivo | Prioridad |
|----|---------|-----------|
| QA-01 | `docs/testcases/QA-01-flujo-completo-preventa.md` | P0 |
| QA-02 | `docs/testcases/QA-02-ciclo-caja-preventa.md` | P0 |
| QA-03 | `docs/testcases/QA-03-limites-validaciones-reportes.md` | P1 |

---

## 7. Decisiones de arquitectura (ADRs)

### ADR-001 — Monorepo con Turbo.js
Permite compartir `packages/api` y `packages/auth` entre web y mobile sin duplicar código. Turbo cachea builds para CI rápido.

### ADR-010 — Separación pre_sale_catalogs / pre_sale_orders
Ver sección 3. Razón principal: control de preorder_limit y separación de concerns admin vs cajero.

### ADR-011 — createPreSaleOrder atomíco
El endpoint `POST /pre-sale-orders` crea el folio Y registra el anticipo inicial en una sola transacción DB. Evita estados huérfanos (folio sin pago) y simplifica el checkout del cajero.

### ADR-012 — Folio con customer_id obligatorio
`customer_id` es requerido en `pre_sale_orders` por diseño. No existe folio sin cliente (política de negocio: toda reserva debe tener dueño identificado).

### ADR-013 — Precios congelados en folio
`unit_price` se copia del catálogo al crear el folio. Cambios posteriores en el catálogo no afectan folios existentes (inmutabilidad de transacciones financieras).

### ADR-014 — Carrito client-authoritative (2026-05-18)
El carrito vive en memoria + localStorage. Backend NO sabe del carrito hasta el cobro (`POST /sales` con `items[]` directos). Stock validado solo al cobrar con `reserveStock` + `lockForUpdate`. Cero requests por `+`/`-`. Tradeoff aceptado: doble venta posible (manejada con error claro). Reemplaza el flujo previo de drafts en vivo con observer que extendía `expires_at`.

### ADR-015 — cost_at_sale: snap del costo al INSERT (2026-05-22)
**Problema:** `products.cost` muta cuando admin re-precia inventario, corrompiendo todo reporte histórico de ganancia bruta (reportes leían el cost ACTUAL, no el del momento de la venta).

**Solución:** snap del cost al momento exacto del INSERT en líneas de transacción. Columnas `cost decimal(12,2) nullable` agregadas a `sale_items`, `pre_sale_order_items`, `layaways`. 5 write paths inyectados con snap inside-transaction:
1. `CheckoutService::checkout` → `sale_items.cost = $draftItem->product?->cost` (eager-loaded, sin query extra)
2. `CheckoutService::checkoutDirect` → hereda via delegación
3. `PreSaleOrderService::createOrder` → `products.cost` si vinculado, sino `catalog.cost` (pre-arrival)
4. `LayawayService::create` → snap al apartar (momento contable = reserva inventario)
5. `LayawayService::deliver` → propaga `layaway.cost` al `sale_items.cost` resultante (cadena de snaps)

**Read path:** `SaleItemResource` expone `item.cost` solo admin. Frontend prioriza `item.cost ?? item.product?.cost` (fallback al cost actual para ventas pre-migración).

**Backfill:** ninguno. Data anterior a 2026-05-22 será borrada en QA. Tests TDD blindan la invariante load-bearing: mutar `products.cost` después de venta NO afecta `sale_items.cost`.

**Patrón estándar:** Shopify (`inventory_unit_cost`), Stripe (`cost_of_goods_sold`), Square (columna directa en `order_lines`), Quickbooks/Xero (columna `cost` en item lines).

### ADR-016 — Cancelación de ventas: edit-in-place + tabla de log (diseño 2026-05-28, ejecución en fases)

**Decisión Joel 2026-05-28**: NO usar el patrón inmutable (Shopify/Square return records). En su lugar, **editar la venta original in-place** + mantener una **tabla de log** con snapshot de lo cancelado. Más cerca del patrón legacy/restaurant POS (Aldelo, NCR Counterpoint, Lightspeed simple, Quickbooks POS).

**Decisiones clave**:
1. **Edit-in-place**: `sales` se modifica directamente (decrementa qty, recalcula total). El log preserva el snapshot.
2. **Preventa liquidada cancelada → rollback a `ready` con saldo nuevo** (no a `cancelled`). El folio queda válido como si no se hubiera liquidado, cliente paga cuando llegue.
3. **Reverso de dinero como `cash_movements` tipo salida** en la sesión actual (no se intenta revertir en sesión cerrada). Sale en el corte del día como salida con referencia a la cancelación.
4. **Vista**: filtro/tab "Canceladas" en historial de caja + sección en Reporte del Día. Vista admin para auditoría queda para después.

**Riesgo vigilado (ADR-015)**: al editar `sale_items` decrementando qty, el snapshot `cost_at_sale` de items cancelados "desaparece" de la ganancia bruta del día. **El log table conserva snapshot completo** (qty, price, cost, product_id) para que reportes históricos puedan recalcular si se requiere.

**Schema propuesto** (Fase 2):
```
sales:
  + cancellation_status enum('none','partial','full') default 'none'
  + last_cancelled_at timestamp nullable

pre_sale_orders:
  + cancellation_status enum (igual)
  + last_cancelled_at
  -- Estado puede regresar: delivered → ready (rollback liquidación)
                           ready/pending → cancelled

sale_cancellations (tabla nueva):
  id, sale_id, pre_sale_order_id, mode enum('full','partial_items','liquidation_rollback'),
  reason_code enum('cliente_devuelve','error_cajero','dañado','no_llego','otro'),
  reason_text text, amount_refunded decimal, cash_movement_id (FK),
  items_snapshot json [{sale_item_id, product_id, name, sku, qty, price, cost, line_total}, ...],
  cancelled_by (FK user), cancelled_at, cash_session_id (FK)
```

**Plan en fases (TODAS COMPLETADAS 2026-05-28)**:

| Fase | Scope | Estado |
|------|-------|--------|
| **1. Visibilidad** | Tabs "Todas/Canceladas" + badges + sección H mínima. Sin backend. | ✅ |
| **2. Backend** | Migración `sale_cancellations` + servicio 3-modos + 2 endpoints + 6 PHPUnit. | ✅ |
| **3. UI cancelación** | `CancelTicketModal` con item selection + motivo + modes preventa; botón XCircle por fila en historial. | ✅ |
| **4. Reporte detallado + admin tab** | `GET /sale-cancellations` con filtros; sección H rediseñada con breakdown motivo+cajero; `TabCancelaciones` admin con filtros, paginación, snapshot expandible. | ✅ |

**Total real**: 4 fases completadas en una sola sesión 2026-05-28. Cobertura completa del flujo edit-in-place + log inmutable + reporte agregado + admin auditor.

**Comparativa de POS investigada**:
- **Aldelo / NCR Counterpoint**: edita venta + log table (patrón elegido).
- **Square**: editable 1 hr, después immutable + refund record.
- **Shopify POS**: refunds siempre crean orden separada (immutable).
- **Quickbooks POS**: editable con "History" pane.

---

## 8. Deuda técnica conocida

| Ítem | Prioridad | Descripción |
|------|-----------|-------------|
| App móvil | Alta | Expo app no tiene paridad de features con web. |
| Escaneo de folios en caja | Media | Botón "Escanear código" en SellPage aún no implementado. |
| Supabase keys en prod (secretizar) | Baja | ✅ Variables ya activas en Cloud Run prod (verificado 2026-05-15) como env var plana. Pendiente sólo mover a Secret Manager por higiene (ver fila #21 del backlog). |
| Rollback en checkout mixto | Baja | Si `addPreSaleOrderPayment` o `updatePreSaleOrderStatus` falla DESPUÉS de `createSale`+`createPreSaleOrder` exitosos, queda venta sin liquidación. Mover a transacción server-side cuando se priorice. |
| Migrar a React Query (TanStack Query) | Media | `@tanstack/react-query@^5.80.7` ya está en `landing/package.json` pero ningún componente lo usa — todo es `useState + useEffect + try/catch`. Migración incremental en 4 PRs (~10 hrs total): (1) setup `QueryClientProvider` + `getStores`; (2) `getProducts` + `getCustomers`; (3) `getPreSaleCatalogs` + `getPreSaleOrders` con invalidaciones cruzadas; (4) mutations con optimistic updates en SellPage. Beneficio: cache compartido entre páginas, refetch automático al navegar, rollback transparente. Cuidar separación server-state (cache) vs client-state (carrito, mesas, formularios → siguen siendo `useState`). |
| Permisos granulares (`product_scope`, `store_access`) | Media | El TabPermisos guarda JSON en `system_settings.price_permissions` pero NADIE lo lee. Hoy solo el flag `users.can_view_cost` se respeta (fix 2026-05-14). Implementar lectores: filtros de productos visibles en SellPage/ProductsPage, scope de tiendas en gerentes/cajeros, defensa server-side en `ProductController::index`, `ReportsController`, etc. Sprint dedicado. |
| Imagen en perfil de cliente | Baja | Sugerencia QA Ruben 2026-05-14. `customers` no tiene columna `image_path`. Requiere: migración + endpoint upload + UI con widget. Defer a sprint dedicado. |
| `preorder_limit` flexible post-arrived | Baja | Sugerencia QA Ruben — permitir admin subir (no bajar) el límite si llegan más unidades de las esperadas. Decisión Joel 2026-05-14: déjalo así por ahora. |

---

## 9. Comandos frecuentes

```bash
# Backend
cd backend
php artisan migrate:fresh --seed    # Limpiar y resembrar DB
php artisan serve                    # API en puerto 8000
php artisan test                     # PHPUnit
php artisan test --filter PreSaleOrders  # Test específico

# Frontend (desde raíz del monorepo)
npm run dev:web                      # SellPage en puerto 5173
npm run build:web                    # Build de producción

# Tests E2E
npx playwright test                  # Todos los tests
npx playwright test --grep "Bloque 12"  # Solo preventas nuevo esquema
npx playwright test --ui             # Modo visual interactivo
```

---

## 10. Deploy e infraestructura

| Aspecto | Estado |
|---------|--------|
| Docker | ✅ Configurado y listo para submit/deploy |
| Backend deploy | Simple — imagen Laravel + variables de entorno |
| Frontend deploy | Build estático de React (Vite) servido desde Docker o CDN |
| Base de datos producción | MySQL (SQLite solo para tests) |

**Flujo de deploy:**
```bash
# Seed de producción (solo si DB limpia)
php artisan migrate --force
php artisan db:seed --force

# Build frontend
npm run build:web

# Docker submit
docker compose up --build -d
```

**Pendiente antes de producción (checklist):**
- [ ] Correr QA UI completo desde navegador (post-corrección de bugs)
- [ ] Variables de entorno de producción configuradas (`.env.production`)
- [ ] App móvil (Expo) con paridad de features mínima

---

## 11. Historial de sesiones de desarrollo

> Sesiones anteriores a 2026-05-14 (>20 días) archivadas en git history para mantener el log ligero. Decisiones load-bearing preservadas en ADRs (§7) y secciones de arquitectura.

### Sesión 2026-07-18 — Catálogo Online v3 + Reportes de Ruben + PR #2 a main — DEPLOYADO rev tadaima-00135-rzn

Commits `a3b553e` (Catálogo v3) + `e535e84` (merge develop/Ruben) + PR #2 MERGED a main (`a5f25ea`); `develop` fast-forward al mismo punto (Ruben arranca de base completa). Bundle `index-CU3pMZOR.js` verificado (Destacados, temas, cat-social-box, product-flags); API público ya expone `appearance/footer/default_sort/featured` (migración corrió sola). Backend 304/304 (+12 CatalogConfigTest), vitest 83/83.

**(1) Catálogo Online v3 (pedido Joel):** 6 temas de color (`catalogThemes.ts`, contrato vars `--cat-*`, shader con uniform `tint`): tadaima/gradiente-elegante(sin shader)/navidad/halloween/patrio/muertos. Migración `products.featured` + `catalog_visible`; endpoints `GET/PUT /catalog/product-flags` (gate `catalogEditError`, ámbito global); `CatalogConfigService` (KV `catalog_*`: theme/socials JSON/description/show_stores/show_address/show_contact/default_sort, defaults en código, corruptos degradan). Página pública: header slim 2 filas (select nativo de orden, pills unificadas `catalogUi.ts`), pill ★ Destacado (abajo-derecha de la imagen), footer estático (`CatalogFooter`+`SocialLinks` SVG inline: IG/FB/TikTok/X/YT/Discord) con sucursales (address/phone según toggles) y WhatsApp. Fetch público SIEMPRE `sort=featured` (página 1 correcta + paginación estable); "Más nuevos" re-ordena client-side por id. Admin: CatalogTab → shell + 5 sub-tabs en `settings/catalog/` (Visibilidad+orden default, Apariencia con picker de temas, Productos con ★/👁 guardado optimista, Redes, WhatsApp); `CatalogProductManager.tsx` muerto ELIMINADO. Documentación movida del sidebar al menú del avatar. Hardening: llaves `catalog_*` en `PUT /settings` (batch y single) requieren `canEditCatalog` + límite 5000 chars en batch.

**(2) MCP server** `mcp/catalog/` (fuera de workspaces; sdk+zod, fetch puro — `@tadaima/api` es browser-only): 9 tools scoped SOLO a config del catálogo (list_options/get_config/set_theme/set_toggles/set_socials/set_description/set_default_sort/list_products/set_product_flags). `.mcp.json` en la raíz (primero del repo) con `${TADAIMA_API_TOKEN}` del shell. Probado E2E contra local: set_theme navidad→muertos, destacar/ocultar, socials — reflejado en admin UI y catálogo público. OJO: llamadas MCP en un mismo pipe stdio corren CONCURRENTES (get tras set en el mismo batch puede leer viejo).

**(3) Reportes de Ruben (merge develop, 0 conflictos):** `SaleResource.cancelled_items[].cost` (cost_at_sale del snapshot, gateado can_view_cost) — las cancelaciones ahora netean la Utilidad Neta (antes restaban $0 de costo); `GET /supplies/movements` con `from/to/store_id` (mismo `DateRange` día-negocio que /reports/supplies); refactor `exportPdf.ts` (−500 líneas) + exportExcel + tipos; notas "NO QUITAR" en AGENTS.md. QA navegador: Reportes exporta PDF y Excel sin errores. **PENDIENTE de decisión Joel (con cliente):** `docs/PENDIENTE-reportes-efectivo-disponible.md` — tarjeta "efectivo disponible − insumos": qué efectivo (cobrado vs saldo cajón), día vs rango, y no doble-contar insumos origen caja que ya pegan al corte.

**QA pane (aprendizaje):** screenshots del Browser pane salen en blanco con scroll profundo (desync del capturador — verificar por DOM/JS o acortar la página con un filtro); AnimatePresence mode="wait" puede congelar la transición de tabs en el pane (forzar opacity por JS para screenshot) — en prod funciona normal.

### Sesión 2026-07-17 — Centro de Documentación in-app (`/documentacion`) — DEPLOYADO rev tadaima-00134-92t

Commit `3bd7634` (bundle `index-R31qr3kh.js` verificado en prod: "Centro de ayuda"). `vite build` OK, 0 errores tsc en archivos tocados. QA navegador local (admin, tema oscuro y claro): menú visible, hub renderiza, deep-link `?tema=descuento-cantidad` abre el tema, sin errores de consola.

**Pedido Joel:** llevar el slide-tutorial de promos/descuentos/insumos DENTRO del sistema, en una ruta de documentación con tutoriales de todo el sistema, para todos los roles.

**(1) Arquitectura data-driven:** el contenido vive como DATOS (no JSX) en `landing/src/content/docs/*` (un archivo por categoría) con modelo de bloques tipado (`types.ts`: prose/steps/callout/tiers/chips/fields/table). Renderers presentacionales en `landing/src/components/docs/DocBlocks.tsx`. Agregar un tutorial = agregar un objeto + registrarlo en `index.ts`; no se toca página ni router.

**(2) Hub** (`landing/src/pages/DocsPage.tsx`): rail de categorías + contenido del tema activo; tema por `useSearchParams` (`?tema=slug`, deep-link compartible); navegación Anterior/Siguiente; tokens `--td-*` (oscuro/claro nativo). Reutiliza el material del slide: NxM, descuento por cantidad con la visualización de grupos (5 pzas = −$400 + −$100 = −$500), override local con chips "Opacada"/"Reemplaza a la global", insumos con origen del dinero.

**(3) 17 tutoriales en 6 categorías:** Catálogo y precios (alta de producto, promo 2x1, descuento por cantidad, reglas, personalizar por tienda) · Caja y ventas (cobro, cortes, insumos) · Pedidos (preventas, apartados) · Inventario (existencias, traslados) · Clientes y reportes · Difusión y administración (tienda en línea, RBAC, tiendas). Contenido verificado contra las páginas reales + `DemoWalkthroughPage` (WALKTHROUGH por rol).

**(4) RBAC/menú:** nuevo `PageKey` `docs` en `permisos.ts` (admin/gerente/cajero) + `NAV_BY_ROLE` en `Layout.tsx`; ruta `documentacion` con `requiresPage="docs"`. Entrada de nav "Documentación" (ícono BookOpen) visible para todo el equipo.

### Sesión 2026-07-16 — Override LOCAL de promos (la de tienda apaga la global) — DEPLOYADO rev tadaima-00133-nzw

Commit `fa8ae0c` (bundle `index-DHznmcTQ.js` verificado: "Personalizar para mi tienda", "Opacada", "Reemplaza a la global"). Backend 292/292 (+5), vitest 83/83 (+2). QA E2E local con gerente real: personalizó la global 2+pzas−$100 a local −$50 y su venta cobró −$50.

**Regla nueva (pedido Joel, feedback de gerentes):** si un producto tiene promo LOCAL vigente en una tienda, la GLOBAL queda DESACTIVADA ahí — gana la local aunque ahorre menos, y si la local no alcanza por cantidad la global NO revive. Admin sigue siendo el único que toca globales; el gerente "modifica" creando su variante local.

**(1) Motor** (`SaleCalculator.php` ↔ `saleCalc.ts`, en paridad): al agrupar promos por producto, si hay local (store_id != null; el set ya viene filtrado forStore) se descartan las globales de ese producto. `PromoDef.storeId` nuevo en TS; SellPage lo mapea.

**(2) Validaciones a ámbito EXACTO** (`overlappingActivePromos`): local ya NO choca con global (dup ni exclusividad de tipos — crear la local encima es el override deliberado); local vs local misma tienda y global vs global siguen chocando; cap de 2 activas por ámbito exacto (máx 2 globales + máx 2 locales por sucursal).

**(3) UX tab Promos:** botón "Personalizar para mi tienda" (CopyPlus azul) en promos globales para usuarios con tienda — prellena tipo/valores/vigencia (inicio pasado → vacío = empieza ya) y crea la local; chips "Opacada en tu tienda / en N tienda(s)" (global) y "Reemplaza a la global" (local).

**(4) Display prefiere la local** donde se pinta UNA promo: badge de la lista de Caja (SellPage), PromoPills del catálogo de Caja (si hay local, la global no se pinta), PromosPage para gerente/cajero (admin sigue viendo todas con etiquetas) y card pública (local primero, etiquetada con su tienda).

### Sesión 2026-07-16 — Promo "descuento por cantidad" (escalones) + Tienda Online v2.3 — DEPLOYADO rev tadaima-00132-b5d

Commit `8a09d4a` (bundle `index-BZNIM3Jg.js` verificado: "Descuento por cantidad", "Recoger en", qty_discount; API público ya expone `type`/`tiers` = migraciones `2026_07_20_*` aplicadas). Backend 287/287 (+10), vitest 81/81 (+6). QA E2E local: venta en Caja 5×$150 con [2→100, 3→400] cobró $250 y snapshot `promo_amount=500`.

**(1) Promo tipo `qty_discount` (pedido Joel):** "compra N → −$X" con ESCALONES (`product_promotions.type` + `tiers` JSON; buy_n/pay_m ahora nullable). Motor GREEDY por grupos QUE SE REPITE (5 pzas con 2→100/3→400 = 400+100=500, decisión Joel) — espejo exacto `SaleCalculator.php` ↔ `saleCalc.ts` (`qtyDiscountAmount`), clamp al bruto de la línea, stacking con descuento manual intacto.

**(2) Exclusividad de tipos:** un producto NO convive con NxM y qty_discount vigentes con ventana/tienda encimadas — `promoTypeConflictError` 422 nombrando la existente (ambos sentidos, validado también al reactivar); dup mismo tipo re-usa el overlap compartido (`overlappingActivePromos`). Ventanas que no se enciman sí se permiten.

**(3) Snapshot `sale_items.promo_amount`:** monto directo de la parte promo (la derivación `promo_free_qty×price` no existe en el nuevo tipo). Ventas nuevas (ambos tipos) lo llenan; lectores (SalesPage `lineBenefitParts`, SellPage historial) con fallback legacy. Para reportes de Ruben: `parte_promo = promo_amount ?? promo_free_qty×price`.

**(4) UI:** selector de tipo + escalones dinámicos en tab Promos (toggle de status reenvía los campos de su tipo); `landing/src/lib/promoLabel.ts` compartido ("2+ pzas −$100" / tooltip por escalones) en catálogo de Caja, card pública, ProductsPage, PromosPage (banner/TV/grid/WhatsApp con `promoDisplay`) y tickets ("0 gratis" suprimido cuando freeQty=0).

**(5) Tienda Online v2.3:** buscador en fila propia en móvil + tabs y categorías fusionados en una fila scrolleable (menos amontonado); chips de categoría sin productos en el contexto NO se pintan (y el filtro activo se auto-suelta); glass de cards ~0.92 opaco; carrito con selector PROMINENTE "Recoger en: {sucursal} (N disp.)" y tiendas sin WhatsApp excluidas de default/selector; CatalogTab precarga `stores.phone` como WhatsApp editable.

### Sesión 2026-07-16 — Tienda Online v2.2: lo más nuevo + filtros arriba + fondo shader — DEPLOYADO rev tadaima-00131-6mz

Commit `2f90352` (bundle `index-CioTfgj0.js` verificado: "Más nuevos", "webgl2"; API prod devuelve ids desc). Backend 277/277 (+test de orden), vitest 75/75, QA navegador local desktop+móvil.

**(1) Lo más NUEVO primero:** `/public/catalog` ordena `orderByDesc(products.id)` (antes por nombre) — orden estable para "Cargar más"; el grid de entrada es "Lo más nuevo · N".

**(2) Filtros globales arriba (pedido de Joel):** ya no hay "Filtrar y ordenar" por sección — UN solo grid y en la barra STICKY viven: tabs Todo/Productos/Mangas + fila de chips de **categorías** ("Todas" + una por categoría con contador, scrolleable, filtran el grid) + fila de **orden** (Más nuevos default · Precio ↑↓ · A-Z) y "Con promo". Siempre visibles al scrollear.

**(3) Fondo shader WebGL (`ShaderBackground.tsx`):** nebulosa fbm (shader de @atzedent que pasó Joel) tintada rojo/ámbar Tadaima; canvas fixed detrás (contenido `z-10`), `pointer-events:none`, 0.5×DPR, NO se monta con `prefers-reduced-motion` o sin WebGL2 (queda el bg de siempre), cleanup completo al desmontar.

**(4) Premium:** logo del header 26→42px con más glow/aire; `ImageWithFallback` con fade-in al cargar (lazy+async ya estaban; maneja imágenes cacheadas vía `el.complete`).

### Sesión 2026-07-16 — Tienda Online v2.0 + FIX imágenes 404 (GCS) + cuadrícula + cajeros sin promos — DEPLOYADO rev tadaima-00130-bxq

Commits `db80b4e` + `1d77055` + `ed4cc90` (bundle `index-D1xln0rX.js` verificado: "Filtrar y ordenar", "Cargar más", "Con promo"; fotos reales cargando en prod). Backend 276/276, vitest 75/75.

**(1) FIX imágenes del catálogo público (bug de prod):** las fotos viven en GCS (`tadaima-media`) pero `/public/catalog` mandaba solo el `path` crudo y el front armaba `{origen}/storage/{path}` → **404 en todas las fotos**. Ahora `CatalogController` manda `url` resuelta por imagen (accessor `ProductImage->url`, en los 3 endpoints de catálogo) y el front la usa con fallback al path (dev/carritos viejos en localStorage). Verificado vivo: Naruto/Deadpool renderean desde `storage.googleapis.com`.

**(2) Tienda Online v2.0 (brief de Joel: refinamiento SIN redesign, misma identidad glass/rojo/Space Grotesk):** header+buscador+tabs sticky con blur; búsqueda con debounce 250ms + ✕ + contador; tabs con contadores visibles al buscar; chips Relevancia/Precio↑↓/A-Z + "Con promo"; pill de promo `2x1 · hasta {fecha} · {tienda}` en la card pública (backend expone `active_promotions` vigentes en `/public/catalog` + test); badge Agotado (grayscale + CTA "Sin stock"); stock en 1 línea "Disponible · N sucursales" expandible; agregar → toast + bump del botón flotante SIN abrir el drawer; skeletons; "Cargar más" (antes tope silencioso de 100); drawer con CTA sticky "Enviar a {tienda} · $total" + safe-area; página dark-locked (`data-theme="dark"`).

**(3) Layout en cuadrícula (QA de Joel post-v2.0):** las filas horizontales tipo Netflix dejaban hueco con pocas cards y scroll grosero → cada categoría es cuadrícula 2/3/4/5 columnas que llena el ancho; "Ver todo" → "Filtrar y ordenar" (la cuadrícula ya muestra todo); `CategoryRow.tsx` eliminado.

**(4) can_manage_promos por ROL al crear/reasignar usuario:** cajeros nacen con el flag OFF (`roleGrantsPromos`: solo gerente/admin ON); al cambiar de categoría de rol se sincroniza, re-asignar el mismo rol preserva revocaciones manuales; backfill `2026_07_19_000002` apagó no-gerentes existentes. `ProductPromotionPermissionTest` 7/7.

### Sesión 2026-07-18 — Permiso can_manage_promos + anti-duplicados NxM + Insumos hoy/scroll — DEPLOYADO rev tadaima-00129-vp9

QA de Joel (commits `be94403` + `09cbfe6`, bundle `index-CCcYz8zb.js` verificado: "Gestionar Promociones", "promos solo lectura", "Compras de hoy"). Backend 273/273 (+6 tests), vitest 75/75, QA navegador local.

**(1) Permiso por usuario "Gestionar Promociones" (`users.can_manage_promos`, migración `2026_07_19_000001`):** default **TRUE** (modelo de REVOCACIÓN, al revés de can_view_cost/can_edit_catalog): gerentes siguen creando promos como siempre; el admin lo QUITA por usuario en Admin→Permisos (nueva SectionBox con toggle). Gate en capas: rol admin/gerente (igual) + `promoManageError()` (Controller base, espejo de catalogEditError) en store/update/destroy de promos + scope de tienda intacto; admin siempre. Sin permiso el tab Promos queda solo-lectura con nota. OJO patrón: helper `canManagePromos()` usa `!== false` (columna NOT NULL default 1 — null = atributo no cargado, se trata como default). `ProductPromotionPermissionTest` 5/5.

**(2) Promos — Inicia sin pasado + anti-duplicados por rango:** el calendario "Inicia" ya no acepta fechas anteriores a hoy (`minValue`). `duplicatePromoError`: otro MISMO NxM en el producto solo si la vigencia NO se encima con una activa (2x1 julio + 2x1 diciembre OK; encimada → 422 nombrando a la existente). Tiendas distintas no chocan; global choca con todas; crear pausada se permite (al reactivar se re-valida). + El tope de 2 activas ahora es POR ÁMBITO de tienda (antes contaba todas las sucursales juntas y Norte quedaba bloqueada por las promos de Centro).

**(3) Insumos:** Reporte abre con rango HOY→HOY (antes 30 días); "Compras recientes"→"Compras de hoy" (solo día-negocio; histórico vía rango del Reporte); listas Por categoría/Top insumos con scroll interno (max 56vh) para que no crezcan infinito.

### Sesión 2026-07-18 — UX Promos/filtros + promos visibles en catálogo de Caja + tope 2 activas — DEPLOYADO rev tadaima-00128-t66

QA de Joel (3 cierres, commits `57b7593` + `c436730`, bundle `index-DhNlvHAL.js` verificado con markers "Ver todos"/"aquí no hay nada más que guardar"/"Productos con Promo"). Suite backend 267/267 (+1 test), vitest 75/75, QA en navegador local.

**(1) Modal Editar Producto — doble "Guardar" confundía:** en el tab Promos (edición) el footer ya NO muestra Eliminar/Cancelar/Guardar Cambios (guardaban el PRODUCTO); ahora solo "Cerrar" + hint "Las promociones se guardan al instante con su propio botón". En alta y en los otros tabs el footer sigue normal. (ProductsPage `ProductModal`, condicionado por `activeTab === "promociones" && product`.)

**(2) Filtros de Productos — chip "✕ Ver todos":** aparece solo con filtro activo (Por agotarse/Agotados/Promos/Más vendidos) y limpia los 4. + "Más vendidos" ahora también apaga Promos (quedaba prendido por debajo) y el header dice "Productos con Promo" con ese filtro. ("Productos sin Costo" NO es filtro de grid — abre su modal.)

**(3) Promos visibles en el catálogo de Caja (`ProductCatalogModal`):** pill verde `🎟 {n}x{m} · hasta {fecha}` bajo el nombre en ambas variantes de card (normal y preventa) — máx. 2 pills (orden: prioridad desc, id asc — mismo desempate que el motor) + chip "+N"; tooltip con nombre/vigencia. Los productos ya traían `active_promotions` filtrado por tienda en el payload.

**(4) Tope de 2 promos ACTIVAS por producto (pedido "sería mejor 2 solo activas"):** `ProductPromotionsController::activePromoCapError` — crear una 3ra activa o REACTIVAR una pausada con 2 vivas → 422 "pausa o elimina una antes de activar otra". Crear pausada sí; editar una ya activa no se bloquea (tolerante a excedentes legacy). Test `test_max_two_active_promos_per_product`.

### Sesión 2026-07-18 — Insumos con ORIGEN DEL DINERO + calendarios estandarizados — DEPLOYADO rev tadaima-00127-xg4

Pedido de Joel (QA del equipo): registrar de dónde salió el dinero de cada compra de insumo, y usar el calendario de rango "bonito" en todos lados. Bundle `index-scLTK2ey.js` verificado vivo (markers "Por origen del dinero", "Dinero propio", "Sin vencimiento"). Backend 266/266 (6 tests nuevos), vitest 75/75. QA manual en navegador local (sqlite): compra propio sin caja ✓, reporte by_source ✓, pickers abren/limpian ✓.

**(1) Origen del dinero en compras de insumos (migración `2026_07_18_000001`):** `supply_movements.money_source` string(20) nullable (`caja`/`caja_chica`/`propio`) + `payer_name` (100, solo propio); backfill: compras históricas → `'caja'` (todas salían de caja); NULL = no aplica (consumo/ajuste). **Regla:** origen `caja` = camino histórico INTACTO (exige caja abierta, crea `cash_movements salida` ligada, el corte la refleja); `caja_chica`/`propio` = **NO exigen caja y NO tocan el corte** (`cash_movement_id`/`register_session_id` NULL — el drill-down del corte filtra por sesión, así que quedan fuera por construcción; NO es bug). `SupplyService::registerPurchase` bifurca; validación `payer_name required_if propio` con mensaje en español. UI (SuppliesPage): 3 pills "¿De dónde salió el dinero?" + input "¿Quién puso el dinero?" (propio), banner/botón/toast/invalidaciones de caja condicionados a origen caja, chip de origen en Compras recientes (Caja neutro / Caja chica ámbar / "Propio · Mario" azul), reporte con bloque "Por origen del dinero" (`by_source` en `/reports/supplies`) + hint "solo Caja descuenta del corte". **Fix de seguridad de pasada:** `GET /supplies/movements` y `/reports/supplies` NO scopeaban por `company_id` (mezclaban empresas) → scope agregado + test. Fuera de alcance (dicho): ledger real de caja chica (saldo/reposiciones) — hoy es solo registro.

**(2) Calendarios estandarizados (pedido: "siempre que usemos un rango de fechas se use ese componente"):** la librería YA era `react-aria-components` con `ui/DateRangePicker`/`ui/SingleDatePicker` compartidos (Cortes/Preventas). Extensiones: `DateRangePicker` +`minValue`; `SingleDatePicker` +`onClear` (botón × HERMANO del AriaButton — botón-en-botón mata el press de react-aria; sin onClear el trigger queda byte-idéntico). Migrados de `<input type="date">` nativo: **Promos** (Inicia/Vence → 2× SingleDatePicker encadenados con ×; NO el rango: obligaría ambas fechas y mataría "Programada sin fin"; guard: mover Inicia después de Vence limpia Vence), **Insumos** filtros (DateRangePicker max hoy), **Cancelaciones** (ídem + setPage(1)), **Apartados** y **Caja→Apartar** (SingleDatePicker min hoy + ×; fuera el hack `colorScheme:light`). **De-dup ReportsPage:** el RangeCalendar inline (~140 líneas) → compartido con min 365 días/max hoy + apaga preset al elegir manual. **SalesPage inline NO se tocó** (su `isFetching` spinner es el único feedback de carga — load-bearing). 

**Nota gcloud (operativo):** la config activa de la Mac suele ser de OTRO cliente (o2s1/22digital) y la config `default` tiene typo (`impuLsodigitaldorado`) → deploys SIEMPRE con `--project impusodigitaldorado --account doradoaguilusjoel@gmail.com` explícitos (un deploy sin flags casi crea el servicio en el proyecto ajeno — se mató a tiempo, verificado limpio).

### Sesión 2026-07-17 — STACKING promo+descuento (CAMBIO DE REGLA) + visibilidad total de beneficios — DEPLOYADO revs tadaima-00124/00125/00126

QA de Joel, 3 deploys:

**rev 00124-xwg — fix(promos) banner no generaba imagen:** el export hacía `fetch(dataUrl)` y el CSP no permite `data:` en connect-src → bloqueado silencioso. Ahora `toBlob()` de html-to-image directo + `skipFonts` (evita fetch de Google Fonts que el CSP también bloquearía).

**rev 00125-fwd — feat STACKING (CAMBIO DE REGLA DE NEGOCIO, Joel 2026-07-17; antes no-stacking cerrado 2026-07-14):** la promo NxM aplica PRIMERO y el descuento manual se calcula SOBRE el resultado (percent sobre neto-promo; fixed clampeado). Caso QA: 2×$2,900 con 2x1 −$100 → **$2,800** (antes $5,700: el manual reemplazaba la promo). `saleCalc.ts` + `SaleCalculator.php` en espejo; `CalcLineResult` expone `promoPart`/`manualPart`; **`sale_items.discount_amount` = beneficio TOTAL (promo+manual)** — rollup `sales.discount` intacto; `benefit_type='discount'` con manual pero `promo_*` SIEMPRE persistidos si la promo aplicó (así el historial muestra ambos). Caja: badges promo (verde) y desc (rojo) CONVIVEN; `LineDiscountModal` preview usa base neto-promo. + Productos: chip filtro "Promos" + badge "2x1 · hasta {fecha}" (embed trae `ends_at`). Tests: saleCalc 75/75, `PromotionCheckoutTest` reescrito a stacking, suite 260/260.

**rev 00126-tqj — feat visibilidad de beneficios en TODO el detalle + reportes exactos:** (1) SalesPage (Ventas/Historial) detalle expandido: badges por línea + neto real con bruto tachado (antes solo bruto — QA "la promo no se ve"); (2) ticket reimpresión con sub-líneas SEPARADAS promo/desc (helper `lineBenefitParts`: parte promo = `promo_free_qty × price`, manual = resto); (3) SellPage Historial del Día: chips separados; (4) **ReportsPage: neto por producto EXACTO** — con beneficios por línea usa `total − discount_amount` de ESA línea (el producto con promo absorbe SU descuento; ya no prorratea al resto del ticket); legacy sin líneas conserva prorrateo. Exports Excel/PDF de Ruben heredan el número (leen groupedProducts). (5) **CLAUDE.md raíz: sección "Descuentos y Promos — modelo de datos para reportes"** para Ruben (columnas, stacking, separar partes, rollups, legacy, store_id).

### Sesión 2026-07-17 — Promos: visibilidad cruzada sin duplicar — DEPLOYADO rev tadaima-00123-dgt

Confirmación de Joel al diseño (local o todas las tiendas, visibles entre tiendas para no duplicar en el mismo producto). 2 cierres (commit del feat, bundle `index-DyHfjvT8.js`): (1) chip del tab para gerente decía "Tu tienda" en promos AJENAS → ahora "Otra tienda (visible para no duplicar)"; (2) gerente podía pausar/borrar promos globales o de otras tiendas → `promoMutationGateError` 403 backend + botones ocultos en UI (solo muta las de SU tienda; globales/ajenas = solo lectura). `PromoStoreScopeTest` 5/5, suite 259/259.

### Sesión 2026-07-16/17 — Scoping por tienda (promos + insumos) + fix "Programada" — DEPLOYADO rev tadaima-00122-vwn

QA Joel: "creé una promo y no sale en /promos" + pidió que promos e insumos elijan tienda. Commit `1ff7054`. Bundle `index-fAFO6V7b.js`.

**Diagnóstico del "no sale":** causa más probable = promo con **fecha de inicio futura**: el chip decía "Activa" (status field) aunque `currentlyActive` la excluye hasta que empiece → invisible en Caja y /promos. Fix display: chip azul **"Programada · inicia {fecha}"** + empty-state de /promos explica las causas. (Vigencias en sí ya estaban bien: `vigencyDates` ancla a día-negocio Tijuana.) Nota: no se pudo confirmar contra la BD de prod (acceso denegado por policy — correcto).

**Scoping por tienda:**
- Migración `2026_07_17_000001`: `product_promotions.store_id` + `supplies.store_id`, ambos NULL = todas/empresa (compat con datos existentes — las promos/insumos previos quedan globales).
- **Promos**: admin elige tienda al crear (select "Todas las tiendas"); gerente FORZADO a la suya (`scopedStoreId`). Motor: `CheckoutService` filtra `forStore($storeId)`; el embed `active_promotions` viene filtrado con `?store_id` (Caja siempre lo manda → espejo frontend saleCalc sin cambios). PromosPage: gerente/cajero solo ven globales o de su tienda; admin todas con etiqueta. Chip de tienda en el tab de promos. OJO: el tab NO edita tienda de promos existentes (solo alta) — para cambiar tienda: borrar y recrear.
- **Insumos**: admin elige tienda en SupplyFormModal ("Toda la empresa" + tiendas); gerente forzado a la suya; `index` para no-admin filtra (NULL O su tienda); chip en el catálogo. El inline-create del combobox crea "toda la empresa" para admin.
- Tests: `PromoStoreScopeTest` 4/4 (global aplica / misma tienda aplica / otra tienda NO / embed filtrado). Suite 258/258 · vitest 73/73.

### Sesión 2026-07-16 — Promos: página + banner WhatsApp + Modo TV + badge en Caja — DEPLOYADO rev tadaima-00121-tfx

Pedido Joel (dudas de prioridad/visibilidad + idea banner/TV). Commit `a7b903f`. Bundle `index-C-otmNye.js` (markers "Modo TV", "share-banner-modal", "Prioridad (desempate)", "image-base64").

1. **Página /promos** (admin/gerente/cajero; PageKey `promos` en permisos.ts + NAV_BY_ROLE + hoja en NAV_TREE): lista promos NxM vigentes leyendo `active_promotions` embebido de products light (NO hay endpoint global de promos; se agregó el campo a `ProductLight` en packages/api). Refetch 60s.
2. **Banner compartible** (`ShareBannerModal` en PromosPage): nodo 1080×1350 branding (logo data-URL, gradiente rojo, foto, NxM gigante, precio "llévate N paga M", vigencia de `getProductPromotions`) → PNG con **html-to-image** (dep nueva). Compartir: `navigator.share({files})` (móvil → share sheet → WhatsApp → lista contactos SIN número), `wa.me/?text=` (texto, desktop) y descarga. **Backend nuevo**: `GET /products/{id}/image-base64` (primera imagen como data-URL; la URL pública de GCS sin CORS taintéa el canvas — por eso base64 same-origin). `ProductImageBase64Test` 2/2.
3. **Modo TV** (`TvMode`): carrusel fullscreen (requestFullscreen) auto-rotativo 8s con motion; foto con glow + NxM gigante gradiente + precio; dots de progreso; sale con Esc/doble-click; slide "Bienvenido a Tadaima" sin promos; se actualiza solo con el refetch.
4. **Caja**: badge verde "Promo NxM" en el renglón de resultado del producto (antes el cajero solo veía la promo al aplicar en carrito). **ProductPromotionsTab**: help-text bajo "Prioridad (desempate)" — solo importa con VARIAS promos (gana la que más ahorra; empate → prioridad mayor; con una sola, dejar en 0).

Respuestas documentadas: prioridad = desempate puro (SaleCalculator:165-172); promos GLOBALES por producto (sin store_id). Backend 254/254 · vitest 73/73.

### Sesión 2026-07-16 — QA prod rev 00119: 4 fixes UX (menú, catálogos preventa, insumos, caja angosta) — DEPLOYADO rev tadaima-00120-jnf

QA de Joel en prod. Commit `a9f0e23`. Bundle `index-BcIkSdhJ.js` (markers "Nuevo · Sin asignar", "quick-assign-modal", "floating-menu-btn", "y usarlo").

1. **Menú**: el logo Tadaima ES el toggle colapsar/expandir (se quitó el botón que quedaba hasta abajo); modo colapsado conserva los grupos como dropdown inline (`RailGroup`, mismo `openGroups`) en vez de aplanar → rail corto sin scroll.
2. **Preventas→Catálogos (gerente)**: el status es GLOBAL en BD (no existe por tienda); el badge ahora es por-tienda para gerente: sin unidades asignadas → "Nuevo · Sin asignar" (ámbar, tooltip con status global) o "Llegó · Sin participación" (gris). + botón **Asignar** → `QuickAssignModal` (pide unidades de MI tienda vía `updatePreSaleCatalog({store_limits})` — backend `storeLimitScope` ya protege otras tiendas; toggle "Publicar ahora" si el global está draft, publicar es global). Editar catálogo ajeno sin unidades mías → cae directo al tab Unidades (`initialTab`). OJO: backend bloquea asignar en arrived/closed/cancelled (PreSaleCatalogsController:198-201) — el botón solo sale en draft/published. Se agregó `store_limits` a `UpdatePreSaleCatalogInput` (types.ts).
3. **Insumos**: combobox con alta al vuelo en Registrar compra — teclear filtra, "Crear '{x}' y usarlo" da de alta (POST /supplies solo pide name) y auto-selecciona; solo admin/gerente crean. **Scoping**: catálogo por EMPRESA (tiendas comparten nombres, correcto); gastos amarrados a la sesión del comprador (no se cruzan). **Gap cerrado**: index filtraba NADA (leakeaba insumos entre empresas), update/movements sin check de pertenencia → ahora company_id filtrado + 403. `SupplyCompanyScopeTest` 4/4.
4. **Caja < 1024px**: sidebar oculta + botón flotante (logo, abajo-izq; sube a bottom-24 en <768 por la barra de cobro) que abre el menú como drawer overlay con backdrop → carrito+cobro recuperan ~216px. Solo en /caja; Dashboard intacto.

Suite backend 252/252 · vitest 73/73.

### Sesión 2026-07-16 — Mitigación de cajas abiertas por días (logout guard + bloqueo venta stale) — DEPLOYADO rev tadaima-00119-jrp

Pedido por Joel: cajas quedan abiertas por días en pruebas. Decisiones: logout BLOQUEADO hasta corte · venta BLOQUEADA sobre caja de día anterior · auto-cierre por cron DIFERIDO. Commit `fdc9e2f`.

1. **CloseCashModal compartido** (`landing/src/components/cash/CloseCashModal.tsx`): extraído del inline de SellPage; conteo + POST /cash/close + limpieza sincrónica de cache `['cash','activeSession']`; entrega el corte vía `onClosed` (el consumidor decide resumen/print).
2. **Logout guard** (`Layout.tsx`): logout con caja abierta → corte OBLIGATORIO en modal (sin opción de saltar), luego resumen imprimible (CashCloseSummaryModal) → logout. Refetch de la sesión antes de decidir. + **pill ámbar global** en sidebar (`stale-cash-pill`) cuando la caja es de día anterior, visible en todas las páginas, click → /caja. Resuelve pendiente `task_bloquear_logout_caja_abierta`. LIMITACIÓN: el logout involuntario por 401/token caduco no se puede gatear (AuthContext limpia directo) — lo cubre el punto 3.
3. **Guard backend** (`SalesController::cashSessionGuardError`): POST /sales → 422 `CASH_SESSION_CLOSED` (sesión cerrada) o `CASH_SESSION_STALE` (**día-negocio Tijuana anterior Y 12h+ desde apertura** — doble regla deja vivir turnos que cruzan medianoche: abrió 8pm cobra 1am = 5h → pasa). Espejo frontend en `handleCheckout` (`isBlockedStaleSession`, corta antes del roundtrip → abre corte) + `handleCheckoutError` maneja los 422 (cubre PWA vieja).
4. **Tests**: `CashSessionGuardTest` 4/4 (fresh OK / closed 422 / stale 30h 422 / medianoche 5h OK con `Carbon::setTestNow`). Suite backend 248/248, vitest 73/73.

**Fase futura (diferida)**: auto-cierre nocturno 5am Tijuana. OJO: Cloud Run NO corre scheduler (supervisord = solo php-fpm+nginx; `drafts:cleanup` hourly de routes/console.php NUNCA dispara en prod) → requiere Cloud Scheduler → endpoint/job. Diseño: force-close con closing_cash=apertura + SystemLog 'auto-cerrada' para revisión de gerente.

Bundle vivo `index-DfAHtoc2.js` (markers "Cierra tu caja para salir", "stale-cash-pill", "haz el corte antes de vender").

### Sesión 2026-07-15/16 — Anticipo real en liquidación + merge develop (Reportes Ruben) + costo real preventas — DEPLOYADO revs tadaima-00117-wwn y tadaima-00118-lcv

Tres frentes en `feat/productos-sin-costo-y-ticket-bold` (PR #2 = PR de integración):

1. **fix(caja) — chip Anticipo $0 en liquidación (rev 00117)**: `loadPreSaleOrderIntoCart` nunca poblaba `depositAmount` en items cargados → el chip leía `?? 0` y mostraba $0 siempre; y el "de $X" mostraba el saldo (precio escalado), no el total original. Ahora cada línea guarda su share del anticipo pagado (total original − saldo prorrateado, mismo ratio del balance) y el chip muestra "Anticipo $X de {total original}" + "Liquidado" al saldar. SOLO display: el cobro sigue usando `activeMesa.depositAmount` (los sumadores de anticipo filtran `sellingCatalogId != null` → items cargados excluidos). Commit `c5828ab`.
2. **merge `origin/develop` (Ruben, `899d3b4`)**: refactor ReportsPage → exports extraídos a `landing/src/pages/reports/{exportExcel,exportPdf,reportFormat,reportTypes}.ts`; Excel del Reporte del Día (SalesPage) con Comisión Terminal/IVA/Venta Neta; `CLAUDE.md` raíz. Merge validado con `git merge-tree`: **0 conflictos**; único archivo compartido SalesPage en funciones distintas (él: exportDailyReportXlsx; main: Historial; Joel: bold ticket). Gate `canViewCost` conservado en su refactor. OJO: Ruben commiteó a `develop` (retirada) — recordarle usar `dev/qa-handoff`. Commit merge `29a69b9`.
3. **fix(reportes) — costo real de preventas en ANTICIPOS (rev 00118)**: la columna "Costo Producto" (tabla APARTADOS Y PREVENTAS) leía `total_cost`, que por **Opción B** solo se llena el día de la entrega → anticipos siempre $0 aunque el snapshot existiera (`pre_sale_order_items.cost`, ADR-015, gateado por `canViewCost()` en el Resource). Nuevo campo informativo `pre_sale_costo_real` (acumula `item.cost * qty` SIEMPRE, anticipos incluidos) → Excel (columna existente), PDF (columna nueva gateada + fix fila TOTAL desalineada de 6 celdas en tabla de 5) y pantalla ("Costo Real (Producto)" en Información de Preventa). `total_cost`/`total_profit` intactos: la utilidad se sigue reconociendo al entregar. Commit `e5f56bc`.

Bundle vivo `index-CTPP_G8z.js` verificado (markers "pre_sale_costo_real", "Costo Real (Producto)", "APARTADOS Y PREVENTAS", "Comisión TPV"). `vite build` OK, `vitest` 73/73 en cada paso (post-merge y post-fix).

### Sesión 2026-07-15 — UI/UX POS (4 frentes) — DEPLOYADO rev tadaima-00116-848

Rediseño pedido por Joel + Ruben. Deploy único `gcloud run deploy` (Cloud Build); bundle vivo `index-BrI9vR-c.js` verificado (markers "Colapsar menú", "Piso", "cortesía"×2, "tadaima-nav-collapsed"). `vite build` OK, `vitest` 73/73. Ticket 58mm bold (rev previa, sin deploy) viajó también en este deploy.

- **(1) Menú lateral (`Layout.tsx`):** rail de 76px → sidebar ancha (216px) con etiquetas y grupos colapsables. Agrupación de Ruben: **Ventas** ⊃ Historial/Cortes/Reportes · **Inventario** ⊃ Existencias/Traslados; Productos/Insumos/Clientes/Preventas sueltos; Inicio + Caja (CTA rojo) arriba. El grupo con la ruta activa se auto-expande; estado de grupos + colapso del rail persistidos en localStorage; botón para colapsar a icon-rail (recupera espacio en Caja). Gating por rol intacto (grupo con 1 hijo → link directo). Un solo menú para Dashboard y POS.
- **(2) Editar Producto → Inventario (`ProductsPage.tsx`):** lista plana mezclada → **una tarjeta por tienda con columnas Piso | Bodega** conectadas (cada una su input de uds), patrón QuickStock; central/sin-tienda en "Otros almacenes". Admin ve todas; gerente/cajero solo la suya. Se quitó el select "agregar ubicación" (slots directos). `locations` gana `storeId`. Mismo guardado (`updateInventory` por almacén).
- **(3) Caja responsiva (`SellPage.tsx` + `hooks/useMediaQuery.ts`):** bajo 768px el panel se ocultaba entero (`hidden md:flex`) → ahora **hoja completa** que abre desde una **barra inferior fija** con TOTAL + COBRAR SIEMPRE visibles. Ancho md fluido (360→460).
- **(4) Hardening Total $0 (`SellPage.tsx`):** confirmación **"¿Cobrar $0?"** cuando un descuento deja el total en $0 con subtotal>0 (evita $0 accidental por descuento atorado en localStorage; la foto del bug era caché PWA del build viejo con "PROMO" global ya retirado). Clamp ≥0 en la rama de preventa cargada. QA en prod pendiente de Joel (menú, inventario, caja angosta, preventa+descuento; hard-refresh por caché PWA).

### Sesión 2026-07-15 — Productos sin Costo (captura rápida) — DEPLOYADO rev tadaima-00115-l4f · + Ticket 58mm en BOLD (local, sin deploy)

**Productos sin Costo (deployado):** botón con contador en la barra de Productos — rojo con N cuando faltan, apagado/deshabilitado en 0 — que abre un modal-tabla grande (`MissingCostModal.tsx`) para capturar el **costo real** rápido, sin abrir el editor completo del producto. Solo visible para quien ve costos (admin siempre, o flag `can_view_cost`); editar gateado a admin/gerente (igual que el backend). Cada fila guarda solo `{cost}` vía `PUT /products/{id}` (name es `sometimes` → no toca precios ni nada más), optimista + invalida el cache → la fila se pone verde, baja el contador "faltan X" y sale de la lista. Reemplaza el viejo filtro in-grid `showNoCost`. **Sin cambios de backend.** Bundle vivo `index-RcI7CXPq.js` verificado ("Productos sin Costo"×2 + testid `missing-cost-modal`). `vite build` ✅.

**Ticket 58mm en BOLD (aplicado local, NO deployado por instrucción de Joel):** `font-weight:700` en el `body{}` de los 3 puntos de impresión (`doPrintTicket`/SellPage, `printTicket`/SalesPage, `buildPrintHtml`/CashCloseSummaryModal) → todo el texto sale en negrita en la térmica; título y totales en `900` siguen como el peso más fuerte (jerarquía intacta). Colores ya en `#000` (los grises restantes eran de la barra de pantalla `.no-print`, oculta al imprimir). Viaja en el próximo deploy. Ver [[project_ticket_print]].

### Sesión 2026-07-15 — Descuentos v2 FASE 3: PROMOCIONES NxM por producto (2x1, 3x2…) — DEPLOYADO rev tadaima-00114-ntt

**Promos "compra N, paga M" pegadas al producto, aplicadas SOLAS en caja.** El motor ya existía en `saleCalc.ts` desde la Fase 0 — esta fase lo activó end-to-end.

**Backend:**
- Migración `2026_07_15_000002`: `product_promotions` (product_id, name, buy_n/pay_m, starts_at/ends_at, status active|paused|expired, priority). Índice (product_id, status, ends_at).
- `ProductPromotion` con scope `currentlyActive()` (vigencia lazy en SQL, sin cron); listado admin marca `expired` honesto (write-behind).
- CRUD anidado `products/{product}/promotions` (mutar = admin/gerente vía adminOrManagerGate; listar = todos). Validación `pay_m < buy_n`.
- `SaleCalculator::bestPromoBenefit` (espejo exacto de saleCalc.ts): groups=floor(Q/N), gratis=groups×(N−M), mejor-para-cliente gana (ahorro > priority > id), POR LÍNEA. CheckoutService carga las vigentes de los productos del carrito y recomputa — `applied_promotion_id` del cliente jamás se lee. Snapshot promo_name/promo_free_qty en sale_items (ADR-015: borrar la promo no toca tickets).
- `active_promotions` embebido en el payload de productos (light + full, eager-load) — cero round-trips extra en Caja.
- Tests: `PromotionCheckoutTest` 6 (2x1 con snapshot, mejor gana, no-stacking manual>promo, pausada/vencida/futura no aplican, Q<N full, pago con promo inexistente → 422) + `PromotionCrudTest` 7 (validación, RBAC, pause/resume, expiración lazy, 404 cross-product, **TZ negocio**). Suite **244/244**.

**Frontend:**
- 4ª tab **"Promos"** en el editor de producto (`ProductPromotionsTab.tsx`): alta nombre/N×M/vigencia/prioridad + pausar/reanudar + eliminar; aviso "guarda el producto primero" en alta nueva.
- Caja: badge VERDE automático en la línea ("2x1 Verano · 1 gratis −$100"), neto con bruto tachado; el badge aparece/desaparece solo al cambiar cantidades. Los 3 snapshots de ticket generalizados (etiqueta "Promo X" además de "Desc. motivo").
- El motor del carrito recibe las promos del payload de productos (`recalculateSale({promotions})`).

**Review (code-reviewer) — 1 HIGH corregido antes del deploy:** las fechas de vigencia se guardaban en UTC crudo → una promo "vence el 20" moría a las ~5pm de Tijuana. Fix: `vigencyDates()` en el controller ancla fechas planas al día completo en la TZ del negocio vía `DateRange` (mismo patrón de cortes, TODO #117), display en la tab convierte de vuelta con BUSINESS_TZ, y test de regresión con Carbon::setTestNow (22:00 Tijuana del último día = viva; 00:30 del siguiente = muerta). + MEDIUM: 422 de total desincronizado (promo vencida con cache fresco) ahora refresca productos y avisa claro al cajero en vez del error críptico.

**Verificación:** phpunit 244/244 · vitest 73/73 · vite build ✅ · Playwright `promotions.spec.ts` 3/3 (API snapshot, pausada→422/full ok, UI badge verde + total) + insumos 3/3 + line-discounts 4/4 + suite general 27 passed / 0 failed.

### Sesión 2026-07-15 — Descuentos v2 FASE 2: módulo INSUMOS ligado a caja + fix Historial — DEPLOYADO rev tadaima-00113-k7r

**Módulo Insumos completo** (compras de operación pagadas con efectivo de la caja) + fix del Historial del Día que pidió Joel (las líneas con descuento salían en bruto).

**Backend:**
- Migración `2026_07_15_000001`: `supplies` (catálogo por empresa: name/category/unit/is_active) + `supply_movements` (type purchase|consumption|adjustment, quantity, amount, note, register_session_id, **cash_movement_id** linkeado, user_id).
- `SupplyService::registerPurchase`: transacción única → valida caja abierta del usuario (422 si no) → crea `cash_movements salida "Insumo: X"` → crea supply_movement linkeado (patrón ADR-016). **Clave:** el corte ya resta TODAS las salidas en expected_cash → la compra se auto-balancea; el bloque de insumos en reportes es informativo, jamás se re-resta.
- `SuppliesController`: catálogo (CRUD admin/gerente vía adminOrManagerGate; listar todos), compras (cualquier user con caja abierta), movimientos (cajero solo los suyos), `GET /reports/supplies?from&to` (gasto por categoría + top insumos).
- `ReportsController`: `total_supplies`/`supplies_count` por sesión en `/reports/cash` + summary; `supply_purchases[]` en el detail del corte.
- Tests: `SupplyPurchaseCashLinkTest` (7: salida linkeada misma tx, atómico, sin caja→422, expected_cash refleja, consumo no toca caja, RBAC, amount>0) + `SupplyReportRangeTest` (2). Suite **231/231**.

**Frontend:**
- Página **Insumos** (`/insumos`, nav para admin/gerente/cajero): tab Registrar compra (insumo + qty + efectivo + nota, aviso si no hay caja abierta, compras recientes) · tab Catálogo (CRUD con modal, admin/gerente) · tab Reporte (rango, por categoría + top).
- `CashCloseSummaryModal`: fila "· De salidas, insumos (N)" en el resumen + bloque "Insumos del día" en el desglose + ambas en la impresión 58mm.
- `packages/api/src/supplies.ts` + hooks `useSupplies` + queryKeys + PageKey/nav/ruta.
- **Fix Historial del Día** (pedido de Joel tras probar Fase 1 en prod): las filas de items ahora muestran bruto tachado + badge "Desc. Dañado −$X" + neto; el chip "Descuento" del footer leía `sale.discount_amount` (campo inexistente) → `sale.discount` (nunca se había mostrado).

**Review (code-reviewer): 0 CRITICAL/HIGH.** Fixes aplicados: (1) invalidación con key real `queryKeys.reports.cash()` + `cash-session-detail` (el `["cash"]` a secas no prefixea `['reports','cash']` → Cortes quedaba stale 30s); (2) `esc()` en TODO el HTML del corte impreso (nombres de insumo/item/descripciones — document.write no escapa). OJO aprendido: `noopener` en `window.open` devuelve null y ROMPE la impresión — no usarlo; la defensa es el escape.

**Verificación:** phpunit 231/231 · vitest 73/73 · vite build ✅ · Playwright: `insumos.spec.ts` 3/3 (salida linkeada + expected_cash baja $80, sin caja 422, flujo UI completo) + `line-discounts.spec.ts` 4/4 + suite 27 passed / 0 failed.

### Sesión 2026-07-14/15 — Descuentos v2 FASE 1: descuento POR LÍNEA end-to-end + eliminado el descuento global — DEPLOYADO rev tadaima-00112-mkl

**El reemplazo completo del "Promo" global buggy.** El cajero ahora descuenta N de M unidades de una línea (ej. 2 de 3 dañadas): si N < M la línea se PARTE en unidades a precio completo + unidades descontadas; quitar el descuento re-fusiona. Caso del cliente validado end-to-end: 3 uds $100, 2 dañadas −$20 c/u = **$260** (test API + test UI Playwright).

**Backend (el server ya NO confía en montos del cliente):**
- Migración `2026_07_14_000001`: 11 columnas de beneficio en `sale_items` (benefit_type, discount_kind/basis/value/**amount**/reason/note/authorized_by + applied_promotion_id/promo_name/promo_free_qty para Fase 3). `sale_items.total` sigue BRUTO; `sales.discount` = rollup Σ beneficios → el invariante `total = subtotal − discount` sobrevive en TODOS los reportes.
- `SaleCalculator.php` (gemelo de saleCalc.ts): recomputa cada beneficio server-side. Payload v2 = `calc_version: 2` + `items[].line_discount {kind,basis,value,reason,note}` — **nunca viaja un monto**. Pago que no cuadra con el recompute → 422.
- `CheckoutRequest`: v2 prohíbe el `discount` global (`in:0`) y `calc_version` sin items (`prohibited`); percent > 100 → 422. Path legacy intacto (ventana de compat para PWA cacheado, se retira en Fase 5).
- Zip posicional items→draft_items→sale_items con `orderBy(id)` + guard de conteo. `discount_authorized_by` = user del token, nunca del payload.
- Tests: `LineDiscountCheckoutTest` 8/8 (split persiste, server pisa montos manipulados, legacy vivo, clamp, resource). Suite completa **222/222**.

**Frontend:**
- ELIMINADO: modal Promo, botón Promo, `Mesa.discount`, applyPromoPct/Final/clearPromo. `promo.ts` queda congelado solo para reimprimir tickets históricos (`discountPct`).
- `LineDiscountModal` (componente nuevo en components/sell/): unidades a descontar (menos que la línea → aviso de split), $/% × por unidad/por línea, motivos (Dañado/Caducidad/Exhibición/Cortesía/Otro) + nota, preview en vivo con el MISMO cálculo del cobro.
- SellPage: `applyLineDiscount` (split) / `removeLineDiscount` (merge-back, prefiere línea padre); botón "Desc." + badge rojo con motivo en cada línea; neto con tachado del bruto; merge de addToCart solo en líneas "planas"; stock guard suma todas las líneas del producto.
- Los TRES checkout builders mandan v2 (arregla de paso el gap: los flujos mixtos de preventa nunca enviaban el descuento).
- Tickets (SellPage + SalesPage): sub-línea por beneficio ("Desc. Dañado −$40", negro puro 58mm), totales Subtotal/Descuentos/TOTAL; ventas viejas conservan el render "Promo (X%)". `esc()` nuevo escapa nombres/etiquetas en el HTML del ticket.

**Reviews (security + code, hallazgos corregidos antes del commit):**
- security: cero CRITICAL. Fix M1: `discount` bajo v2 era `max:0` → `in:0` (un negativo inflaba el total y rompía el invariante); `calc_version` prohibido sin items. Fix M2: escape HTML en tickets (promo_name de Fase 3 iba a ser sink XSS). H1 conocido: path legacy sigue confiando en `discount` hasta Fase 5 (aceptado, roadmap).
- code: fix HIGH — los tickets de los 2 flujos mixtos mostraban el BRUTO (sin restar descuentos de línea) aunque el cobro era correcto; ahora usan el neto + sub-líneas de descuento. + LOWs: key en modal, merge-back prefiere parentLineId, comment stale.

**Verificación:** phpunit 222/222 · vitest 73/73 · vite build ✅ · Playwright: `line-discounts.spec.ts` 4/4 (LD-01 API split $260, LD-02 monto manipulado 422, LD-03 legacy+v2 422, LD-04 UI completo) + suite general 29 passed / 0 failed.

**Fix de entorno e2e:** `landing/.env.local` apuntaba a :8002 (override muerto de otra sesión) → :8000. Esto desbloqueó los tests de UI que antes ni corrían (TC-54..70). Backend local para e2e: `php -S` desde `public/` con el router de Laravel (`vendor/laravel/framework/.../server.php`) — artisan serve no propaga env vars al hijo.

### Sesión 2026-07-14 — Descuentos v2 FASE 0: lineId + recalculateSale (fundación, cero cambio visible) — DEPLOYADO rev tadaima-00111-vb4

**Contexto:** arranca el proyecto Descuentos v2 (spec del cliente): eliminar el descuento global de mesa (buggy: estado mutable que sobrevive cambios del carrito) y reemplazarlo por descuentos por línea + promos NxM + cupones + módulo Insumos. Plan de 6 fases en `~/.claude/plans/ok-si-lo-ocupamos-structured-feigenbaum.md`; directo en main, deploy por fase.

**Fase 0 (esta sesión) — solo frontend, paridad exacta de comportamiento:**
- **`landing/src/lib/saleCalc.ts` (NUEVO):** calculadora PURA de totales (`recalculateSale`) — el total es siempre función del estado actual de líneas, nunca acarreo. Incluye ya el motor completo de fases futuras: descuento manual por línea (fixed/percent × unit/line, clamp ≥0), motor promo NxM (`floor(Q/N)×(N−M)`, mejor-para-cliente, por línea), cupón (solo líneas sin beneficio, min_purchase/max_discount/scope), no-stacking estructural. Redondeo único a nivel line-net. 25 tests en `saleCalc.test.ts` (incluye el caso del cliente: 3 uds, 2 dañadas −$20 = $260). El gemelo server (`SaleCalculator.php`) llega en Fase 1.
- **`CartItem.lineId`:** identidad estable de LÍNEA (crypto.randomUUID) — prerequisito del split de líneas de Fase 1. Asignado en los 4 puntos de creación (addToCart, addScanToCart, toCartItem de liquidación, addCatalogToCart); mutadores tier-1 (`changeQty/removeFromCart/changeLevel/toggleDamaged/setDamagedPrice`) re-keyed de product.id → lineId (7 call sites + React key del carrito).
- **Persistencia:** `cartDraftStore` bump a version 1 con `migrate` que asigna lineId a carritos guardados pre-deploy; hidratación defensiva también en SellPage.
- **SellPage totales:** `useMemo(recalculateSale)` reemplaza el math incremental; `activeMesa.discount` entra como `legacyGlobalDiscount` (passthrough temporal, muere en Fase 1).

**Review (code-reviewer) — 1 HIGH corregido antes de commit:** en liquidación de folio los precios ratio-scaled tienen decimales repetidos; el redondeo por línea podía mostrar/gatear $99.99 mientras el pago real postea order.balance=$100. Fix: la rama `loadedPreSaleOrderId` de `currentPayAmount` suma RAW (paridad exacta con math previo). También: `setDamagedPrice` ahora clampa a 2 decimales (input permitía 33.335 → desync amount vs items[].price).

**Verificación:** vitest 73/73 ✅ · vite build ✅ · tsc 452 vs baseline 449 (los +3 son usos nuevos del patrón `activeMesa` pre-existente, misma clase TS18048, no regresión) · Playwright e2e completo contra SQLite local: **17 passed / 15 did-not-run / 3 skipped = idéntico al baseline** (comparado con stash) ✅.

**Nota entorno local:** `php artisan serve --env=sqlitelocal` NO propaga el env al server hijo (relee `.env` = MySQL). Workaround que sí funciona: `DB_CONNECTION=sqlite DB_DATABASE=.../local.sqlite php -S 127.0.0.1:8000 -t public`. El e2e espera admin password `password` (el seeder siembra `devaccess` — ajustar con tinker).

**Siguiente:** Fase 1 — migración M1 (ALTER sale_items), SaleCalculator.php, CheckoutService v2 (server recomputa, deja de confiar en el monto del cliente), LineDiscountModal con auto-split, y ELIMINAR el modal Promo + mesa.discount.

### Sesión 2026-06-24 — QA previa + LIMPIEZA DE BD para handoff al cliente (admin Pier, prod a cero)

**Contexto:** Joel pidió dejar la BD de prod lista para entregar al cliente: limpiar todos los datos de QA y dejar solo un usuario admin, para que el cliente cree tienda → terminales → usuarios desde cero. Antes de limpiar, una última QA "a ver si no truena algo" con BD vacía. Proxy Cloud SQL ya abierto por Joel.

**1. QA previa (sin tocar datos) — todo verde:**

| Verificación | Resultado |
|---|---|
| Suite backend completa (`php artisan test`) | **158 tests / 530 assertions, 0 fallos** |
| Alta de tienda con BD vacía | `StoreController::store` auto-crea **2 warehouses** (Exhibición `store` + Bodega `bodega`) en una transacción ✅ |
| Checkout sin `store_payment_methods` | Valida contra catálogo **GLOBAL** (`PaymentMethod::whereIn`), NO por tienda. Prueba: prod tenía `store_payment_methods=0` + **99 ventas exitosas** ✅ |
| Front métodos de pago | `usePaymentMethodsQuery` → `GET /payment-methods` (global) — independiente de tienda ✅ |
| Abrir caja con BD vacía | `CashRegisterService::open` hace `CashRegister::firstOrCreate(store_id+owner_user_id)` → **auto-crea la caja por usuario** (ADR-017), no requiere caja pre-sembrada. Solo necesita `store_id` ✅ |
| Estado vacío (sin tiendas) | Guards defensivos en `StoreContext`/`SellPage`/`StoresPage` ✅ |

**Conclusión QA:** limpiar la data NO rompe nada. El flujo admin→tienda→terminal→usuario→cajero-vende es sólido con BD a cero.

**2. Limpieza ejecutada (data en prod, sin código ni deploy):**

| Paso | Detalle |
|---|---|
| Backup | `mysqldump --single-transaction --no-tablespaces --set-gtid-purged=OFF` → `backups/tadaima_prod_PRE-CLEAN_2026-06-24_104056.sql` (220K, 60 tablas + datos, exit 0, marcador de cierre OK). |
| Truncate | Generado desde `information_schema`: `TRUNCATE` de **las 60 tablas excepto `migrations`**, con `SET FOREIGN_KEY_CHECKS=0/1`. Se **preserva el esquema deployado** (NO `migrate:fresh` → cero riesgo de re-correr 98 migraciones contra prod). |
| Reseed | `php artisan db:seed --class=PierFreshSeeder --force` (`.env` apunta a prod vía proxy). Crea: 1 empresa, 3 roles, 4 métodos de pago, **1 admin Pier** `<pier@tadaima.mx / [contraseña retirada del repo]>`. |

**Datos que se borraron** (eran de QA, fase de pruebas): 5 tiendas, 16 usuarios, 99 ventas + 122 items + 99 pagos, 29 productos, 46 inventario + 227 movimientos, 45 folios de preventa + 7 catálogos, 13 cajas + 34 sesiones, 6 clientes, 3 traslados, 80 logs, 64 tokens, etc. Todo respaldado en el dump.

**3. Verificación post-limpieza:**
- Estado prístino: `companies=1, roles=3, payment_methods=4, users=1, model_has_roles=1, migrations=98`; **todo lo transaccional = 0** (stores/terminals/warehouses/products/sales/payments/customers/inventory/cash_registers/sessions/pre_sale_orders/transfers/tokens/system_logs/system_settings).
- **Login real contra prod:** `POST https://tadaima.poslite.com.mx/api/v1/auth/login` con Pier → **HTTP 200, `success:true`, `roles:['admin']`, token emitido**. (El 502 inicial fue cold start de Cloud Run; resolvió al reintentar.)
- Tokens/sesiones de las pruebas de login limpiados → 0 sesiones activas (cliente entra fresco).

**Notas:**
- `system_settings` quedó vacío (antes solo tenía `price_permissions` stale del admin viejo). `points_multiplier` no estaba y prod ya funcionaba: `PointsService` usa default `0.001`. Estado limpio = correcto.
- **Sin cambios de código, sin commit, sin deploy.** Solo se modificó data de prod. El esquema/imagen de Cloud Run siguen en rev `00089`.
- **Pendiente (decisión de Joel):** si quiere credenciales de admin distintas a Pier para el cliente, cambiarlas desde la UI (o reseed con env `PIER_EMAIL`/`PIER_PASSWORD`).

#### Parte 2 — "Mover stock" en tomos + verificación de feature "perdida" en el merge

**Contexto:** Joel reportó (con screenshot del `QuickStockModal`) que en prod "se perdió" su cambio de mover stock Exhibición↔Bodega en productos tras el merge brutal del 2026-06-22, que cuando es admin se ocupa elegir tienda, y que eso debería estar también en alta de tomos.

**Diagnóstico — la feature NO se perdió (era caché PWA):**
- `git log` de `QuickStockModal.tsx`: último cambio en `7677ef6` (features prod 00083-00088). El merge NO lo tocó (único conflicto fue `TransfersPage.tsx`).
- **Verificación del bundle LIVE de prod** (`grep` a `index-Bmd-Hbyr.js`): contiene "Mover stock entre almacenes" ✅, "Bodega → Exhibición" ✅, `/inventory/move` ✅. **La feature está deployada.** Lo que Joel veía era el service worker sirviendo bundle viejo → solución: incógnito nuevo / hard refresh (ver [[feedback-pwa-cache-qa]]).
- **Selector de tienda para admin:** ya existe en `QuickStockModal` (dropdown cuando el admin ve >1 tienda; chip si es una sola; el modal entero se scopea a `headerStoreId`). También deployado.
- El bundle live además ya trae el trabajo del 2026-06-23 (detalle USD en ticket, Devolver→cancelación) → **prod = develop HEAD `d02530f`**, todo lo commiteado está en prod.

**Gap real implementado — habilitar "Mover stock" para TOMOS:**
- La pestaña estaba oculta para tomos por el gate `canShowMove = !isManga && ...` en `QuickStockModal.tsx`.
- Los tomos están unificados como `products` (`product_type='manga'`, CTI) y su inventario vive en la tabla compartida `inventory`; el facade `/manga-inventory` (que usa el modal) mapea a `inventory` con `manga_id = product_id`. Por eso `/inventory/move` funciona idéntico para tomos pasando su `product_id`.
- **Cambio** (`landing/src/components/products/QuickStockModal.tsx`): `canShowMove = !!moveExhibicion && !!moveBodega` (se quita `!isManga`) + invalidar `queryKeys.mangas.all` tras mover cuando `isManga`.
- **TDD backend** (`backend/tests/Feature/BodegaExhibicionTest.php`, +2 tests): `test_move_endpoint_moves_stock_for_manga_product` y `test_manga_inventory_facade_reflects_move` (el facade refleja el move → el preview "old → new" del modal no miente). **Suite: 160 verdes** (537 assertions). `vite build` ✅.
- **Deploy:** commit `27fab90` + `gcloud run deploy tadaima --source . --region us-central1` → **rev `tadaima-00092-mj8`** (sin flags de env → **22/22 secrets preservados**; migrate no-op). Verificado: health 200, login admin Pier 200, bundle nuevo `index-Dd2eiMv4.js`. Push a `origin/develop` (repo en sync con prod). **Para ver "Mover stock" en tomos: hard refresh / incógnito nuevo** (PWA).

**Arranque EN VIVO (mismo día, ~18:43):** el cliente/Joel ya empezó a configurar sobre la BD limpia — tienda **"Tadaima CENTRO"** (auto-creó Bodega + Exhibición ✅, prueba en vivo de la QA) + usuarios reales (Jesica, Iveth, Froy, Carlos). **El sistema ya está VIVO** → de aquí en adelante NO ensuciar/limpiar prod sin backup + aviso (ver [[project-prod-test-phase]]).

#### Parte 3 — Feature "Productos no asignados en todas las tiendas" + DEPLOY rev 00093 + cambio de estrategia de ramas

**Feature (request de Joel):** mejorar el alta de productos entre tiendas. Pier da de alta un producto/tomo **sin asignar sucursales** → aparece en **TODAS las tiendas como "No asignado"** → cada sucursal (gerente o cajero) le agrega su propio stock (self-service). Como el catálogo de preventas.

| Capa | Cambio |
|---|---|
| Backend | `ProductController::index` + `MangaController::index`: bandera opt-in `?include_unassigned=1` (gatea el `whereHas('inventory')`) + `withExists` → booleano `is_assigned`. **Default sin cambios.** Resources (`ProductLightResource`/`ProductResource`/`MangaCompatResource`) exponen `is_assigned` aditivo. |
| Caja (`SellPage`) | Inline: los no asignados muestran pill **"No asignado · Agregar stock"**; click/Enter/**escáner** abren `QuickStockModal` (scopeado a la tienda del cajero) en vez de cobrar. **No se puede vender un no-asignado** (stock 0 → guard de `addToCart` lo bloquea). Cubre catálogo, búsqueda y `ProductCatalogModal`. |
| Gestión (`ProductsPage`) | Badge "No asignado" + botón "Agregar stock" en tabla, tarjetas y pestaña Tomos. |
| Hooks/API | `include_unassigned` en `useProducts`/`useMangas` + tipos en `packages/api`. |
| Reuso | `QuickStockModal` ya existente (cajero ya podía agregar stock de su tienda — `storeScopeError` role-agnóstico). |

**Verificación:** `UnassignedProductsTest` +6 (productos+tomos, cajero agrega stock, cross-store 403) → **suite 166 verde**. `vite build` OK. **Code-review: 0 críticos** (fixeado un HIGH: escáner/Enter sobre no-asignado abría error confuso → ahora abre "Agregar stock"; + 2 defensivos).

**DEPLOY:** commit `3481979` en **`main`** + `gcloud run deploy tadaima --source . --region us-central1` (Cloud Build, **sin Docker Desktop**) → **rev `tadaima-00093-ldl`**. Verificado: health 200, login Pier 200, **22/22 secrets**, bundle nuevo `index-DS-R9Kt5.js` con "No asignado" presente. Migrate no-op (sin migraciones nuevas).

**CAMBIO DE ESTRATEGIA DE RAMAS (decisión Joel):** compartir un solo branch (`develop`) hizo que Joel y Ruben **perdieran cambios** por divergencia. Nueva separación:
- **`main`** = producción / rama de Joel (de aquí se deploya). Quedó FF a develop (todo prod 00089–00092) + la feature → `3481979`.
- **`dev/qa-handoff`** = rama de QA de Ruben (FF a `main`, también `3481979`). Ruben: `git fetch && git checkout dev/qa-handoff && git pull`. Su trabajo entra a `main` por merge/PR (no más push directo al branch de Joel).
- **`develop`** queda histórica en `3820a96` (1 commit detrás de main); ya nadie la comparte.

#### Parte 4 — 2 feedbacks cliente (gerente sin costos por default + admin ve passwords) + DEPLOY rev 00094

**Feedback 1 — gerente NO ve costos hasta que el admin lo permita.** Confirmado: `UserController::store()` (y `assignRole()`) **auto-encendían `can_view_cost=true`** al crear/asignar gerente con tienda (decisión vieja 2026-06-10). **Quitados ambos bloques** → el gerente arranca en el default `false`; el admin lo activa en TabPermisos (`PUT /users/{id}`). `GerenteAutoCostTest` invertido (gerente creado/asignado → false; admin puede activarlo). **Prod data:** reseteados los gerentes que ya lo tenían (Carlos id5, Joel-GR id7) `1→0` vía `UPDATE … WHERE rol IN ('gerente','manager') AND can_view_cost=1`; los 3 gerentes ahora en 0.

**Feedback 2 — admin puede VER passwords en users settings.** Los passwords son bcrypt (write-only) → imposible verlos sin copia. Decisión Joel: **copia reversible**.
| Pieza | Detalle |
|---|---|
| Migración | `2026_06_24_000001_add_password_enc_to_users.php` → columna `password_enc` text nullable. |
| Modelo `User` | cast `'password_enc' => 'encrypted'` (AES con APP_KEY) + en `$hidden` (no se auto-serializa) + en `$fillable`. |
| `UserController` | en `store()`/`update()`(reset admin) guarda `password_enc` desde el MISMO plaintext que `password`. `AuthController::changePassword` también la mantiene al día (fix del review). |
| `UserResource` | campo `password_plain` **solo si el viewer es admin** (`isAdminRole()`); descifrado por el cast; null si no hay copia. Los no-admin NUNCA reciben el campo. |
| Frontend | `AdminPage` (modal editar usuario): fila read-only "Contraseña actual (solo admin)" con toggle 👁; si null → "resetea para verla". |

Solo se capturan passwords creados/reseteados **después** del cambio (los previos solo tienen hash). El **login sigue usando el bcrypt** de `password`. **Tradeoff aceptado por Joel:** `password_enc` es reversible con la APP_KEY (mitigado: `$hidden` + gate admin en el resource).

**Verificación:** suite **169 verde** (GerenteAutoCostTest invertido + `PasswordVisibleAdminTest` +3). `vite build` OK. **Security-review: 0 críticos / 0 high** (leak paths limpios — `password_plain` nunca llega a no-admin, verificado; fixeados 1 MEDIUM = `changePassword` mantiene la copia, 1 LOW = comentario stale en `SaleItemResource`). **DEPLOY** commit `8a019ae` en `main` → **rev `tadaima-00094-wcc`** (Cloud Build, sin Docker, 22/22 secrets, migración `password_enc` aplicada). `dev/qa-handoff` sincronizada para Ruben.

### Sesión 2026-06-12 — local_date en cortes, backup main, merge transfers de Ruben + RBAC backend, DEPLOY rev 00072

**Contexto:** Joel hizo corte a las 11:36pm Tijuana con `testc1macro` y la BD guardó `closed_at` del día 12 (UTC). Pidió que la UI mande la fecha local. Después: backup a main, traer el cambio de transferencias de Ruben (`origin/develop`) y deploy de todo.

**1. `local_date` en cortes de caja (backend + frontend):**
- Migración `2026_06_12_000001`: columna `cash_register_sessions.local_date` (date, nullable, indexed) — aplicada a prod vía proxy.
- `POST /cash/close` acepta `local_date` (Y-m-d); `CashRegisterService::close()` la persiste con fallback `now(zona negocio)` (cubre force-close y clientes viejos). Resource la expone.
- `/reports/cash`: cortes CON `local_date` se filtran por ese día exacto; sin ella (abiertas/legacy) cae al traslape UTC de siempre. Un corte de 11:30pm ya NO aparece también al día siguiente.
- Frontend: `closeSession(amount, getTodayLocal())` en SellPage + tipo `CashSession.local_date`.
- Corte #17 de Joel backfileado a `2026-06-11`. `CashReportRangeTest` +3 tests.

**2. Backup a main + limpieza de repo:**
- Commit `0d0d8bd` (48 archivos, todo el lote local 06-10→06-12) → push a `dev/qa-handoff` y **fast-forward a `main`** ANTES de mergear lo de Ruben (main quedó como punto de restauración pre-merge).
- Sacados del repo: `pos-app/` (se había colado como gitlink — tiene repo propio) y `backend/tadaimaposlite` (SQLite accidental). Ambos a `.gitignore`.

**3. Merge transferencias de Ruben (cherry-pick `e7e8e7b` de `origin/develop`):**
- Solo tocó `landing/src/pages/TransfersPage.tsx` (+92/−40). Su IA no dejó notas aparte — el flujo está en comentarios del código: solo admin/gerente usan la pantalla; gerente solicita viendo stock de TODAS las tiendas; solo admin completa; cancela admin o el gerente creador; + responsive.
- **NO traído:** commit `2146837` (logo tadaima en Layout + LoginPage) — pendiente decisión de Joel.

**4. Backend de transfers alineado (la UI sola NO funcionaba):**
- `store()` daba 403 al gerente si la bodega origen no era de su tienda (regla vieja "bug QA Web 5") → la función principal del cambio de Ruben tronaba. Ahora: cajero 403; gerente origen libre PERO su tienda debe ser origen o destino (no puede mover entre tiendas ajenas).
- `complete()` ahora admin-only server-side (antes cualquiera con acceso a la tienda — el bloqueo era solo visual).
- `cancel()` ahora admin o gerente creador (`transfer.user_id`).
- `TransferRbacTest` nuevo (5 tests). Suite **129/129**. Commit `a38e0a9`.

**5. DEPLOY rev `tadaima-00072-6bk`** (Cloud Build remoto, landing + backend en una imagen). Verificado en prod: login admin ✓; `/transfers` 200; corte #17 sale en filtro 06-11 y NO en 06-12 (local_date funcionando); `cancelled_amount` presente en `/sales`; bundle nuevo confirmado (strings del UI de Ruben + `local_date`); ruta `/cortes` 200.

**Pendientes al cierre:** logo de Ruben (`2146837`) sin traer; probar RBAC de transfers en vivo con cuenta gerente (`gmacro`); pendientes menores de la auditoría RQ (queryKeys, staleTime prefetch Layout).

### Sesión 2026-06-12 madrugada — Cortes en menú, historial full-screen, IVA fix, Apartados con costo, cancelaciones −$X (deployado en rev 00072)

**Contexto:** QA en vivo de Joel. Todo local — se suma al lote pendiente de deploy. **Incluye backend** (118/118 tests, +1 nuevo). `vite build` OK en cada paso.

1. **Página "Cortes" (`/cortes`, PageKey `cash_cuts`)** — cajero y gerente no tenían menú para ver sus cortes. Nueva página para los 3 roles (backend ya acota `/reports/cash`: cajero→suyos, gerente→tienda, admin→todo + filtro tienda): presets Hoy/Ayer/7 días/Este mes, KPIs, y **detalle inline expandible** (pedido Joel: "que empuje, no modal"): resumen Abrió con/Ventas/Entradas/Salidas/Ajustes/Esperado/Cerró con/Diferencia (✓Cuadra/Falta/Sobra) + tabla de TODOS los tickets (fecha, cliente, items línea por línea, pagos, cancelados marcados) + preventa + movimientos + **Imprimir** (reusa `printCashCut` exportado de `CashCloseSummaryModal`). Pestaña "Cortes de Caja" removida de Reportes (vivía solo-admin). Archivos: `CashCutsPage.tsx` (nuevo), `permisos.ts`, `Layout.tsx`, `router/index.tsx`, `ReportsPage.tsx`.
2. **Historial de Caja full-screen** — el modal centrado 560px se empujaba con muchas ventas. Ahora pantalla completa (patrón del catálogo de Productos): header con buscador inteligente (ticket #, folio, cliente, producto, SKU, método — combinable con tabs Todas/Canceladas), botón Actualizar arriba, contenido centrado máx 1000px. Filas expandibles intactas.
3. **Fix IVA s/comisión (Reporte):** `loadIvaComisionPct` hacía `Number(localStorage.getItem())` = `Number(null)` = **0** → la variable arrancaba en 0, nunca en el default 16. Además el input controlado re-insertaba el 0 al borrarlo ("se batalla"). Fix: default 16 real, input con string local borrable + placeholder 0 (vacío = 0% en la sesión), el 0 NO se persiste (al recargar vuelve a 16).
4. **Apartados del Reporte (Preventas) con costo + fórmulas del Excel:** columnas Fecha | Producto | Cant | **Venta | Abono | Resta** (+ **Costo | Utilidad** gate `canViewCost`). Resta = Venta − Abono (ámbar si debe); Utilidad = Venta − Costo (regla Joel, NO la del gerente); flag rojo "sin costo" + contador como las demás tablas; fórmulas visibles en subtítulo. Espejo en print/PDF/Excel.
5. **Cancelaciones: −$X rojo simbólico + detalle** — la venta cancelada se edita in-place (total $0) y la lista mostraba "$0" sin decir cuánto se regresó. Backend: `SaleResource` expone `cancelled_amount` (suma `amount_refunded`) + `cancelled_items` (snapshot del log ADR-016), eager-load en `GET /sales` index+show; test nuevo en `SaleCancellationTest` fija el contrato. Frontend: Lista de Ventas e historial de Caja muestran **−$2,400 en rojo** (parcial: total vigente + −$X chico) y al expandir el bloque "Cancelado · se regresó" con items y nota "ya descontado — no se resta dos veces". **Regla Joel: solo simbólico** — ningún agregado lo resta (20,000 − 2,400 = 17,600 ya viene del total). Fix lateral: KPI sección H sumaba `s.total` de canceladas (=$0 siempre); ahora usa `cancelled_amount` e incluye parciales.
6. **Historial tarjeta:** label "Tarjeta débito/crédito" → "Tarjeta" (display) y **botón cancelar oculto** cuando el ticket tiene pago con tarjeta (decisión 06-10: tarjeta no se cancela/devuelve; backend ya respondía 422 — la UI ya no invita al error).

### Sesión 2026-06-12 noche — Perf (NO Redux, capa optimista RQ) + QA UX en vivo (todo local, sin deploy)

**Contexto:** Joel reportó que tras vender en Caja, al ir a Ventas/Existencias la data tardaba 1–3s y la UI "engañaba" (parecía que no había movimientos). Preguntó si migrar a Redux. Sesión 100% local en `landing/` — se suma al lote pendiente de deploy. `vite build` OK en cada paso; backend sin cambios (sigue 117/117).

**Análisis Redux vs React Query (2 agentes en paralelo — arquitecto + auditoría de la capa de datos):**
- **Veredicto: NO migrar a Redux/RTK Query.** El dolor es latencia física de Cloud Run (300ms–2s por refetch), no gestión de estado — RTK Query haría exactamente lo mismo (invalidar y refetchear contra el mismo backend). Migrar = reescribir 20 hooks + re-implementar a mano persister IndexedDB y multi-tab (RTK no los trae) + re-QA de todo el POS: **12–20 días-hombre, riesgo ALTO, beneficio cero**.
- La auditoría confirmó la estructura RQ sólida (queryKeys jerárquicas, keepPreviousData, persister) y encontró gaps: KPIs del Dashboard sin invalidación post-venta, invalidaciones copiadas en 5 lugares, `saleCancellations` y keys de Dashboard fuera de `queryKeys.ts` (pendiente), staleTime del prefetch de Layout desincronizado 24h vs 5min (pendiente).

**Implementado:**
1. **Capa optimista — `lib/optimisticSale.ts` (nuevo):** tras cada POST exitoso del checkout, la respuesta se escribe DIRECTO al cache: `prependSaleToSalesCaches` (la venta aparece en la lista de Ventas al soltar COBRAR, respetando filtros tienda/cajero/fechas), `prependPreSaleOrderToCaches` (folio nuevo), `patchPreSaleOrderInCaches` (liquidación → delivered/saldo 0), `decrementProductStockInCaches` (resta stock en TODOS los caches de productos: light/top/search/infinite/detail, walker inmutable). Sin rollback: solo se escribe lo que el servidor confirmó; el refetch de la invalidación reconcilia (cubre carreras entre cajas).
2. **`invalidateAfterSale(qc, {presale?})` centralizada** — reemplaza las 5 copias divergentes (checkout ×3, CancelTicketModal, handleReturn). Incluye el **fix del gap crítico: dashboards (`['dashboard']`, `['gerente-daily-cash']`, `['my-cuts']`) nunca se invalidaban** — el gerente con Dashboard abierto veía contadores congelados.
3. **Polling casi-live 20s** (pedido Joel: "solo en ventanas live exactas, sin que se note el refresh"): opción `refetchIntervalMs` en `useSalesQuery`/`usePreSaleOrdersQuery`/`usePreSaleCatalogsQuery`/`useProductsQuery`/`useProductsLightQuery`/`useMangasQuery`. Solo corre montada + tab enfocada (se apaga al salir). Wiring: Ventas (admin/gerente; cajero excluido — lo suyo ya es optimista), ProductsPage por tab activo, PreSaleOrdersPanel, y en Caja SOLO mientras el modal de Catálogo o Preventas está abierto (estados de modal movidos arriba de las queries). **Sin parpadeo:** chip "Cargando…"/atenuado de SalesPage y panel Folios ahora solo con `isPlaceholderData` (cambio de filtro) — el poll de fondo es invisible y las filas nuevas simplemente aparecen.
4. **Validación inline tel/correo en alta de cliente ×3** (popup "Crear cliente nuevo" de Caja, form inline de preventa, modal de Clientes): borde + label rojo en vivo, botón bloqueado, guard en submit (cubre Enter). Regex compartido `lib/validation.ts` (10 díg +52 opcional / email estándar). Socios Supabase no se validan (data ya capturada).
5. **Fix crash `ReferenceError: hasCashOnly is not defined`** al abrir el menú de método de pago (variable fantasma comiteada el 06-10, también estaba en HEAD): ahora cada opción se bloquea con `itemAcceptsMethod` real — Tarjeta bloqueada con items preventa/cash_only Y Efectivo bloqueado con items solo-tarjeta (antes solo contemplaba el primer caso). Joel creía que era por falta de terminal — era el dropdown.
6. **Footer de Caja (método de pago):** iconos por método (Banknote efectivo / CreditCard tarjeta / ArrowLeftRight transferencia / DollarSign dólares — el rayo Zap no decía nada); terminal ya NO muestra su nombre apretado: icono 📱 + ✓ verde (asignada, nombre en tooltip) o ⚠ ámbar pulsante (falta) — iteración: primero se abrevió "Tarj." + chip 96px y Joel lo rechazó ("quedó muy chico, deja solo Tarjeta"). Botón outlined **"Buscar terminales"** en el modal de Terminales (refetch sin cerrar — para cuando el admin da de alta una terminal desde otra máquina).
7. **Ticket formato clásico 2 líneas** (`doPrintTicket` — cubre impreso 58mm, reimpresión del historial y preview del modal): nombre del producto en su línea y abajo `2 × $400.00` + importe `$800.00` a la derecha. Antes `×2 $800` se leía como $800 por pieza. Items de preventa igual (con `unitPrice`).
8. **Ventas — columna método:** `shortMethodName` normaliza "Tarjeta débito/crédito" → "Tarjeta" (display only; débito+crédito en un folio ya no salen como "Varios"). Filtros y desglose intactos (usan includes).
9. **Reporte (antes "Reporte del Día"):** tab renombrado **"Reporte"** y movido a 2ª posición. Sub-tabs 5→3: **"Ventas"** = Efectivo | Tarjeta lado a lado (2 columnas, títulos centrados, apiladas <xl) y **"Preventas"** = 1·Apartados | 2·Liquidaciones; Vencidas sola. **Desglose por P. Unit:** agregación cambiada de producto+fecha a producto+fecha+**precio unitario** → el mismo tomo a $400 y $1,000 sale en filas separadas (`cant × P.Unit = Venta`), nueva columna P. Unit. **Costo:** $0 + flag rojo "sin costo" cuando falta O cuando el costo guardado es $0 (utilidad inflada visible de inmediato), contador "N sin costo" junto al Costo total del footer; gate cambiado de `isAdmin` a **`canViewCost`** (admin ∥ flag — el gerente con tienda ve costos, decisión 06-10). **Layout:** texto 12→14px; paneles de **altura FIJA** `max(320px, calc(100vh−430px))` (CSS puro, sin JS) — body con scroll interno + thead sticky + fila **Total en banda aparte anclada al fondo** (colgroup compartido + `table-layout:fixed` → columnas body/footer alineadas; las 2 columnas SIEMPRE terminan parejas, estado vacío también ocupa la altura). Subtítulos eliminados (solo título). **Desc del reporte + Imprimir/Excel/PDF movidos al fondo.** Exports sin tocar (siguen emitiendo las 5 tablas).

**Pendientes que dejó la auditoría (no urgentes):** mover `saleCancellations` y keys de Dashboard a `queryKeys.ts`; staleTime del prefetch de `Layout.tsx` (24h) desincronizado del hook real (5min); considerar P. Unit también en Excel/PDF si Joel lo pide.

### Sesión 2026-06-11/12 — QA en vivo gerente+cajero Macro: stock que no refresca, librería, heartbeat (rev 00071 + lote pendiente)

**Contexto:** QA en vivo de Joel con 2 ventanas (gerente `gmacro` + cajero `testc1macro`, ambos tienda 4 Test-Joel-Macro) contra prod. Backend 117/117 tests.

**DEPLOYADO — rev `tadaima-00071-6lt` (verificado contra prod):**
- **Stock no se reflejaba al vender/cancelar/devolver (QA: "vendí 2 de 20 y Existencias sigue en 20"):** (a) la devolución desde Lista de Ventas (`SalesPage.handleReturn`) solo invalidaba `sales.all` — ahora también `products` + `inventory` + `historial`; (b) NINGÚN flujo de venta/cancelación invalidaba `['inventory','by-product']` (lo que lee Existencias y el detalle de producto) — agregado en los 3 branches de checkout de `SellPage` y en `CancelTicketModal.onSuccess`; (c) `useProductInventoryQuery` ahora con `refetchInterval: 30s` (ventas desde OTRA máquina no disparan invalidación local — el desglose quedaba congelado con la página abierta).
- **Librería — tomos indistinguibles ("Naruto t1" ×2):** `ProductLightResource` expone `volume_number` (eager-load `mangaDetails` en light; `ProductLightVolumeTest` 2 tests) → pill azul "Tomo N" junto al SKU en catálogo de Caja (ambas variantes), fila de búsqueda de Caja y Existencias. Tomos viejos sin número no muestran pill hasta capturarlo en Editar tomo.
- **Cards sin foto compactos** en catálogo de Caja: franja con badges (stock + Efectivo) en vez del cuadro 1:1 (~180px menos por card). Componente `CardMedia` compartido normal/preventa.
- **Tab Productos mostraba los tomos duplicados** ("se creó como producto" — QA): GET /products devuelve TODO (la Caja necesita vender mangas) y `ProductsPage` lo mapeaba completo con `tipo:'normal'`. Filtro `product_type !== 'manga'`; el tomo SIEMPRE se creó bien como manga (POST /mangas fija `product_type`).
- **Cajero no veía productos/tomos creados en otra máquina:** staleTime de catálogos (products admin, products light Caja, mangas) 24h→**5min**, gcTime sigue 24h + IndexedDB (render instantáneo, refresh en bg al re-enfocar). Cross-máquina no hay invalidación posible (BroadcastChannel = solo tabs del mismo browser).

**PENDIENTE DE DEPLOY (working tree, sin commit — política Joel un solo push):**
- **FIX CRÍTICO heartbeat `TouchLastSeen` ("gerente no ve a su cajero con caja abierta"):** verificado live — `/users/online` vacío aun tras requests autenticados frescos. Causa doble: (1) **Carbon 3 hace diffs CON SIGNO** → `$now->diffInSeconds($pasado)` da negativo → el dedupe de 30s nunca volvía a escribir `last_seen_at` después del primer touch (por eso "funcionó" el 05-22 con los campos NULL y murió en silencio); (2) el middleware va en el grupo `api` y corría ANTES de `auth:sanctum` → `$request->user()` null con bearer en la ida. Fix: tocar después de `$next` + `$previous->diffInSeconds($now)`. `TouchLastSeenTest` (2, con bearer real). El threshold de /users/online es 2min y el heartbeat del Layout 90s — sin cambios.
- **Alta de Tomos exige stock:** el botón "Registrar" se activaba con solo nombre+precio (la tienda preseleccionada no implica stock asignado) → `stockOk`: cada tomo pendiente necesita cantidad>0 en ≥1 tienda; paso "Stock" agregado al checklist.
- **Precio Normal autollenado = Precio Público** en Alta de Tomos (antes solo placeholder + fallback backend); sigue en sync hasta que el usuario lo edite a mano.
- **Sidebar QA multi-ventana:** chip `#id` de tienda (rojo) + iniciales del nombre (TJM) + **rol** con color (Cajero azul / Gerente ámbar / Admin rojo) bajo el logo; tooltip = nombre completo. Rol visible aun sin tienda activa.
- **Menú del avatar tapado en Home:** el popup (z-50) vive dentro del stacking context del aside (`glass-dark` + z-10) y las secciones del Dashboard (`relative z-10`, después en el DOM) lo pintaban encima → aside a `z-20` (modales fixed z-50+ siguen arriba).

**QA aclarados (NO eran bugs):**
- "Gerente no ve que cajero tiene caja abierta" (primer reporte): `gcentro@gmail.com` es gerente de **tienda 3** (Test1-Joel-Centro) y el cajero `testc1macro` es de **tienda 4** — el RBAC scope por tienda funcionó correcto. El gerente de Macro es `gmacro@gmail.com`. (El segundo reporte con `gmacro` SÍ destapó el bug real del heartbeat.)
- Conteos de sesión verificados vía API admin: sesión #17 del cajero abierta correcta.

### Sesión 2026-06-12 — Handoff a Claude: UI Caja + calendario Ventas (avance ~94%, faltó cierre visual)

**Contexto:** sesión local larga de polish UI/UX en `landing/`. Joel pidió cerrar contexto en log porque el último tramo del calendario de `Ventas` “tronó” visualmente y quiere que **Claude** remate el ~6% final.

**Sí quedó hecho en working tree:**
- **Caja > catálogo productos (`ProductCatalogModal.tsx`):**
  - precios grandes estilo Preventas;
  - soporte visual para **tomos/libros** (`volume_number`, `product_type`);
  - overlay/badge `Vol. N` cuando hay imagen;
  - variante sin imagen con bloque centrado `VOL`;
  - tabs internas **Productos / Tomos** filtrando en memoria (sin refetch).
- **Admin productos (`ProductsPage.tsx`):**
  - cards y modal alineados al lenguaje visual de Preventas (precios más visibles, colores por nivel).
- **Caja > preventas disponibles (`SellPage.tsx`):**
  - badge de disponibilidad tipo semáforo: `>5` verde, `1-5` ámbar, `0` rojo;
  - removido el rótulo redundante `PREVENTA` arriba de la card;
  - `Anticipo mín.` subido debajo del nombre;
  - `Reservados` con más peso visual pero sin parecer botón;
  - eliminado footer inútil de “Precio base”.
- **Caja > carrito (`SellPage.tsx`):**
  - si el producto no tiene imagen, ya **no reserva placeholder**;
  - el row se compactó horizontalmente;
  - selector de precio movido a la zona de acciones finales;
  - `Borrar` ahora es botón táctil ancho;
  - columna de importe rearmada con **Subtotal** grande + desglose `xN × unitario`, centrado.
- **Ventas (`SalesPage.tsx`):**
  - se instalaron `react-aria-components` + `@internationalized/date`;
  - se reemplazaron los 2 pills `Desde/Hasta` por un solo `SalesDateRangePicker`;
  - el picker usa **`RangeCalendar` de React Aria** con `visibleDuration={{ months: 2 }}` y segundo grid con `offset={{ months: 1 }}`;
  - el trigger ya actualiza `filterStartDate` / `filterEndDate` del estado existente;
  - se corrigieron tipos locales de `SalesPage` para que ese archivo no siga rompiéndose por `exactOptionalPropertyTypes`.

**Dónde quedó el intento del calendario:**
- [landing/src/pages/SalesPage.tsx](/Users/joeldoradoaguilus/Documents/JOEL/Tadaima/landing/src/pages/SalesPage.tsx)
  - componente `SalesDateRangePicker` aprox. líneas **221-379**;
  - integración en header de filtros aprox. líneas **2250+**.
- Dependencias agregadas:
  - [landing/package.json](/Users/joeldoradoaguilus/Documents/JOEL/Tadaima/landing/package.json)
  - [package-lock.json](/Users/joeldoradoaguilus/Documents/JOEL/Tadaima/package-lock.json)

**Qué faltó (el ~6% para Claude):**
- **Validación visual/browser del calendario de Ventas.** No se alcanzó a abrir/verificar el popover en navegador tras el patch.
- Ajustar el look final del `RangeCalendar` para que se vea más integrado al módulo:
  - revisar spacing del popover,
  - revisar highlight de rango,
  - revisar si conviene footer con shortcuts (`Hoy`, `7 días`, `Este mes`) dentro del popover,
  - revisar si el trigger único cabe bien en el header con filtros de pago/cajero.
- Si React Aria no se ve bien o presenta fricción, Claude debe decidir si:
  - lo pule y lo deja,
  - o vuelve temporalmente al date picker previo.

**Verificación técnica alcanzada:**
- `npm install react-aria-components @internationalized/date` completado en `landing/`.
- Type-check global del proyecto **sigue rojo por errores viejos ajenos**, pero se corrió un grep focalizado y **`SalesPage.tsx` dejó de reportar errores propios** para este cambio.

### Sesión 2026-06-11 — QA de preventas/UX + deploy de todo lo acumulado (rev 00069→00070)

**Contexto:** sesión de QA en vivo de Joel (cajero/gerente Macro test contra prod). Se deployó por fin TODO lo de la sesión grande 2026-06-10 + lo de hoy. Backend 113/113 tests.

**Inventarios / formularios:**
- **Tienda única preseleccionada** en los selectores "Agregar tienda/almacén" de: alta de producto (tab Inventario), QuickStockModal (ahora también admin), MangaBatchModal, MangaEditModal y tab Stock del catálogo de preventa. Si solo hay 1 opción disponible, sale seleccionada.
- **Crear producto ya no "miente":** toast persistente "Creando «X»…" → ✓ éxito SOLO después del refetch (cuando el registro ya se ve en tabla y Caja); toast también al actualizar. Empty states honestos: "Actualizando catálogo…/tomos…" con spinner durante refetch en vez de "No hay productos".
- **Form de catálogo de preventa:** anticipo arranca en $100 (nuevo), "Fecha límite de retiro" se precarga llegada+10 días (`PICKUP_DAYS_AFTER_ARRIVAL`, sin pisar ediciones manuales, suma sin pasar por UTC).

**Preventas:**
- **"Sin asignar · Avisar" en Caja:** catálogo sin entrada en `store_limits` para la tienda activa ya NO sale "Agotado" — badge gris "Sin asignar" + botón 🔔 Avisar → `POST /notifications/presale-assign-alert` (cajero→gerente de su tienda+admins; gerente→admins; idempotente). **Fix crítico de destinatarios:** `resolveRecipients` confiaba en `stores.manager_id` (NULL en todas las tiendas de prod) → ahora resuelve gerentes por `users.store_id`+rol (la convención real del RBAC). Tests `NotificationsPreSaleAssignAlertTest` (6).
- **FIX CRÍTICO `reserved_by_store` llegaba aplanado:** `JsonResource::removeMissingValues` aplica `array_values()` a arrays con keys 100% numéricas → `{4:2}` llegaba como `[2]` y la Caja mostraba el límite completo como disponibles (20 en vez de 18 con 2 apartados). Fix: cast `(object)` en `PreSaleCatalogResource`. Test de regresión en `PreSaleCatalogsTest`.
- **Aclaración conteos:** el "24 vendidos" del catálogo Preventa Admin es data real de QA (18 folios desde 06-05); el "0 vendidos" del admin era cache stale de 24h (ver perf abajo). Gerentes SÍ ven catálogos de otros gerentes (index sin filtro por creador; el scope es solo al asignar stock).
- Tab default de Preventas: admin/gerente entran a **Catálogos** (antes Folios); cajero sigue en Disponibles.
- Notificaciones: polling ahora corre en background (`refetchIntervalInBackground` — antes la campana del gerente no se actualizaba con la pestaña desenfocada; 60s cerrado / 15s abierto).

**Precios (nombres de negocio + UI Caja):**
- `lib/priceLevels.ts` central: labels (1=Normal, 2=Socio, 3=Mayorista, D/E) + colores (`PRICE_LEVEL_COLORS/RGB`: verde/ámbar/azul/morado/rosa). Aplicado en forms de Productos (rows 3+2, antes 5 apretados), MangaEdit/MangaBatch, catálogo de preventa (grid 3+2 con $) y Caja (rows del catálogo y botones full-width del card de preventa con color por nivel + textos de cards más grandes).

**Perf / loading-UX (auditado con agentes; los índices MySQL ya estaban bien — FKs crean índice implícito):**
- **Ventas:** `useSalesQuery` con `keepPreviousData` + staleTime 30s→5min; la tabla ya NO espera al catálogo de productos (solo thumbnails); `per_page` 500→100 (el backend clampea a 100). Cambio de fecha visible: chip ámbar "Cargando…" en la barra de Periodo + lista atenuada (opacity .45, sin clicks) durante el refetch.
- **Preventas:** `usePreSaleCatalogsQuery` staleTime 24h→**2min** + `refetchOnWindowFocus` (el payload trae contadores vivos; el admin no veía ventas de otra máquina). Folios: buscador con debounce 300ms (antes 1 request por tecla), chip "Cargando…" + tabla atenuada, botón refresh girando. Catálogos: chip "Actualizando…". Badge del tab Folios: 1 query (`status=pending,ready` CSV) en vez de 2.

**Deploy:** rev `tadaima-00069-c95` (todo lo del 06-10 + hoy) y **`tadaima-00070-bmp`** (fix reserved_by_store) — 100% tráfico. Verificado contra prod: `/pre-sale-catalogs` devuelve `reserved_by_store` como objeto (`{"4":1}`).

**Cierre de sesión — push + rama de Ruben:**
- Commits `8009d37` + `941e2c6` en `dev/qa-handoff`; **`develop` (rama de Ruben) fast-forward al mismo punto** y pusheada.
- **QA de Ruben apunta a PROD (decisión Joel, en vez de regenerar SQLite):** `pos-app/.env` ya apuntaba a prod; `landing/.env.example` documenta `VITE_API_URL=https://tadaima.poslite.com.mx` → Ruben corre solo `npm run dev`, sin Laravel/DB/proxy local.
- Excluidos del repo: `backend/tadaimaposlite` (SQLite suelto) y `pos-app/` (repo propio).

### Sesión 2026-06-03 — Corte del gerente en reportes (IVA, preventas), ventana de Cortes, Excel, repo móvil + deploy

**Objetivo**: Llevar al sistema las fórmulas del corte semanal del gerente (Excel `ejemplo corte Tadaima.xlsx`) y dar handoff de la app móvil al hermano.

**Reportes (Reporte del Día en /sales — el gerente sí accede; /reports es admin-only):**
- **IVA 16% sobre comisión de terminal** (del bloque "ventas con tarjeta" del Excel). Solo aplica a tarjeta: IVA = comisión × 0.16, y la comisión solo existe en pagos con terminal → efectivo/transfer muestran "—". Neto real = venta − comisión − IVA. En pantalla, impresión y PDF/Excel (columna "IVA com." + KPI). Const `IVA_COMISION_RATE = 0.16`. Usa la comisión real por terminal (no el 2.8% fijo del gerente).
- **Tablas detalladas de preventa (sección C)**: antes solo totales; ahora tabla de **anticipos** (Folio·Cliente·Artículos·Anticipo) y **liquidaciones** (Folio·Cliente·Artículos·Venta·Costo·Utilidad). **Utilidad REAL = venta − costo** (Joel rechazó la fórmula del gerente que restaba el anticipo al costo, que inflaba la utilidad). Costo/Utilidad admin-only. Requirió exponer `cost` (admin-gated, igual que `SaleItemResource`) en `PreSaleOrderItemResource` + tipo `PreSaleOrderItem.cost` en packages/api → por eso el deploy backend.
- **Export a Excel (.xlsx)**: botón "Excel" junto a PDF. `exportDailyReportXlsx` con import dinámico de exceljs (chunk lazy ~256kB gzip, solo carga al exportar). Confirmado: el corte semanal NO necesita reporte nuevo — el Reporte del Día ya acepta rango de 1+ días (su "semana" = elegir 7 días).

**Caja:**
- **Ventana de Cortes** (`components/cash/CortesModal.tsx`): botón "Cortes" en toolbar de SellPage → lista cortes por rango + click abre `CashCloseSummaryModal` existente (z-index 450 < 500 del detalle). RBAC ya estaba en `/reports/cash` (cajero propios / gerente tienda / admin todo). No requiere caja abierta (lee historial por rango de fechas).

**App móvil (handoff al hermano):**
- `pos-app` ahora es **repo git independiente** `git@github.com:joeldorado/tadaima-app-pos.git` (separado del monorepo `tadaima-pos`). `.gitignore` ajustado para ignorar `.env`. Login verificado contra prod (pier@tadaima.mx / [contraseña retirada del repo]; el viejo "devaccess" era de la prod pre-reset del 2026-05-30).
- Docs generados (agentes planner + code-explorer): `docs/BACKEND_API.md` (contratos de endpoints — caja/sessions/ventas reutilizables tal cual; checkout con `items[]` ADR-014; NO hay endpoint de tipo de cambio USD), `docs/FASE_1_PLAN.md` (9 chunks), `RUBEN_WORKLOG.md` (onboarding + bitácora + buzón de sync). `AGENTS.md` apunta a ellos.

**Deploy & verificación:**
- Commit `d593586` → push a `tadaima-pos` (branch dev/qa-handoff). Deploy `gcloud run deploy tadaima --source .` → **rev `tadaima-00063-gwt`** (100% tráfico). Login + landing verificados.
- Fixes de deploy: `apps/.gitkeep` (apps/ quedó vacío al mover el móvil a pos-app → el `COPY apps` del Dockerfile no falla) + nuevo `.gcloudignore` (excluye pos-app/, node_modules de 334M, secretos y .git del upload de Cloud Build).
- Verificado: `vite build` OK · 22/22 tests de preventa PHPUnit · PHP lint · landing tsc `--noEmit`. **Nota:** `npm run build` (`tsc -b`) sigue rojo por errores PRE-EXISTENTES ajenos (`exactOptionalPropertyTypes` en Settings/Stores/Transfers/StockSearch) — NO afecta el deploy porque el Dockerfile usa `vite build` directo y salta tsc.

### Sesión 2026-06-02 — App móvil reiniciada: `pos-app` standalone (login + home funcionando)

**Contexto:** la app móvil `apps/mobile` (Expo SDK 54 + expo-router + NativeWind v4) **tronaba sin remedio**. Causa raíz: vivía dentro del workspace npm del monorepo, así que sus deps se hoisteaban a la raíz y **Metro no resolvía `react-native-css-interop/jsx-runtime`** (la dep interna de NativeWind quedaba anidada bajo `nativewind/node_modules`, irresoluble desde `expo-router`). El parche `extraNodeModules` de la sesión previa nunca sirvió. Esta sesión se intentó migrar a **twrnc** (Tailwind RN en JS puro) — tsc verde y el error de css-interop desapareció del bundle — **pero volvió a tronar igual** porque la raíz del problema era el workspace, no la librería de estilos.

**Decisión (Joel):** empezar limpio. Crear app nueva standalone, olvidar NativeWind/tailwind por completo.

**Qué se hizo:**
- **Creado `pos-app/`** con `create-expo-app -t blank-typescript` (Expo SDK 56, RN 0.85, React 19, TS 6). **Standalone: NO está en `workspaces` del root** (`["landing","apps/*","packages/*"]`) → `node_modules` propio y completo, **cero hoisting**. Esta es la decisión load-bearing que evita que vuelva a tronar. **No meterlo a workspaces.**
- **Sin librería de estilos:** puro `StyleSheet` de RN + `src/theme.ts` (paleta zinc + rojo marca `#E0221A`). Nada de NativeWind/twrnc/tailwind.
- **Sin router:** navegación por estado en `App.tsx` (`useAuth()` → splash / Home / Login). Login y logout solo cambian `user`; re-renderiza y cambia de pantalla. Evita la complejidad babel de expo-router.
- **Capa `lib/` portada** desde apps/mobile con imports relativos (sin alias `@/`): `api/` (axios client + auth + types), `auth/` (AuthContext + tokenStorage con expo-secure-store + espejo síncrono), `queryClient.ts` (React Query persistido en AsyncStorage), `permisos.ts` (RBAC).
- Pantallas: **LoginScreen** (look oscuro de marca) + **HomeScreen** (saludo, rol, tienda, estado de caja placeholder, verificación de sesión, cerrar sesión).
- Backend por default: Prod Cloud Run vía `EXPO_PUBLIC_API_URL` en `pos-app/.env`.
- **`apps/mobile` archivado** en `backups/apps-mobile-archivado-2026-06-02` (era su propio repo git; reversible, borrar cuando se confirme estable).

**Estado:** ✅ **Carga y login funciona** (confirmado por Joel en Expo Go). tsc verde. Pendiente: paridad de features (caja/productos/ventas/preventas) — Home hoy es andamio. Correr con `cd pos-app && npx expo start`.

### Sesión 2026-05-28 (cierre del día) — ADR-016 Fases 2-4 completas, Aceternity UI, refactor Caja 2-cols, perf RQ

**Contexto:** continuación del sprint largo del día. Joel aprobó Fase 2+3+4 de ADR-016 después de validar Fase 1, pidió pilotar Aceternity UI en Dashboard, y dirigió un refactor mayor del layout de Caja (footer → sidebar derecho sticky estilo Square POS).

**Bloques principales:**

#### 1. ADR-016 Fase 2 — Backend cancelación (~14 hrs estimado real ~3 hrs)
- Migración `2026_05_28_000001_create_sale_cancellations_table`:
  - `sales` + `pre_sale_orders`: `cancellation_status` enum('none','partial','full') + `last_cancelled_at`.
  - Nueva tabla `sale_cancellations`: `sale_id`, `pre_sale_order_id`, `mode`, `reason_code`, `reason_text`, `amount_refunded`, `cash_movement_id`, `cash_session_id`, `items_snapshot` JSON, `cancelled_by`, `cancelled_at` + indexes.
- Modelo `SaleCancellation` con constantes (MODE_FULL, MODE_PARTIAL_ITEMS, MODE_LIQUIDATION_ROLLBACK + 5 REASON_*).
- `SaleCancellationService`:
  - `cancelSale()` — full o partial. Edita `sale_items` in-place (delete row si qty=0), restaura inventario vía `InventoryMovement` type='devolucion' en bodega de la tienda original, recalcula total/subtotal, marca status='returned' si full o cancellation_status='partial' si parcial.
  - `cancelPreSaleOrder()` con 2 modos:
    - `full` → status='cancelled', reversa TODOS los payments, restaura stock si fue entregada.
    - `liquidation_rollback` → delivered→ready, reversa SOLO último payment, marca items.delivered_at=null + status='pending', restaura stock.
  - `createRefundCashMovement()` → `cash_movements` type='salida' en sesión activa con descripción referencial.
  - Snapshot incluye `cost_at_sale` (ADR-015 preservado aunque se edite sale_items).
  - Audit en `system_logs` con action='sale.cancelled' o 'pre_sale_order.cancelled'.
- 2 endpoints: `POST /sales/{id}/cancel` + `POST /pre-sale-orders/{id}/cancel`, validados con Laravel Request (motivos enum, items shape, sesión exists).
- 6 tests PHPUnit (`SaleCancellationTest`): full cancel + partial + snapshot preserva cost + double-cancel rechazado + liquidation rollback completo + full pre-sale cancela todos los pagos. **50/50 PHPUnit pasan**.
- `SaleResource` + `PreSaleOrderResource` exponen `cancellation_status` para que el frontend distinga parcial vs total.

#### 2. ADR-016 Fase 3 — UI de cancelación
- `landing/src/components/cancel/CancelTicketModal.tsx`:
  - Para sales: checkbox por item + qty editable (con max=qty original) + dropdown motivo (5 opciones) + notas opcionales + Enter dispara submit.
  - Para preventas: 2 botones de modo (Rollback liquidación si delivered / Cancelar folio completo) con descripción de qué hace cada uno.
  - Footer con "Salida estimada" en rojo + botón confirmar.
- Botón **XCircle** rojo por fila en historial de caja (sale + preventa). Oculto si ya cancelada.
- State `cancelTarget` + render del modal. Z-index 500 (encima del historial z-400).
- OnSuccess invalida historial + cancellations + sales + preSaleOrders queries → bg refresh automático.
- Iconografía: XCircle en vez de Trash2 (feedback Joel: "Trash2 confunde, parece borrar permanente"; XCircle es el equivalente del Material `cancel`).

#### 3. ADR-016 Fase 4 — Reporte detallado + tab admin
- Backend: `SaleCancellationsController::index` con filtros `from/to/store_id/reason_code/cancelled_by`, paginado, eager-loads relaciones; `SaleCancellationResource` con snapshot completo.
- `useSaleCancellationsQuery` hook (cache 30s).
- Sección H del Reporte del Día rediseñada — lee del log real (antes filtraba `status='returned'` que no captura parciales): 4 KPIs (eventos, monto reversado, ventas brutas = netas + cancelado, ventas netas reales con math correcto) + tabla **Por motivo** con % + tabla **Por cajero**.
- **Tab "Cancelaciones" en AdminPage** (`TabCancelaciones.tsx`): tabla full-screen con filtros (rango fechas default 30d, motivo dropdown, cajero, tienda, search libre), columnas Fecha/Tipo/Referencia/Modo badge color-coded/Motivo/Cajero/Monto, expand por fila con notas + snapshot completo de items (qty/price/cost) + ref a cash_movement #N y sesión #N. Paginación completa.

#### 4. QA real de cancelación + tests
Joel hizo cancelación parcial real (venta #60, $600 de "Perfect order bundle Ingles"):
- ✅ `sale_cancellations` #1 creado correctamente
- ✅ `sales.total $2,800 → $2,200`, cancellation_status='partial'
- ✅ Item snapshot preservó `cost: $300` (ADR-015 ok)
- ✅ `cash_movements` #1 salida $600 sesión 17
- ✅ `system_logs` #36 action='sale.cancelled'
- ✅ Stock restaurado en Tienda 1 — Centro qty=1 (era 0)

Fix lateral del z-index del CancelTicketModal (z-200 → z-500) tras Joel reportar que quedaba detrás del modal de historial.

#### 5. Aceternity UI piloteado en Dashboard
Joel pidió "qué librería combinaría con lo que usamos para mejorar look manteniendo el toque glass". Recomendé **Aceternity UI** (copy-paste basado en Tailwind + motion, compatible 100% con el stack actual). Pilotado en Dashboard:
- `components/aceternity/BackgroundBeams.tsx`: 32 SVG paths con gradiente animado motion individual (10-20s ciclos aleatorios), terminal en `#E0221A`. Solo render para admin/gerente (cajero excluido).
- `components/aceternity/HoverCard.tsx`: wrapper con blob blur detrás (AnimatePresence entrada/salida) + spotlight radial 220px que sigue al cursor. Acepta prop `accent` para color (verde si cajero tiene caja abierta, rojo Tadaima si no, etc.).
- Integrado en cards de "Cajeros conectados" y "Cortes de hoy".
- `relative z-10` agregado a todas las secciones top-level del Dashboard para layering correcto sobre los beams (z-0 absolute).

#### 6. Caja UX — Refactor mayor a layout 2 columnas Square-style
Delegado a agente con prompt detallado:
- **Izquierda `flex-1`**: items del carrito con scroll propio + toolbar (Catálogo / Preventas / Cliente / Cancelar venta / scanner search).
- **Derecha `<aside w-[420px] xl:w-[460px]`**: sidebar vertical pinned con border-l glass-dark.
  - Scroll wrapper `flex-1 overflow-y-auto justify-end` — contenido alineado al FONDO, crece de abajo hacia arriba. Total a Pagar centrado horizontal (decisión Joel "que crezca de abajo para arriba").
  - Secciones apiladas: Total → Cliente (avatar 40px + nombre text-lg + Cambiar/Quitar) → Cash input híbrido USD+MXN.
  - **Footer sticky shrink-0** con border-top: grid 12-cols con Método de pago `col-span-4` (chip discreto, dropdown abre HACIA ARRIBA) + Cobrar `col-span-8` (CTA dominante).

Mobile (<md) sidebar oculto; fallback al layout vertical previo. Floating multi-mesa shortcuts movidos a bottom-left para no chocar con el sidebar.

#### 7. Caja UX — presets cuadrados con todas las denominaciones
Joel: "aprovechando la altura agregar mas si faltaran, que sea cuadrado los numeros en espacio para que no se equivoque":
- USD: $1, $5, $10, $20, $50, $100 (todos los billetes US, antes solo 4).
- Pesos: $20, $50, $100, $200, $500, $1000 (todos los billetes MX).
- 6 botones cada uno en grid 3×2 con `aspect-square text-2xl`. Cada botón tiene "MXN" / "US$" label arriba (text-[10px]) + número grande abajo. Tap targets ~120×120px.

#### 8. Caja UX — default pesos por mesa
Bug: `showUsdInput` era `useState(false)` global. Una vez activado en una venta, la siguiente venta también iniciaba en USD. Fix: campo `usdPrimaryMode?: boolean` en `Mesa` interface (default false en `makeMesa`). Wrapper derivado + `clearCart` lo resetea. Cada venta nueva o post-checkout vuelve a pesos.

#### 9. Caja UX — input híbrido USD+MXN refinado + cambio dual
- Input number text-4xl con tabular-nums, border-2.
- Modo USD primario: pesos OCULTO hasta que USD no cubra → auto-aparece banner amber "Completa con pesos · faltan $X" + pesos input con autoFocus.
- Cambio en MXN principal + "≈ US$X" debajo cuando se cobró con dólares (devolver físicamente parte del cambio en USD).
- Fix gate Cobrar: antes solo contaba pesos → "Falta efectivo" bloqueaba aunque USD cubriera. Ahora cuenta `pesos + USD × TC`.

#### 10. Historial → React Query con persist + invalidate-on-event
- `useTodayHistorialQuery` hook (cache 30s persistido en IndexedDB).
- Antes: `useState` global + `fetchHistorial()` manual. Ahora: apertura instantánea del modal + bg refetch tras cada checkout/cancelación.
- MixedPairs (preventa↔venta) recomputado vía useEffect reactivo.
- Invalidaciones en los 3 paths de checkout + onSuccess del CancelTicketModal.

#### 11. Perf — Acotar llamados RQ (decisión Joel)
- `usePreSaleOrdersQuery`: quitado `refetchInterval: 60s` → cache 5min + invalidate-on-event + refetchOnWindowFocus. Trade-off cross-máquina pierde sync tiempo real.
- `useExchangeRateQuery`: `staleTime` 5min → 24h, sin `refetchOnWindowFocus`. Solo refetch al abrir caja (handleOpenCash invalida) o cuando SettingsPage cambia.
- Quitado `useBackgroundProductsPrefetch` (traía 1000 productos extra al abrir caja). Solo top-200 + búsqueda server-side bajo demanda.
- `useMangasQuery`: agregado cache 24h + persist + refetchOnFocus (antes bare, refetch cada mount).

#### 12. Caja UX — micro-fixes
- **Iconografía cancelación**: XCircle en vez de Trash2 (Joel: "trash confunde como borrar permanente").
- **Botones Cambiar/Quitar cliente legibles**: colores sólidos `#10b981` / `#ef4444` (antes white/70% sobre bg claro = invisible). text-[11px] (era 9px), icon 13px.
- **Tamaños tipográficos**: Total a Pagar 32→40px tabular-nums; Cliente avatar 28→40px nombre lg; EFECTIVO h-44→52 icon 14→16; "≈ X MXN" inline 11→16px opacity 100%.
- **Form rápido nuevo cliente**: footer sticky en popup asignar (antes al final del scroll); form compacto Nombre full-width + Teléfono/Email grid 2-col + Enter submit + único botón "Crear y asignar"; pre-rellena nombre con search.trim().
- **Auto-open popup cliente al cobrar preventa sin cliente**: toast amber + abre popup en modo manual directo.
- **Bug fix del cambio total**: cuando USD recibido cubría el total el "Falta efectivo" gate del botón bloqueaba (solo contaba pesos). Fix: `totalReceived = pesos + USD × TC`.

#### Estado al cierre
- ✅ Backend: **50/50 PHPUnit verde** (6 nuevos en SaleCancellationTest).
- ✅ Frontend: `vite build` verde tras cada cambio.
- ✅ Migración aplicada en local. Pendiente prod (próximo deploy aplica con `php artisan migrate`).
- ✅ Aceternity Background Beams + HoverCard funcionando.
- ✅ Layout caja 2-columnas + footer sticky + presets cuadrados.
- ✅ Cancelación end-to-end validada con QA real de Joel (venta #60).

---

### Sesión 2026-05-27/28 — QA Ruben ronda 6, página Existencias, gerente catálogos, cashReceived por mesa, USD híbrido, split por método, ADR-016 cancelación

**Contexto:** Joel volvió con PDF "QA - Tadaima Web 6" de Ruben (solo 1 bug formal pero múltiples requisitos RBAC + nueva feature de existencias cross-tienda). Después agregó pedidos UX/perf y un análisis de cancelación de tickets que cerramos como ADR-016.

**Bloques principales:**

#### 1. Bug raíz QA: permiso de costo no se respetaba (ronda 6)
`ProductResource:28`, `MangaResource:14`, `MangaCompatResource:27` gateaban con `hasRole(admin) && can_view_cost`. Bug confirmado: cajero/gerente con flag delegado nunca veía el costo (AND requería ser admin además). Fix: cambiar `&&` → `||`. `SaleItemResource` queda admin-only a propósito (reportes de ganancia son admin solo, alineado con "gerente no ve datos financieros de otras tiendas"). Nuevo `tests/Feature/CostPermissionTest.php` con 4 tests TDD (admin / cajero sin flag / cajero con flag / gerente con flag) — 44/44 PHPUnit pasan.

#### 2. Stock por tienda visible en detalle de producto/tomo + costo
`ProductDetailModal` y `MangaDetailModal` ahora aceptan `canViewCost` + `highlightStoreId`. Nuevo campo "Costo real" gateado por el flag. Nueva sección "Stock por tienda" vía componente reusable `StoreStockBreakdown.tsx` (en `components/inventory/`) + hook `useInventory.ts` (`useProductInventoryQuery` cache 30s). Backend: `InventoryController::index` eager-loads `warehouse.store`; `InventoryResource` expone `warehouse.store: {id, name, phone}`. Type `InventoryItem` en `packages/api` actualizado.

#### 3. Página nueva "Existencias" (`/buscar-tiendas`)
Para admin/gerente/cajero. Cumple requisito Joel: "lo que sí puede ver un gerente o cajero es buscar si el producto existe en otra tienda". Buscador con `useProductsSearchQuery` debounced 250ms + **scanner USB integrado** vía `useBarcodeScanner` (auto-selecciona match exacto por SKU/barcode o cuando hay 1 solo resultado — Joel pidió "que en caja meta scanner y muestre si en mi tienda hay de una vez"). Click en producto → panel con `StoreStockBreakdown showContact` listando cantidades por sucursal + botones **Llamar** (`tel:`) y **WhatsApp** (`https://wa.me/52…` antepone 52 a números MX) usando `store.phone`. PageKey `stock_search` en `lib/permisos.ts` + Layout (label corto "Existencias" tras feedback Joel "no cabe el título"). Icono `PackageSearch`. Fila resaltada verde con badge "Tu tienda" cuando es la del usuario.

#### 4. UI fix de filas de tienda + nav label
Joel reportó "el ui ux esta un poco pegado apenas veo la tienda" + nombre de tienda truncado por botones Llamar/WhatsApp. Refactor del row en `StoreStockBreakdown`: línea principal (icono + nombre + cantidad), botones de contacto pasan a 2da línea full-width. Nombre nunca se trunca por buttons.

#### 5. Gerente: catálogos de preventa "gestión completa, solo su tienda" (reversa #59)
Decisión Joel 2026-05-27: gerente debe gestionar catálogos igual que admin, pero al asignar stock por tienda solo puede su sucursal. PreSalesPage: agrega "gerente" a tab Catálogos, mueve "Disponibles" a cajero-only. `NewPreSaleCatalogModal` con `restrictedStoreId`: filtra el selector y OCULTA asignaciones de otras tiendas al gerente (sin esto vería ganancias/stock ajeno). Backend: `PreSaleCatalogsController::syncStoreLimits` con `?int $restrictToStoreId` param — solo toca esa tienda y PRESERVA intactas las allocations de otras (no replace-all). Helper `storeLimitScope(Request)` infiere scope desde rol. Admin sigue con replace-all.

#### 6. Fix cliente persistente entre ventas (defensivo)
Joel reportó en prod que tras liquidar una preventa, al crear otra el cliente anterior aparecía asignado. Audité los 3 paths de checkout — todos llaman `clearCart()`. Bug real probable: estado residual del popup `assignCustomerPopup` o input `customerSearch` no se limpiaban. Fix: `clearCart()` blindado ahora también resetea `assignCustomerPopup=null`, `showCustDrop=false`, `requireCustomerFlash=false`, `cashReceived=""` y `cashReceivedUsd=""` en el update de la mesa.

#### 7. `cashReceived` y `cashReceivedUsd` por mesa (no global)
Bug encontrado: era `useState("")` global; al cambiar entre Caja Principal / Venta 2 / Venta 3 se perdía lo ingresado. Agregados `cashReceived?: string` + `cashReceivedUsd?: string` a interface `Mesa`. Wrappers derivados: `cashReceived = activeMesa.cashReceived ?? ""` + setters que llaman `updMesa`. `updMesa` movido arriba (línea ~460) para estar disponible donde se usan los wrappers. Cada mesa conserva sus inputs al cambiar de tab. Sobrevive snapshot zustand a localStorage.

#### 8. Botón "Mover artículos a otra caja" (split por método de pago)
Joel pidió: cuando hay items con métodos incompatibles (preventa + producto solo-tarjeta), botón para enviar los conflictivos a otra caja en lugar de forzar el cambio de método. Helpers `itemAcceptsMethod(item, method)` (considera preventa, `payment_restriction=cash_only`, `allow_cash`/`allow_card`) y `methodForItems(items)` (infiere método target). Handler `splitToOtherMesa()`: encuentra mesa vacía o crea Venta N nueva → mueve items conflictivos + copia cliente + asigna método correcto al destino. Items `isFromPreSale` (de folio cargado) se PRESERVAN en la actual (no se pueden mover sin romper liquidación). Banner ámbar arriba del dropdown solo cuando hay items movibles conflictivos.

#### 9. "Dólares" fuera del dropdown + input híbrido USD+MXN dentro de Efectivo
Decisión Joel 2026-05-28: la práctica real es que el cliente entrega dólares + pesos al mismo tiempo, no que toda la venta sea en USD. Métodos ahora: **Efectivo / Tarjeta / Transferencia**. Migración automática: mesas hidratadas con `paymentMethod="Dólares"` se normalizan a `"Efectivo"` al cargar. Bloque primario "Pesos recibidos" + presets $50/100/200/500. Toggle "+ Dólares (TC X.XX)" revela bloque verde con USD + presets US$10/20/50/100. Cálculo: `total = pesos + USD × TC`. "≈ X MXN" inline. Cambio/Falta siempre en pesos (es lo que físicamente das al cliente). Ticket impreso muestra desglose `· Pesos · Dólares (US$X ≈ $Y)` cuando hubo USD. Field `CompletedSaleData.amountReceivedUsd?` agregado para preservar el dato en comprobante. **No requiere cambio de schema en backend** — `payments[].amount` sigue siendo MXN total. Botón editar TC ahora visible siempre para admin en Efectivo.

#### 10. Textos más grandes en caja (feedback cliente)
Bumps targeted en carrito (sin tocar layout): nombre producto `text-sm`→`text-base`, SKU `text-[10px]`→`text-[11px]` opacidad subida, cantidad +/− `text-sm`→`text-base`, precio por línea `text-sm`→`text-base`, "de $X" anticipo `text-[9px]`→`text-[11px]`, nombre cliente footer `text-sm`→`text-base`. Label método pago `text-[11px]`→`text-xs`.

#### 11. Fix display historial: preventa al 100% resalta + monto correcto
Joel reportó "anticipo salió 0 y cobro total" + "historial salió mal" después de test en caja. Diagnóstico: bug de presentación, no de data. `SellPage.tsx:6521` mostraba `order.total` (valor preventa) en vez de `paid_amount` (lo cobrado hoy) en el monto grande del historial. Una preventa nueva con $0 anticipo de $1000 mostraba "$1000" en grande aunque no cobraste nada. Fix: monto grande = `paid_amount` para no-mixtas (mixto sigue con `grandTotal`). Status `delivered` muestra badge verde resaltado "**Liquidada · $X cobrado**" en lugar de etiqueta tenue. Estados pending/ready: "Anticipo $X / Sin anticipo / Pendiente $X". Tooltip preserva valor total de la preventa.

#### 12. ADR-016: sistema de cancelación de ventas (diseño + Fase 1 en curso)
Joel pidió analizar cancelación de tickets. Definimos 4 decisiones: **edit-in-place + log table** (no inmutable estilo Shopify) · preventa liquidada cancelada → rollback a `ready` con saldo nuevo · dinero sale como `cash_movements` tipo salida en sesión actual · vista con filtro/tab "Canceladas" en caja + sección en Reporte del Día. Plan en 4 fases (~26-31 hrs total). **Fase 1 (visibilidad sin backend nuevo) en ejecución** — usa `sales.status='returned'` y `pre_sale_orders.status='cancelled'` que ya existen. Ver ADR-016 en §7.

#### Estado al cierre (en curso)
- ✅ Backend: 44/44 PHPUnit verde tras Fase A (cost fix + nuevo test).
- ✅ Frontend: `vite build` verde tras cada bloque.
- ⏳ Sin commits aún — Joel push único al final.
- ⏳ ADR-016 Fase 1 en ejecución (tab/filtro Canceladas + sección Reporte).

---

### Sesión 2026-05-25 — Sesiones de caja conflict, QA ronda 5, margen visible en mangas, quitar cliente

**Contexto:** Joel volvió después de unos días. Sesión enfocada en fixes operativos del PDF "QA Tadaima Web5" + bugs reportados por Ruben + un caso real propio de Joel (sesión de caja abierta en otra computadora).

**Bloques principales:**

#### 1. Cash session conflict — open + force-close + selector enriquecido
Joel reportó "No deja abrir la caja, incluso si seleccioné una caja que no está siendo usada". Diagnóstico: el backend tenía dos guardias (`user-level` y `register-level`) que solo tiraban `DomainException` genérica sin info de quién/dónde está la sesión existente. El cajero/gerente no podía reanudar su propia sesión colgada ni el admin podía forzar cierre desde la UI.

**Backend:**
- `App\Exceptions\CashSessionConflictException` con `kind: 'own'|'foreign'` + `existingSession` Eloquent.
- `CashRegisterService::open()` tira la excepción tipada (en vez de DomainException) con la sesión eager-loaded (`register.store`, `user:id,name`).
- `CashRegisterController::open()` traduce a HTTP 409 con shape estructurado: `{conflict, existing_session: {id, user, register, store, opening_cash, opened_at, same_register}}`.
- Nuevo endpoint `POST /cash/sessions/{session}/force-close` admin-only — cierra la sesión por su dueño (`opening_cash` = closing si no se manda otro). Audit en `system_logs` con `entity_type=cash_session`, action `cash_session.force_closed`.
- `GET /cash/registers` ahora retorna `active_session: {id, user_id, user_name, opened_at, opening_cash, sales_count} | null` por cada caja. Sin queries extra para el selector.
- `CashRegisterSession::sales()` relación HasMany agregada para `withCount(['sales'])`.

**Frontend (`packages/api/src/cash.ts`):**
- `openSession()` ahora devuelve `OpenSessionResult = {ok:true, session} | {ok:false, conflict}`. Catchea 409 y lo envuelve.
- `forceCloseSession(sessionId, closingCash?)` para el botón admin.
- `getCashRegistersWithSession()` para el selector enriquecido.
- `useCashRegistersWithSessionQuery()` hook análogo.

**UI (`components/cash/OpenSessionConflictModal.tsx`):**
- Modal único que distingue 3 escenarios según `kind` + `same_register`:
  - `own + same_register` → CTA verde "Continuar sesión" (reanuda invalidando `cash.activeSession`).
  - `own + otra caja` → CTA rojo "Cerrar y abrir nueva" (force-close + reopen con los mismos params).
  - `foreign` → muestra quién/cuándo. Admin ve "Forzar cierre"; otros ven solo info + sugerencia de contactar al dueño/admin.
- Display de la sesión existente: caja, tienda, cajero, hora apertura, efectivo inicial, ID.
- Integrado en `SellPage.handleOpenCash` con state `openSessionConflict` + handlers `handleResumeOwnSession` / `handleForceCloseAndReopen`.

**Selector "Abrir Sesión de Caja"** (modal en SellPage): muestra debajo del nombre de la caja un badge:
- 🟢 verde "Tu sesión activa · #N" si es del propio user.
- 🟡 ámbar "Ocupada por X · #N" si es de otro.
- Sin badge si está libre.

Solo se hace fetch cuando el modal se abre (`enabled: !cashSession && showOpenCashModal`).

#### 2. Mangas: margen % visible para admin + gerente (siempre)
Joel pidió mostrar el campo `Margen %` y el cálculo de costo derivado (`precio × (1 − margen%)`) sin gate `canViewCost` en mangas/librería. Razón: el cost de libros se deriva del margen sobre precio público, y todos los roles que entran al modal (admin+gerente) necesitan ver/editar.

- `MangaEditModal.tsx` tab Precios: quitado `{canViewCost && ...}` en 3 puntos (grid cols, input margen, badge "Costo real").
- `MangaBatchModal.tsx` (Alta de Tomos): mismo cambio en el form de creación.
- Productos regulares siguen con su gate por `canViewCost` (NO cambian).
- Backend ya aceptaba `profit_margin_percent` sin restricción de rol.

#### 3. Quitar cliente desde Caja (todos los roles)
Bug Joel: "una vez que agregas cliente a la caja no te permite quitarlo deberia de poder quitarlo si se equivoco todos los roles".

- Nueva función `clearCustomer()` en SellPage — limpia `customerId/Name/Phone/Email/isNewCustomer` + reset del search input + toast info.
- Botón ✕ discreto en el chip "Cliente" del footer (venta regular, solo cuando hay cliente asignado).
- Botón "Quitar" del header de preventa ahora también usa `clearCustomer` (mismo flujo único).
- **Excepción de seguridad**: si `loadedPreSaleOrderId` está presente (folio cargado de DB), NO permite quitar — desincronizaría con `pre_sale_orders.customer_id` backend. Toast de error + botón disabled con tooltip.

#### 4. QA fixes ronda 5 (PDF "QA Tadaima Web5")
Joel mandó PDF con 7 items. 5 son bugs reales que arreglé, 2 ya estaban resueltos.

| # | Bug | Fix |
|---|---|---|
| 8 | Scanner suma 2 al re-escanear | **Nueva función `addScanToCart()`** separada de `addToCart()`. Nunca suma. Si producto ya está en venta → toast info + return. Solo +/- manual incrementa. Dedup window 1.5s → 3s. Aplicado en local match (línea 1543) y backend match (línea 1589) del `handleScannedCode`. |
| 1 | MangaEditModal no permite agregar tienda nueva | Selector "Agregar tienda" portado de QuickStockModal. Carga `getWarehouses({active:true})`, filtra por `restrictedStoreId` (gerente). Estado `pendingAddWh` + `pendingAddQty` + botón "+ Agregar". Empty state actualizado. |
| 5 | Lista de Tomos sin volumen visible | Badge rojo "Vol. N" inline con el nombre del manga en la tabla. Visible incluso cuando hay imagen del producto. |
| 3 | Search Enter borra el input ("regresa todos") | Quitado `if(Enter) setSearch("")` en Productos (línea 1992) y Tomos (línea 2418). Enter ahora muestra toast `No se encontró "XXX"` si filtered está vacío. Escape limpia el campo. |
| 7 | Gerente ve "Completar ahora" en transfers | Botón condicional `{isAdminUser && ...}`. Gerente solo ve "Solicitar". El admin de destino confirma la recepción del lado opuesto. |
| 2 | Caja no carga 4.5 (verificación) | ✅ Ya resuelto en sesión 2026-05-21 (línea 2524 del masterlog) — `setQueryData` + gate relajado |
| 4 | Gerente ve stock otras tiendas en MangaEditModal (verificación) | ✅ Filtro `restrictedStoreId` ya activo (línea 116 del MangaEditModal). Confirmado en build actual. |
| 6 | Gerente no ve preventas (verificación) | ✅ `PreSalesPage` ya tiene catálogos solo admin. El screenshot del QA aparece logueado como ADMIN, por eso ve la tab. |

#### 5. Verificación Supabase loyalty (request Joel)
Joel pidió verificar si la conexión REST a Supabase sigue activa o si hay que rotar la API key. Hice un test directo:
- URL: `https://tfbhysypjuoadgnwjaba.supabase.co` ✓
- SERVICE_KEY en Cloud Run: 219 chars JWT (`eyJ...`) ✓
- `GET /rest/v1/` → HTTP 200 ✓
- `GET /rest/v1/socios?limit=1` → retorna `TAD18586474` real ✓
- Query `joel` con ilike → 2 matches reales (Joel Ibarra TAD15428046, Joel Alavez TAD18355462) ✓

Conexión sana, key vigente, sin necesidad de rotar.

#### Estado al cierre
- ✅ `vite build` verde
- ✅ `php artisan test` 40/40 pasan
- ✅ Push `dev/qa-handoff → github.com:joeldorado/tadaima-pos` commit `1aca34b`
- ✅ Deploy `tadaima-00053-697` 100% del tráfico
- ✅ `tadaima.poslite.com.mx → 200`

---

### Sesión 2026-05-22 — Dashboard gerente, Reporte del Día, cost_at_sale (ADR-015), helpers fecha local

**Contexto:** sesión larga dedicada a darle al gerente las herramientas operativas que le faltaban (sin tocar Reportes que queda solo admin) y blindar la integridad histórica de la ganancia bruta. Joel iba a borrar la data de QA al fin de semana, así que muchas decisiones se simplificaron (no backfill, no banners de aproximación).

**Bloques principales:**

#### 1. Dashboard del gerente en `/` (Home)
- Sección **"Cajeros conectados · [tienda]"**: avatar + nombre + "hace Xm" o "Abrió caja HH:mm" + dot verde + badge "En caja · Caja #N" o "Sin caja abierta". Click en badge "En caja" → abre detalle del corte vivo (reusa `CashCloseSummaryModal`). Refresh auto 30s (`useOnlineUsersQuery`) + botón manual.
- Doble señal de presencia: `/users/online` (heartbeat 90s vía `Layout.tsx`, threshold 2 min) + cualquier user con caja abierta hoy (`/reports/cash`). Sin la segunda señal, un cajero con la pestaña en background perdía visibilidad cuando el browser throteaba el setInterval del heartbeat.
- Fix shape de roles: `/users/online` retorna `roles` como objetos Spatie `[{id, name}]`, no `string[]`. Normalizo con `r.name ?? r` antes de pasar a `isCashier()`.
- Sección **"Cortes de hoy · [tienda]"**: 4 KPIs arriba (Sesiones / Ventas del día / Entradas / Salidas) + lista de sesiones del día con cajero, caja, horarios, ventas, status (Abierta / Cuadra ✓ / Falta $X / Sobra $X). Click abre detalle.
- KPI row del admin (Ventas del día / Apartados activos / Stock crítico) OCULTO para gerente — repetitivo con las dos secciones nuevas. Bonus: 3 queries (`/reports/sales`, `/layaways`, `/reports/inventory?low_stock`) deshabilitadas para gerente → 3 requests menos por carga.

#### 2. RBAC: restricciones de menú gerente
- **"Tiendas"** removido del nav del gerente (`PAGE_ACCESS` + `NAV_BY_ROLE`). El switcher del header sigue activo para cambiar entre tiendas asignadas.
- **"Reportes"** removido del nav del gerente. Solo admin ve agregados cross-tienda y ganancia bruta.
- **"Catálogos" de Preventas** restringido a admin. Gerente queda con tab "Disponibles" (read-only) + "Folios" + "Difusión" + "Vencidos".

#### 3. Productos: stock limitado a tienda del gerente
- `QuickStockModal` y tab Inventario de `MangaEditModal` ahora filtran warehouses por `user.store_id` cuando no es admin.
- Si solo hay 1 tienda asignada: preselecciona y bloquea el select con icono 🔒.
- Stock de otras tiendas NO entra al state → no se renderiza ni se manda en el diff al guardar (defensa frontend; backend ya validaba).
- Label "Solo puedes ajustar stock de tu tienda" eliminado por petición de Joel — el select bloqueado ya comunica suficiente.

#### 4. Logs de auditoría product/manga/inventory
- Migración `2026_05_22_000001_extend_system_logs_with_entity_and_meta` agrega `entity_type` (string nullable, indexed), `entity_id` (unsignedBigInt nullable, indexed), `meta` (JSON nullable).
- Modelo `SystemLog::write($action, $description, $userId?, $entityType?, $entityId?, $meta?)` — `Auth::id()` automático.
- Inyectado en `ProductController::store/update/destroy/forceDestroy` (diff de campos), `MangaController::store/update/destroy` (incluye diff de mangaDetails), `InventoryController::update` (`{old, new, delta}`).
- Sin UI de visualización por ahora — solo escritura. Joel pedirá UI después.

#### 5. Reporte del Día (tab nuevo en /sales)
- Tab "Reporte del Día" entre "Por Producto" y "Flujo de Caja Semanal". Solo admin/gerente.
- **6 secciones** (en pantalla, print HTML, PDF):
  - A) Resumen ejecutivo (ventas brutas, descuentos, neto, comisión terminal, ticket promedio, TC del día)
  - B) Desglose por método de pago: # tx, monto, comisión, neto. Suma `payments[].commission_amount` y `payments[].amount` con groupBy `payment_method.name`.
  - C) Preventas: anticipos cobrados (pending+ready) vs liquidaciones (delivered)
  - D) Movimientos de caja: usa `/reports/cash` para apertura/entradas/salidas/esperado/declarado/descuadre
  - E) Top 10 productos del periodo
  - F) Tabla por cajero (tickets/cobrado/comisión/neto/descuadre — cruza con sesiones para descuadre per-user)
- **Ganancia Bruta**: sección extra **solo admin**. Margen %. Banner ámbar si productos sin cost. Backend gate en `SaleItemResource` — gerente recibe `cost: null`.
- **Botones**: Imprimir (HTML print-friendly nueva ventana) + Exportar PDF (jsPDF + jspdf-autotable, descarga `reporte-AAAA-MM-DD.pdf`).
- **Tabla de ventas** ahora con scroll interno (`max-h: 60vh`) + columna "Vendedor" con ícono User (línea secundaria abajo del #ID para no confundir con cliente).
- Backend: `SaleResource` ahora eager-loads `user:id,name` y lo expone como `user: {id, name}`.
- Tab "Flujo de Caja Semanal" reubicado como tab (antes era panel colapsable abajo).

#### 6. ADR-015: cost_at_sale — snap del costo al INSERT
Ver §7 ADR-015 arriba. Decisión validada con planner + database-reviewer agents en paralelo. Plan ejecutado en 5 fases TDD-first:

**Phase 1 (migraciones):** 3 archivos nullable decimal(12,2):
- `2026_05_22_000010_add_cost_to_sale_items`
- `2026_05_22_000011_add_cost_to_pre_sale_order_items`
- `2026_05_22_000012_add_cost_to_layaways`

Modelos `SaleItem`, `PreSaleOrderItem`, `Layaway` extendidos con `cost` en fillable/casts.

**Phase 2 (tests RED):** 3 archivos PHPUnit feature, 10 tests cubren:
- Snap al INSERT (sale, preventa, apartado)
- Inmutabilidad: mutar `products.cost` después NO afecta el snap (invariante load-bearing)
- Fallback catalog→product para preventa pre-arrival
- NULL passthrough (cost null en producto → cost null en línea, sin coerce a 0)
- Propagación apartado→sale_item al `deliver()`

**Phase 3 (write paths GREEN):** 5 puntos de INSERT.

**Phase 4 (read paths):** `SaleItemResource` expone `cost` admin-gated. Tipo TS `SaleItemDetail.cost?: number | null`. Frontend `dailyReport` usa `item.cost ?? item.product?.cost`.

**Phase 5 (verify):** 40/40 tests pasan (30 originales + 10 nuevos).

**Fix lateral encontrado en tests:** la migración legacy `2026_05_15_000001_drop_legacy_pre_sales_tables.php` solo desactivaba FK checks en MySQL. En SQLite (tests `:memory:`), la FK `payments.pre_sale_id → pre_sales` quedaba huérfana y disparaba "no such table: main.pre_sales" al INSERT en payments. Editada para `dropForeign(['pre_sale_id'])` en SQLite antes del drop.

#### 7. Helpers de fecha local (`lib/date.ts`)
Joel reportó "no veo cargado nada en home" — diagnosticado como bug de `const today = new Date().toISOString().split("T")[0]` a nivel módulo:
1. Se evalúa al cargar el bundle JS — queda stale al cruzar medianoche con tab abierta.
2. `toISOString()` da UTC — usuarios MX (UTC-6) después de 6pm hora local ya ven el día siguiente como "hoy", filtros vacíos.

Solución: módulo `landing/src/lib/date.ts` con:
- `getTodayLocal()` — fecha local YYYY-MM-DD usando `getFullYear/getMonth/getDate`
- `toLocalYmd(Date)` — convierte Date a YYYY-MM-DD local
- `useTodayLocal()` — hook reactivo con setInterval 60s; al cruzar medianoche actualiza state → React Query re-fetch automático sin refresh manual
- `daysAgoLocal(n)` — útil para rangos tipo "últimos 90 días"

7 usos del patrón viejo eliminados en: `DashboardPage`, `SalesPage` (Reporte del Día), `ReportsPage` (today + firstOfMonth + 6 presets), `SellPage` (min del input fecha apartado).

**Verificación de cobertura:** `grep -rnE "new Date\\(\\)\\.toISOString\\(\\)\\.split"` retorna solo comentarios explicativos del helper, ningún uso activo del antipatrón.

#### Estado al cierre
- ✅ `vite build` verde
- ✅ `php artisan test` 40/40 pasan
- ✅ Deploy `tadaima-00051-jxq` (cost_at_sale backend + reporte del día + dashboard gerente inicial)
- ✅ Deploy `tadaima-00052-86t` (fixes de fecha local UTC→local, KPI row gerente oculto, catálogo preventas solo admin)
- ⏳ Joel borra data este fin de semana para nuevos tests con cost_at_sale activo desde día 1

---

### Sesión 2026-05-18 (continuación) — Reportes con calendario, imagen + límites por tienda en preventa, stock por tienda en productos

**Contexto:** Después del refactor ADR-014, sesión continua para pulir flujos de Reportes, Preventas y Productos. Tres bloques principales: filtro de fechas pro en Reportes, soporte completo de imagen y stock por tienda en catálogos de preventa, modal rápido de stock por tienda en Productos.

---

#### 1. Reportes — filtro de rango de fechas mejorado

| Archivo | Cambio |
|---|---|
| `landing/src/pages/ReportsPage.tsx` | Presets ampliados de 3 a 7: **Hoy · Ayer · 7 días · 30 días · Este mes · Mes pasado · Este año**. Preset activo se resalta auto-detectando coincidencia de rango. Labels **INICIO / FIN** arriba de cada `<input type="date">` con icono `Calendar` adentro. Constraint `max={to}` en INICIO y `min={from} max={today}` en FIN para impedir rangos inválidos. Aplica a tabs Ventas / Productos / Clientes |

---

#### 2. Catálogos de preventa — imagen del producto

**Backend:** la columna `pre_sale_catalogs.image_path` ya existía. Faltaba endpoint de upload + URL pública.

| Archivo | Cambio |
|---|---|
| `backend/app/Http/Resources/PreSaleCatalogResource.php` | Expone `image_url` (via `Storage::url`) además de `image_path` |
| `backend/app/Http/Controllers/Api/PreSaleCatalogsController.php` | `POST /pre-sale-catalogs/{id}/image` (multipart, max 5MB) + `DELETE /pre-sale-catalogs/{id}/image`. Borra imagen previa del bucket antes de subir nueva. Solo admin/gerente. |
| `backend/routes/api.php` | Rutas nuevas registradas |
| `packages/api/src/preSaleCatalogs.ts` | `uploadPreSaleCatalogImage(id, file)` + `removePreSaleCatalogImage(id)` |
| `packages/api/src/types.ts` | `PreSaleCatalog.image_url?` agregado |
| `landing/src/components/presales/NewPreSaleCatalogModal.tsx` | Zona de imagen 140×140 arriba del tab General. Sin imagen → botón punteado "Subir imagen". Con imagen → preview + botones cambiar/quitar. Validación max 5MB. Al guardar: si hay `imageFile` → `POST /image` después del save. Si en edición se quitó la imagen → `DELETE /image` |

---

#### 3. Thumbnail del catálogo en admin y Caja

| Archivo | Cambio |
|---|---|
| `landing/src/components/presales/PreSaleCatalogsPanel.tsx` | Tabla de catálogos: si no hay imagen, no muestra placeholder (antes mostraba cuadro punteado con icono Package). Lazy/async en `<img>`. Prefiere `image_url` sobre `storageUrl(image_path)` |
| `landing/src/pages/SellPage.tsx` | `CatalogCard` (modal Preventas → tab Disponibles) ahora muestra thumbnail cuadrado 1:1 con `objectFit:cover` SOLO si hay imagen. Sin imagen no se reserva espacio. `addCatalogToCart` propaga `image_url ?? storageUrl(image_path)` al `item.product.image` para que el item del carrito (vía `ImageWithFallback`) muestre el thumbnail |

---

#### 4. Cache RQ — auto-refresh de catálogos al volver a Caja

**Bug detectado:** después de subir imagen en admin, Caja seguía mostrando la versión vieja sin imagen.

| Archivo | Cambio |
|---|---|
| `landing/src/hooks/queries/usePreSales.ts` | Quitado `refetchOnMount: false` de `usePreSaleCatalogsQuery`. Ahora usa el default `true` (refetch al montar SOLO si está stale). Con `staleTime: 24h`, navegar entre pantallas no dispara fetch, pero `invalidateQueries` desde admin SÍ provoca refetch en Caja al volver |

---

#### 5. Idempotencia + auto-popup en addCatalogToCart

**Bug detectado:** doble click en card del catálogo en Caja creaba 2 filas separadas del mismo item.

| Archivo | Cambio |
|---|---|
| `landing/src/pages/SellPage.tsx` (`addCatalogToCart`) | Si ya existe un item con el mismo `sellingCatalogId`, suma `quantity` y acumula `depositAmount` en lugar de duplicar la fila. Respeta `preorder_limit`. Image del catálogo se propaga al item.product.image. Si la mesa no tiene cliente, abre auto-popup de cliente con 150ms delay (preserva flujo existente) |

---

#### 6. Stock por tienda real en endpoints de productos (bug crítico)

**Bug detectado:** Joel reportó "ETB 151 Ingles" mostrado con stock=10 en Caja, pero al cobrar el backend rechazaba con "Disponible 0". Causa raíz: el endpoint `/products?light=1` retornaba `stock_total` GLOBAL (sumando todas las tiendas) cuando se llamaba sin `store_id`. Frontend pasaba `null`.

| Archivo | Cambio |
|---|---|
| `landing/src/pages/SellPage.tsx` | `useProductsLightQuery(activeStore?.id)` (antes `null`). `useProductsSearchQuery(debouncedSearch, activeStore?.id)`. Scanner directo `queryClient.fetchQuery` también pasa `store_id` |
| `landing/src/hooks/queries/useProducts.ts` | `useProductsSearchQuery` y `useBackgroundProductsPrefetch` aceptan `storeId` opcional. Lo agregan al queryKey para que cambiar de tienda invalide cache local automáticamente |

Backend ya tenía la lógica de filtrar por `store_id` cuando se manda — solo faltaba que el frontend lo enviara.

---

#### 7. Auto-refresh del catálogo al abrir modal

Para complementar el fix anterior, al abrir el modal Catálogo de Caja se invalida `products.all` → refetch automático en background. El cajero siempre ve stock fresh sin tener que clickear "Actualizar" manualmente.

---

#### 8. CatalogCard "Agotado" + auto-ajuste en checkout

| Archivo | Cambio |
|---|---|
| `landing/src/pages/SellPage.tsx` (`CatalogCard`) | Calcula `remaining = preorder_limit - reserved_count`. Si `remaining ≤ 0`: opacity 0.55, borde rojo, badge **"Agotado"** rojo, cursor not-allowed, click bloqueado. Si remaining > 0: badge **"N disponibles"** ámbar. Botones de precio individuales también disabled cuando agotado |
| `landing/src/pages/SellPage.tsx` (`openPreSalesModal`) | Invalida `preSaleCatalogs.all` + `preSaleOrders.all` al abrir → reserved_count fresh |
| `landing/src/pages/SellPage.tsx` (`handleCheckoutError`) | Parsea error de preventa: `"'X' solo tiene N unidades disponibles (límite: M)."` → auto-ajusta qty del item (preserva proporción del depositAmount) + invalida `preSaleCatalogs.all` + toast amigable. Si `availableNum=0`, quita el item del carrito |

---

#### 9. Límite por tienda en catálogos de preventa (cambio de schema)

Joel pidió que `preorder_limit` no sea global sino por tienda (3 en Centro, 2 en Macroplaza, etc.).

**Backend:**

| Archivo | Cambio |
|---|---|
| `backend/database/migrations/2026_05_18_000003_create_pre_sale_catalog_store_limits_table.php` | **NUEVA** tabla `pre_sale_catalog_store_limits` con `catalog_id`, `store_id`, `limit_qty`, unique compound, FK cascade delete |
| `backend/app/Models/PreSaleCatalogStoreLimit.php` | **NUEVO** modelo |
| `backend/app/Models/PreSaleCatalog.php` | Relación `storeLimits()` HasMany. Helpers `limitForStore($storeId)` (prioridad: store_limits entry → si tabla tiene filas pero esa tienda no, return 0; sino fallback `preorder_limit` global) y `reservedCountForStore($storeId)` (cuenta solo folios pending/ready de esa tienda) |
| `backend/app/Http/Requests/StorePreSaleCatalogRequest.php` + `UpdatePreSaleCatalogRequest.php` | Validación `store_limits.*.store_id` + `.limit_qty` |
| `backend/app/Http/Controllers/Api/PreSaleCatalogsController.php` | Método privado `syncStoreLimits()` replace-all. Cargada relación `storeLimits` en index/show/store/update. Reset bloqueado cuando catalog status es arrived/closed/cancelled |
| `backend/app/Http/Resources/PreSaleCatalogResource.php` | Expone `store_limits: [{store_id, limit_qty}]` |
| `backend/app/Services/PreSaleOrderService.php` | `createOrder` usa `limitForStore($storeId)` + `reservedCountForStore($storeId)`. Fallback al `preorder_limit` global si no hay store_limits |

**Frontend:**

| Archivo | Cambio |
|---|---|
| `packages/api/src/types.ts` | Tipo `PreSaleCatalogStoreLimit` + `store_limits?` en `PreSaleCatalog` |
| `landing/src/components/presales/NewPreSaleCatalogModal.tsx` | Tab nuevo **"Stock"** (renombrado de "Tiendas" tras feedback). Selector dropdown "Agregar tienda" (filtra las ya asignadas) + input qty + botón Agregar. Lista de tiendas asignadas con qty editable inline (Editar → input + ✓/✕), botón 🗑 quitar. Badge rojo si qty=0. Footer verde "Stock total: N uds en M tiendas". Empty state si no hay tiendas asignadas → catálogo usa `preorder_limit` global como fallback |

---

#### 10. Modal rápido de stock por tienda en Productos

Patrón equivalente al de catálogos de preventa, ahora para productos regulares.

| Archivo | Cambio |
|---|---|
| `landing/src/components/products/QuickStockModal.tsx` | **NUEVO** componente. Carga `getInventory({ product_id })` + `getWarehouses({ active: true })`. Lista solo warehouses con `quantity > 0`. Selector "Agregar" filtra los ya asignados. Editar inline + botón 🗑 (pone qty=0, registra ajuste en backend). Footer verde con suma. Botón **Guardar cambios** hace diff vs estado inicial y PUT por cada cambio en paralelo |
| `landing/src/pages/ProductsPage.tsx` | Botón **"📦 Stock"** en columna acciones de tabla (junto a Editar). Botón flotante absoluto en grid card (visible en hover, verde, bottom-left). State `stockModalProduct`. Modal montado al final del JSX. Al guardar invalida `products.all` + `inventory.all` |

**Backend:** ningún cambio. Reusa `PUT /inventory/{productId}/{warehouseId}` que crea/actualiza y registra movimiento de ajuste.

---

#### Permisos confirmados

| Área | Admin | Gerente | Cajero |
|------|-------|---------|--------|
| Productos: edit + stock por tienda | ✅ | ✅ | ❌ |
| Preventas: catálogos + imagen + stock por tienda | ✅ | ✅ | ❌ |
| Preventas: vender folios en Caja | ✅ | ✅ | ✅ |
| Reportes: ver con filtro de fechas | ✅ | ✅ | ❌ |

Sin cambios en permisos. Decisión pendiente de Joel si restringir a solo admin.

---

#### Verificación

- ✅ `vite build` verde con `dist/sw.js` actualizado
- ✅ 27/27 PHPUnit tests pasan
- ✅ Migración `2026_05_18_000003` aplicada
- ✅ Pruebas manuales en local: subir imagen, ver thumbnail en Caja, agotado en preventa con auto-ajuste, modal stock por tienda en productos

---

### Sesión 2026-05-18 — Refactor mayor de Caja: ADR-014 client-authoritative cart + UX polish completo

**Contexto:** Joel reportó bug crítico en Caja del QA de Ruben: "el carrito no está sincronizado: pantalla muestra $X pero el servidor tiene $Y" + "Los pagos no coinciden con el total". Diagnóstico inicial con 4 agentes en paralelo (architect, code-architect, database-reviewer, performance-optimizer) reveló múltiples capas del problema. La sesión escaló a un refactor arquitectónico completo del flujo de carrito + decenas de mejoras de UX en Caja.

---

#### 1. Bug crítico carrito desincronizado (3 fixes inmediatos)

**Causa raíz:** `clearCart()` solo limpiaba el state local del UI pero NO cancelaba el draft del servidor → el siguiente `addToCart` empilaba items sobre un draft sucio con líneas de sesión previa → al cobrar el backend rechazaba con "pagos no coinciden". Hallazgo extra: 10 drafts huérfanos colgados en MySQL prod ($35,600 acumulados en uno solo).

| Fix | Archivo | Cambio |
|---|---|---|
| A | `landing/src/pages/SellPage.tsx:1065` | `clearCart` ahora llama `cancelDraft(draftId)` + `draftStore.clearDraft(mesaId)` |
| B | `landing/src/pages/SellPage.tsx:736-758` | Lock por producto en `addToCart` antes del check `existingItemId` (race condition de doble click) + `mesasRef` para releer qty actualizada |
| D | `landing/src/pages/SellPage.tsx:281-296` | `stock_details.tienda` poblado desde `stock_total` del endpoint `?light=1` (display mostraba "TIENDA: 0" cuando había 10) |
| API | `packages/api/src/drafts.ts` | Agregada `cancelDraft(draftId)` que pega a `DELETE /sales-drafts/{id}` |

Smoke test E2E completo con `curl` validó el fix. Cancelados los 10 drafts huérfanos.

---

#### 2. Plan inicial server-authoritative (revertido)

Después del fix inmediato, Joel quiso una solución robusta para multi-cajero. Los 4 agentes propusieron polling de React Query + endpoint agregado de reservas + modal "por vencer" cuando draft inactivo.

**Implementado y luego revertido en favor de ADR-014:**
- Migración `2026_05_18_000001_add_expire_and_indexes_to_sales_drafts` (columnas `expires_at`, `warned_at` + índices `(draft_id, product_id)` + `(store_id, active)`)
- `SalesDraftActivityObserver` que actualizaba `expires_at` con cada actividad
- Comandos scheduler: `drafts:warn-expiring` + `drafts:expire-warned` (cada 1 min)
- Endpoints `/sales-drafts/reserved-stock` (con `Cache::remember(3s)`) + `/sales-drafts/expiring` + `POST /{id}/extend`
- Hooks RQ `useReservedStockQuery` (poll 10s) + `useExpiringDraftsQuery` (poll 20s)
- `<ExpiringDraftsModal />` con countdown 60s y botones Mantener/Cancelar

**Hallazgos bonus detectados por los agentes:**
- **Deadlock potencial en `CheckoutService::reserveStock`**: iteraba items en orden de `$draftItems` → dos cajeros con orden distinto causaban deadlock MySQL. Fix: `$draftItems->sortBy('product_id')` antes del foreach.
- **Validación de stock ignoraba drafts open de otros**: si dos cajeros cobraban el último iPhone simultáneo, ambos pasaban la validación y se descontaba a negativo. Fix: nueva subquery que considera reservas de otros drafts open + scoping por tienda en `checkStock`.

---

#### 3. ADR-014 — Pivote a client-authoritative cart

Tras la implementación, Joel argumentó que el patrón correcto para su POS era **client-side cart** (como Amazon checkout, Stripe checkout, mayoría de e-commerce). Razón: cero requests por `+`/`-`, sin race conditions, sin drafts huérfanos, código más simple. Tradeoff aceptado: doble venta posible (manejada con error claro al cobrar) y sin visibilidad cross-caja durante el armado.

**Backend cambios:**

| Archivo | Cambio |
|---|---|
| `backend/app/Http/Requests/CheckoutRequest.php` | Acepta dos shapes: `{draft_id}` (legacy) o `{items, store_id, register_session_id, customer_id?}` (nuevo flujo direct) |
| `backend/app/Http/Controllers/Api/SalesController.php` | `store()` distingue por `has('items')` y delega a `checkout()` o `checkoutDirect()` |
| `backend/app/Services/CheckoutService.php` | Nuevo método `checkoutDirect()` que crea draft + items + sale en una transacción atómica. Si falla por stock, todo rollback |
| `backend/app/Providers/AppServiceProvider.php` | `SalesDraftActivityObserver::observe` comentado (no hay drafts en vivo) |
| `backend/routes/console.php` | Schedules `warn-expiring` + `expire-warned` comentados |
| `backend/routes/api.php` | Endpoints `reserved-stock` / `expiring` / `extend` comentados |
| `backend/database/migrations/2026_05_18_000002_cancel_legacy_open_drafts.php` | One-shot que cancela todos los `sales_drafts.status='open'` al deployar (cleanup del cutover) |

**Frontend cambios:**

| Archivo | Cambio |
|---|---|
| `landing/src/pages/SellPage.tsx` | `addToCart` / `changeQty` / `removeFromCart` / `clearCart` reescritos para tocar solo state local. Quitados `pendingDraftRef`, `pendingItemAddRef`, `mesasRef` y toda la lógica de sync server. Toast "Sincronizando con el servidor…" eliminado de raíz. |
| `landing/src/pages/SellPage.tsx` | `handleCheckout` (3 ramas: regular, mixto, preventa) envía `items[]` directos en lugar de `draft_id`. Helper `handleCheckoutError` parsea "Stock insuficiente para 'X'. Disponible: N" → auto-ajusta qty en UI + invalida cache + toast amigable |
| `landing/src/layouts/Layout.tsx` | `<ExpiringDraftsModal />` comentado (sin drafts en vivo) |
| `landing/src/pages/SellPage.tsx` | `useReservedStockQuery` removido. `reservedInOtherMesas` vuelve a leer solo de `mesas[]` local (multi-tab del mismo browser sigue funcionando vía zustand persist) |
| `packages/api/src/types.ts` | `CreateSaleInput` extendido con `items?`, `store_id?`, `register_session_id?`, `customer_id?` |

Verificación: 27/27 PHPUnit + 18/18 vitest + smoke E2E (POST /sales con items directos crea draft+items+sale en una transacción, descuenta inventario, deja 0 drafts open al final).

---

#### 4. Stock UX en Caja

- **Warning "Quedan N"** en items del carrito cuando `availableStockFor - currentQty ≤ 5` (ámbar) / `=0` (rojo "Sin más stock"). Solo para venta regular.
- **Refresh productos al `handleOpenCash`** (junto con TC + preventas) para que el cajero arranque su turno con stock fresco.
- **Auto-recovery al rechazo de stock** en checkout: si server dice "Disponible: N", baja qty del item a N, invalida products, toast "Stock actualizado a N — revisa y cobra de nuevo". Si N=0, lo quita del carrito.

---

#### 5. UX cliente y socios Tadaima

**Detección automática TAD\d+ en scanner.** Códigos de socios Supabase tienen formato `TAD00207715`. `handleScannedCode` agrega rama:

```ts
if (/^TAD\d+$/i.test(code)) {
  if (activeMesa.customerId) { toast.info("Ya tiene cliente"); return; }
  await openCustomerScanPopup(code.toUpperCase());
  return;
}
```

`openCustomerScanPopup(code)` busca primero en BD local por `external_member_id`, si no consulta `lookupCardCode(code)` a Supabase, abre `<AssignCustomerModal />` con datos + botón **"Asignar a esta venta"** (verde grande). Si es externo y se asigna, lo crea en BD local primero.

**Modo manual del popup** (botón "Cliente" del toolbar):
- Buscador autofocus con debounce 300ms
- Resultados locales (azul) + socios Tadaima (ámbar)
- Botón **"+ Crear cliente nuevo"** con form inline (nombre/teléfono/correo) — pre-llena nombre con la query si tenía texto

**Auto-abre popup al agregar preventa sin cliente** (`addCatalogToCart` + 150ms timeout para que el modal de Preventas cierre antes).

**Modal "Clientes" del toolbar** (botón nuevo entre Historial y Cerrar Caja):
- Header con contador "N locales · N socios Tadaima"
- Buscador autofocus
- Lista con expand-on-click: muestra Tickets + Preventas del cliente (lazy fetch)
- Botón "Agregar" para socios Tadaima → crea en BD local + invalida cache RQ

**Cache RQ de clientes locales (`useCustomersAllQuery(500)`):**
- staleTime 1h, gcTime 24h, sin refetch on focus/mount
- Helper `filterLocalCustomers(query)` filtra client-side instantáneo por nombre/teléfono/correo/`external_member_id`
- Si filtro local da 0 + query ≥2 chars → fallback Supabase con leyenda visible **"Buscando en socios Tadaima…"** (banner ámbar con spinner)
- Aplicado en 3 sitios: popup Cliente (manual), modal Clientes (toolbar), header de preventa

**Ocultar zona "Cliente del Ticket"** del header de Caja en venta regular (solo visible en preventa donde es required). Cliente ahora se asigna desde el botón del toolbar o el auto-popup.

---

#### 6. Cache de imágenes (3 capas)

| Capa | Archivo | Cambio |
|---|---|---|
| A | `gsutil setmeta` aplicado a `gs://tadaima-media/**` + `backend/config/filesystems.php` | `Cache-Control: public, max-age=31536000, immutable` (1 año, sin revalidación) en 17 objetos existentes y subidas futuras. Cache busting automático vía filename hash |
| B | `landing/vite.config.ts` + `landing/package.json` | `vite-plugin-pwa` con Service Worker `CacheFirst` para `^https://storage.googleapis.com/tadaima-media/.+\.(png\|jpg\|jpeg\|webp\|gif\|svg)$`. 2000 entries, 1 año. Sobrevive hard reload y limpia de cache del browser |
| C | `landing/src/components/figma/ImageWithFallback.tsx` + `ProductsPage.tsx` (`ProductThumb`) | `loading="lazy" decoding="async"` — solo descarga imágenes en viewport, decode fuera del main thread |

---

#### 7. Polish UI del footer de Caja

- **Dropdown UP del método de pago**: grid 2×2 (Efectivo/Dólares/Tarjeta/Transferencia) reemplazado por botón único del activo + menu hacia arriba con los inactivos. Click outside cierra (`paymentMenuRef`). Conserva editor de TC (`SlidersHorizontal`) cuando Dólares + admin. Chip de terminal clickeable abre modal de selección.
- **Total en USD cuando Dólares**: muestra `$77.42 USD` prominente en emerald + `$1,200 MXN · TC 16.50` debajo. Cambio bilingüe `$25.00 USD ≈ $412.50 MXN`. Mismo formato en ticket impreso.
- **Bug fix**: `setPayment("Tarjeta"|"Transferencia")` limpia `cashReceived` (antes un `100` USD escrito en Dólares se colaba al ticket como "Recibido $100" con Tarjeta). Defensa extra en `handleCheckout`: `receivedSnapshot = 0` si no es Efectivo/Dólares.
- **Comisión oculta a no-admin** (3 sitios): bloque subtotal "Comisión X%", chip del dropdown "(X%)", modal de terminales (incluye banner "Política de comisión"). Admin sigue viendo todo igual.
- **Overlay full-screen bloqueante** durante checkout (`z-1000` con backdrop blur + Loader2 + texto "Procesando venta · No cierres ni cambies de pantalla").

---

#### 8. Reorganización del layout

- **Columna unificada Col 1+2**: TOTAL arriba + dropdown del método abajo (en lugar de lado a lado). `min-w-[300px]` con `gap-4`. Separador entre cols eliminado.
- **Nueva columna cliente** (visible solo si `hasAssignedCustomer`): avatar User verde + nombre + datos secundarios (Phone/Mail/Bookmark icons en lugar de emojis). El código TAD en ámbar destaca al socio Tadaima.
- **Bloque "Buscar Preventa"** del footer comentado (folio se carga via scanner `PREV-N` o modal Preventas → Apartadas).
- **Copy "Carrito" → "Venta"** en 9 lugares de UI (header, empty state, toasts). Variables JS sin cambio.
- **"Cancelar Venta"** reubicado del toolbar superior a la barra de buscadores, **condicional** (solo visible si `items.length > 0`). Hover rojo + icono X.

---

#### 9. Cache de preventas + actualizar granular

`openPreSalesModal` antes hacía 2 fetches en cada apertura. Ahora:
- `usePreSaleCatalogsQuery({status:'published'}, per_page:200)` y `usePreSaleOrdersQuery(per_page:200)` activos al montar SellPage
- `useEffect` sincroniza state local (`preSaleCatalogs`, `preSaleOrdersPending/Delivered/Expired`) desde el cache RQ
- Click en "Preventas" → modal abre sin fetch
- **Botones "Actualizar" granulares** dentro de cada modal:
  - Modal Catálogo → invalida solo `products.all`
  - Modal Preventas (Disponibles/Difusión) → invalida solo `preSaleCatalogs.all`
  - Modal Preventas (Apartadas/Liquidadas/Vencidas) → invalida solo `preSaleOrders.all`
- Botón global "Actualizar" del toolbar de Caja **removido** (estaba al lado de Escanear y refrescaba todo)
- `handleOpenCash` invalida productos + preventas + TC al inicio del turno

**Bonus:** Notificaciones (`NotificationBadge`) — polling cada 30s deshabilitado porque no hay generadores backend. Mantiene fetch inicial al login. 4,800 requests/día menos por 5 cajeros.

---

#### Verificación final

- ✅ `vite build` verde (incluido nuevo `dist/sw.js` del PWA)
- ✅ `vitest run` 18/18 pasan
- ✅ `php artisan test` 27/27 pasan
- ✅ Smoke E2E directo checkout con `curl`: stock cross-caja respetado, deadlock prevenido, validación correcta
- ✅ Deploy pendiente — toda la sesión en local + commits sin push (Joel prefiere push único al final)

**Memoria nueva esperada:** `project_cart_architecture.md` — Tadaima POS usa client-authoritative cart (ADR-014) desde 2026-05-18, no server-authoritative. Carrito vive en localStorage. Stock se valida solo al cobrar.

---

### Sesión 2026-05-15 (madrugada larga) — React Query global + IndexedDB + catálogo perf para 8000 productos

**Contexto:** Joel pidió implementar React Query para optimizar el state de datos sin recargar info de más, manteniéndola actualizada cuando hay cambios. Cubrir: Inicio, Productos, Ventas, Clientes, Preventas, Traslados, Reportes, Caja y Settings. Pregunta paralela: cómo propagar el tipo de cambio entre dispositivos (admin cambia en una compu, cajero ya tiene sesión abierta en otra) sin Firebase ni cron caro.

**1. Setup global del data layer**

| Archivo | Cambio |
|---|---|
| `landing/src/lib/queryClient.ts` | `QueryClient` con defaults (staleTime 30s, gcTime 24h, retry 1, refetchOnWindowFocus true). IndexedDB persister via `idb-keyval` (límite cientos de MB, vs 5-10MB de localStorage que no aguanta 8000 productos). `broadcastQueryClient` con `BroadcastChannel('tadaima-rq')` para sincronizar invalidaciones entre tabs (Caja 1 vende → Caja 2/3/4/5 ven stock actualizado en <100ms). |
| `landing/src/lib/queryKeys.ts` | Keys centralizados por dominio (products, customers, stores, reports, preSaleCatalogs, preSaleOrders, sales, etc). Permite invalidate granular o broad. |
| `landing/src/App.tsx` | `PersistQueryClientProvider` envuelve la app con `maxAge: 24h`. Tabs nuevas leen el cache de IndexedDB → 0 fetches duplicados. |

Paquetes nuevos: `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`, `@tanstack/query-broadcast-client-experimental`, `idb-keyval`.

**2. Hooks dedicados por dominio** (`landing/src/hooks/queries/`)

`useProducts`, `useStores`, `useMangas`, `useWarehouses`, `useCustomers`, `useTransfers`, `useUsers`, `useRoles`, `useCategories`, `usePaymentMethods`, `useTerminals`, `useCashSession`, `usePreSales`, `useSystemSettings`, `useSales`. Cada uno encapsula el `useQuery` + cache config + parámetros sanos.

**3. Páginas migradas (lectura + invalidate-on-mutate)**

| Página | Lo que cambió |
|---|---|
| `ProductsPage` | `useProductsQuery`, `useMangasQuery`, `useStoresQuery`, `useWarehousesQuery`. Mutations (create/update/delete producto + manga + categoría) hacen `queryClient.invalidateQueries`. |
| `ClientsPage` | `useCustomersQuery`. Reemplazado el setCustomers manual. |
| `ReportsPage` | 5 queries con `enabled` por tab activo + date range en queryKey. Botón "Actualizar" con icono `RefreshCw` invalida solo el dominio del tab. Sin polling. |
| `TransfersPage` | `useTransfersQuery` + `useWarehousesQuery`. Invalidates tras createTransfer/complete/cancel. |
| `DashboardPage` | `useWarehousesQuery`, `useUsersQuery`, 3 queries KPI (sales/layaways/lowStock) dependientes de `activeStore`. |
| `AdminPage` (6 tabs) | TabSucursales, TabBodegas, TabUsuarios, TabRoles, TabCategorias, TabTerminales migradas. Mutations invalidan cache compartido entre tabs (crear sucursal refresca selectores en otras tabs). |
| `SellPage` (Caja) | `useProductsLightQuery`, `usePaymentMethodsQuery`, `useTerminalsQuery`, `useActiveSessionQuery`, `useCashRegistersQuery`, `useExchangeRateQuery`. |
| `PreSalesPage` + 3 paneles | `usePreSaleOrdersQuery` para contador. PreSaleCatalogsPanel/OrdersPanel/DifusionPanel migrados con invalidates en transitions. |
| `SalesPage` | `useSalesQuery`, `usePreSaleOrdersQuery`, `useProductsQuery`. returnSale invalida sales. Botón Actualizar invalida sales + preSaleOrders. |
| `SettingsPage` | `useSystemSettingsQuery` + invalidate cruzado tras `batchUpdateSystemSettings` (cambio de TC en Settings propaga al cache de Caja). |

**4. Strategy de cache por dominio**

| Dominio | staleTime | Polling | Refetch on focus |
|---|---|---|---|
| Productos / mangas | 24h | no | no |
| Catálogos de preventa | 24h | no | no |
| Tipo de cambio | 24h | no | no |
| Folios de preventa | 60s | no | yes (default) |
| Ventas / reportes / clientes | 30s (default) | no | yes |
| Sesión de caja / terminales / payment methods | 30s | no | yes |

Polling automático eliminado. El polling original cada 30s costaba ~2880 requests/cajero/día por query. Lo reemplazamos por: cache largo + invalidaciones explícitas + botones manuales + sync al abrir sesión.

**5. Tipo de cambio entre dispositivos (sin Firebase ni cron)**

- `useExchangeRateQuery`: staleTime 24h, sin polling, sin refetchOnFocus, sin refetchOnMount.
- En `handleOpenCash` (cajero abre sesión de caja): `queryClient.invalidateQueries(['systemSettings', 'exchangeRate'])` → fuerza fetch fresco al inicio del día.
- En `batchUpdateSystemSettings` (admin guarda TC en Settings): invalidate cruzado a `queryKeys.systemSettings.all` → si admin y cajero comparten browser/tab, ven el cambio inmediato. Si están en computadoras separadas, el cajero lo ve cuando abre su próxima sesión de caja a la mañana siguiente.
- Modelo mental: **admin actualiza TC en la noche, cajero abre caja a las 6am y lee el TC fresco**. Cero polling. ~1-2 fetches/cajero/día para TC.

**6. Cache compartido entre tabs**

Antes: si Joel abría Caja 1, Caja 2, ..., Caja 5 en pestañas distintas, cada una hacía su propio fetch inicial (5×). Ahora:

- `PersistQueryClientProvider` con `createAsyncStoragePersister` apuntado a IndexedDB (via `idb-keyval`) → Caja 2/3/4/5 leen el cache de Caja 1 desde IndexedDB → 0 fetches duplicados al montar.
- `broadcastQueryClient('tadaima-rq')` → invalidaciones se propagan en <100ms entre tabs (vender en Caja 1 actualiza el stock visible en Caja 2 sin recargar).
- localStorage no alcanza (límite 5-10MB, 8000 productos = ~12MB JSON). IndexedDB soporta cientos de MB sin problema.

**7. Catálogo optimizado para 8000+ productos**

Discusión con Joel sobre cómo lo hacen empresas grandes (Shopify POS, Square, Toast, Lightspeed, Clover, Amazon): server-side search + quick picks + paginación virtual + scanner directo + categorías filtro + CDN imágenes. Joel eligió híbrido: top 200 más vendidos + server search + background gradual.

| Cambio | Detalle |
|---|---|
| Backend: `ProductLightResource` | Endpoint `GET /products?light=1` retorna slim payload (id, name, sku, active, category_id, prices, image URL, allow_cash, allow_card, stock_total). Drop barcode, description, cost, category object, images array, timestamps. ~60% menos payload. |
| Backend: `?sort=top` | Param que ordena por count de `sale_items` últimos 30 días (desc), tiebreaker `id desc`. Útil para precargar el cache con los productos que el cajero realmente usa, no los más recientes. `Product::saleItems()` HasMany agregado al modelo. |
| Backend: FULLTEXT migration | `2026_05_15_000002_add_fulltext_index_to_products.php` crea índice FULLTEXT en `products(name, sku, barcode)`. No-op en SQLite (tests). `Product::scopeSearch` usa `MATCH(name, sku, barcode) AGAINST(? IN BOOLEAN MODE)` con tokens prefijo (`+iPho* +Pro*`) cuando term ≥ 3 chars, fallback LIKE para términos cortos. Búsqueda baja de ~200ms (LIKE table scan) a ~5-10ms (index seek). |
| Frontend: `getProductsLight` + `ProductLight` type | Cliente paralelo de `getProducts` que retorna el shape slim. `getLightPrice(p, level)` helper para leer `prices.price_N`. |
| Frontend: `useProductsLightQuery` | Trae top 200 productos. staleTime 24h, gcTime 24h, sin refetch automático. |
| Frontend: `useProductsSearchQuery` | Búsqueda server-side, enabled cuando term ≥ 2 chars. Cache 60s por queryKey por término. |
| Frontend: `useProductsInfiniteQuery` | `useInfiniteQuery` con páginas de 120, para modal de catálogo cuando se conecte después. Hook listo, integración al modal pendiente. |
| Frontend: `useBackgroundProductsPrefetch` | Hook util que dispara prefetch progresivo de páginas 2..6 con `setTimeout` escalonado (1.5s entre cada) + `requestIdleCallback` para arrancar solo cuando el browser está idle. Total: 1000 productos más cacheados sin bloquear UI. |
| Frontend: `Layout.tsx` post-login prefetch | En cuanto hay user autenticado, `queryClient.prefetchQuery(top200, sort=top)` en background. Cuando el cajero llega a Caja, el cache ya está listo. Latencia percibida: ~0. |
| Frontend: Scanner USB inmediato | Si SKU no está en cache local (top 200 + background 1000 = 1200 productos), `queryClient.fetchQuery` directo al backend SIN debounce (es acción explícita del cajero). Cache 60s por SKU. |

**Costos de tráfico** (estimado para 1 cajero, jornada 8h, 50 ventas):

| Patrón | Llamadas backend / día |
|---|---|
| Original (polling 30s en queries + sin cache) | ~3000+ |
| Patrón híbrido implementado | ~80-100 |

Reducción ~97%. 5 cajeros × 80 = 400 requests/día. Cloud Run free tier permite 67k/día → estás al 1% del free tier.

**8. Botones de sincronización manual en UI**

- **SellPage "Sincronizar"** (junto a Escanear): invalida products + preSaleCatalogs + preSaleOrders + exchangeRate. Visible para todos. Útil cuando admin acaba de subir productos/preventas y cajero quiere verlos sin esperar al reload.
- **ProductsPage "Buscar nuevos"** (al lado de "Alta de Producto"): invalida products + mangas. **Solo visible para gerente/cajero** (admin no lo necesita porque sus propias mutations ya invalidan).
- **ReportsPage "Actualizar"** (junto a tabs): invalida solo el dominio del tab activo. Sin polling. Admin entra → fresh. Vuelve al tab del navegador → fresh por refetchOnWindowFocus. Click → fresh inmediato. Spinner mientras carga.

**9. Invalidaciones automáticas tras eventos**

| Evento | Queries invalidadas |
|---|---|
| `createSale` (venta regular) | products, sales |
| `createLayaway` | products |
| `createPreSaleOrder` | products, preSaleCatalogs, preSaleOrders |
| `addPreSaleOrderPayment` + `updatePreSaleOrderStatus` | preSaleOrders, sales (si checkout mixto) |
| Cobro mixto con liquidación + regular + nueva preventa | products + preSaleCatalogs + preSaleOrders + sales (todos) |
| `openSession` / `closeSession` | cash, exchangeRate |
| `batchUpdateSystemSettings` (admin guarda TC) | systemSettings (all) |
| Admin: create/update producto/categoría/sucursal/usuario/rol/etc. | dominio respectivo |

**10. Verificación**

- `vite build` ✓ (590-620ms, bundle 1875-1900KB)
- `vitest run` ✓ 18/18 tests pasan
- `php artisan test` ✓ 27/27 tests pasan (SQLite, FULLTEXT migration no-op)
- Dev server smoke: index 200, main.tsx 200

**11. Pendiente para activar en prod**

- Deploy: `cd /Users/joeldoradoaguilus/Documents/JOEL/Tadaima && gcloud run deploy tadaima --source . --region=us-central1 --project=impusodigitaldorado` (el entrypoint corre `php artisan migrate --force` que aplica el FULLTEXT automáticamente).
- Verificación post-deploy: tadaima.poslite.com.mx carga, DevTools → Application → IndexedDB → `keyval-store` aparece, Network tab muestra 1 fetch a `/products?light=1&sort=top&per_page=200` al login + páginas 2-6 en idle, Cloud Run logs deben tener línea `Migration: 2026_05_15_000002_add_fulltext_index_to_products`.

**Commits**: `cd16dd6` (legacy preventas cleanup), `665bfd3` (RQ + IndexedDB + catalog perf), `eede356` (MASTERLOG).

**Push**: `dev/qa-handoff` ya pusheado a `github.com:joeldorado/tadaima-pos.git`.

**Pendientes de prioridad baja** (no bloquean):

- TabPermisos, TabPreciosTienda, TabInventario en AdminPage no migrados (lógica custom, beneficio marginal).
- Modal `ProductCatalogModal` no integrado con `useProductsInfiniteQuery` (hook disponible, integración requiere refactor del modal `@ts-nocheck`).
- LayawaysPage no migrada (no estaba en lista de Joel).
- `openPreSalesModal` dentro de SellPage sigue imperativo (fetch on demand al abrir modal — no reusa cache de PreSalesPage).
- Sort by top sellers cuando hay pocas ventas históricas devuelve count=0 (orden por id desc como fallback). Se acomoda solo tras unas semanas de operación.

---

### Sesión 2026-05-15 (planeación) — Extensión fase Tienda Online

**Contexto:** Se revisó el estado real del catálogo online para continuar fase de ejecución. La base backend ya existe, pero faltaba la capa web pública en `landing` y el plan de cierre por bloques.

**Hallazgos clave:**
- Backend listo para catálogo público por URL: `GET /api/v1/public/catalog/{catalogUrl}` y CRUD admin en `/api/v1/catalog/*`.
- `packages/api` solo cubría `catalog/settings`; no tenía helpers de `catalog/products` ni `public/catalog`.
- `landing` no tiene ruta/página pública para catálogo (`/tienda-online` o equivalente).

**Decisiones de esta sesión:**
- Ruta principal recomendada: `/catalogo/:catalogUrl`
- Alias opcional: `/tienda-online/:catalogUrl` (redirección)
- Alcance MVP: lista de productos por tienda + búsqueda/filtro básico + CTA WhatsApp (sin carrito online)

**Documento nuevo de ejecución:**
- `docs/PLAN_FASE_CATALOGO_ONLINE_2026-05-15.md`

**Estado al cierre:** Planeación completada; lista para arrancar implementación por bloques (API client, routing + página pública, integración, QA).

---

### Sesión 2026-05-15 (ejecución parcial) — Arranque fase Tienda Online (Bloque A+B)

**Objetivo de arranque:** convertir la planeación en base técnica ejecutable sin romper el flujo actual del POS.

**Implementado en esta sesión:**
- `packages/api/src/catalog.ts` **nuevo** con helpers:
  - `getCatalogProducts`
  - `addCatalogProduct`
  - `updateCatalogProduct`
  - `removeCatalogProduct`
  - `getPublicCatalog`
- `packages/api/src/index.ts` exporta módulo `catalog`.
- `landing/src/pages/OnlineCatalogPage.tsx` **nueva**:
  - consume `getPublicCatalog(catalogUrl)`
  - render lista de productos (imagen, nombre, categoría)
  - respeta flags `show_price` / `show_stock`
  - búsqueda local básica
  - estados loading / vacío / error
- Router actualizado en `landing/src/router/index.tsx`:
  - `/catalogo/:catalogUrl`
  - `/tienda-online/:catalogUrl` (alias temporal mismo componente)

**Pendiente exacto para continuar (siguiente corte):**
1. Bloque C:
   - CTA WhatsApp por producto con mensaje prellenado por tienda/producto.
   - Filtro por categoría (UI + query param opcional).
2. Bloque D:
   - tracking mínimo (`catalog_view`, `product_click`, `whatsapp_click`, `search_used`, `filter_used`).
3. Bloque E:
   - QA matrix del MVP + pruebas manuales mobile.

**Checkpoint de continuidad (si la sesión se corta):**
- Punto de reentrada recomendado: `landing/src/pages/OnlineCatalogPage.tsx`
- Luego conectar Settings/Admin para gestionar URL pública y difusión.

**Estimación de presupuesto de sesión (tokens):**
- Presupuesto estimado de ejecución fase arranque: ~8k-10k tokens.
- Consumo aproximado en este corte: ~4k-5k tokens.
- Restante estimado para cerrar Bloques C-E: ~5k-7k tokens.

**Update de avance (mismo día):**
- `landing/src/pages/OnlineCatalogPage.tsx` ya incluye:
  - filtro por categoría en UI (dropdown)
  - CTA `Pedir por WhatsApp` por producto con texto prellenado (tienda + producto + precio/estado cuando aplica)
- Tracking mínimo MVP agregado en la misma página:
  - `catalog_view`, `product_click`, `whatsapp_click`, `search_used`, `filter_used`
  - emisión por `window.dispatchEvent('tadaima:catalog-event')`
  - buffer temporal en `sessionStorage['tadaima_catalog_events']` (últimos 200)
- QA documentado:
  - `docs/testcases/QA-04-tienda-online-catalogo-publico.md`
- Estado de bloques:
  - Bloque A: ✅
  - Bloque B: ✅
  - Bloque C: ✅ base funcional
  - Bloque D: ✅ base funcional (tracking mínimo)
  - Bloque E: ✅ plan QA documentado, pendiente ejecución manual

---

### Sesión 2026-05-15 (nocturna 2) — UX cliente en Caja + ticket con contacto

**Contexto:** Después del ajuste visual para ocultar el slot de imagen en preventas sin foto, Joel pidió reforzar la experiencia de cliente dentro de Caja sin moverla de lugar. El objetivo era que el cliente se sintiera como paso obligatorio de preventa, no como input secundario, y que el ticket imprimiera mejor el contacto asociado.

**Cambios** (`landing/src/pages/SellPage.tsx`):

| Cambio | Detalle |
|---|---|
| Módulo cliente | La franja superior se rehízo como bloque visual con jerarquía clara. En preventa muestra `Paso 1 · Cliente de la preventa`, helper text y badge de estado `Requerido` / `Cliente asignado`. |
| Selector de flujo | Se mantuvo en la misma zona el switch `Buscar existente` / `Dar de alta`, pero con copy más claro y mejor separación visual. |
| Búsqueda | El input ahora comunica mejor que busca por nombre/teléfono/correo/código de tarjeta. El helper explica que primero intenta en BD local y luego en socios Tadaima. |
| Alta rápida | El formulario de cliente nuevo sigue inline, pero quedó más limpio: nombre, teléfono, correo y CTA `Guardar cliente`. |
| Resumen del cliente | Cuando ya hay cliente asignado, aparece una tarjeta compacta con nombre, teléfono, correo y acciones `Cambiar` / `Quitar`. Esto reduce duda al cobrar y deja claro a quién pertenece la preventa/venta. |
| Footer de cobro | Junto al bloque del total se agregó un resumen breve del cliente seleccionado para que el cajero no tenga que volver a subir la vista antes de cobrar. |
| Ticket / reimpresión | `CompletedSaleData` se extendió para arrastrar `customerPhone` y `customerEmail`. `doPrintTicket()` ahora imprime nombre, teléfono y correo cuando existan. También se actualizó la reimpresión desde historial de ventas/preventas para pasar esos datos cuando el payload los trae. |
| Data wiring | `setCustomer`, carga de folio existente y alta desde socio/cliente local ahora preservan mejor `customerPhone` y `customerEmail` en el estado de la mesa. |

**Verificación:** revisión visual del JSX en `SellPage.tsx` OK. `npm run build:web` sigue fallando, pero por deuda TypeScript pre-existente en múltiples pantallas (`AdminPage`, `CatalogToProductModal`, `TransfersPage`, etc.). Se corrigieron los errores nuevos que había introducido la reimpresión del historial.

**Resultado:** Caja comunica mucho mejor el paso de cliente en preventas sin mover el flujo principal, y el ticket ya sale más útil para seguimiento posterior.

---

### Sesión 2026-05-15 (nocturna) — Borrar usuario desde UI (admin)

**Contexto:** Backlog #8 indicaba que TabUsuarios ya tenía CRUD completo excepto el botón de eliminar. Joel pidió cerrar ese gap y luego que el confirm nativo se reemplazara por modal glass del sistema.

**Cambios** (`landing/src/pages/AdminPage.tsx` — solo TabUsuarios):

| Cambio | Detalle |
|---|---|
| Import | `deleteUser` agregado al import de `@tadaima/api`. |
| Estado | `confirmDelete: ApiUser \| null` (qué usuario está por borrarse) y `deletingId: number \| null` (request en vuelo). |
| `useAuth` | Hook agregado para detectar usuario actual y bloquear auto-borrado. |
| `askDelete(u)` | Abre modal. Si `currentUser.id === u.id` → toast rojo "No puedes eliminar tu propio usuario" sin abrir. |
| `confirmDeleteUser()` | Llama `deleteUser(id)` (soft-delete backend), filtra el usuario de la lista, toast verde, cierra modal. |
| Botón Trash2 | Al lado del Edit en cada fila. Color `#FF6B6B` o gris si es self. Spinner Loader2 durante request. Wrapper `<span title>` para tooltip (el componente `Btn` no acepta `title`). |
| Modal confirmación | Component `Modal` existente del archivo (mismo glass + backdrop blur). Header: `AlertTriangle` rojo en círculo glass. Cuerpo: pregunta con nombre + nota "será desactivado, no podrá iniciar sesión, ventas se conservan". Botones: Cancelar (ghost) + Eliminar (rojo). Ambos disabled durante request. |

**Backend:** `UserController::destroy()` (`/users/{id}`) ya hacía soft-delete (desactiva, no borra físicamente) — no se tocó nada del backend.

**Verificación:** `vite build` ✓ verde. Errores TS restantes (3) son pre-existentes en TabCategorias y TabProductos (no relacionados).

**Pendiente al cierre:** commit + push único de toda la jornada 2026-05-15 (matutina + vespertina + nocturna), deploy a Cloud Run.

---

### Sesión 2026-05-15 (vespertina) — Escaneo QR/barras en Caja + RBAC por rol

**Contexto:** Después del cleanup matutino del esquema legacy, Joel quiso cerrar dos pendientes de prioridad media del backlog: escaneo de folios en caja y gestión de visibilidad por rol. La auditoría inicial mostró que CRUD de usuarios + asignación de tienda + reset password + permisos granulares (`can_view_cost`, `store_access`, `product_scope`) **ya estaban implementados** pero nadie los enforzaba en UI. Lo que faltaba era el gating real por rol en pantallas.

**1. Escaneo QR/barras (USB HID + cámara) en SellPage**

| Archivo | Cambio |
|---------|--------|
| `landing/src/hooks/useBarcodeScanner.ts` | **NUEVO** — Listener global de `keydown` con heurística HID: intervalos < 35ms entre teclas, mínimo 4 chars, termina en Enter o flush a 100ms. Captura via `window.addEventListener('keydown', ..., { capture: true })` y dispara `preventDefault` en todos los eventos del scan cuando detecta ráfaga (evita que el código quede "tipeado" en el input enfocado). |
| `landing/src/components/CameraScannerModal.tsx` | **NUEVO** — Modal con `html5-qrcode` (soporta QR + Code128 + EAN13 + más). Cámara trasera por default (`facingMode: environment`), 12 fps, qrbox 260×260. Cleanup correcto al cerrar (stop + nullify ref). |
| `landing/package.json` | Dep añadida: `html5-qrcode` |
| `landing/src/pages/SellPage.tsx` | Import del hook y modal. Estado `showCameraScanner`. Handler `handleScannedCode(raw)`: si matchea `/^PREV-\d+/i` → `searchByFolio(code)`; sino busca SKU exacto en `products` → `addToCart`; sino → rellena `search` + toast warning. `useBarcodeScanner` activo siempre que no haya un modal de form abierto (catalog/apartar/cash). Botón "Escanear" ahora abre el modal de cámara en lugar de solo enfocar el input. |

**Cómo funciona:**
- **Lector USB HID**: el cajero conecta un lector tipo teclado, escanea cualquier código → ráfaga de teclas + Enter → el hook detecta velocidad de máquina, captura el buffer y dispara `handleScannedCode` sin necesidad de focus en input. Si el usuario tipea manualmente un SKU, el intervalo natural (>100ms) impide el match.
- **Cámara**: botón "Escanear" → modal con preview de cámara → autodetect → cierra y procesa el código.

**2. RBAC visibility por rol (admin/gerente/cajero)**

Hoy `Layout.tsx:41-44` solo distinguía admin vs todo lo demás → gerente y cajero veían el mismo nav. Joel definió reglas concretas:

| Pantalla | Admin | Gerente | Cajero |
|---|---|---|---|
| Inicio | AdminPage | Dashboard | Dashboard |
| Tiendas (caja) | — | ✅ | ✅ |
| Productos | ✅ edit + costo | ✅ edit, sin costo | ✅ solo alta, sin costo |
| Ventas (tickets) | ✅ | ✅ | ✅ |
| Clientes | ✅ | ✅ | ❌ (solo desde Caja) |
| Preventas | ✅ | ✅ sin costo | ❌ |
| Traslados | ✅ | ✅ | ❌ |
| Reportes | ✅ ganancia bruta | ✅ sin ganancia bruta | ❌ |
| Config | ✅ | ❌ | ❌ |

| Archivo | Cambio |
|---------|--------|
| `landing/src/lib/permisos.ts` | Extendido con: `isAdmin/isManager/isCashier` (helpers de rol), `primaryRole` (precedencia admin > gerente > cajero), tipo `PageKey`, `canAccessPage(roles, page)` con registry `PAGE_ACCESS` por rol, `canEditProducts/canCreateProducts/canDeleteProducts/canSeeGrossProfit`. Centraliza todas las reglas — antes estaban hardcoded en cada página. |
| `landing/src/layouts/Layout.tsx` | Reescrito el nav: `ALL_NAV_ITEMS` único con `page: PageKey`, filtra por `NAV_BY_ROLE[primaryRole(user.roles)]`. Eliminados los arrays separados `adminNavItems` y `staffNavItems`. |
| `landing/src/components/ProtectedRoute.tsx` | Nuevo prop opcional `requiresPage`. Si el usuario no tiene acceso, redirige a `/` (no a `/login`). |
| `landing/src/router/index.tsx` | Todas las rutas sensibles envueltas con `<ProtectedRoute requiresPage="...">`: sales, products, transfers, clients, pre-sales, reports, settings, stores, admin. Cajero que tipee `/reports` en URL → rebota a `/`. |
| `landing/src/pages/ProductsPage.tsx` | Reemplazado cálculo manual de `isAdmin/isGerente` por helpers de `permisos`. Añadidos `canEdit = admin\|gerente` y `canDelete = admin`. Columna "Editar" en tabla productos: renderiza `null` para cajero. Row onClick: solo handleEdit si `canEdit`. Card grid: cursor-pointer solo si puede editar. Misma lógica para columna Manga. |

**3. Auditoría completa de UsersPage + TabPermisos**

Confirmado que el módulo ya está completo:
- `TabUsuarios` (`AdminPage.tsx:474`): CRUD — crear, editar nombre/email/teléfono, asignar rol, asignar tienda, password (campo opcional al editar = reset), active toggle.
- `TabPermisos`: toggle `can_view_cost` por usuario, radio buttons para `store_access` (assigned/specific/all), checkboxes de `product_scope` (all/specific). Persiste en `users.can_view_cost` + `system_settings.price_permissions`.

Solo falta: botón de borrar usuario desde UI (hoy no existe — Joel decidió que no es prioritario). Backlog actualizado.

**Verificación:**
- `vite build` ✓ verde
- `vitest run src/lib/permisos.test.ts` → 18/18 tests pasan (preservados los originales + helpers nuevos)
- Errores TS pre-existentes (322) sin cambio — los archivos nuevos (`useBarcodeScanner`, `CameraScannerModal`, `permisos.ts`) sin errores

**Pendiente al cierre:**
- Pruebas en dev server con cuentas de cada rol (Joel/QA).
- Commit + push (Joel prefiere un push único al final).
- Deploy a Cloud Run.

---

### Sesión 2026-05-15 (matutina) — Verificación deuda técnica + extinción total del esquema legacy de preventas

**Contexto:** Joel revisó el MASTERLOG y notó que varias tareas marcadas como pendientes ya estaban resueltas o eran candidatas a cierre. Sesión dedicada a verificación y cleanup definitivo.

**1. Supabase loyalty en Cloud Run prod — ya estaba activado**
- Verificación: `gcloud run services describe tadaima --region=us-central1` → `TADAIMA_SUPABASE_URL` + `TADAIMA_SUPABASE_SERVICE_KEY` presentes.
- Smoke test confirmó lookup de socios funcional en prod.
- Estado en MASTERLOG actualizado de 🟡 a ✅.

**2. Servicio duplicado `tadaima` us-west1 — borrado**
- Verificación de tráfico (últimos 30 días): 1 hit aislado el 2026-05-02, sin domain mapping.
- Comando ejecutado: `gcloud run services delete tadaima --region=us-west1 --project=impusodigitaldorado --quiet`.
- Quedan solo `tadaima` us-central1 (real) y `pos` us-west1 (otro cliente, no tocar).

**3. Frontend — eliminado todo el flujo legacy de preventas**

Decisión Joel: "deberíamos quitar todo ese flujo para no confundir con lo que tenemos en preventas catálogos/folios/difusión, funciona bien el flujo con todo lo nuevo".

| Archivo | Cambio |
|---------|--------|
| `landing/src/pages/PreSalesPage.tsx` | Reescrito de 2,172 → 110 líneas. Ahora es shell que solo renderiza 3 tabs: Catálogos, Folios, Difusión. |
| `landing/src/components/presales/LiquidateModal.tsx` | **Borrado** |
| `landing/src/components/presales/PreSalesOpsPanel.tsx` | **Borrado** |
| `landing/src/components/presales/NewPreSaleModal.tsx` | **Borrado** |
| `landing/src/components/presales/EditPreSaleModal.tsx` | **Borrado** |
| `landing/src/components/presales/ArrivalModal.tsx` | **Borrado** |
| `landing/src/components/presales/ProductFormModal.tsx` | **Borrado** |
| `landing/src/components/presales/CreateProductFromPreSaleModal.tsx` | **Borrado** |
| `landing/src/components/presales/AdminStoreFilter.tsx` | **Borrado** |
| `landing/src/lib/presales.ts` + `.test.ts` | **Borrados** (sin consumidores) |
| `packages/api/src/preSales.ts` | **Borrado** (180 líneas, 13 funciones legacy) |
| `packages/api/src/index.ts` | Eliminado `export * from './preSales'` |
| `packages/api/src/types.ts` | Eliminados 7 tipos: `PreSale`, `PreSaleItem`, `PreSalePayment`, `PreSaleStatus`, `CreatePreSaleInput`, `AddPreSalePaymentInput`, `UpdatePreSaleStatusInput`, `GetPreSalesParams` |

**Verificación frontend:** `vite build` ✅ pasa. Errores TS pre-existentes bajaron de 401 → 322 (79 errores muertos eliminados).

**4. Backend — drop total del esquema legacy**

Después de auditoría completa, decisión Joel: "drop directo, no importan" sobre datos legacy en prod + "quitar las queries legacy" del ReportsController.

| Archivo | Cambio |
|---------|--------|
| `backend/app/Http/Controllers/Api/PreSalesController.php` | **Borrado** |
| `backend/app/Models/PreSale.php` | **Borrado** |
| `backend/app/Models/PreSaleItem.php` | **Borrado** |
| `backend/app/Models/PreSalePayment.php` | **Borrado** |
| `backend/app/Models/PreSaleLog.php` | **Borrado** |
| `backend/app/Http/Requests/StorePreSaleRequest.php` | **Borrado** |
| `backend/app/Http/Requests/UpdatePreSaleRequest.php` | **Borrado** |
| `backend/app/Http/Requests/UpdatePreSaleStatusRequest.php` | **Borrado** |
| `backend/app/Http/Resources/PreSaleResource.php` | **Borrado** |
| `backend/app/Http/Resources/PreSaleItemResource.php` | **Borrado** |
| `backend/app/Http/Resources/PreSalePaymentResource.php` | **Borrado** |
| `backend/app/Services/PreSaleService.php` | **Borrado** (605 líneas) |
| `backend/app/Models/Supplier.php` | Removida relación `preSales(): HasMany` |
| `backend/routes/api.php` | Eliminado bloque `/pre-sales` (10 rutas) + import |
| `backend/app/Http/Controllers/Api/ReportsController.php` | Removidos UNION legacy en `/reports/sales` (feed pre_sale_payments) y `/reports/pre-sales` (~70 líneas). Reportes ahora solo consultan esquema nuevo. |
| `backend/database/migrations/2026_05_15_000001_drop_legacy_pre_sales_tables.php` | **NUEVA** — drop ordenado por FKs: `pre_sale_logs` → `pre_sale_payments` → `pre_sale_items` → `pre_sales`. `down()` intencionalmente vacío. |

**Tablas dropeadas en MySQL prod** (Cloud SQL Proxy local apuntaba a `tadaimaposlite` en `pos-lite-db`): `pre_sales`, `pre_sale_items`, `pre_sale_payments`, `pre_sale_logs`. Verificado con `Schema::hasTable()` post-migración.

**Verificación backend:** `php artisan test` → 27/27 PHPUnit pasan. `php artisan route:list --path=pre-sale` → solo rutas del esquema nuevo.

**Métricas finales del cleanup:**
- **6,977 líneas eliminadas, 40 nuevas** en 31 archivos (frontend + backend + package + migración).
- Deuda técnica legacy pre_sales: completamente cerrada (4 ítems → 0).
- Backlog filas #4, #9, #10, #19 eliminadas.

**Estado pendiente al cierre:**
- Commit + push de toda la sesión (Joel prefiere un único push al final).
- Deploy a Cloud Run con `gcloud run deploy tadaima --source . --region=us-central1`.

---

### Sesión 2026-05-14 — QA Ruben: 12 fixes + plan de pruebas + permisos costos

**Contexto:** QA Ruben subió PDF (`QA - Tadaima Web.pdf`) con bugs en prod: "no puede vender". Joel reactivó proxy Cloud SQL y Laravel local. Cliente final aún no usa el sistema → fase de test, OK ensuciar prod.

**Decisión de entorno** (memoria persistente `project_prod_test_phase.md`): QA se hace directo contra MySQL prod vía Cloud SQL Proxy. No SQLite, no DB separada. Los datos creados durante QA se quedan.

**Bugs fixeados (12 cambios):**

| # | Origen del bug | Archivo | Fix |
|---|----------------|---------|-----|
| 1 | Admin "Sin tiendas asignadas" bloqueaba caja en prod | `StoreContext.tsx:34-38` | Lógica defensiva — admin u user sin store_id ven todas las tiendas. Hipótesis original: combinación rara de `user.roles` vacío + `store_id` apuntando a tienda inactiva. |
| 2 | `POST /products → 422` mostraba "Datos no válidos" genérico | `ProductsPage.tsx:20-32, 970` + `CatalogToProductModal.tsx:173` | `alert()` reemplazado por toast que extrae `errors` por campo de la respuesta Laravel. Causa más probable del 422 era SKU duplicado oculto. |
| 3 | Modal Productos↔Tomos/Mangas se cerraba al cambiar tab | `ProductsPage.tsx` | Modal mount movido fuera del fragmento `{pageSection === 'productos' && <>...}`. Antes vivía dentro y no se renderizaba al switchear desde Tomos. |
| 4 | `TypeError: Cannot read properties of undefined (reading 'length')` al ver inventario de manga | `packages/api/src/mangas.ts:23-26` + `MangaEditModal.tsx:98-109` | `getMangaInventory` hacía `response.data.data` pero el interceptor ya unwrapea `{data: ...}` → segundo `.data` daba undefined. Fix: `return response.data ?? []`. Defensive: `Array.isArray(items) ? items : []` en consumer. |
| 5 | Columna `P1 / Anticipo` en lista de catálogos mostraba precio prominente y anticipo chico — confuso | `PreSaleCatalogsPanel.tsx:234-245` | Swap visual: Anticipo prominente arriba, "Precio: $X" chico abajo. Header → "Anticipo · Precio". |
| 6 | Toggle "Publicar ahora" sin contexto al usuario | `NewPreSaleCatalogModal.tsx:300-322` | Copy dinámico según estado: ON → "Se podrá vender en Caja al guardar." · OFF → "Queda como borrador — NO aparecerá en Caja hasta que lo publiques." |
| 7 | Check "Notificado" en Difusión sin persistencia backend | `PreSaleDifusionPanel.tsx:157-167` | Comentado. Decisión: agregar persistencia en sprint dedicado (columna `notified_at` o entrada en `pre_sale_order_logs`). |
| 8 | Imágenes no aparecían en catálogo de Caja | `SellPage.tsx:17, 391-410` | Adapter de `getProducts → forma local SellPage` no mapeaba `image`. Agregado `firstImage?.url ?? storageUrl(firstImage?.image_path)`. |
| 9 | Imágenes parejas en catálogo (algunas se cortaban, otras dejaban espacios) | `ProductCatalogModal.tsx:255, 446` | Ratio cambiado de `2/1` (banner ancho) a `1/1` cuadrado + `objectFit: contain` con padding 6px. Estándar de productos. |
| 10 | Caja 2+: "carrito no sincronizado: pantalla muestra $2,000 pero servidor tiene $1,000" | `SellPage.tsx changeQty` | Dos bugs: (a) si el `addDraftItem` inicial aún no termina y el user clickea `+`, `itemId` undefined → early return SIN rollback; (b) si `updateDraftItem` falla, solo toast.error sin revertir UI. Fix: rollback de cantidad + depositAmount en ambos casos, marca `syncError` para bloquear checkout. |
| 11 | Item de preventa nueva en carrito mostraba precio×cantidad ($1,100) en lugar de anticipo ($100) | `SellPage.tsx:2718-2738` | Items con `sellingCatalogId != null` ahora muestran `item.depositAmount` prominente (ámbar) + `de $1,100` chico. Items regulares y de folio cargado sin cambios. |
| 12 | Imágenes thumbnail en listas de mangas y preventas | `ProductsPage.tsx:1237-1253` + `PreSaleCatalogsPanel.tsx:210-225` | Mangas: thumbnail 40×40 si hay `image_url`, sino fallback al badge de volumen. Preventas: thumbnail 36×36 si hay `image_path` (via storageUrl), sino placeholder con icon Package. |

**Permisos de costo — enforcement real:**

Encontrado: el `TabPermisos` (`Inicio → Permisos` PRICE_PERMISSIONS) existe y **guarda** datos (`users.can_view_cost` + JSON en `system_settings.price_permissions`) pero **nadie lee** esos datos fuera del editor.

- Fix aplicado: `ProductsPage.tsx:852` cambiado de `(isAdmin && (user?.can_view_cost ?? true)) || false` → `isAdmin || !!user?.can_view_cost`. Ahora gerente/cajero ven costos solo si admin les activa el toggle desde Permisos.
- Fix aplicado: `ReportsPage.tsx:117-120` añadido `canViewCost` + gate en KPI "Ganancia bruta" (líneas 376-388 del bloque ventas).
- Pendiente: los permisos granulares (`product_scope: specific|all` + `store_access: assigned|specific|all` + `extra_store_ids` + `product_ids`) **siguen sin enforcement**. Sprint dedicado.

**Plan QA generado:** `docs/QA_PLAN_2026-05-14.md` (30+ casos en bloques A-G, prioridades P0/P1/P2, comandos, criterios de aceptación). Para Ruben ejecutar cuando todo esté deployado.

**Memoria nueva guardada:** `project_prod_test_phase.md` — durante fase de test, QA va directo contra MySQL prod, no migrar a SQLite.

**Decisiones del producto (Joel):**
- Lock de `preorder_limit` post-arrived: dejar como está, no permitir subir aunque llegue stock de más.
- Límite por tienda: no implementar, sin límite por tienda (lo que entra es el límite).
- Imagen en perfil cliente: requiere migración nueva + endpoint, defer a sprint dedicado.
- Roles: dueño/admin ven todo, gerente y cajero ven solo su tienda asignada. Gerente puede vender + gestionar pero NO ve costos reales/finanzas a menos que admin le active el flag.
- Comisiones de terminal nunca al cliente (regla ya cableada).

**Pendientes inmediatos al cierre:**
- QA: Joel está probando en local (vite + Laravel local + MySQL prod). Va a reportar bugs encontrados.
- Deploy: commit + push + `gcloud run deploy tadaima` cuando termine el smoke test local.
- Ruben: no está probando ahora — esperará al deploy para probar contra `tadaima.poslite.com.mx`.

---

### Sesiones anteriores a 2026-05-14 — archivadas (depurado 2026-06-03)

> Las narrativas detalladas de las sesiones de **2026-05-12 y anteriores** (hasta 2026-04-22) se removieron de este log el 2026-06-03 para mantenerlo ligero (>20 días). Están **completas en el git history** del repo (`git log -p MASTERLOG.md`).
>
> Lo que sigue vigente está capturado en: **§7 ADRs** (010–016), **§2 Arquitectura del sistema**, **§3 Evolución del módulo de preventas**, y el **Backlog → Completado recientemente**. Hitos de ese periodo: migración a Cloud SQL MySQL + GCS (05-01), deploy inicial a Cloud Run (04-30/05-02), Loyalty Supabase (05-05), extinción del esquema legacy de preventas (05-15), React Query global + IndexedDB (05-15).


### Sesión 2026-06-19 — Módulo de Traslados (Actualizaciones de flujo y UI)
- **Frontend ()**: Se reemplazó la validación estática de aprobación. Ahora el gerente de la **tienda origen** puede autocompletar traslados originados en su tienda. El admin mantiene poder global.
- **Frontend/Backend**: Se mejoró el componente visual de las transferencias.  ahora carga imágenes de productos con eager loading (`items.product.images`) y el  envía `image_url`. El Frontend muestra ahora la imagen del producto y su nombre real en lugar del texto crudo '1 SKU', mejorando drásticamente la UX.
- **Frontend**: Se modificó  para retornar el nombre de la sucursal (si está asociada) en los selectores de origen/destino al crear una transferencia.

