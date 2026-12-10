<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\PreSaleOrderNotReadyException;
use App\Exceptions\SalePaymentCorrectionForbidden;
use App\Http\Controllers\Controller;
use App\Http\Requests\CheckoutRequest;
use App\Http\Requests\CorrectSalePaymentsRequest;
use App\Http\Requests\MixedCheckoutRequest;
use App\Http\Resources\PreSaleOrderResource;
use App\Http\Resources\SaleResource;
use App\Models\Inventory;
use App\Models\InventoryMovement;
use App\Models\PreSaleOrder;
use App\Models\Sale;
use App\Models\SaleCancellation;
use App\Services\CheckoutService;
use App\Services\MixedCheckoutService;
use App\Services\SaleCancellationService;
use App\Services\SalePaymentCorrectionService;
use App\Support\BundleSalePieces;
use App\Support\FolioCreatedNotifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SalesController extends Controller
{
    /**
     * Filtro «Mixto»: la venta tiene pagos de 2+ tipos distintos. Clasifica por
     * nombre como `PaymentMethod::kind()` y `classifyMethodName()` del front
     * (dolar/dólar doble por SQLite, que no pliega acentos).
     */
    private const MIXTO_KINDS_SQL = "(SELECT COUNT(DISTINCT CASE
            WHEN LOWER(COALESCE(mpm.name, '')) LIKE '%tarjeta%' THEN 'tarjeta'
            WHEN LOWER(COALESCE(mpm.name, '')) LIKE '%dolar%' OR LOWER(COALESCE(mpm.name, '')) LIKE '%dólar%' THEN 'dolares'
            WHEN LOWER(COALESCE(mpm.name, '')) LIKE '%efectivo%' THEN 'efectivo'
            WHEN LOWER(COALESCE(mpm.name, '')) LIKE '%transfer%' THEN 'transferencia'
            ELSE 'otro' END)
        FROM payments mp
        LEFT JOIN payment_methods mpm ON mpm.id = mp.payment_method_id
        WHERE mp.sale_id = sales.id) > 1";

    /** Relaciones del detalle de una venta (show y respuestas de mutaciones). */
    private const DETAIL_RELATIONS = [
        'items.product', 'items.product.images', 'items.gift.authorizer:id,name', 'payments.paymentMethod', 'customer', 'user:id,name',
        'preSaleOrders.items.catalog:id,product_name',
        'cancellations', 'registerSession:id,status',
    ];

    public function __construct(private readonly CheckoutService $checkoutService) {}

    /**
     * GET /sales
     * Filters: store_id, user_id, from (Y-m-d), to (Y-m-d), status, per_page
     *
     * RBAC:
     *  - admin: ve todo, puede filtrar libremente
     *  - gerente: scoping a su tienda (ignora store_id del request si difiere)
     *  - cajero: scoping a su tienda Y a su propio user_id (ignora filtros que
     *    intenten ver otras ventas)
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $user && $user->hasRole(['admin', 'super_admin', 'owner', 'dueño']);
        $isCashier = $user && $user->hasRole(['cajero']) && ! $isAdmin;

        // Las fechas del frontend vienen en hora LOCAL del usuario (MX). El
        // sold_at se guarda en UTC. whereDate compara fechas en UTC sin
        // conversión, así que una venta del 21-may 19:00 MX (= 01:00 UTC del
        // 22-may) NO matchea con filter "Hoy" del cajero. DateRange convierte
        // el rango MX → UTC explícitamente.
        // Fechas sueltas (no consecutivas), opcional — pestaña Ventas de
        // Reportes (fetchAllSales). Cuando viene, gana sobre from/to.
        $dates = \App\Support\DateRange::parseDatesParam($request->input('dates'));

        $query = Sale::with([
                'customer', 'payments.paymentMethod', 'items.product', 'user:id,name',
                // Thumbnail de la línea en Ventas/Reportes (2026-10-10): antes
                // dependía de un fetch aparte y limitado del catálogo (solo
                // 100 productos), así que la mayoría de las filas no traían
                // imagen. Viene en el propio snapshot de la venta.
                'items.product.images',
                // Regalos (2026-10-31): etiqueta «Regalo» en Ventas/Reportes.
                'items.gift.authorizer:id,name',
                // Categorías del producto (2026-10-03): Reportes y el Excel del
                // corte agrupan por categoría A-Z, igual que en Productos.
                'items.product.categories' => fn ($q) => $q->select('product_categories.id', 'product_categories.name'),
                'registerSession:id,status',
                // Preventas creadas en el mismo ticket (cobro mixto). Sin esto
                // el frontend separa el ticket de la nueva preventa como si
                // fueran ventas distintas.
                'preSaleOrders.items.catalog:id,product_name',
                // ADR-016 — monto reversado + snapshot de lo cancelado: la venta
                // editada in-place queda en $0 y la UI necesita el −$X simbólico.
                'cancellations',
            ])
            ->when($request->user_id, fn ($q) => $q->where('user_id', $request->user_id))
            ->when($request->status,  fn ($q) => $q->where('status', $request->status))
            ->tap(fn ($q) => \App\Support\DateRange::applyDates($q, 'sold_at', $dates, $request->from, $request->to))
            ->when($request->payment_method_filter, function ($q) use ($request) {
                // Filtra por método de pago server-side. La clasificación
                // espeja classifyMethodName() del frontend (paymentFilter.ts).
                // whereHas usa el nombre de la tabla sin alias.
                $f = $request->payment_method_filter;
                $col = "LOWER(COALESCE(payment_methods.name, ''))";
                $cashCond = "({$col} LIKE '%efectivo%' OR {$col} LIKE '%dolar%' OR {$col} LIKE '%dólar%')";
                $cardCond = "{$col} LIKE '%tarjeta%'";
                $transferCond = "{$col} LIKE '%transfer%'";
                match ($f) {
                    'efectivo'      => $q->whereHas('payments.paymentMethod', fn ($p) => $p->whereRaw($cashCond)),
                    'tarjeta'       => $q->whereHas('payments.paymentMethod', fn ($p) => $p->whereRaw($cardCond)),
                    'transferencia' => $q->whereHas('payments.paymentMethod', fn ($p) => $p->whereRaw($transferCond)),
                    'dolares'       => $q->where(fn ($dq) =>
                        $dq->where('cash_received_usd', '>', 0)
                           ->orWhereHas('payments.paymentMethod', fn ($p) => $p->whereRaw("{$col} LIKE '%dolar%' OR {$col} LIKE '%dólar%'"))
                    ),
                    // Mixto = 2+ TIPOS de método distintos (cualquier par desde
                    // 2026-11-28), igual que paymentFilter.ts: Débito + Crédito
                    // cuenta como un solo tipo (tarjeta).
                    'mixto' => $q->whereRaw(self::MIXTO_KINDS_SQL),
                    default => null,
                };
            })
            ->latest('sold_at');

        // Scope por rol — no permitir que un cajero/gerente vea más de lo suyo.
        if (! $isAdmin) {
            $storeId = $user?->store_id;
            if (! $storeId) {
                $query->whereRaw('1=0');
            } else {
                $query->where('store_id', $storeId);
            }
            if ($isCashier && ! $request->boolean('whole_store')) {
                // Cajero solo ve sus propias ventas — incluso si el frontend
                // intentó pasar un user_id distinto, se sobreescribe. Salvo
                // ?whole_store=1: reporte de toda su tienda desde el corte
                // (2026-09-27); la tienda de arriba sigue anclada.
                $query->where('user_id', $user->id);
            }
        } else {
            // Admin: filtra por store_id si lo pide.
            $query->when($request->store_id, fn ($q) => $q->where('store_id', $request->store_id));
        }

        $perPage = min((int) ($request->per_page ?? 25), 100);
        $sales   = $query->paginate($perPage);

        return $this->success([
            'data'       => SaleResource::collection($sales->items()),
            'pagination' => [
                'total'        => $sales->total(),
                'per_page'     => $sales->perPage(),
                'current_page' => $sales->currentPage(),
                'last_page'    => $sales->lastPage(),
            ],
        ]);
    }

    /**
     * GET /sales/{id}
     */
    public function show(Sale $sale, Request $request): JsonResponse
    {
        // Guard cross-tienda: gerente/cajero solo ven ventas de su tienda
        // (la lista ya estaba scoped; el detalle por ID no).
        if ($resp = $this->storeScopeError($request, $sale->store_id)) {
            return $resp;
        }

        $sale->load(self::DETAIL_RELATIONS);

        return $this->success(new SaleResource($sale));
    }

    /**
     * POST /sales  — checkout.
     *
     * Soporta dos modos:
     *   A) Legacy: {draft_id, payments, discount} — convierte draft existente en venta.
     *   B) Direct (client-authoritative cart, ADR-014): {items, store_id,
     *      register_session_id, customer_id?, payments, discount} — crea draft+items
     *      y la venta en una sola transacción. Usado cuando el carrito vive solo
     *      en frontend hasta el cobro.
     */
    public function store(CheckoutRequest $request): JsonResponse
    {
        // Guard cross-tienda: el checkout directo cobra (y descuenta stock)
        // contra el store_id del body — debe ser la tienda del usuario.
        if ($request->has('items')) {
            if ($resp = $this->storeScopeError($request, $request->input('store_id'))) {
                return $resp;
            }
            // Guard de sesión de caja: no se vende sobre una sesión cerrada ni
            // sobre una caja que quedó abierta de un día anterior (corte primero).
            if ($resp = $this->cashSessionGuardError($request)) {
                return $resp;
            }
        }

        try {
            if ($request->has('items')) {
                $sale = $this->checkoutService->checkoutDirect(
                    storeId:           (int) $request->input('store_id'),
                    registerSessionId: (int) $request->input('register_session_id'),
                    customerId:        $request->input('customer_id') ? (int) $request->input('customer_id') : null,
                    items:             $request->input('items'),
                    paymentsData:      $request->input('payments'),
                    discount:          (float) ($request->input('discount', 0)),
                    userId:            $request->user()->id,
                    cashReceivedUsd:   $request->input('cash_received_usd') !== null ? (float) $request->input('cash_received_usd') : null,
                    exchangeRate:      $request->input('exchange_rate') !== null ? (float) $request->input('exchange_rate') : null,
                    cashReceived:      $request->input('cash_received') !== null ? (float) $request->input('cash_received') : null,
                    change:            $request->input('change_amount') !== null ? (float) $request->input('change_amount') : null,
                    calcV2:            (int) $request->input('calc_version') === 2,
                );
            } else {
                $sale = $this->checkoutService->checkout(
                    draftId:         $request->integer('draft_id'),
                    paymentsData:    $request->input('payments'),
                    discount:        (float) ($request->input('discount', 0)),
                    userId:          $request->user()->id,
                    cashReceivedUsd: $request->input('cash_received_usd') !== null ? (float) $request->input('cash_received_usd') : null,
                    exchangeRate:    $request->input('exchange_rate') !== null ? (float) $request->input('exchange_rate') : null,
                    cashReceived:    $request->input('cash_received') !== null ? (float) $request->input('cash_received') : null,
                    change:          $request->input('change_amount') !== null ? (float) $request->input('change_amount') : null,
                );
            }
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        return $this->success(new SaleResource($sale), 'Venta registrada correctamente.', 201);
    }

    /**
     * POST /sales/mixed — cobro mixto de Caja en UNA operación (2026-11-17).
     *
     * Una mesa que mezcla preventa y venta: entrega las partidas del folio
     * cargado y cobra lo que les falta (`liquidation`), la venta regular
     * (`sale`) y una preventa nueva (`new_order`). Todo en una sola
     * transacción: si algo falla, no queda nada guardado. Antes eran hasta
     * tres llamadas y un folio ya entregado dejaba la venta cobrada (T-006).
     * Tiene que venir `liquidation` o `new_order`; una venta sola es `POST /sales`.
     *
     * Body en `MixedCheckoutRequest`. Respuesta: `{ sale, delivered_order, new_order }`
     * (en null lo que no viajó).
     * Folio que ya no se puede entregar → 422 con `errors.code`
     * PRESALE_ORDER_ALREADY_DELIVERED o PRESALE_ORDER_NOT_READY.
     */
    public function mixed(MixedCheckoutRequest $request, MixedCheckoutService $service): JsonResponse
    {
        $data  = $request->validated();
        // Sin `liquidation` la mesa no trae folio cargado: producto + preventa nueva.
        $order = isset($data['liquidation'])
            ? PreSaleOrder::findOrFail((int) $data['liquidation']['pre_sale_order_id'])
            : null;

        // Mismos candados que los endpoints de siempre: la tienda de la venta,
        // la del folio y la caja (cerrada o de un día anterior).
        if ($resp = $this->storeScopeError($request, $data['store_id'])) {
            return $resp;
        }
        if ($order !== null && ($resp = $this->storeScopeError($request, $order->store_id))) {
            return $resp;
        }
        if ($order !== null && ($resp = $this->presalePickupStoreError($order, $data['store_id']))) {
            return $resp;
        }
        if ($resp = $this->cashSessionGuardError($request)) {
            return $resp;
        }

        // El catch va FUERA de la transacción del servicio: cualquier error
        // revierte la entrega, la venta y la preventa nueva juntas.
        try {
            $result = $service->checkout($order, $data, $request->user()->id);
        } catch (PreSaleOrderNotReadyException $e) {
            return $this->error($e->getMessage(), 422, ['code' => [$e->errorCode()]]);
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        if ($result['new_order'] !== null) {
            FolioCreatedNotifier::send($result['new_order']);
        }

        return $this->success([
            'sale'            => $result['sale'] !== null ? new SaleResource($result['sale']) : null,
            'delivered_order' => $result['delivered_order'] !== null ? new PreSaleOrderResource($result['delivered_order']) : null,
            'new_order'       => $result['new_order'] !== null ? new PreSaleOrderResource($result['new_order']) : null,
        ], 'Cobro registrado correctamente.', 201);
    }

    /**
     * POST /sales/{sale}/return
     * Marca la venta como devuelta y restaura el inventario.
     */
    public function return(Sale $sale, Request $request): JsonResponse
    {
        if ($resp = $this->storeScopeError($request, $sale->store_id)) {
            return $resp;
        }

        // Misma regla que cancelaciones (Joel 2026-06-10): pagos con tarjeta
        // no se devuelven — la comisión de terminal ya se pagó.
        foreach ($sale->payments()->with('paymentMethod')->get() as $payment) {
            if ($payment->paymentMethod?->isCard()) {
                return $this->error(
                    "No se puede devolver: esta venta tiene un pago con tarjeta ({$payment->paymentMethod->name}). " .
                    'Las devoluciones con tarjeta no están permitidas.',
                    422
                );
            }
        }

        if ($sale->status !== Sale::STATUS_COMPLETED) {
            return $this->error('La venta no puede ser devuelta en su estado actual.', 422);
        }

        DB::transaction(function () use ($sale, $request): void {
            $sale->update(['status' => Sale::STATUS_RETURNED]);

            $sale->load('items.product');

            foreach ($sale->items as $item) {
                // Paquete (2026-12-09): regresan sus piezas, no el paquete.
                $pieces = BundleSalePieces::forLine($item, (float) $item->quantity)
                    ?? [['product_id' => $item->product_id, 'quantity' => (float) $item->quantity, 'warehouse_id' => null]];

                foreach ($pieces as $piece) {
                    // Busca el inventario del producto en la bodega de la tienda de la venta
                    // (la de donde salió la pieza, si se sabe).
                    $inventory = Inventory::query()
                        ->where('product_id', $piece['product_id'])
                        ->whereHas('warehouse', fn ($q) => $q->where('store_id', $sale->store_id))
                        ->when($piece['warehouse_id'] !== null, fn ($q) => $q->orderByRaw('CASE WHEN warehouse_id = ? THEN 0 ELSE 1 END', [$piece['warehouse_id']]))
                        ->lockForUpdate()
                        ->first();

                    if ($inventory) {
                        $inventory->increment('quantity', $piece['quantity']);
                    }

                    InventoryMovement::create([
                        'product_id'   => $piece['product_id'],
                        'warehouse_id' => $inventory?->warehouse_id,
                        'type'         => 'devolucion',
                        'quantity'     => $piece['quantity'],
                        'reference'    => "Devolución venta #{$sale->id}",
                        'user_id'      => $request->user()?->id,
                    ]);
                }
            }
        });

        $sale->load(['items.product', 'items.product.images', 'items.gift.authorizer:id,name', 'payments.paymentMethod', 'customer']);

        return $this->success(new SaleResource($sale), 'Devolución registrada correctamente.');
    }

    /**
     * POST /sales/{sale}/cancel — ADR-016.
     *
     * Body: {
     *   items?:        [{sale_item_id: int, quantity: number}]   ← vacío/omitido = cancelación total
     *   reason_code:   'cliente_devuelve'|'error_cajero'|'dañado'|'no_llego'|'otro'
     *   reason_text?:  string
     *   cash_session_id?: int   ← sesión activa donde se registra la salida
     * }
     */
    public function cancel(Sale $sale, Request $request, SaleCancellationService $service): JsonResponse
    {
        if ($resp = $this->storeScopeError($request, $sale->store_id)) {
            return $resp;
        }

        $data = $request->validate([
            'items'              => ['nullable', 'array'],
            'items.*.sale_item_id' => ['required_with:items', 'integer'],
            'items.*.quantity'   => ['required_with:items', 'numeric', 'min:0.01'],
            'reason_code'        => ['required', 'string', 'in:cliente_devuelve,error_cajero,dañado,no_llego,otro'],
            'reason_text'        => ['nullable', 'string', 'max:500'],
            'cash_session_id'    => ['nullable', 'integer', 'exists:cash_register_sessions,id'],
        ]);
        if ($resp = $this->refundSessionError($request, $data['cash_session_id'] ?? null)) {
            return $resp;
        }

        try {
            $cancellation = $service->cancelSale(
                sale: $sale,
                itemsToCancel: $data['items'] ?? [],
                reasonCode: $data['reason_code'],
                reasonText: $data['reason_text'] ?? null,
                cancelledBy: $request->user(),
                activeSessionId: $this->refundSessionId($request, $data['cash_session_id'] ?? null),
            );
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        $sale->refresh()->load(['items.product', 'items.product.images', 'items.gift.authorizer:id,name', 'payments.paymentMethod', 'customer', 'registerSession:id,status']);
        return $this->success([
            'sale'         => new SaleResource($sale),
            'cancellation' => [
                'id'              => $cancellation->id,
                'mode'            => $cancellation->mode,
                'amount_refunded' => (float) $cancellation->amount_refunded,
                'cash_movement_id'=> $cancellation->cash_movement_id,
            ],
        ], 'Cancelación registrada correctamente.');
    }

    /**
     * PUT /sales/{sale}/payments — corregir el método de pago (2026-09-30).
     *
     * Cualquier rol de la tienda mientras la caja donde se cobró siga abierta
     * (así no se mueven cortes ya cerrados); con el corte cerrado solo admin.
     * Las reglas de quién puede (403) y de forma (422) viven en el servicio.
     * Body: { payments: [{payment_method_id, amount, terminal_id?}], reason? }.
     */
    public function correctPayments(
        Sale $sale,
        CorrectSalePaymentsRequest $request,
        SalePaymentCorrectionService $service,
    ): JsonResponse {
        if ($resp = $this->storeScopeError($request, $sale->store_id)) {
            return $resp;
        }

        try {
            $sale = $service->correct($sale, $request->validated('payments'), $request->user(), $request->validated('reason'));
        } catch (SalePaymentCorrectionForbidden $e) {
            return $this->error($e->getMessage(), 403, ['code' => ['SALE_PAYMENT_CORRECTION_FORBIDDEN']]);
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        return $this->success(new SaleResource($sale->load(self::DETAIL_RELATIONS)), 'Método de pago corregido.');
    }
}
