<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProductRequest;
use App\Http\Requests\DeleteProductRequest;
use App\Http\Requests\UpdateProductRequest;
use App\Http\Resources\ProductLightResource;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductStorePrice;
use App\Models\Store;
use App\Models\SystemLog;
use App\Services\ProductDeletionService;
use App\Support\BundleCost;
use App\Support\PreloadedProduct;
use App\Support\ProductAuditSnapshot;
use App\Support\StockSql;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ProductController extends Controller
{
    /** Tope de ids en ?ids= — un carrito real trae unidades, no cientos. */
    private const MAX_IDS_FILTER = 100;

    /**
     * GET /products
     *
     * Query params opcionales:
     *   ?search=       filtro por name / sku / barcode
     *   ?active=1      solo productos activos
     *   ?ids=1,2,3     solo esos productos (la Caja refresca su carrito)
     *   ?per_page=N    paginación (default 100, 0 = todos)
     *   ?category_id=  solo esa categoría
     *   ?no_cost=1     sin costo real (cost NULL o <= 0) Y con stock > 0
     *     + ?no_cost_stock=con_stock|exhibicion|bodega|todos (default con_stock;
     *       todos = incluye agotados)
     *   ?sort=top|stock_desc|stock_asc|price_desc|price_asc|newest|oldest
     *     más vendidos 30d / piezas desc / piezas asc / precio A desc / precio
     *     A asc / alta desc (recientes primero) / alta asc (2026-10-10)
     *   ?out_of_stock=1 / ?low_stock=1 (+?threshold=, default 10) por stock
     *   ?has_promo=1   con promo vigente (scoped a ?store_id si viene)
     *   ?no_category=1 sin NINGUNA categoría (pivote vacío)
     *   ?with_meta=1   respuesta { items, pagination } — opt-in: sin el flag el
     *                  shape histórico (array plano) queda intacto byte a byte
     */
    public function index(Request $request): JsonResponse
    {
        $storeId = $request->filled('store_id') ? (int) $request->store_id : null;
        $light = $request->boolean('light');

        // Light mode: drop category eager-load (only category_id is sent).
        // Cuando filtramos por product_type='manga', eager-load mangaDetails
        // para que el resource pueda exponer volume/editorial/genre.
        $type = $request->filled('type') ? (string) $request->get('type') : null;
        $needsMangaDetails = $type === Product::TYPE_MANGA;

        // Light siempre carga mangaDetails: la Caja necesita volume_number para
        // distinguir tomos de la misma serie en el catálogo (QA 2026-06-11).
        // activePromotions: promos NxM vigentes (Fase 3) — el motor de Caja las
        // evalúa por línea; el filtro de vigencia va en SQL (currentlyActive).
        // categories (N:N, 2026-08-17) va en ambos modos: light expone
        // category_ids[] (la Caja arma chips por CUALQUIER categoría) y el
        // normal expone categories[{id,name}].
        $relations = $light
            ? ['price', 'images', 'paymentMethod', 'mangaDetails', 'categories:product_categories.id']
            : ['category', 'categories:product_categories.id,name', 'supplier', 'price', 'images', 'paymentMethod', 'preloadedBy:id,name'];
        if ($needsMangaDetails && ! $light) {
            $relations[] = 'mangaDetails';
        }

        $query = Product::query()->with($relations);

        // Promos scoped por tienda (2026-07-16): con ?store_id el embed solo trae
        // promos de esa tienda o globales (store_id null) — la Caja consume esto
        // directo y su motor queda espejo del backend. Sin store_id (vista
        // global / página Promos del admin) van todas.
        $query->with(['activePromotions' => fn ($q) => $q->forStore($storeId)]);

        if ($type !== null) {
            $query->ofType($type);
        }

        // Stock scopeado a la tienda seleccionada, DESGLOSADO por tipo de almacén:
        //   stock_exhibicion = `type='store'` (vendible en Caja)
        //   stock_bodega     = `type='bodega'` (backstock, no vendible)
        // La Caja (light) vende solo de Exhibición; Productos muestra ambos y la
        // suma. Sin store_id (vista global admin) se suma todo el inventario.
        if ($storeId) {
            $query->withSum(['inventory as stock_exhibicion' => fn ($q) =>
                $q->whereHas('warehouse', fn ($wq) =>
                    $wq->where('store_id', $storeId)->where('type', 'store')
                )
            ], 'quantity');
            $query->withSum(['inventory as stock_bodega' => fn ($q) =>
                $q->whereHas('warehouse', fn ($wq) =>
                    $wq->where('store_id', $storeId)->where('type', 'bodega')
                )
            ], 'quantity');
        } else {
            $query->withSum('inventory', 'quantity');
        }

        if ($request->filled('search')) {
            $query->search($request->search);
        }

        // ?ids=1,2,3 — la Caja refresca promos/precios/flags de las líneas que YA
        // tiene en el carrito. Sin esto solo podía compararlas contra el pool
        // ?sort=top (200 filas), así que un producto de poca venta quedaba fuera
        // y su snapshot congelado nunca se actualizaba (promo borrada que seguía
        // aplicando → el checkout la rechazaba y el cajero se atoraba).
        // Hereda el scoping por tienda del embed activePromotions de arriba.
        if ($request->filled('ids')) {
            $ids = array_values(array_unique(array_filter(
                array_map('intval', explode(',', (string) $request->input('ids'))),
            )));
            $query->whereIn('products.id', array_slice($ids, 0, self::MAX_IDS_FILTER));
        }

        if ($request->boolean('active')) {
            $query->active();
        }

        // Chip «Precargados» (2026-12-04): los que el admin dio de alta con lo
        // mínimo y la tienda aún no completa. La marca es global (no por tienda).
        if ($request->boolean('preloaded')) {
            $query->whereNotNull('products.preloaded_at');
        }

        // Filtros de la página Productos (2026-08-04): con ~14k productos tras
        // el import Macro los chips dejaron de poder filtrar client-side (solo
        // veían la página cargada). Todos COMBINAN por AND con search/tienda/
        // categoría. El SQL de stock es portable (pgsql prod / mysql dev /
        // sqlite tests) y usa la misma semántica que stock_total del resource:
        // con tienda = exhibición + bodega de esa tienda; sin tienda = todo.
        $threshold = max(1, (int) $request->get('threshold', 10));

        // Mismo SQL de stock usado por el filtro out_of_stock/low_stock de abajo
        // Y por el ORDER BY de más adelante (productos sin stock al final,
        // Joel 2026-08-05) — se calcula una sola vez para no duplicarlo.
        $bind = StockSql::bindings($storeId);
        // Paquetes virtuales (2026-12-09): un paquete cuenta con stock si sus piezas
        // alcanzan (no tiene fila propia). `$stockSql` va con `$stockBind`.
        $stockSql = StockSql::withBundles(StockSql::total($storeId), $storeId);
        $stockBind = StockSql::withBundlesBindings($storeId);

        if ($request->boolean('no_cost')) {
            // Paridad con el chip del front: NULL O <= 0 cuentan como "sin costo".
            // Desde 2026-08-31 (Joel) además exige STOCK > 0: la lista es para ir
            // capturando costos y los agotados solo estorbaban (~lista gigante).
            $query->where(fn ($q) => $q->whereNull('cost')->orWhere('cost', '<=', 0));

            // Chips del modal "Productos sin Costo" (2026-09-25, Joel):
            //   con_stock (default, = antes) · exhibicion · bodega · todos (incluye agotados)
            switch ((string) $request->get('no_cost_stock', 'con_stock')) {
                case 'todos':
                    break;
                case 'exhibicion':
                    $query->whereRaw(self::typedStockSql($storeId, 'store') . ' > 0', $bind);
                    break;
                case 'bodega':
                    $query->whereRaw(self::typedStockSql($storeId, 'bodega') . ' > 0', $bind);
                    break;
                default:
                    $query->whereRaw("{$stockSql} > 0", $stockBind);
            }
        }

        if ($request->boolean('out_of_stock') || $request->boolean('low_stock')) {
            if ($request->boolean('out_of_stock')) {
                $query->whereRaw("{$stockSql} = 0", $stockBind);
            } else {
                $query->whereRaw("{$stockSql} > 0", $stockBind)
                    ->whereRaw("{$stockSql} <= ?", [...$stockBind, $threshold]);
            }
        }

        // Solo productos con stock VENDIBLE (Joel 2026-08-06): el pool de la
        // Caja manda ?in_stock=1 para no bajar ~14k filas de las que solo
        // ~1.5k se pueden vender. Con tienda cuenta SOLO Exhibición
        // (w.type='store') — paridad exacta con lo que la Caja deja cobrar
        // (stock_total del light resource); el backstock de Bodega no vuelve
        // vendible a un producto. Opt-in: nadie que no mande el param cambia.
        if ($request->boolean('in_stock')) {
            $inStockSql = $storeId
                ? "COALESCE((SELECT SUM(i.quantity) FROM inventory i JOIN warehouses w ON w.id = i.warehouse_id WHERE i.product_id = products.id AND w.store_id = ? AND w.type = 'store'), 0)"
                : 'COALESCE((SELECT SUM(i.quantity) FROM inventory i WHERE i.product_id = products.id), 0)';
            // Un paquete entra si sus piezas alcanzan para uno en Exhibición.
            $query->whereRaw(StockSql::withBundles($inStockSql, $storeId) . ' > 0', $stockBind);
        }

        if ($request->boolean('has_promo')) {
            $query->whereHas('activePromotions', fn ($q) => $q->forStore($storeId));
        }

        // Categorías múltiples: el filtro matchea CUALQUIERA de sus categorías
        // (todas iguales, sin principal — Joel 2026-08-17).
        if ($request->filled('category_id')) {
            $catId = (int) $request->category_id;
            $query->whereHas('categories', fn ($q) => $q->where('product_categories.id', $catId));
        }

        // "Sin categoría" (Joel 2026-08-18): productos sin NINGÚN vínculo en el
        // pivote. Lee el pivote (la verdad) y no la caché products.category_id
        // — misma semántica que la UI, que pinta "Sin categoría" cuando
        // categories[] viene vacío. Combina por AND con lo demás.
        if ($request->boolean('no_category')) {
            $query->whereDoesntHave('categories');
        }

        // Visibilidad por tienda. Por defecto solo se listan productos CON
        // inventario en la tienda (flujo histórico). Con ?include_unassigned=1
        // también se listan los "no asignados" (sin renglón de inventario en
        // esa tienda) para que cada sucursal pueda agregarles stock ella misma.
        // `is_assigned` (withExists) distingue "asignado con 0" de "no asignado"
        // — ambos calculan stock 0, así que sin esta bandera serían iguales.
        if ($storeId) {
            // Un paquete no tiene renglón de inventario propio (se vende de sus
            // piezas, 2026-12-09): está en todas las tiendas.
            if (! $request->boolean('include_unassigned')) {
                $query->where(fn ($w) => $w
                    ->where('products.product_type', Product::TYPE_BUNDLE)
                    ->orWhereHas('inventory', fn ($q) =>
                        $q->whereHas('warehouse', fn ($wq) =>
                            $wq->where('store_id', $storeId)
                        )
                    )
                );
            }
            $query->withExists(['inventory as is_assigned' => fn ($q) =>
                $q->whereHas('warehouse', fn ($wq) =>
                    $wq->where('store_id', $storeId)
                )
            ]);
        }

        // Productos sin stock (0) SIEMPRE al final, sin importar el modo de
        // orden (Joel 2026-08-05: tras el import Macro solo ~1,541 de ~14k
        // productos tienen stock real, y sin este orden salían mezclados al
        // inicio). Se aplica ANTES de cualquier otro criterio para que gane
        // incluso sobre "más vendidos" — un producto agotado no se antepone
        // a uno con stock aunque venda más. No se filtra/elimina nada, solo
        // se reordena.
        $query->orderByRaw("({$stockSql}) = 0", $stockBind);

        // Order by top sellers (last 30 days) when ?sort=top. The withCount
        // counts sale_items joined within the last 30 days; we order desc by
        // that count, then by id desc as a stable tie-breaker (newest wins).
        // Useful for warming the cache with the most-likely-needed products
        // before the cashier opens Caja.
        $priceSql = '(SELECT price_1 FROM product_prices WHERE product_prices.product_id = products.id)';

        switch ($request->get('sort')) {
            case 'top':
                $since = now()->subDays(30);
                $query->withCount(['saleItems as recent_sales_count' => function ($q) use ($since) {
                    $q->whereHas('sale', fn ($sq) => $sq->where('created_at', '>=', $since));
                }])->orderByDesc('recent_sales_count')->orderByDesc('id');
                break;
            case 'stock_desc':
                // Más piezas primero (modal sin costo, 2026-09-25): capturar primero
                // el costo de lo que más pesa en inventario. Desempate estable por id.
                $query->orderByRaw("{$stockSql} DESC", $stockBind)->orderBy('id', 'asc');
                break;
            case 'stock_asc':
                // Menos piezas primero (filtro "Productos", 2026-10-10). Los
                // agotados (0) ya quedan al final por el orderByRaw de arriba
                // — aquí ordenamos lo que SÍ tiene piezas, de menos a más.
                $query->orderByRaw("{$stockSql} ASC", $stockBind)->orderBy('id', 'asc');
                break;
            case 'price_desc':
                // Precio normal (nivel A, price_1) de mayor a menor. NULLS LAST
                // portable: el CASE manda los NULL al final en cualquier motor.
                $query->orderByRaw("({$priceSql}) IS NULL")->orderByRaw("{$priceSql} DESC")->orderBy('id', 'asc');
                break;
            case 'price_asc':
                $query->orderByRaw("({$priceSql}) IS NULL")->orderByRaw("{$priceSql} ASC")->orderBy('id', 'asc');
                break;
            case 'newest':
                // Más recientes primero (alta al catálogo).
                $query->orderByDesc('created_at')->orderByDesc('id');
                break;
            case 'oldest':
                $query->orderBy('created_at', 'asc')->orderBy('id', 'asc');
                break;
            default:
                // Tiebreak estable (2026-08-05): antes no había NINGÚN orden
                // secundario en el listado default, lo que hacía la paginación
                // server-side no determinística con 10k+ filas (una fila podía
                // repetirse o saltarse entre páginas).
                $query->orderBy('id', 'asc');
        }

        $perPage = (int) $request->get('per_page', 100);

        $products = $perPage > 0
            ? $query->paginate($perPage)
            : $query->get();

        $items = $perPage > 0 ? $products->items() : $products;

        // Paquetes virtuales (2026-12-09): su stock en la tienda sale de sus piezas.
        // Dos consultas, solo si la página trae paquetes.
        if ($storeId) {
            self::attachBundleStock(collect($items), $storeId);
        }

        $collection = $light
            ? ProductLightResource::collection($items)
            : ProductResource::collection($items);

        // ?with_meta=1 (página Productos): expone el total real y last_page para
        // paginación server-side. Opt-in estricto — 7 consumidores del array
        // plano (Caja, Layout, StoreContext, permisos, apartados, traslados)
        // siguen recibiendo el shape histórico sin cambios.
        if ($request->boolean('with_meta')) {
            return $this->success([
                'items' => $collection,
                'pagination' => $perPage > 0
                    ? [
                        'total' => $products->total(),
                        'per_page' => $products->perPage(),
                        'current_page' => $products->currentPage(),
                        'last_page' => $products->lastPage(),
                    ]
                    : [
                        'total' => $items->count(),
                        'per_page' => $items->count(),
                        'current_page' => 1,
                        'last_page' => 1,
                    ],
            ]);
        }

        return $this->success($collection);
    }

    /**
     * GET /products/stats — contadores REALES sobre el catálogo completo.
     *
     * Con ~14k productos la página Productos ya no puede contar client-side
     * (solo veía los ~100 cargados y decía "sin costo: 84" cuando son miles).
     * Una pasada de agregados por SQL en vez de serializar 14k resources
     * (la lección del 500 de Caja / memory_limit).
     *
     * Params: ?store_id (admin; gerente/cajero quedan anclados a su tienda),
     * ?type=product|manga, ?threshold= (default 10, para "por agotarse").
     *
     * RBAC: sin_costo y valor_invertido son datos de costo — solo viajan si
     * el usuario canViewCost(); el resto de contadores sirve a cualquiera.
     */
    public function stats(Request $request): JsonResponse
    {
        // Mismo scope fail-closed que ReportsController: admin filtra libre,
        // gerente/cajero SIEMPRE su tienda; sin tienda asignada → -1 (nada).
        $user = $request->user();
        $storeId = ($user && ! $user->isAdminRole())
            ? ($user->store_id ?? -1)
            : ($request->integer('store_id') ?: null);

        $type = $request->filled('type') ? (string) $request->get('type') : null;
        $threshold = max(1, (int) $request->get('threshold', 10));

        // Derivada de inventario agrupada por producto (un solo scan de la
        // tabla, no una subquery correlacionada por cada uno de los 14k).
        $inv = DB::table('inventory as i')
            ->selectRaw('i.product_id, SUM(i.quantity) as qty')
            ->groupBy('i.product_id');
        if ($storeId) {
            $inv->join('warehouses as w', 'w.id', '=', 'i.warehouse_id')
                ->where('w.store_id', $storeId);
        }

        // SUM(CASE) y no FILTER(WHERE): MySQL (dev local) no soporta FILTER.
        // sin_categoria (2026-08-18): sin NINGÚN renglón en el pivote de
        // categorías múltiples — misma semántica que ?no_category=1 del index
        // (la caché products.category_id no cuenta). NOT EXISTS correlacionado
        // sobre un índice (product_id, category_id) — barato aun con ~14k.
        $row = DB::table('products as p')
            ->leftJoinSub($inv, 'inv', 'inv.product_id', '=', 'p.id')
            ->when($type, fn ($q) => $q->where('p.product_type', $type))
            ->selectRaw(
                'COUNT(*) as total,
                 SUM(CASE WHEN p.product_type = ? THEN 1 ELSE 0 END) as total_mangas,
                 SUM(CASE WHEN p.product_type = ? THEN 1 ELSE 0 END) as total_bundles,
                 SUM(CASE WHEN (p.cost IS NULL OR p.cost <= 0) AND COALESCE(inv.qty, 0) > 0 THEN 1 ELSE 0 END) as sin_costo,
                 SUM(CASE WHEN COALESCE(inv.qty, 0) = 0 THEN 1 ELSE 0 END) as agotados,
                 SUM(CASE WHEN COALESCE(inv.qty, 0) > 0 AND COALESCE(inv.qty, 0) <= ? THEN 1 ELSE 0 END) as por_agotarse,
                 SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM product_category_assignments pca WHERE pca.product_id = p.id) THEN 1 ELSE 0 END) as sin_categoria,
                 SUM(CASE WHEN p.preloaded_at IS NOT NULL THEN 1 ELSE 0 END) as precargados,
                 SUM(CASE WHEN p.cost > 0 THEN p.cost * COALESCE(inv.qty, 0) ELSE 0 END) as valor_invertido',
                [Product::TYPE_MANGA, Product::TYPE_BUNDLE, $threshold]
            )
            ->first();

        $conPromo = Product::query()
            ->when($type, fn ($q) => $q->ofType($type))
            ->whereHas('activePromotions', fn ($q) => $q->forStore($storeId))
            ->count();

        $data = [
            'total' => (int) $row->total,
            'total_mangas' => (int) $row->total_mangas,
            // Paquetes (2026-10-07): viven en products pero NO son "productos" de la lista.
            'total_bundles' => (int) $row->total_bundles,
            'total_productos' => (int) $row->total - (int) $row->total_mangas - (int) $row->total_bundles,
            'agotados' => (int) $row->agotados,
            'por_agotarse' => (int) $row->por_agotarse,
            'sin_categoria' => (int) $row->sin_categoria,
            // Precargado rápido (2026-12-04): misma definición que ?preloaded=1.
            'precargados' => (int) $row->precargados,
            'threshold' => $threshold,
            'con_promo' => $conPromo,
            'store_id' => $storeId,
        ];
        if ($user && $user->canViewCost()) {
            $data['sin_costo'] = (int) $row->sin_costo;
            $data['valor_invertido'] = round((float) $row->valor_invertido, 2);
        }

        return $this->success($data);
    }

    /**
     * Paquetes virtuales (2026-12-09): pone en cada paquete de la página lo que
     * hay en la tienda (`stock_exhibicion` = cuántos salen de sus piezas en
     * Exhibición, `stock_bodega` = 0) y sus piezas con su stock
     * (`bundle_components`), para que Caja sepa cuántos puede vender y qué falta.
     *
     * @param \Illuminate\Support\Collection<int, Product> $items
     */
    private static function attachBundleStock(\Illuminate\Support\Collection $items, int $storeId): void
    {
        $bundles = $items->filter(fn ($p) => $p instanceof Product && $p->isBundle());
        if ($bundles->isEmpty()) {
            return;
        }
        $stock = \App\Support\BundleStock::forStore($storeId, $bundles->pluck('id')->map(fn ($id) => (int) $id)->all());
        foreach ($bundles as $bundle) {
            $data = $stock[(int) $bundle->id] ?? ['sellable' => 0, 'components' => []];
            $bundle->setAttribute('stock_exhibicion', (float) $data['sellable']);
            $bundle->setAttribute('stock_bodega', 0.0);
            // Un paquete está en todas las tiendas: no hay «No asignado».
            $bundle->setAttribute('is_assigned', true);
            $bundle->setAttribute('bundle_components', $data['components']);
        }
    }

    /**
     * SQL correlacionado del stock de un TIPO de almacén ('store' = Exhibición,
     * 'bodega' = Bodega) para `products.id`. Con tienda lleva un `?` (store_id)
     * — mismo binding que $stockSql del index; sin tienda suma todas.
     */
    private static function typedStockSql(?int $storeId, string $warehouseType): string
    {
        $type = $warehouseType === 'bodega' ? 'bodega' : 'store';
        $storeCond = $storeId ? ' AND w.store_id = ?' : '';

        return "COALESCE((SELECT SUM(i.quantity) FROM inventory i JOIN warehouses w ON w.id = i.warehouse_id WHERE i.product_id = products.id AND w.type = '{$type}'{$storeCond}), 0)";
    }

    /**
     * GET /products/lookup?code=X[&exclude_id=N]
     *
     * ¿Ya existe un producto con este código? (Joel 2026-09-25 — el sistema
     * viejo preguntaba "Ya existe artículo con código X, ¿desea modificarlo?").
     * El alta lo consulta mientras se escribe/escanea el SKU para mostrar CUÁL
     * es y ofrecer editarlo, en vez de un 422 genérico al guardar.
     *
     * Match EXACTO (trim + sin distinguir mayúsculas) contra sku O barcode, en
     * TODO el catálogo (activos, inactivos, mangas): cualquiera bloquea el SKU.
     * Primero el que coincide por SKU. Máx 3. Código < 3 caracteres → [].
     * Costo gateado por ProductResource como siempre.
     */
    public function lookup(Request $request): JsonResponse
    {
        $code = mb_strtolower(trim((string) $request->get('code', '')));
        if (mb_strlen($code) < 3) {
            return $this->success([]);
        }
        $excludeId = $request->integer('exclude_id') ?: null;

        $products = Product::query()
            ->where(fn ($q) => $q->whereRaw('LOWER(sku) = ?', [$code])
                ->orWhereRaw('LOWER(barcode) = ?', [$code]))
            ->when($excludeId, fn ($q) => $q->where('id', '!=', $excludeId))
            ->with(['category', 'categories:product_categories.id,name', 'supplier', 'price', 'images', 'paymentMethod', 'activePromotions', 'preloadedBy:id,name'])
            ->withSum('inventory', 'quantity')
            ->orderByRaw('CASE WHEN LOWER(sku) = ? THEN 0 ELSE 1 END', [$code])
            ->orderBy('id')
            ->limit(3)
            ->get();

        return $this->success(ProductResource::collection($products)->resolve($request));
    }

    /**
     * GET /products/missing-cost/summary?store_id=&type=
     *
     * Contadores de los chips del modal "Productos sin Costo" (2026-09-25):
     *   con_stock  — total > 0 (lo que lista ?no_cost=1 por default)
     *   exhibicion — con piezas en Exhibición (vendible en Caja)
     *   bodega     — con piezas en Bodega
     *   todos      — incluye agotados
     * Scope fail-closed igual que stats(): admin filtra libre, gerente/cajero
     * anclado a su tienda. Es dato de costo → 403 sin canViewCost().
     */
    public function missingCostSummary(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user || ! $user->canViewCost()) {
            return $this->error('No tienes permiso para ver costos.', 403);
        }
        $storeId = ! $user->isAdminRole()
            ? ($user->store_id ?? -1)
            : ($request->integer('store_id') ?: null);
        $type = $request->filled('type') ? (string) $request->get('type') : null;

        // Derivada de inventario por producto, un solo scan (patrón de stats()).
        // SUM(CASE) y no FILTER(WHERE): MySQL (dev local) no soporta FILTER.
        $inv = DB::table('inventory as i')
            ->join('warehouses as w', 'w.id', '=', 'i.warehouse_id')
            ->selectRaw("i.product_id,
                SUM(i.quantity) as qty,
                SUM(CASE WHEN w.type = 'store' THEN i.quantity ELSE 0 END) as exh,
                SUM(CASE WHEN w.type = 'bodega' THEN i.quantity ELSE 0 END) as bod")
            ->when($storeId, fn ($q) => $q->where('w.store_id', $storeId))
            ->groupBy('i.product_id');

        $row = DB::table('products as p')
            ->leftJoinSub($inv, 'inv', 'inv.product_id', '=', 'p.id')
            ->when($type, fn ($q) => $q->where('p.product_type', $type))
            ->where(fn ($q) => $q->whereNull('p.cost')->orWhere('p.cost', '<=', 0))
            ->selectRaw('COUNT(*) as todos,
                SUM(CASE WHEN COALESCE(inv.qty, 0) > 0 THEN 1 ELSE 0 END) as con_stock,
                SUM(CASE WHEN COALESCE(inv.exh, 0) > 0 THEN 1 ELSE 0 END) as exhibicion,
                SUM(CASE WHEN COALESCE(inv.bod, 0) > 0 THEN 1 ELSE 0 END) as bodega')
            ->first();

        return $this->success([
            'con_stock' => (int) ($row->con_stock ?? 0),
            'exhibicion' => (int) ($row->exhibicion ?? 0),
            'bodega' => (int) ($row->bodega ?? 0),
            'todos' => (int) ($row->todos ?? 0),
            'store_id' => $storeId,
        ]);
    }

    /**
     * GET /products/{product}
     */
    public function show(Product $product): JsonResponse
    {
        $product->load(['category', 'categories:product_categories.id,name', 'supplier', 'price', 'images', 'paymentMethod', 'activePromotions', 'preloadedBy:id,name'])
                ->loadSum('inventory', 'quantity');

        return $this->success(new ProductResource($product));
    }

    /**
     * Ids de categoría del request (categorías múltiples, 2026-08-17):
     * `category_ids[]` manda; si no viene, `category_id` (clientes viejos)
     * equivale a [category_id]; null/'' → sin categorías.
     *
     * @return array<int, int>
     */
    public static function categoryIdsFrom(Request $request): array
    {
        if ($request->has('category_ids')) {
            $ids = $request->input('category_ids');

            return is_array($ids) ? array_values(array_map('intval', array_filter($ids, fn ($v) => $v !== null && $v !== ''))) : [];
        }
        $single = $request->input('category_id');

        return $single !== null && $single !== '' ? [(int) $single] : [];
    }

    /**
     * POST /products
     *
     * Body:
     * {
     *   name, sku, barcode?, description?, category_id?, cost?, active?,
     *   prices?: { price_1, price_2, price_3, price_4, price_5 },
     *   allow_cash?, allow_card?
     * }
     */
    public function store(StoreProductRequest $request): JsonResponse
    {
        $product = DB::transaction(function () use ($request) {
            $payload = $request->only([
                'name', 'sku', 'barcode', 'description', 'supplier_id', 'cost', 'active',
            ]);
            // product_type opcional — admin de mangas lo manda como 'manga'.
            // Default 'product' viene del modelo.
            if ($request->filled('product_type')) {
                $payload['product_type'] = $request->get('product_type');
            }
            $product = Product::create($payload);

            // Categorías múltiples (2026-08-17): category_ids[] es la fuente;
            // category_id solo (clientes viejos) equivale a [category_id].
            $product->syncCategories(self::categoryIdsFrom($request));

            self::syncPrices($product, $request->input('prices', []));
            $this->syncPaymentMethod($product, $request);
            $this->syncMangaDetails($product, $request);

            // Precargado rápido (2026-12-04): solo admin; de otro rol se ignora.
            if (PreloadedProduct::requested($request)) {
                PreloadedProduct::mark($product, $request->user());
            }

            return $product;
        });

        $product->load(['category', 'categories:product_categories.id,name', 'supplier', 'price', 'images', 'paymentMethod', 'mangaDetails', 'activePromotions', 'preloadedBy:id,name'])
                ->loadSum('inventory', 'quantity');

        SystemLog::write(
            action: 'product.created',
            description: "Producto creado: {$product->name} (SKU: {$product->sku})",
            entityType: 'product',
            entityId: $product->id,
            meta: [
                'sku'         => $product->sku,
                'name'        => $product->name,
                'category_id' => $product->category_id,
                'cost'        => $product->cost,
            ] + ($product->preloaded_at !== null ? ['preloaded' => true] : []),
        );

        return $this->success(new ProductResource($product), 'Producto creado', 201);
    }

    /**
     * PUT /products/{product}
     *
     * Misma estructura que POST. Solo enviar los campos a modificar.
     */
    public function update(UpdateProductRequest $request, Product $product): JsonResponse
    {
        if ($resp = $this->adminOrManagerGateError()) {
            return $resp;
        }

        // Snapshot ANTES de mutar — para construir el diff en el log.
        $before = $product->only(['name', 'sku', 'barcode', 'description', 'category_id', 'supplier_id', 'cost', 'active', 'product_type']);
        $beforeExtra = ProductAuditSnapshot::take($product);

        $bundlesCost = DB::transaction(function () use ($request, $product) {
            $payload = $request->only([
                'name', 'sku', 'barcode', 'description', 'supplier_id', 'cost', 'active',
            ]);
            if ($request->filled('product_type')) {
                $payload['product_type'] = $request->get('product_type');
            }
            $product->update($payload);

            // Si es pieza de algún paquete, el costo del paquete la sigue (2026-10-14).
            $bundlesCost = $product->wasChanged('cost') ? BundleCost::syncForComponents([$product->id]) : [];

            // Solo si el cliente mandó categorías (category_ids o category_id);
            // un PUT parcial sin ellas las conserva.
            if ($request->has('category_ids') || $request->has('category_id')) {
                $product->syncCategories(self::categoryIdsFrom($request));
            }

            if ($request->has('prices')) {
                self::syncPrices($product, $request->input('prices', []));
            }

            if ($request->hasAny(['allow_cash', 'allow_card'])) {
                $this->syncPaymentMethod($product, $request);
            }

            $this->syncMangaDetails($product, $request);

            return $bundlesCost;
        });

        // Precargado (2026-12-04): si con esta edición ya tiene precio y stock,
        // la marca se quita sola. Solo viaja a la base si está marcado.
        if ($product->preloaded_at !== null && PreloadedProduct::settle($product->id, $product->name)) {
            $product->forceFill(['preloaded_at' => null, 'preloaded_by' => null])->syncOriginal();
        }

        $product->load(['category', 'categories:product_categories.id,name', 'supplier', 'price', 'images', 'paymentMethod', 'mangaDetails', 'preloadedBy:id,name'])
                ->loadSum('inventory', 'quantity');

        // Diff: solo campos que cambiaron, con {old, new}. Desde 2026-10-29
        // incluye precios (`prices.price_N`), métodos de pago (`payment.*`) y
        // categorías (`categories`); sin cambio real no se escribe log.
        $after = $product->only(array_keys($before));
        $changes = [];
        foreach ($before as $field => $oldValue) {
            $newValue = $after[$field] ?? null;
            if ($oldValue != $newValue) {
                $changes[$field] = ['old' => $oldValue, 'new' => $newValue];
            }
        }
        $changes += ProductAuditSnapshot::diff($beforeExtra, ProductAuditSnapshot::take($product));
        if (! empty($changes)) {
            SystemLog::write(
                action: 'product.updated',
                description: "Producto editado: {$product->name} (SKU: {$product->sku})",
                entityType: 'product',
                entityId: $product->id,
                meta: ['changes' => $changes] + ($bundlesCost !== [] ? ['bundles_cost' => $bundlesCost] : []),
            );
        }

        return $this->success(new ProductResource($product), 'Producto actualizado');
    }

    /**
     * Upsert de detalles específicos de manga (volume_number, editorial, genre).
     * Solo aplica si product_type === 'manga' y el request trae el sub-objeto.
     */
    private function syncMangaDetails(Product $product, $request): void
    {
        if ($product->product_type !== Product::TYPE_MANGA) {
            return;
        }
        if (! $request->hasAny(['manga_details', 'volume_number', 'editorial', 'genre'])) {
            return;
        }

        $details = $request->input('manga_details', []);
        // Aceptar tanto `manga_details: {...}` como campos flat al top-level
        // (para compatibilidad con el formulario actual de MangaEditModal).
        $payload = [
            'volume_number' => $details['volume_number'] ?? $request->input('volume_number'),
            'editorial'     => $details['editorial']     ?? $request->input('editorial'),
            'genre'         => $details['genre']         ?? $request->input('genre'),
        ];

        \App\Models\ProductMangaDetail::updateOrCreate(
            ['product_id' => $product->id],
            $payload,
        );
    }

    // ─── Destroy ──────────────────────────────────────────────────────────────

    /**
     * DELETE /products/{product}
     *
     * Elimina el producto del catálogo. Las VENTAS ya no bloquean (Joel
     * 2026-08-18): `sale_items` conserva el snapshot nombre/SKU/precio/costo
     * (ADR-015) y su `product_id` queda NULL (flag "producto eliminado") —
     * el historial, los reportes y el ticket siguen completos. Solo bloquean
     * los APARTADOS (FK restrict: son un contrato vivo ligado al producto).
     */
    public function destroy(DeleteProductRequest $request, Product $product, ProductDeletionService $deletion): JsonResponse
    {
        // Eliminar = permiso de ver costo (admin o gerente con can_view_cost).
        if ($resp = $this->canDeleteProductsError()) {
            return $resp;
        }

        $productSnapshot = ['id' => $product->id, 'name' => $product->name, 'sku' => $product->sku];

        // Bloqueos (apartados, componente de paquete, paquete armado) y el
        // cross-check `expected` de la vista previa viven en el servicio
        // (2026-10-09). Un DomainException es un 422 con el mensaje tal cual.
        try {
            $result = $deletion->delete($product, $request->user(), force: false, expected: $request->expected());
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }
        $salesCount = $result['sales_kept'];

        SystemLog::write(
            action: 'product.deleted',
            description: "Producto eliminado: {$productSnapshot['name']} (SKU: {$productSnapshot['sku']})",
            entityType: 'product',
            entityId: $productSnapshot['id'],
            meta: ['mode' => 'soft', 'snapshot' => $productSnapshot, 'sales_kept' => $salesCount, 'audit' => $result['audit']],
        );

        return $this->success(null, $salesCount > 0
            ? "Producto eliminado. Sus {$salesCount} venta(s) quedan en el historial y reportes."
            : 'Producto eliminado.');
    }

    /**
     * Congela el snapshot en las líneas de venta que aún no lo tengan (ventas
     * pre-migración), protege las promos generales compartidas y borra el
     * producto. Devuelve cuántas líneas de venta lo referencian (quedan con
     * product_id NULL — nullOnDelete). Lo llama
     * ProductDeletionService::delete (productos y tomos) y BundleService::delete.
     */
    public static function snapshotAndDelete(Product $product): int
    {
        return DB::transaction(function () use ($product) {
            $salesCount = DB::table('sale_items')->where('product_id', $product->id)->count();

            DB::table('sale_items')
                ->where('product_id', $product->id)
                ->whereNull('product_name')
                ->update(['product_name' => $product->name, 'product_sku' => $product->sku]);

            // FK legacy product_id de promos es cascadeOnDelete: sin el
            // null-out, borrar el producto original mataría una promo general
            // asignada a otros productos (mismo cinturón que forceDestroy).
            DB::table('product_promotions')
                ->where('product_id', $product->id)
                ->update(['product_id' => null]);

            $product->delete();

            return $salesCount;
        });
    }

    /**
     * GET /products/{product}/delete-preview
     *
     * Vista previa antes de eliminar (2026-10-09): stock por tienda, ventas,
     * apartados, preventas, traslados, paquetes, promos, avisos y bloqueos.
     * Mismo gate que el DELETE. Sirve también para tomos (mismo modelo).
     */
    public function deletePreview(Request $request, Product $product, ProductDeletionService $deletion): JsonResponse
    {
        if ($resp = $this->canDeleteProductsError()) {
            return $resp;
        }

        return $this->success($deletion->preview($product, $request->user()));
    }

    /**
     * DELETE /products/{product}/force
     * Elimina el producto sin importar ventas ni apartados (borra los apartados).
     */
    public function forceDestroy(DeleteProductRequest $request, Product $product, ProductDeletionService $deletion): JsonResponse
    {
        // Borrado TOTAL (mata apartados): solo admin.
        if ($resp = $this->adminOnlyError()) {
            return $resp;
        }

        $productSnapshot = ['id' => $product->id, 'name' => $product->name, 'sku' => $product->sku];

        try {
            $result = $deletion->delete($product, $request->user(), force: true, expected: $request->expected());
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        SystemLog::write(
            action: 'product.force_deleted',
            description: "Producto eliminado forzosamente: {$productSnapshot['name']} (SKU: {$productSnapshot['sku']})",
            entityType: 'product',
            entityId: $productSnapshot['id'],
            meta: ['mode' => 'force', 'snapshot' => $productSnapshot, 'sales_kept' => $result['sales_kept'], 'audit' => $result['audit']],
        );

        return $this->success(null, 'Producto eliminado forzosamente.');
    }

    // ─── Images ───────────────────────────────────────────────────────────────

    /**
     * POST /products/{product}/images/upload
     * Sube un archivo de imagen y lo asocia al producto.
     * Body: multipart/form-data con campo "image"
     */
    public function uploadImage(Request $request, Product $product): JsonResponse
    {
        $request->validate([
            'image' => ['required', 'file', 'image', 'max:5120'],
        ]);

        // Usa el disco por default: 'gcs' en prod (deploy.sh inyecta FILESYSTEM_DISK=gcs),
        // 'public' en local (sin credenciales GCP) — el dev solo necesita storage:link.
        try {
            $path = $request->file('image')->store("products/{$product->id}");
        } catch (\Throwable $e) {
            \Log::error('Image upload failed', [
                'disk'  => config('filesystems.default'),
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);
            return $this->error('Error al subir imagen: ' . $e->getMessage(), 500);
        }

        if ($path === false) {
            return $this->error('No se pudo guardar la imagen en el almacenamiento.', 500);
        }

        $image = ProductImage::create([
            'product_id' => $product->id,
            'image_path' => $path,
            'sort_order' => 0,
        ]);

        return $this->success([
            'id'         => $image->id,
            'image_path' => $path,
            'url'        => $image->url,
        ], 'Imagen subida.', 201);
    }

    /**
     * POST /products/{product}/images
     * Agrega una imagen al producto.
     *
     * Body: { image_path: "...", sort_order?: 0 }
     */
    public function addImage(Request $request, Product $product): JsonResponse
    {
        $data = $request->validate([
            'image_path' => ['required', 'string', 'max:500'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
        ]);

        $image = ProductImage::create([
            'product_id' => $product->id,
            'image_path' => $data['image_path'],
            'sort_order' => $data['sort_order'] ?? 0,
        ]);

        return $this->success([
            'id'         => $image->id,
            'image_path' => $image->image_path,
            'sort_order' => $image->sort_order,
        ], 'Imagen añadida.', 201);
    }

    /**
     * DELETE /products/{product}/images/{image}
     */
    public function removeImage(Product $product, ProductImage $image): JsonResponse
    {
        if ($image->product_id !== $product->id) {
            return $this->error('La imagen no pertenece a este producto.', 403);
        }

        Storage::delete($image->image_path);
        $image->delete();

        return $this->success(null, 'Imagen eliminada.');
    }

    /**
     * GET /products/{product}/image-base64
     * Primera imagen del producto como data-URL base64. Para el banner de promo:
     * el export a PNG (canvas) necesita bytes same-origin — la URL pública de
     * GCS sin CORS taintéa el canvas. Sin SSRF: el path sale de la BD.
     */
    public function imageBase64(Product $product): JsonResponse
    {
        $image = $product->images()->orderBy('sort_order')->first();
        if (! $image || ! $image->image_path || $image->image_path === '0') {
            return $this->error('El producto no tiene imagen.', 404);
        }

        try {
            $bytes = Storage::get($image->image_path);
        } catch (\Throwable) {
            $bytes = null;
        }
        if ($bytes === null) {
            return $this->error('No se pudo leer la imagen.', 404);
        }

        $ext = strtolower(pathinfo($image->image_path, PATHINFO_EXTENSION));
        $mime = match ($ext) {
            'png'         => 'image/png',
            'webp'        => 'image/webp',
            'gif'         => 'image/gif',
            default       => 'image/jpeg',
        };

        return $this->success([
            'data_url' => "data:{$mime};base64," . base64_encode($bytes),
        ]);
    }

    /**
     * PUT /products/{product}/images/reorder
     * Reordena imágenes. Body: { "order": [{ id: 1, sort_order: 0 }, ...] }
     */
    public function reorderImages(Request $request, Product $product): JsonResponse
    {
        $request->validate([
            'order'              => ['required', 'array', 'min:1'],
            'order.*.id'         => ['required', 'integer'],
            'order.*.sort_order' => ['required', 'integer', 'min:0'],
        ]);

        DB::transaction(function () use ($request, $product) {
            foreach ($request->input('order') as $item) {
                ProductImage::where('id', $item['id'])
                    ->where('product_id', $product->id)
                    ->update(['sort_order' => $item['sort_order']]);
            }
        });

        $product->load('images');

        return $this->success(
            $product->images->map(fn ($img) => ['id' => $img->id, 'image_path' => $img->image_path, 'sort_order' => $img->sort_order]),
            'Imágenes reordenadas.'
        );
    }

    // ─── Store Prices ─────────────────────────────────────────────────────────

    /**
     * GET /products/{product}/store-prices
     * Lista los precios por tienda para este producto.
     */
    public function storePrices(Product $product): JsonResponse
    {
        $prices = ProductStorePrice::with('store')
            ->where('product_id', $product->id)
            ->get()
            ->groupBy('store_id')
            ->map(function ($rows, $storeId) {
                $store = $rows->first()->store;
                $levels = $rows->mapWithKeys(fn ($r) => ["price_{$r->price_level}" => $r->price]);

                return [
                    'store_id'   => $storeId,
                    'store_name' => $store?->name,
                    'prices'     => $levels,
                ];
            })
            ->values();

        return $this->success($prices);
    }

    /**
     * PUT /products/{product}/store-prices/{store}
     * Upsert de precios por tienda. Enviar solo los niveles a modificar.
     *
     * Body: { "price_1": 150, "price_2": 130, ... }
     */
    public function updateStorePrices(Request $request, Product $product, Store $store): JsonResponse
    {
        // Solo admin/gerente editan precios, y un gerente SOLO los de su tienda.
        if ($resp = $this->adminOrManagerGateError()) {
            return $resp;
        }
        if ($resp = $this->storeScopeError($request, $store->id)) {
            return $resp;
        }

        $data = $request->validate([
            'price_1' => ['nullable', 'numeric', 'min:0'],
            'price_2' => ['nullable', 'numeric', 'min:0'],
            'price_3' => ['nullable', 'numeric', 'min:0'],
            'price_4' => ['nullable', 'numeric', 'min:0'],
            'price_5' => ['nullable', 'numeric', 'min:0'],
        ]);

        $oldPrices = $this->storePriceLevels($product, $store);

        DB::transaction(function () use ($data, $product, $store) {
            foreach ($data as $key => $value) {
                $level = (int) str_replace('price_', '', $key);

                if ($value === null) {
                    ProductStorePrice::where('product_id', $product->id)
                        ->where('store_id', $store->id)
                        ->where('price_level', $level)
                        ->delete();
                } else {
                    ProductStorePrice::updateOrCreate(
                        ['product_id' => $product->id, 'store_id' => $store->id, 'price_level' => $level],
                        ['price'      => $value]
                    );
                }
            }
        });

        // Return updated store prices for this store
        $prices = $this->storePriceLevels($product, $store);

        if ($prices !== $oldPrices) {
            SystemLog::write(
                action: 'product.store_price_updated',
                description: "Precio por tienda actualizado: {$product->name} en {$store->name}",
                entityType: 'product',
                entityId: $product->id,
                meta: [
                    'store_id'   => $store->id,
                    'store_name' => $store->name,
                    'old'        => $oldPrices,
                    'new'        => $prices,
                ],
            );
        }

        return $this->success([
            'store_id'   => $store->id,
            'store_name' => $store->name,
            'prices'     => $prices,
        ], 'Precios por tienda actualizados.');
    }

    /**
     * DELETE /products/{product}/store-prices/{store}
     * Elimina todos los overrides de precio para una tienda.
     */
    public function removeStorePrices(Request $request, Product $product, Store $store): JsonResponse
    {
        if ($resp = $this->adminOrManagerGateError()) {
            return $resp;
        }
        if ($resp = $this->storeScopeError($request, $store->id)) {
            return $resp;
        }

        $oldPrices = $this->storePriceLevels($product, $store);

        ProductStorePrice::where('product_id', $product->id)
            ->where('store_id', $store->id)
            ->delete();

        if ($oldPrices !== []) {
            SystemLog::write(
                action: 'product.store_price_removed',
                description: "Precio por tienda eliminado: {$product->name} en {$store->name}",
                entityType: 'product',
                entityId: $product->id,
                meta: [
                    'store_id'   => $store->id,
                    'store_name' => $store->name,
                    'old'        => $oldPrices,
                    'new'        => [],
                ],
            );
        }

        return $this->success(null, 'Precios por tienda eliminados. Se usarán los precios base.');
    }

    /**
     * Niveles de precio override de un producto en una tienda, como
     * `['price_1' => 150.0, ...]` ordenados por nivel (para respuesta y log).
     *
     * @return array<string, float>
     */
    private function storePriceLevels(Product $product, Store $store): array
    {
        return ProductStorePrice::where('product_id', $product->id)
            ->where('store_id', $store->id)
            ->orderBy('price_level')
            ->get()
            ->mapWithKeys(fn ($r) => ["price_{$r->price_level}" => (float) $r->price])
            ->all();
    }

    // ─── Helpers privados ─────────────────────────────────────────────────────

    /** Público/estático desde 2026-10-07: BundleService lo reutiliza para los paquetes. */
    public static function syncPrices(Product $product, array $prices): void
    {
        if (empty($prices)) {
            return;
        }

        $product->price()->updateOrCreate(
            ['product_id' => $product->id],
            [
                'price_1' => $prices['price_1'] ?? null,
                'price_2' => $prices['price_2'] ?? null,
                'price_3' => $prices['price_3'] ?? null,
                'price_4' => $prices['price_4'] ?? null,
                'price_5' => $prices['price_5'] ?? null,
            ]
        );
    }

    private function syncPaymentMethod(Product $product, Request $request): void
    {
        $data = array_filter([
            'allow_cash' => $request->input('allow_cash'),
            'allow_card' => $request->input('allow_card'),
        ], fn ($v) => $v !== null);

        if (empty($data)) {
            return;
        }

        $product->paymentMethod()->updateOrCreate(
            ['product_id' => $product->id],
            $data
        );
    }
}
