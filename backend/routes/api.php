<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ProductStockHistoryController;
use App\Http\Controllers\Api\ExternalCardController;
use App\Http\Controllers\Api\LoyaltyController;
use App\Http\Controllers\Api\NotificationsController;
use App\Http\Controllers\Api\CashRegisterController;
use App\Http\Controllers\Api\CatalogController;
use App\Http\Controllers\Api\CompanyController;
use App\Http\Controllers\Api\SystemLogController;
use App\Http\Controllers\Api\ActivityController;
use App\Http\Controllers\Api\SystemSettingController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\MangaController;
use App\Http\Controllers\Api\MangaInventoryController;
use App\Http\Controllers\Api\ReportsController;
use App\Http\Controllers\Api\TransferController;
use App\Http\Controllers\Api\InventoryController;
use App\Http\Controllers\Api\LayawayController;
use App\Http\Controllers\Api\PaymentMethodController;
use App\Http\Controllers\Api\PreSaleCatalogsController;
use App\Http\Controllers\Api\PreSaleOrdersController;
use App\Http\Controllers\Api\ProductCategoryController;
use App\Http\Controllers\Api\SuppliersController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductPromotionsController;
use App\Http\Controllers\Api\PromotionsController;
use App\Http\Controllers\Api\QzSigningController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\SalesDraftController;
use App\Http\Controllers\Api\SaleCancellationsController;
use App\Http\Controllers\Api\SalesController;
use App\Http\Controllers\Api\StoreController;
use App\Http\Controllers\Api\BundlesController;
use App\Http\Controllers\Api\SuppliesController;
use App\Http\Controllers\Api\IncomeMovementsController;
use App\Http\Controllers\Api\TerminalController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\UsAccountController;
use App\Http\Controllers\Api\UsCatalogController;
use App\Http\Controllers\Api\UsCustomerAuthController;
use App\Http\Controllers\Api\UsLeadController;
use App\Http\Controllers\Api\UsListingController;
use App\Http\Controllers\Api\UsOrderController;
use App\Http\Controllers\Api\TarjetaTadaimaController;
use App\Http\Controllers\Api\WarehouseController;
use Illuminate\Support\Facades\Route;
use App\Http\Middleware\ApiBurstGuard;
use App\Http\Middleware\ThrottleApi;

/*
|--------------------------------------------------------------------------
| API Routes — Tadaima POS
| Base URL: /api/v1  (configurado en bootstrap/app.php)
|--------------------------------------------------------------------------
*/

// ── Auth (públicas — sin middleware) ──────────────────────────────────────────
Route::prefix('auth')->group(function () {
    // pos-login = 10/min por ip+email (AppServiceProvider) — estaba SIN límite.
    Route::post('login',  [AuthController::class, 'login'])->middleware('throttle:pos-login');
    Route::post('logout', [AuthController::class, 'logout'])->middleware('auth:sanctum');
    Route::get('me',      [AuthController::class, 'me'])->middleware('auth:sanctum');
    // pos-password = 5/min por persona (AppServiceProvider).
    Route::post('password', [AuthController::class, 'changePassword'])->middleware(['auth:sanctum', 'throttle:pos-password']);
});

// ── Catálogo público (sin auth) ───────────────────────────────────────────────
Route::get('public/catalog', [CatalogController::class, 'publicCatalogGlobal']);
Route::get('public/catalog/{catalogUrl}', [CatalogController::class, 'publicCatalog']);

// ── TadaimaUS público (sin auth) ──────────────────────────────────────────────
// Rate limit por IP (sin auth no hay usuario), con limiters CON NOMBRE
// (AppServiceProvider) para que cada ruta tenga SU bucket: el throttle inline
// (`throttle:60,1`) comparte un solo contador por IP entre rutas (firma
// domain|ip sin URI) y navegar el catálogo tumbaba el checkout con 429.
// us-catalog = 60 req/min (navegar + search van de a 1 req por acción).
Route::get('us/catalog', [UsCatalogController::class, 'catalog'])
    ->middleware('throttle:us-catalog');
