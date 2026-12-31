<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StorePreSaleCatalogRequest;
use App\Http\Requests\UpdatePreSaleCatalogRequest;
use App\Http\Requests\UpdatePreSaleCatalogStatusRequest;
use App\Http\Resources\PreSaleCatalogResource;
use App\Models\PreSaleCatalog;
use App\Models\PreSaleOrder;
use App\Models\PreSaleOrderItem;
use App\Models\PreSaleOrderLog;
use App\Services\PreSaleCatalogCancellationService;
use App\Support\PreSaleAudit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PreSaleCatalogsController extends Controller
{
    /**
     * GET /pre-sale-catalogs
     *
     * Query params: status, category_id, supplier_id, per_page
     */
    public function index(Request $request): JsonResponse
    {
        $query = PreSaleCatalog::with([
            'category', 'supplier', 'product',
            'orderItems',
            // Nested order.store_id necesario para calcular reservados por tienda
            // sin N+1 al renderizar reserved_by_store en el resource.
            'activeOrderItems.order:id,store_id',
            'soldOrderItems', 'deliveredOrderItems.order:id,store_id', 'storeLimits',
        ])
            ->when($request->filled('status'),      fn ($q) => $q->where('status',      $request->status))
            ->when($request->filled('category_id'), fn ($q) => $q->where('category_id', $request->category_id))
            ->when($request->filled('supplier_id'), fn ($q) => $q->where('supplier_id', $request->supplier_id))
            ->latest();

        $perPage = min((int) ($request->per_page ?? 25), 500);
        $results = $query->paginate($perPage);

        return $this->success([
            'data'       => PreSaleCatalogResource::collection($results->items()),
            'pagination' => [
                'total'        => $results->total(),
                'per_page'     => $results->perPage(),
                'current_page' => $results->currentPage(),
                'last_page'    => $results->lastPage(),
            ],
        ]);
    }

    /**
     * POST /pre-sale-catalogs
     *
     * Admin crea un nuevo catálogo de preventa.
     * Por defecto status = draft hasta que admin lo publique.
     */
    public function store(StorePreSaleCatalogRequest $request): JsonResponse
    {
        if (!$request->user()->hasRole('admin') && !$request->user()->hasRole('gerente')) {
            return $this->error('Sin permisos para gestionar catálogos.', 403);
        }

        $data = $request->validated();

        $catalog = PreSaleCatalog::create([
            'product_name'    => $data['product_name'],
            'category_id'     => $data['category_id'] ?? null,
            'supplier_id'     => $data['supplier_id'] ?? null,
            'product_id'      => $data['product_id'] ?? null,
            'created_by'      => $request->user()->id,
            'cost'            => $data['cost'] ?? null,
            'margin_percent'  => $data['margin_percent'] ?? null,
            'price_1'         => $data['price_1'],
            'price_2'         => $data['price_2'] ?? null,
            'price_3'         => $data['price_3'] ?? null,
            'price_4'         => $data['price_4'] ?? null,
            'price_5'         => $data['price_5'] ?? null,
            'advance_payment'    => $data['advance_payment'] ?? 0,
            'preorder_limit'     => $data['preorder_limit'] ?? null,
            'limit_per_customer' => $data['limit_per_customer'] ?? null,
            'arrival_date'    => $data['arrival_date'] ?? null,
            'pickup_deadline' => $data['pickup_deadline'] ?? null,
            'status'          => $data['status'] ?? PreSaleCatalog::STATUS_DRAFT,
        ]);

        $this->syncStoreLimits($catalog, $data['store_limits'] ?? null, $this->storeLimitScope($request));
        PreSaleAudit::created($catalog, $request->user()->id);

        return $this->success(
            new PreSaleCatalogResource($catalog->load(['category', 'supplier', 'product', 'createdBy', 'storeLimits'])),
            201
        );
    }

    /**
     * Sync de límites por tienda. Recibe array [{store_id, limit_qty}, ...]
     * o null para no tocar. Array vacío [] borra todos los límites
     * (vuelve a usar el preorder_limit global).
     *
     * Cuando `$restrictToStoreId` está presente (gerente), SOLO se toca esa
     * tienda: las asignaciones de otras sucursales se preservan intactas y se
     * ignora cualquier store_id ajeno en el payload. Así el gerente puede
     * gestionar el catálogo igual que un admin pero sin alterar (ni ver wipear)
     * el stock de tiendas que no son la suya.
     */
    private function syncStoreLimits(PreSaleCatalog $catalog, ?array $limits, ?int $restrictToStoreId = null): void
    {
        if ($limits === null) return;

        if ($restrictToStoreId !== null) {
            $mine = collect($limits)->first(fn ($l) => (int) $l['store_id'] === $restrictToStoreId);
            $catalog->storeLimits()->where('store_id', $restrictToStoreId)->delete();
            if ($mine !== null) {
                $catalog->storeLimits()->create([
                    'store_id'  => $restrictToStoreId,
                    'limit_qty' => (int) $mine['limit_qty'],
                ]);
            }
            return;
        }

        // Admin: replace-all de todas las tiendas.
        $catalog->storeLimits()->delete();
        foreach ($limits as $l) {
            $catalog->storeLimits()->create([
                'store_id'  => (int) $l['store_id'],
                'limit_qty' => (int) $l['limit_qty'],
            ]);
        }
    }

    /**
     * Tienda a la que se restringe la asignación de stock por sucursal.
     * null para admin (puede tocar todas), store_id propio para gerente.
     */
    private function storeLimitScope(Request $request): ?int
    {
        $user = $request->user();
        if ($user->hasRole('admin')) return null;
        if ($user->hasRole('gerente')) return $user->store_id ? (int) $user->store_id : -1;
        return null;
    }

    /**
     * GET /pre-sale-catalogs/{id}
     */
    public function show(int $id): JsonResponse
    {
        $catalog = PreSaleCatalog::with(['category', 'supplier', 'product', 'createdBy', 'orderItems', 'activeOrderItems', 'storeLimits'])
            ->findOrFail($id);

        return $this->success(new PreSaleCatalogResource($catalog));
    }

    /**
     * GET /pre-sale-catalogs/{id}/customer-usage?customer_id=X&store_id=Y
     *
     * Cuántas unidades de este catálogo ya tiene el cliente (identidad amplia)
     * EN ESA TIENDA y cuál es el límite por cliente. Lo usa Caja para
     * avisar/bloquear al asignar el cliente, ANTES de cobrar. La misma regla se
     * enforce en PreSaleOrderService::assertCapacity.
     *
     * Sin `store_id` (bundle viejo de la PWA) usa la tienda del usuario.
     */
    public function customerUsage(\Illuminate\Http\Request $request, int $id): JsonResponse
    {
        $request->validate(['store_id' => ['nullable', 'integer']]);
        $storeId = $request->filled('store_id')
            ? (int) $request->query('store_id')
            : $request->user()?->store_id;
        if ($storeId !== null && ($resp = $this->storeScopeError($request, $storeId))) {
            return $resp;
        }

        $catalog    = PreSaleCatalog::findOrFail($id);
        $customerId = (int) $request->query('customer_id');
        $customer   = \App\Models\Customer::find($customerId);
        if (!$customer) {
            return $this->error('Cliente no encontrado.', 404);
        }

        $limit = $catalog->limit_per_customer; // null = sin límite
        $used  = $catalog->reservedCountForCustomer($customer, $storeId !== null ? (int) $storeId : null);

        return $this->success([
            'catalog_id'  => $catalog->id,
            'customer_id' => $customerId,
            'limit'       => $limit,
            'used'        => $used,
            'remaining'   => $limit === null ? null : max(0, $limit - $used),
        ]);
    }

    /**
     * PATCH /pre-sale-catalogs/{id}
     *
     * Admin o gerente edita campos del catálogo.
     * No cambia el status (usar /status para eso).
     */
    public function update(UpdatePreSaleCatalogRequest $request, int $id): JsonResponse
    {
        if (!$request->user()->hasRole('admin') && !$request->user()->hasRole('gerente')) {
            return $this->error('Sin permisos para gestionar catálogos.', 403);
        }

        $catalog = PreSaleCatalog::findOrFail($id);

        $data = $request->validated();
        // Once merchandise has arrived (or later), the preorder limit is frozen
        if (in_array($catalog->status, [PreSaleCatalog::STATUS_ARRIVED, PreSaleCatalog::STATUS_CLOSED, PreSaleCatalog::STATUS_CANCELLED])) {
            unset($data['preorder_limit'], $data['limit_per_customer'], $data['store_limits']);
        }
        // Quien no puede ver costos recibe `cost` y `margin_percent` en null (Resource)
        // y el formulario los regresa vacíos al guardar cualquier otro cambio. Ese vacío
        // significa «no lo veo», no «bórralo» (2026-12-30: así se quedó sin costo una
        // preventa ya llegada y Caja no dejó cobrar sus folios). Si teclea un monto, sí
        // se guarda. Va aquí y no solo en la web: hay PCs con la versión anterior abierta.
        if (! $request->user()->canViewCost()) {
            foreach (['cost', 'margin_percent'] as $hidden) {
                if ((float) ($data[$hidden] ?? 0) <= 0) {
                    unset($data[$hidden]);
                }
            }
        }
        $storeLimits = $data['store_limits'] ?? null;
        unset($data['store_limits']);
        $costChanged = array_key_exists('cost', $data)
            && (float) ($data['cost'] ?? 0) !== (float) ($catalog->cost ?? 0);
        $before = PreSaleAudit::snapshot($catalog);
        $catalog->update($data);
        $this->syncStoreLimits($catalog, $storeLimits, $this->storeLimitScope($request));
        PreSaleAudit::updated($catalog, $before, $request->user()->id);

        // Re-snap del costo a las partidas ABIERTAS (ADR-015 bis).
        // En preventa la mercancía NO está comprada al crear el folio, así que el
        // costo congelado en ese momento suele ser NULL/0 — congelar ahí es congelar
        // un vacío. Por eso el costo se propaga a las partidas mientras el folio
        // siga abierto, y queda fijo en cuanto se entrega (delivered NO se toca).
        if ($costChanged) {
            $touched = PreSaleOrderItem::where('pre_sale_catalog_id', $catalog->id)
                ->where('status', '!=', PreSaleOrderItem::STATUS_DELIVERED)
                ->update(['cost' => $catalog->cost]);
            if ($touched > 0) {
                \Log::info('Pre-sale cost re-snap', [
                    'catalog_id' => $catalog->id,
                    'cost'       => $catalog->cost,
                    'items'      => $touched,
                    'user_id'    => $request->user()->id,
                ]);
            }
        }

        return $this->success(
            new PreSaleCatalogResource($catalog->load(['category', 'supplier', 'product', 'createdBy', 'orderItems', 'activeOrderItems', 'soldOrderItems', 'deliveredOrderItems.order:id,store_id', 'storeLimits']))
        );
    }

    /**
     * POST /pre-sale-catalogs/{id}/image
     *
     * Sube una imagen para el catálogo de preventa. Reusa el patrón de productos:
     * mismo disco default (gcs en prod, public en local), borra la imagen previa
     * si existía, y devuelve el image_url listo para usar.
     * Body: multipart/form-data con campo "image" (max 5MB, tipos image/*).
     */
    public function uploadImage(\Illuminate\Http\Request $request, int $id): JsonResponse
    {
        if (!$request->user()->hasRole('admin') && !$request->user()->hasRole('gerente')) {
            return $this->error('Sin permisos para gestionar catálogos.', 403);
        }

        $request->validate([
            'image' => ['required', 'file', 'image', 'max:5120'],
        ]);

        $catalog = PreSaleCatalog::findOrFail($id);

        // Borrar imagen previa (si existía) para no dejar huérfanos en el bucket.
        if ($catalog->image_path) {
            try { \Storage::delete($catalog->image_path); } catch (\Throwable) { /* ignore */ }
        }

        try {
            $path = $request->file('image')->store("pre-sale-catalogs/{$catalog->id}");
        } catch (\Throwable $e) {
            \Log::error('Pre-sale catalog image upload failed', [
                'disk'  => config('filesystems.default'),
                'error' => $e->getMessage(),
            ]);
            return $this->error('Error al subir imagen: ' . $e->getMessage(), 500);
        }

        if ($path === false) {
            return $this->error('No se pudo guardar la imagen en el almacenamiento.', 500);
        }

        $catalog->update(['image_path' => $path]);

        return $this->success([
            'id'         => $catalog->id,
            'image_path' => $path,
            'image_url'  => \Storage::url($path),
        ], 'Imagen subida.');
    }

    /**
     * DELETE /pre-sale-catalogs/{id}/image
     * Quita la imagen del catálogo (file + DB).
     */
    public function removeImage(\Illuminate\Http\Request $request, int $id): JsonResponse
    {
        if (!$request->user()->hasRole('admin') && !$request->user()->hasRole('gerente')) {
            return $this->error('Sin permisos para gestionar catálogos.', 403);
        }

        $catalog = PreSaleCatalog::findOrFail($id);
        if ($catalog->image_path) {
            try { \Storage::delete($catalog->image_path); } catch (\Throwable) { /* ignore */ }
            $catalog->update(['image_path' => null]);
        }
        return $this->success(null, 'Imagen eliminada.');
    }

    /**
     * PATCH /pre-sale-catalogs/{id}/status
     *
     * Transiciones válidas:
     *   draft     → published | cancelled
     *   published → arrived | closed | cancelled
     *   arrived   → completed | cancelled
     *   closed    → cancelled
     *
     * arrived:   marca el producto como llegado y pone todos los pedidos
     *            pending de este catálogo en ready.
     * cancelled: pasa por PreSaleCatalogCancellationService (2026-10-09):
     *            cancela los folios abiertos en transacción, respeta `expected`
     *            (lo que el usuario vio en GET cancel-preview) y deja log por
     *            folio + system_log con el preview.
     */
    public function updateStatus(UpdatePreSaleCatalogStatusRequest $request, int $id, PreSaleCatalogCancellationService $cancellation): JsonResponse
    {
        if ($resp = $this->catalogGateError($request)) {
            return $resp;
        }

        $catalog = PreSaleCatalog::findOrFail($id);
        $to      = $request->validated()['status'];

        $allowed = [
            PreSaleCatalog::STATUS_DRAFT      => [PreSaleCatalog::STATUS_PUBLISHED, PreSaleCatalog::STATUS_CANCELLED],
            PreSaleCatalog::STATUS_PUBLISHED   => [PreSaleCatalog::STATUS_ARRIVED, PreSaleCatalog::STATUS_CLOSED, PreSaleCatalog::STATUS_CANCELLED],
            PreSaleCatalog::STATUS_ARRIVED     => [PreSaleCatalog::STATUS_COMPLETED, PreSaleCatalog::STATUS_CANCELLED],
            PreSaleCatalog::STATUS_CLOSED      => [PreSaleCatalog::STATUS_CANCELLED],
            PreSaleCatalog::STATUS_CANCELLED   => [],
            PreSaleCatalog::STATUS_COMPLETED   => [],
        ];

        if (!in_array($to, $allowed[$catalog->status] ?? [])) {
            return $this->error(
                "Transición no permitida: {$catalog->status} → {$to}.",
                422
            );
        }

        // Candado de costo en la PUERTA DE ENTRADA (etapa 3).
        // "Producto llegó" significa que la mercancía ya está física y ya se pagó
        // al proveedor: aquí el costo real ya se conoce. Exigirlo aquí evita que
        // los folios pasen a "listo para liquidar" arrastrando un costo vacío.
        // Se exige costo MAYOR A 0: un 0 en reportes hace que toda la venta cuente
        // como utilidad, y no vale la pena distinguir "regalo" de "olvido".
        if ($to === PreSaleCatalog::STATUS_ARRIVED && (float) ($catalog->cost ?? 0) <= 0) {
            return $this->error(
                "No se puede marcar \"{$catalog->product_name}\" como llegado: "
                . 'falta capturar el costo real del producto (pestaña Precios → Costo).',
                422
            );
        }

        if ($to === PreSaleCatalog::STATUS_CANCELLED) {
            try {
                $cancellation->cancel($catalog, $request->user(), $request->expected());
            } catch (\DomainException $e) {
                return $this->error($e->getMessage(), 422);
            }

            return $this->success(new PreSaleCatalogResource($catalog->fresh()->load(self::STATUS_RELATIONS)));
        }

        $from = $catalog->status;
        $catalog->update(['status' => $to]);

        // "Llegó" pasa a LISTO los folios pendientes del catálogo, uno por uno,
        // para dejar su log en `pre_sale_order_logs` (antes era un update masivo
        // sin rastro: folios en "listo" cuyo historial solo decía "pending").
        $ordersReady = [];
        if ($to === PreSaleCatalog::STATUS_ARRIVED) {
            $orderIds = \DB::table('pre_sale_order_items')
                ->where('pre_sale_catalog_id', $catalog->id)
                ->pluck('pre_sale_order_id')
                ->unique();

            \DB::transaction(function () use ($orderIds, $catalog, $request, &$ordersReady) {
                $pending = PreSaleOrder::whereIn('id', $orderIds)
                    ->where('status', PreSaleOrder::STATUS_PENDING)
                    ->lockForUpdate()
                    ->get();
                foreach ($pending as $order) {
                    $order->update(['status' => PreSaleOrder::STATUS_READY]);
                    PreSaleOrderLog::create([
                        'pre_sale_order_id' => $order->id,
                        'user_id'           => $request->user()->id,
                        'from_status'       => PreSaleOrder::STATUS_PENDING,
                        'to_status'         => PreSaleOrder::STATUS_READY,
                        'notes'             => "Llegó «{$catalog->product_name}» — folio listo para liquidar.",
                    ]);
                    $ordersReady[] = $order->id;
                }
            });
        }
        PreSaleAudit::statusChanged($catalog, $from, $to, $ordersReady, $request->user()->id);

        return $this->success(new PreSaleCatalogResource($catalog->load(self::STATUS_RELATIONS)));
    }

    /**
     * GET /pre-sale-catalogs/{id}/cancel-preview
     *
     * Lo que "Cancelar catálogo" tocaría (2026-10-09): folios por estado,
     * anticipos cobrados, saldo por cobrar, tiendas afectadas, unidades,
     * avisos y bloqueos. Mismo gate que cambiar el estado.
     */
    public function cancelPreview(Request $request, int $id, PreSaleCatalogCancellationService $cancellation): JsonResponse
    {
        if ($resp = $this->catalogGateError($request)) {
            return $resp;
        }

        $catalog = PreSaleCatalog::findOrFail($id);

        return $this->success($cancellation->preview($catalog, $request->user()));
    }

    /** Relaciones que la respuesta del cambio de estado siempre trae. */
    private const STATUS_RELATIONS = ['category', 'supplier', 'product', 'orderItems', 'activeOrderItems', 'soldOrderItems', 'deliveredOrderItems.order:id,store_id'];

    /** Gestionar catálogos (estado, cancelar): admin o gerente. */
    private function catalogGateError(Request $request): ?JsonResponse
    {
        $user = $request->user();
        if (! $user || (! $user->hasRole('admin') && ! $user->hasRole('gerente'))) {
            return $this->error('Sin permisos para gestionar catálogos.', 403);
        }

        return null;
    }
}
