<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreTransferRequest;
use App\Http\Resources\TransferResource;
use App\Models\Product;
use App\Models\Transfer;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\TransferAlertService;
use App\Services\TransferService;
use App\Support\DateRange;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TransferController extends Controller
{
    public function __construct(private readonly TransferService $service) {}

    private const ADMIN_ROLES = ['admin', 'super_admin', 'owner', 'dueño'];

    /** Admin (cualquier variante) ve todas las tiendas; el resto sólo la suya. */
    private function isAdminUser(?User $user): bool
    {
        return $user !== null && $user->hasRole(self::ADMIN_ROLES);
    }

    private function isManagerUser(?User $user): bool
    {
        return $user !== null && $user->hasRole(['gerente', 'manager']);
    }

    /** Aplica el scope al query de transferencias para usuarios no-admin. */
    private function scopeToUserStore($query, ?User $user): void
    {
        if ($this->isAdminUser($user)) {
            return;
        }
        $userId  = $user?->id;
        $storeId = $user?->store_id;
        if (! $userId) {
            $query->whereRaw('1=0');
            return;
        }
        // Ve el traslado si: su tienda es origen/destino, O él lo creó.
        $query->where(function ($q) use ($storeId, $userId) {
            $q->where('user_id', $userId);
            if ($storeId) {
                $q->orWhereHas('fromWarehouse', fn ($w) => $w->where('store_id', $storeId))
                  ->orWhereHas('toWarehouse',   fn ($w) => $w->where('store_id', $storeId));
            }
        });
    }

    /** True si el usuario puede ver/actuar sobre la transferencia indicada. */
    private function canAccessTransfer(Transfer $transfer, ?User $user): bool
    {
        if ($this->isAdminUser($user)) {
            return true;
        }
        if (! $user) {
            return false;
        }
        // El gerente que la creó siempre tiene acceso.
        if ((int) $transfer->user_id === (int) $user->id) {
            return true;
        }
        // También el gerente cuya tienda es origen o destino.
        $storeId = $user->store_id;
        if (! $storeId) {
            return false;
        }
        $transfer->loadMissing(['fromWarehouse', 'toWarehouse']);
        return (int) ($transfer->fromWarehouse?->store_id ?? 0) === (int) $storeId
            || (int) ($transfer->toWarehouse?->store_id   ?? 0) === (int) $storeId;
    }

    /**
     * GET /transfers
     * Filters: from_warehouse_id, to_warehouse_id, status, from (date), to (date), per_page
     */
    public function index(Request $request): JsonResponse
    {
        $query = Transfer::with(['fromWarehouse', 'toWarehouse', 'user', 'items.product.images'])
            ->when($request->filled('from_warehouse_id'), fn ($q) => $q->where('from_warehouse_id', $request->from_warehouse_id))
            ->when($request->filled('to_warehouse_id'),   fn ($q) => $q->where('to_warehouse_id',   $request->to_warehouse_id))
            ->when($request->filled('status'),             fn ($q) => $q->where('status',             $request->status))
            ->when($request->filled('from'),               fn ($q) => $q->where('created_at', '>=', DateRange::fromUtc((string) $request->from)))
            ->when($request->filled('to'),                 fn ($q) => $q->where('created_at', '<=', DateRange::toUtc((string) $request->to)))
            ->latest();

        // RBAC por tienda — gerente/cajero solo ven transferencias que tocan su tienda.
        $this->scopeToUserStore($query, $request->user());

        $perPage = min((int) ($request->per_page ?? 25), 100);
        $results = $query->paginate($perPage);

        return $this->success([
            'data'       => TransferResource::collection($results->items()),
            'pagination' => [
                'total'        => $results->total(),
                'per_page'     => $results->perPage(),
                'current_page' => $results->currentPage(),
                'last_page'    => $results->lastPage(),
            ],
        ]);
    }

    /**
     * POST /transfers
     * Crea el traslado en estado pending. Si lo crea el admin o el gerente de
     * la tienda ORIGEN, SACA las piezas de esa tienda («en tránsito»,
     * 2026-12-07): ya no se venden ahí y entran al destino al dar «Recibir»;
     * sin stock suficiente → 422 y no se crea nada. Si lo pide un gerente de
     * otra tienda queda como solicitud: no le quita stock al origen y todo se
     * mueve al recibir, como antes.
     *
     * Body:
     * {
     *   from_warehouse_id, to_warehouse_id, notes?,
     *   items: [{ product_id, quantity }]
     * }
     */
    public function store(StoreTransferRequest $request): JsonResponse
    {
        // RBAC — flujo 2026-06-11 (alineado a la UI de Ruben):
        // - Solo admin y gerente crean traslados (cajero fuera).
        // - El gerente SOLICITA viendo stock de todas las tiendas: puede usar
        //   cualquier bodega ORIGEN, pero su tienda debe ser origen o destino
        //   (típico: pedir stock de otra sucursal hacia la suya). La solicitud
        //   queda pending hasta que alguien dé «Recibir».
        $user = $request->user();
        if (! $this->isAdminUser($user)) {
            if (! $this->isManagerUser($user)) {
                return $this->error('Solo admin o gerente pueden crear traslados.', 403);
            }
        }

        // Solo quien manda en el stock del origen lo saca al crear: el admin o
        // el gerente de esa tienda. Si no, un gerente dejaría sin stock a otra
        // tienda con solo pedirle un traslado.
        $originStoreId = Warehouse::whereKey($request->integer('from_warehouse_id'))->value('store_id');
        $inTransit = $this->isAdminUser($user)
            || ($user->store_id !== null && $originStoreId !== null && (int) $user->store_id === (int) $originStoreId);

        try {
            $transfer = $this->service->create(
                data:      $request->only(['from_warehouse_id', 'to_warehouse_id', 'notes']),
                itemsData: $request->input('items'),
                userId:    $request->user()->id,
                inTransit: $inTransit,
            );
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        return $this->success(new TransferResource($transfer), 'Traslado creado.', 201);
    }

    /**
     * GET /transfers/{transfer}
     * Incluye items con producto y ambas bodegas.
     */
    public function show(Transfer $transfer): JsonResponse
    {
        $transfer->load(['items.product.images', 'fromWarehouse', 'toWarehouse', 'user']);

        if (! $this->canAccessTransfer($transfer, request()->user())) {
            return $this->error('No tienes acceso a este traslado.', 403);
        }

        return $this->success(new TransferResource($transfer));
    }

    /**
     * GET /transfers/{transfer}/items
     * Alias de show — devuelve solo los ítems.
     */
    public function items(Transfer $transfer): JsonResponse
    {
        if (! $this->canAccessTransfer($transfer, request()->user())) {
            return $this->error('No tienes acceso a este traslado.', 403);
        }

        $transfer->load('items.product.images');

        return $this->success(\App\Http\Resources\TransferItemResource::collection($transfer->items));
    }

    /**
     * GET /products/{product}/incoming-transfers
     * Traslados PENDIENTES que traen este producto hacia la tienda (2026-12-07):
     * aviso al subir stock a mano, para no contar dos veces lo que viene en
     * camino. Gerente y cajero: su tienda (otra → 403; sin tienda → lista
     * vacía). Admin: todas, o la que pida con `store_id`. Solo lectura.
     */
    public function incomingForProduct(Request $request, Product $product, TransferAlertService $alerts): JsonResponse
    {
        $request->validate(['store_id' => ['nullable', 'integer']]);

        $user    = $request->user();
        $isAdmin = $this->isAdminUser($user);
        $storeId = $request->filled('store_id') ? $request->integer('store_id') : null;

        if (! $isAdmin) {
            if ($storeId !== null && ($resp = $this->storeScopeError($request, $storeId))) {
                return $resp;
            }
            $storeId = $user?->store_id !== null ? (int) $user->store_id : null;
            if ($storeId === null) {
                return $this->success([]);
            }
        }

        return $this->success($alerts->incomingFor($product, $storeId));
    }

    /**
     * GET /transfers/{transfer}/receive-preview
     * Antes de «Recibir» (2026-12-07): productos del traslado a los que ya les
     * sumaron stock a mano en la tienda destino desde que se pidió. Es un aviso,
     * no un candado: `complete` no lo revisa. Solo lectura.
     */
    public function receivePreview(Transfer $transfer, TransferAlertService $alerts): JsonResponse
    {
        if (! $this->canAccessTransfer($transfer, request()->user())) {
            return $this->error('No tienes acceso a este traslado.', 403);
        }

        return $this->success(['manual_increases' => $alerts->manualIncreasesFor($transfer)]);
    }

    /**
     * PUT /transfers/{transfer}/complete — "Recibir".
     * Mete las piezas al almacén destino (del origen salieron al crearlo). Un
     * traslado anterior a «en tránsito» (`stock_out_at` NULL) las descuenta del
     * origen en este momento y falla si ya no alcanza el stock.
     *
     * Quién puede completar (2026-10-26): admin siempre; el gerente que creó el
     * traslado; o el gerente de la tienda ORIGEN o DESTINO.
     */
    public function complete(Transfer $transfer): JsonResponse
    {
        $user = request()->user();

        if (! $this->isAdminUser($user)) {
            if (! $this->isManagerUser($user) || ! $this->canAccessTransfer($transfer, $user)) {
                return $this->error('Solo admin o el gerente de la tienda origen o destino pueden completar este traslado.', 403);
            }
        }

        try {
            $transfer = $this->service->complete($transfer, request()->user()->id);
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        return $this->success(new TransferResource($transfer), 'Traslado recibido. Inventario actualizado.');
    }

    /**
     * PUT /transfers/{transfer}/cancel
     * Cancela el traslado (solo si está pending). Las piezas «en tránsito»
     * regresan al almacén de la tienda origen de donde salieron.
     *
     * Quién cancela: admin, el gerente que creó la solicitud y, desde
     * 2026-12-07, el gerente de la tienda ORIGEN (son sus piezas las que
     * quedaron apartadas; antes solo el creador).
     */
    public function cancel(Transfer $transfer): JsonResponse
    {
        $user = request()->user();

        if (! $this->canAccessTransfer($transfer, $user)) {
            return $this->error('No tienes acceso a este traslado.', 403);
        }

        $isManager = $this->isManagerUser($user);
        $isCreatorManager = $isManager && (int) $transfer->user_id === (int) ($user?->id ?? 0);
        $isOriginManager = $isManager && $user?->store_id !== null
            && (int) ($transfer->fromWarehouse?->store_id ?? 0) === (int) $user->store_id;
        if (! $this->isAdminUser($user) && ! $isCreatorManager && ! $isOriginManager) {
            return $this->error('Solo admin, el gerente que lo creó o el de la tienda origen pueden cancelar este traslado.', 403);
        }

        try {
            $transfer = $this->service->cancel($transfer, $user->id);
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        return $this->success(new TransferResource($transfer), 'Traslado cancelado.');
    }
}