// us-orders = 10 req/min: nadie legítimo manda más de 10 pedidos por minuto —
// frena spam del checkout dummy (sin CAPTCHA a propósito en v1).
Route::post('us/orders', [UsOrderController::class, 'store'])
    ->middleware('throttle:us-orders');
// us-leads = 10 req/min: newsletter ("We hear you!") + formulario de contacto.
// Honeypot en StoreUsLeadRequest; bucket propio para no pisar el checkout.
Route::post('us/leads', [UsLeadController::class, 'store'])
    ->middleware('throttle:us-leads');

// ── TadaimaUS clientes (cuentas de comprador — guard `us`, NO users del POS) ──
// Login de regreso: email O teléfono + contraseña. La cuenta se CREA en el
// checkout (POST us/orders con password), no hay registro standalone.
// us-auth = 5/min por ip+identifier (AppServiceProvider).
Route::post('us/auth/login', [UsCustomerAuthController::class, 'login'])
    ->middleware('throttle:us-auth');

// Panel del cliente: solo tokens de UsCustomer (auth:us). Un token del POS
// recibe 401 aquí, y un token de cliente recibe 401 en las rutas del POS
// (guards con provider explícito en config/auth.php).
Route::middleware(['auth:us', 'throttle:60,1'])->prefix('us/account')->group(function () {
    Route::get('me',       [UsAccountController::class, 'me']);
    Route::get('orders',   [UsAccountController::class, 'orders']);
    Route::put('profile',  [UsAccountController::class, 'updateProfile']);
    Route::put('password', [UsAccountController::class, 'changePassword']);
    Route::post('logout',  [UsCustomerAuthController::class, 'logout']);
});

// ── Rutas protegidas ──────────────────────────────────────────────────────────
// Rate limit por usuario (120 req/min) — amortigua polling/abuso sin estorbar al
// cajero (el carrito es client-side, ADR-014; el polling real ronda ~25/min/usuario).
// El contador vive fuera de la base (ThrottleApi, 2026-11-17): con `throttle:120,1` a
// secas cada petición gastaba ~6 consultas a Supabase solo en contar.
// ApiBurstGuard (2026-11-24) va primero: frena ráfagas por token sin tocar la base.
Route::middleware([ApiBurstGuard::class, 'auth:sanctum', ThrottleApi::class . ':120,1'])->group(function () {

    // ── Users ─────────────────────────────────────────────────────────────────
    Route::get('users/online',                  [UserController::class, 'online']);
    Route::apiResource('users', UserController::class);
    Route::post('users/{user}/roles',           [UserController::class, 'assignRole']);
    Route::delete('users/{user}/roles/{roleId}', [UserController::class, 'removeRole']);
    Route::post('users/{user}/avatar',          [UserController::class, 'uploadAvatar']);
    Route::put('users/{user}/avatar/external',  [UserController::class, 'setExternalAvatar']);
    Route::delete('users/{user}/avatar',        [UserController::class, 'removeAvatar']);

    // ── Roles & Permissions ───────────────────────────────────────────────────
    Route::get('permissions',                        [RoleController::class, 'permissions']);
    Route::get('roles',                              [RoleController::class, 'index']);
    Route::post('roles',                             [RoleController::class, 'store']);
    Route::put('roles/{role}',                       [RoleController::class, 'update']);
    Route::post('roles/{role}/permissions',          [RoleController::class, 'assignPermissions']);

    // ── Cash Register ─────────────────────────────────────────────────────────
    Route::prefix('cash')->group(function () {
        Route::get('registers',       [CashRegisterController::class, 'registers']);
        Route::get('session',         [CashRegisterController::class, 'session']);
        Route::get('active-sessions', [CashRegisterController::class, 'activeSessions']);
        Route::post('open',           [CashRegisterController::class, 'open']);
        Route::post('close',          [CashRegisterController::class, 'close']);
        Route::post('movements',      [CashRegisterController::class, 'addMovement']);
        Route::get('movements',       [CashRegisterController::class, 'movements']);
        // Solo admin: cierra una sesión colgada de OTRO usuario.
        Route::post('sessions/{session}/force-close', [CashRegisterController::class, 'forceClose']);
        // Solo admin: borrar un corte con todo lo suyo (2026-10-01, limpiar pruebas).
        Route::get('sessions/{session}/delete-preview', [CashRegisterController::class, 'deletePreview']);
        Route::delete('sessions/{session}', [CashRegisterController::class, 'destroySession']);
    });

    // ── Transfers ─────────────────────────────────────────────────────────────
    Route::prefix('transfers')->group(function () {
        Route::get('/',                        [TransferController::class, 'index']);
        Route::post('/',                       [TransferController::class, 'store']);
        Route::get('{transfer}',               [TransferController::class, 'show']);
        Route::get('{transfer}/items',         [TransferController::class, 'items']);
        // Antes de «Recibir» (2026-12-07): productos a los que ya les sumaron stock a mano.
        Route::get('{transfer}/receive-preview', [TransferController::class, 'receivePreview']);
        Route::put('{transfer}/complete',      [TransferController::class, 'complete']);
        Route::put('{transfer}/cancel',        [TransferController::class, 'cancel']);
    });

    // ── Products ──────────────────────────────────────────────────────────────
    // stats ANTES del apiResource: si no, products/{product} captura "stats"
    // como id y truena el model binding.
    Route::get('products/stats', [ProductController::class, 'stats']);
    // Igual, ANTES del apiResource (2026-09-25): código duplicado en el alta y
    // contadores de los chips del modal "Productos sin Costo".
    Route::get('products/lookup', [ProductController::class, 'lookup']);
    Route::get('products/missing-cost/summary', [ProductController::class, 'missingCostSummary']);

    Route::apiResource('products', ProductController::class)->only([
        'index', 'show', 'store', 'update', 'destroy',
    ]);

    Route::prefix('products/{product}')->group(function () {
        Route::delete('force',                   [ProductController::class, 'forceDestroy']);
        // Vista previa antes de eliminar (2026-10-09): stock por tienda, ventas,
        // apartados, preventas, traslados, paquetes, promos, avisos y bloqueos.
        Route::get('delete-preview',             [ProductController::class, 'deletePreview']);
        // Historial de stock (2026-11-19): movimientos + stock actual por almacén.
        // Módulo aparte: /inventory/movements no cambia (app móvil).
        Route::get('stock-history',              [ProductStockHistoryController::class, 'show']);
        // Traslados pendientes hacia la tienda con este producto (2026-12-07): aviso al subir stock a mano.
        Route::get('incoming-transfers',         [TransferController::class, 'incomingForProduct']);
        // Images
        Route::post('images/upload',             [ProductController::class, 'uploadImage']);
        Route::post('images',                    [ProductController::class, 'addImage']);
        Route::delete('images/{image}',          [ProductController::class, 'removeImage']);
        Route::put('images/reorder',             [ProductController::class, 'reorderImages']);
        // Primera imagen en base64 (banner de promo: canvas necesita bytes
        // same-origin — la URL pública de GCS taintéa el canvas sin CORS).
        Route::get('image-base64',               [ProductController::class, 'imageBase64']);
        // Store prices
        Route::get('store-prices',               [ProductController::class, 'storePrices']);
        Route::put('store-prices/{store}',       [ProductController::class, 'updateStorePrices']);
        Route::delete('store-prices/{store}',    [ProductController::class, 'removeStorePrices']);
        // Promociones anidadas — SHIM de compatibilidad (promos generales
        // 2026-07-25): bundles PWA rezagados siguen pegando aquí. El CRUD real
        // vive en /promotions (top-level, abajo).
        Route::get('promotions',                 [ProductPromotionsController::class, 'index']);
        Route::post('promotions',                [ProductPromotionsController::class, 'store']);
        Route::put('promotions/{promotion}',     [ProductPromotionsController::class, 'update']);
        Route::delete('promotions/{promotion}',  [ProductPromotionsController::class, 'destroy']);
    });

    // ── Promociones GENERALES (entidad propia, asignable a N productos) ───────
    Route::get('promotions',                                 [PromotionsController::class, 'index']);
    Route::post('promotions',                                [PromotionsController::class, 'store']);
    Route::get('promotions/{promotion}',                     [PromotionsController::class, 'show']);
    Route::put('promotions/{promotion}',                     [PromotionsController::class, 'update']);
    Route::delete('promotions/{promotion}',                  [PromotionsController::class, 'destroy']);
    Route::post('promotions/{promotion}/products',           [PromotionsController::class, 'attachProducts']);
    Route::post('promotions/{promotion}/products/detach',    [PromotionsController::class, 'detachProducts']);
    Route::delete('promotions/{promotion}/products/{product}', [PromotionsController::class, 'detachProduct']);

    // ── Customers ─────────────────────────────────────────────────────────────
    Route::apiResource('customers', CustomerController::class);

    Route::prefix('customers/{customer}')->group(function () {
        Route::get('credit',  [CustomerController::class, 'credit']);
        Route::post('credit', [CustomerController::class, 'addCredit']);
        // Refresca el snapshot de socio Tadaima desde Supabase (solo lectura).
        Route::post('refresh-member', [CustomerController::class, 'refreshMember']);
    });

    // ── Sales Drafts ──────────────────────────────────────────────────────────
    Route::prefix('sales-drafts')->group(function () {
        Route::get('/',  [SalesDraftController::class, 'index']);
        Route::post('/', [SalesDraftController::class, 'store']);

        // ADR-014: client-authoritative cart. Endpoints de drafts en vivo
        // (reserved-stock, expiring, extend) quedan comentados. Solo se conserva
        // show/cancel para inspección admin y compat con código legacy. addItem/
        // updateItem/removeItem también comentados — el carrito vive en frontend.
        // Route::get('reserved-stock', [SalesDraftController::class, 'reservedStock']);
        // Route::get('expiring',       [SalesDraftController::class, 'expiring']);

        Route::prefix('{salesDraft}')->group(function () {
            Route::get('/',    [SalesDraftController::class, 'show']);
            Route::delete('/', [SalesDraftController::class, 'cancel']);
            // Route::post('extend', [SalesDraftController::class, 'extend']);
            // Route::post('items',                    [SalesDraftController::class, 'addItem']);
            // Route::put('items/{salesDraftItem}',    [SalesDraftController::class, 'updateItem']);
            // Route::delete('items/{salesDraftItem}', [SalesDraftController::class, 'removeItem']);
        });
    });

    // ── Pre-Sale Catalogs (nuevo esquema) ────────────────────────────────────
    Route::prefix('pre-sale-catalogs')->group(function () {
        Route::get('/',    [PreSaleCatalogsController::class, 'index']);
        Route::post('/',   [PreSaleCatalogsController::class, 'store']);

        Route::prefix('{id}')->group(function () {
            Route::get('/',              [PreSaleCatalogsController::class, 'show']);
            Route::get('customer-usage', [PreSaleCatalogsController::class, 'customerUsage']);
            Route::patch('/',            [PreSaleCatalogsController::class, 'update']);
            Route::patch('status',       [PreSaleCatalogsController::class, 'updateStatus']);
            // Vista previa de "Cancelar catálogo" (2026-10-09): folios, anticipos, tiendas.
            Route::get('cancel-preview', [PreSaleCatalogsController::class, 'cancelPreview']);
            Route::post('image',         [PreSaleCatalogsController::class, 'uploadImage']);
            Route::delete('image',       [PreSaleCatalogsController::class, 'removeImage']);
        });
    });

    // ── Pre-Sale Orders / Folios (nuevo esquema) ──────────────────────────────
    Route::prefix('pre-sale-orders')->group(function () {
        Route::get('/',    [PreSaleOrdersController::class, 'index']);
        Route::post('/',   [PreSaleOrdersController::class, 'store']);

        Route::prefix('{id}')->group(function () {
            Route::get('/',         [PreSaleOrdersController::class, 'show']);
            Route::post('payments', [PreSaleOrdersController::class, 'addPayment']);
            Route::patch('status',  [PreSaleOrdersController::class, 'updateStatus']);
            Route::patch('items/{itemId}/deliver', [PreSaleOrdersController::class, 'deliverItem']);
            // ADR-016
            Route::post('cancel',   [PreSaleOrdersController::class, 'cancel']);
        });
    });

    // ── Loyalty ───────────────────────────────────────────────────────────────
    Route::post('loyalty/award',                           [LoyaltyController::class, 'award']);
    Route::get('loyalty/customers/{customerId}/history',   [LoyaltyController::class, 'history']);

    // ── External card stub (replace with real Tadaima loyalty API) ───────────
    Route::get('external/card/{code}',  [ExternalCardController::class, 'lookup']);
    Route::get('external/customers',    [ExternalCardController::class, 'search']);
    Route::post('external/customer',    [ExternalCardController::class, 'register']);

    // ── Tarjeta Tadaima (módulo de socios/lealtad) ─────────────────────────
    Route::get('tarjeta-tadaima/socios',                    [TarjetaTadaimaController::class, 'sociosList']);
    Route::post('tarjeta-tadaima/socios',                   [TarjetaTadaimaController::class, 'sociosCreate']);
    Route::get('tarjeta-tadaima/socios/by-code/{code}',     [TarjetaTadaimaController::class, 'socioByCode']);
    Route::get('tarjeta-tadaima/socios/{id}',               [TarjetaTadaimaController::class, 'socioProfile']);
    Route::put('tarjeta-tadaima/socios/{id}',               [TarjetaTadaimaController::class, 'sociosUpdate']);
    Route::get('tarjeta-tadaima/sucursales',                [TarjetaTadaimaController::class, 'sucursales']);
    Route::post('tarjeta-tadaima/socios/{id}/membresia',    [TarjetaTadaimaController::class, 'procesarMembresia']);
    Route::post('tarjeta-tadaima/socios/{id}/canjear-codigo', [TarjetaTadaimaController::class, 'canjearCodigo']);

    // Tarjeta Tadaima — Banners (solo admin)
    Route::get('tarjeta-tadaima/banners',              [TarjetaTadaimaController::class, 'bannersList']);
    Route::post('tarjeta-tadaima/banners',             [TarjetaTadaimaController::class, 'bannersCreate']);
    Route::post('tarjeta-tadaima/banners/{id}',        [TarjetaTadaimaController::class, 'bannersUpdate']);
    Route::delete('tarjeta-tadaima/banners/{id}',      [TarjetaTadaimaController::class, 'bannersDelete']);

    // Tarjeta Tadaima — Staff (solo admin)
    Route::get('tarjeta-tadaima/staff',                      [TarjetaTadaimaController::class, 'staffList']);
    Route::post('tarjeta-tadaima/staff',                     [TarjetaTadaimaController::class, 'staffCreate']);
    Route::put('tarjeta-tadaima/staff/{id}',                 [TarjetaTadaimaController::class, 'staffUpdate']);
    Route::post('tarjeta-tadaima/staff/{id}/reset-password', [TarjetaTadaimaController::class, 'staffResetPassword']);

    // Tarjeta Tadaima — Notificaciones (solo admin)
    Route::get('tarjeta-tadaima/notificaciones',              [TarjetaTadaimaController::class, 'notificacionesList']);
    Route::post('tarjeta-tadaima/notificaciones',             [TarjetaTadaimaController::class, 'notificacionesCreate']);
    Route::post('tarjeta-tadaima/notificaciones/{id}',        [TarjetaTadaimaController::class, 'notificacionesUpdate']);
    Route::delete('tarjeta-tadaima/notificaciones/{id}',      [TarjetaTadaimaController::class, 'notificacionesDelete']);
    Route::post('tarjeta-tadaima/notificaciones/{id}/send',   [TarjetaTadaimaController::class, 'notificacionesSend']);

    // ── Notifications ─────────────────────────────────────────────────────────
    // Stock en vivo (Supabase Realtime, 2026-12-03): credenciales del canal de su tienda.
    Route::get('realtime/token', [\App\Http\Controllers\Api\RealtimeController::class, 'token']);

    Route::get('notifications',                    [NotificationsController::class, 'index']);
    Route::post('notifications/stock-alert',       [NotificationsController::class, 'storeStockAlert']);
    Route::post('notifications/presale-assign-alert', [NotificationsController::class, 'storePreSaleAssignAlert']);
    Route::patch('notifications/{id}/read',        [NotificationsController::class, 'markRead']);
    Route::delete('notifications/{id}',            [NotificationsController::class, 'destroy']);

    // ── Layaways (Apartados) ──────────────────────────────────────────────────
    Route::prefix('layaways')->group(function () {
        Route::get('/',  [LayawayController::class, 'index']);
        Route::post('/', [LayawayController::class, 'store']);
        Route::get('by-product/{productId}', [LayawayController::class, 'byProduct']);

        Route::prefix('{layaway}')->group(function () {
            Route::get('/',         [LayawayController::class, 'show']);
            Route::patch('/',       [LayawayController::class, 'update']);
            Route::patch('status',  [LayawayController::class, 'updateStatus']);
            Route::post('payments', [LayawayController::class, 'addPayment']);
            Route::get('payments',  [LayawayController::class, 'payments']);
        });
    });

    // ── Sales ─────────────────────────────────────────────────────────────────
    // Cobro mixto de Caja (2026-11-17): folio de preventa + venta + preventa
    // nueva en UNA transacción. Va antes del apiResource para que quede claro
    // que `mixed` no es un id de venta.
    Route::post('sales/mixed', [SalesController::class, 'mixed']);
    Route::apiResource('sales', SalesController::class)->only(['index', 'show', 'store']);
    Route::post('sales/{sale}/return', [SalesController::class, 'return']);
    // ADR-016 — cancelación con log + reverso a cash_movements
    Route::post('sales/{sale}/cancel', [SalesController::class, 'cancel']);
    // Corregir el método de pago (2026-09-30): caja de la venta abierta, o admin.
    Route::put('sales/{sale}/payments', [SalesController::class, 'correctPayments']);
    // ADR-016 Fase 4 — lectura del log de cancelaciones
    Route::get('sale-cancellations', [SaleCancellationsController::class, 'index']);

    // ── Inventory ─────────────────────────────────────────────────────────────
    // IMPORTANTE: rutas fijas antes del patrón wildcard {productId}/{warehouseId}
    Route::prefix('inventory')->group(function () {
        Route::get('/',                            [InventoryController::class, 'index']);
        Route::get('movements',                    [InventoryController::class, 'movements']);
        // Cross-tienda sin filtro de rol — solo cantidades + contacto (sin costos).
        // Usados por la pantalla "Existencias por Tienda"; no afectan otros flujos.
        Route::get('products-stock',               [InventoryController::class, 'productsStock']);
        Route::get('by-product/{productId}',       [InventoryController::class, 'byProduct']);
        Route::post('movements',                   [InventoryController::class, 'storeMovement']);
        Route::post('move',                        [InventoryController::class, 'move']);
        Route::put('{productId}/{warehouseId}',    [InventoryController::class, 'update']);
    });

    // ── Terminals ─────────────────────────────────────────────────────────────
    Route::apiResource('terminals', TerminalController::class)->only(['index', 'store', 'update', 'destroy']);

    // ── Payment Methods ───────────────────────────────────────────────────────
    Route::apiResource('payment-methods', PaymentMethodController::class)->only(['index', 'store', 'update']);

    // ── Stores ────────────────────────────────────────────────────────────────
    Route::apiResource('stores', StoreController::class)->only(['index', 'store', 'update']);
    Route::get('stores/{store}/payment-methods',  [StoreController::class, 'paymentMethods']);
    Route::post('stores/{store}/payment-methods', [StoreController::class, 'addPaymentMethod']);

    // ── Warehouses ────────────────────────────────────────────────────────────
    Route::apiResource('warehouses', WarehouseController::class)->only(['index', 'store', 'update', 'destroy']);

    // ── Companies ─────────────────────────────────────────────────────────────
    Route::apiResource('companies', CompanyController::class)->only(['index', 'store', 'update']);

    // ── Product Categories ────────────────────────────────────────────────────
    Route::apiResource('categories', ProductCategoryController::class)->only(['index', 'store', 'update', 'destroy']);
    // Productos vinculados a una categoría (modal de confirmación al borrar, 2026-08-17)
    Route::get('categories/{category}/products', [ProductCategoryController::class, 'products']);

    // ── Suppliers ─────────────────────────────────────────────────────────────
    Route::apiResource('suppliers', SuppliersController::class)->only(['index', 'store', 'update', 'destroy']);

    // ── Mangas ────────────────────────────────────────────────────────────────
    Route::apiResource('mangas', MangaController::class)->only(['index', 'store', 'update', 'destroy']);
    Route::post('mangas/{manga}/image/upload', [MangaController::class, 'uploadImage']);

    // ── Manga Inventory ───────────────────────────────────────────────────────
    Route::get('manga-inventory',                                  [MangaInventoryController::class, 'index']);
    Route::put('manga-inventory/{mangaId}/{warehouseId}',          [MangaInventoryController::class, 'update']);

    // ── Reports ───────────────────────────────────────────────────────────────
    Route::prefix('reports')->group(function () {
        Route::get('sales',        [ReportsController::class, 'sales']);
        Route::get('inventory',    [ReportsController::class, 'inventory']);
        Route::get('cash',         [ReportsController::class, 'cash']);
        Route::get('cash/{session}/detail', [ReportsController::class, 'cashDetail']);
        Route::get('top-products', [ReportsController::class, 'topProducts']);
        Route::get('customers',    [ReportsController::class, 'customers']);
        Route::get('pre-sales',    [ReportsController::class, 'preSales']);
        Route::get('supplies',     [SuppliesController::class, 'report']);
    });

    // ── Catalog (admin) ───────────────────────────────────────────────────────
    Route::prefix('catalog')->group(function () {
        Route::get('settings/{store}',              [CatalogController::class, 'settings']);
        Route::put('settings/{store}',              [CatalogController::class, 'updateSettings']);
        Route::get('products/{store}',              [CatalogController::class, 'products']);
        Route::post('products/{store}',             [CatalogController::class, 'addProduct']);
        Route::put('products/{store}/{product}',    [CatalogController::class, 'updateProduct']);
        Route::delete('products/{store}/{product}', [CatalogController::class, 'removeProduct']);
        // Catálogo v3 — flags globales por producto (destacado / oculto).
        Route::get('product-flags',           [CatalogController::class, 'productFlags']);
        Route::put('product-flags/{product}', [CatalogController::class, 'updateProductFlags']);
        // Catálogo v5 — "top" manual arrastrable. Ruta APARTE de product-flags/
        // a propósito: colgando de ahí, `product-flags/reorder` chocaría con el
        // binding implícito de `{product}`.
        Route::put('featured-order',          [CatalogController::class, 'reorderFeatured']);
    });

    // ── QZ Tray (impresión silenciosa de tickets) ─────────────────────────────
    Route::prefix('qz')->group(function () {
        Route::get('cert',  [QzSigningController::class, 'certificate']);
        Route::post('sign', [QzSigningController::class, 'sign']);
    });

    // ── System Settings ───────────────────────────────────────────────────────
    Route::prefix('settings')->group(function () {
        Route::get('/',     [SystemSettingController::class, 'index']);
        Route::put('/',     [SystemSettingController::class, 'batchUpdate']);
        Route::get('{key}', [SystemSettingController::class, 'show']);
        Route::put('{key}', [SystemSettingController::class, 'update']);
    });

    // ── System Logs ───────────────────────────────────────────────────────────
    Route::prefix('logs')->group(function () {
        Route::get('/',  [SystemLogController::class, 'index']);
        Route::post('/', [SystemLogController::class, 'store']);
    });

    // ── Actividad (solo admin, 2026-10-29): feed unificado movimientos + logs ─
    Route::prefix('activity')->group(function () {
        Route::get('/',        [ActivityController::class, 'index']);
        Route::get('summary',  [ActivityController::class, 'summary']);
        Route::get('export',   [ActivityController::class, 'export']);
    });

    // ── Insumos (Fase 2) — catálogo + compras con efectivo de caja ────────────
    Route::prefix('supplies')->group(function () {
        Route::get('/',          [SuppliesController::class, 'index']);
        Route::post('/',         [SuppliesController::class, 'store']);
        Route::get('movements',    [SuppliesController::class, 'movements']);
        Route::post('movements',   [SuppliesController::class, 'storeMovement']);
        Route::delete('movements/{movement}', [SuppliesController::class, 'destroyMovement']);
        Route::put('{supply}',     [SuppliesController::class, 'update']);
    });

    // ── Ingresos (Fase 3) — entrada de dinero (venta equipo, comisión, devolución, etc.) ──
    Route::apiResource('income-movements', IncomeMovementsController::class)
        ->only(['index', 'store', 'destroy'])
        ->parameters(['income-movements' => 'movement']);

    // ── Paquetes (2026-10-07) — definición global, stock por tienda ──────────
    Route::prefix('bundles')->group(function () {
        Route::get('/',                 [BundlesController::class, 'index']);
        Route::post('/',                [BundlesController::class, 'store']);
        Route::post('preview',          [BundlesController::class, 'preview']); // ANTES de {id}
        Route::get('{id}',              [BundlesController::class, 'show'])->whereNumber('id');
        Route::put('{id}',              [BundlesController::class, 'update'])->whereNumber('id');
        Route::delete('{id}',           [BundlesController::class, 'destroy'])->whereNumber('id');
        Route::post('{id}/assemble',    [BundlesController::class, 'assemble'])->whereNumber('id');
        Route::post('{id}/disassemble', [BundlesController::class, 'disassemble'])->whereNumber('id');
        Route::get('{id}/assemblies',   [BundlesController::class, 'assemblies'])->whereNumber('id');
    });

    // ── TadaimaUS (módulo admin — cada método gatea con adminOnlyError) ───────
    Route::get('us/listings',                 [UsListingController::class, 'index']);
    Route::post('us/listings',                [UsListingController::class, 'store']);
    Route::put('us/listings/{usListing}',     [UsListingController::class, 'update']);
    Route::delete('us/listings/{usListing}',  [UsListingController::class, 'destroy']);

    // Buscador del ABC: productos del POS aún NO listados en la tienda US.
    Route::get('us/products',                 [UsListingController::class, 'products']);

    // Foto de un listing custom (multipart) → { url } para image_url.
    Route::post('us/uploads',                 [UsListingController::class, 'uploadImage']);

    // Bandeja de pedidos US (con items, más nuevos primero). El POST público
    // vive arriba, FUERA de auth:sanctum (checkout del sitio US).
    Route::get('us/orders',                   [UsOrderController::class, 'index']);
    Route::put('us/orders/{usOrder}/status',  [UsOrderController::class, 'updateStatus']);

    // Bandeja de leads del sitio US (newsletter + contacto). El POST público
    // vive arriba, FUERA de auth:sanctum.
    Route::get('us/leads',                    [UsLeadController::class, 'index']);
});
