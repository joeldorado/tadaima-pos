<?php

namespace App\Services;

use App\Models\Inventory;
use App\Models\InventoryMovement;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleGift;
use App\Models\SaleItem;
use App\Models\SaleItemBundleComponent;
use App\Models\SalesDraft;
use App\Models\SalesDraftItem;
use App\Support\BundleStock;
use App\Support\GiftAudit;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class CheckoutService
{
    public function __construct(
        private readonly SaleCalculator $calculator = new SaleCalculator(),
    ) {
    }

    /**
     * Convierte un SalesDraft en una Sale real.
     *
     * Flujo dentro de una única DB::transaction:
     *  1. Lock + validar draft activo
     *  2. Validar que tiene items
     *  3. Calcular subtotal / total y cotejar con pagos
     *  4. Verificar y reservar stock con lockForUpdate()
     *  5. Crear Sale
     *  6. Crear SaleItems desde DraftItems
     *  7. Crear Payments (con comisión por terminal)
     *  8. Descontar inventario + InventoryMovements
     *  9. Marcar draft como completed
     *
     * @throws \DomainException con mensaje legible para el usuario
     */
    /**
     * Checkout directo (ADR-014, client-authoritative cart): crea draft + items
     * y delega al checkout clásico en una sola transacción. Usado cuando el
     * frontend mantiene el carrito en memoria + localStorage y solo persiste
     * al cobrar. Si el stock no alcanza, todo rollback — no queda draft sucio.
     *
     * @param array<int,array{product_id:int,quantity:float,price:float,price_level?:string}> $items
     */
    public function checkoutDirect(
        int $storeId,
        int $registerSessionId,
        ?int $customerId,
        array $items,
        array $paymentsData,
        float $discount,
        int $userId,
        ?float $cashReceivedUsd = null,
        ?float $exchangeRate = null,
        ?float $cashReceived = null,
        ?float $change = null,
        bool $calcV2 = false,
    ): Sale {
        return DB::transaction(function () use ($storeId, $registerSessionId, $customerId, $items, $paymentsData, $discount, $userId, $cashReceivedUsd, $exchangeRate, $cashReceived, $change, $calcV2) {
            // Guard de precios (2026-05-30): el carrito vive client-side (ADR-014)
            // y el backend confiaba 100% en el `price` enviado. Validamos que el
            // precio de cada item NO dañado coincida con un nivel del catálogo
            // del producto (base o precio por tienda). Los dañados llevan flag
            // `is_damaged` y permiten precio manual.
            // De paso devuelve el precio NORMAL (nivel 1) de cada producto:
            // con promo aplicada la línea se cobra a ese precio (2026-09-30).
            $normalPrices = $this->assertPricesMatchCatalog($storeId, $items);
            $items = array_values($items);

            // Descuentos v2: recomputar el beneficio de CADA línea server-side
            // (SaleCalculator, gemelo de saleCalc.ts). El cliente solo manda
            // kind/basis/value/reason — NUNCA un monto. El zip con los
            // SaleItems es POSICIONAL: los draft items se crean abajo en este
            // mismo orden y checkout() los relee ordenados por id.
            $v2Lines = null;
            if ($calcV2) {
                // Promos NxM VIGENTES de los productos del carrito (Fase 3). El
                // server elige la mejor por línea — lo que mande el cliente es
                // solo advisory; nunca se confía en su selección ni en montos.
                $cartProductIds = array_values(array_unique(array_map(
                    static fn (array $i) => (int) $i['product_id'],
                    $items,
                )));
                // Promos generales (2026-07-25): se cargan por el pivote de
                // asignaciones, expandidas por producto — una promo asignada a
                // 2 productos del carrito llega como 2 filas hidratadas, cada
                // una con su product_id (el alias PISA la columna legacy), que
                // es exactamente el shape que el agrupador del motor espera.
                $activePromos = \App\Models\ProductPromotion::query()
                    ->join('product_promotion_assignments as ppa', 'ppa.promotion_id', '=', 'product_promotions.id')
                    ->whereIn('ppa.product_id', $cartProductIds)
                    ->currentlyActive()
                    // Scoping por tienda (2026-07-16): solo promos de la tienda
                    // de la venta o globales (store_id null).
                    ->forStore($storeId)
                    ->select('product_promotions.*', 'ppa.product_id as product_id')
                    ->get();

                // Precio de catálogo que mandó Caja (ya validado): en un regalo
                // es lo que se regaló y queda en sale_gifts.list_price.
                $listPrices = array_map(static fn (array $i) => (float) $i['price'], $items);

                $calc = $this->calculator->calculate(array_map(
                    static fn (array $i) => [
                        'product_id'     => (int) $i['product_id'],
                        'unit_price'     => (float) $i['price'],
                        'qty'            => (float) $i['quantity'],
                        'line_discount'  => $i['line_discount'] ?? null,
                        'line_surcharge' => $i['line_surcharge'] ?? null,
                        // El cajero renunció a la promo de esta línea (2026-07-24).
                        'skip_promotion' => (bool) ($i['skip_promotion'] ?? false),
                        // Regalo (2026-10-31): $0, fuera de promos, sin ajustes.
                        'gift'           => (bool) ($i['is_gift'] ?? false),
                        // Promo vs precio socio (2026-09-30): con promo, la línea
                        // se cobra a NORMAL. Dañados llevan precio manual: nunca.
                        'base_price'     => empty($i['is_damaged'])
                            ? ($normalPrices[(int) $i['product_id']] ?? null)
                            : null,
                    ],
                    $items,
                ), $activePromos);

                // El precio que se guarda (draft → sale_items.price, total =
                // qty × price) es el EFECTIVO del motor: si la promo re-precio la
                // línea a NORMAL, un socio a $980 queda en $1,100 con la promo.
                foreach ($items as $idx => $item) {
                    $items[$idx]['price'] = $calc['lines'][$idx]['unit_price'];
                }

                // Flags de pago de cada promo, para el guard de restricciones.
                // Se arman AQUÍ porque `$activePromos` ya está en memoria: el
                // guard corre en checkout(), otro método, y solo recibe $v2Lines.
                $promoPayFlags = $activePromos->keyBy('id');

                $v2Lines = [];
                foreach (array_values($items) as $idx => $item) {
                    $d = $item['line_discount'] ?? null;
                    $sc = $item['line_surcharge'] ?? null;
                    $promoId = $calc['lines'][$idx]['applied_promotion_id'] ?? null;
                    $promo   = $promoId !== null ? $promoPayFlags->get($promoId) : null;
                    $v2Lines[] = array_merge($calc['lines'][$idx], [
                        'discount_kind'          => is_array($d) ? $d['kind'] : null,
                        'discount_basis'         => is_array($d) ? $d['basis'] : null,
                        'discount_value'         => is_array($d) ? round((float) $d['value'], 2) : null,
                        'discount_reason'        => is_array($d) ? ($d['reason'] ?? null) : null,
                        'discount_note'          => is_array($d) ? ($d['note'] ?? null) : null,
                        'discount_authorized_by' => is_array($d) ? $userId : null,
                        // Aumento de precio (2026-09-29): quién/por qué/cuánto.
                        'surcharge_kind'          => is_array($sc) ? $sc['kind'] : null,
                        'surcharge_basis'         => is_array($sc) ? $sc['basis'] : null,
                        'surcharge_value'         => is_array($sc) ? round((float) $sc['value'], 2) : null,
                        'surcharge_reason'        => is_array($sc) ? ($sc['reason'] ?? null) : null,
                        'surcharge_note'          => is_array($sc) ? ($sc['note'] ?? null) : null,
                        'surcharge_authorized_by' => is_array($sc) ? $userId : null,
                        // Comentario corto de la línea (2026-10-03): recordatorio
                        // interno, no participa en ningún monto.
                        'comment'                 => trim((string) ($item['comment'] ?? '')) ?: null,
                        // Regalo (2026-10-31): checkout() guarda cost=0 en la
                        // línea y el detalle en sale_gifts.
                        'is_gift'                 => (bool) ($item['is_gift'] ?? false),
                        'gift_list_price'         => $listPrices[$idx],
                        'gift_note'               => trim((string) ($item['gift_note'] ?? '')) ?: null,
                        // Llaves extra inertes: los SaleItem::create enumeran
                        // sus columnas explícitamente y las ignoran.
                        'promo_allow_cash'       => $promo !== null ? (bool) $promo->allow_cash : true,
                        'promo_allow_card'       => $promo !== null ? (bool) $promo->allow_card : true,
                    ]);
                }

                // En v2 el "descuento" de la venta es el rollup computado aquí;
                // el param $discount legacy debe venir en 0 (validado en request).
                $discount = $calc['line_benefit_total'];
            }

            $draft = SalesDraft::create([
                'store_id'            => $storeId,
                'register_session_id' => $registerSessionId,
                'user_id'             => $userId,
                'customer_id'         => $customerId,
                'status'              => SalesDraft::STATUS_OPEN,
            ]);

            // El observer bumpDraftFromItem gasta 2 queries por item (lazy load
            // del draft + saveQuietly para extender expires_at). Aquí el draft
            // se completa en la misma transacción — no hay tiempo de expirar,
            // así que cualquier bump es desperdicio. Skipear el evento ahorra
            // 2N queries (N = items en el carrito) por checkout.
            SalesDraftItem::withoutEvents(function () use ($items, $draft) {
                foreach ($items as $item) {
                    $row = new SalesDraftItem([
                        'draft_id'   => $draft->id,
                        'product_id' => (int) $item['product_id'],
                        'quantity'   => (float) $item['quantity'],
                        'price'      => (float) $item['price'],
                    ]);
                    // booted() recalcula `total` en `creating`, pero withoutEvents
                    // también skipea creating. Replicamos la fórmula a mano.
                    $row->total      = round($row->quantity * $row->price, 2);
                    $row->created_at = now();
                    $row->save();
                }
            });

            // Delegamos al checkout clásico — toda la lógica de stock, locks,
            // payments, descuento de inventario, ya está probada.
            return $this->checkout(
                draftId:         $draft->id,
                paymentsData:    $paymentsData,
                discount:        $discount,
                userId:          $userId,
                cashReceivedUsd: $cashReceivedUsd,
                exchangeRate:    $exchangeRate,
                cashReceived:    $cashReceived,
                change:          $change,
                v2Lines:         $v2Lines,
            );
        });
    }

    public function checkout(
        int $draftId,
        array $paymentsData,
        float $discount,
        int $userId,
        ?float $cashReceivedUsd = null,
        ?float $exchangeRate = null,
        ?float $cashReceived = null,
        ?float $change = null,
        ?array $v2Lines = null,
    ): Sale {
        return DB::transaction(function () use ($draftId, $paymentsData, $discount, $userId, $cashReceivedUsd, $exchangeRate, $cashReceived, $change, $v2Lines) {

            // ── 1. Lock draft y validar estado ────────────────────────────────
            $draft = SalesDraft::lockForUpdate()->findOrFail($draftId);

            if (! in_array($draft->status, [SalesDraft::STATUS_OPEN, SalesDraft::STATUS_SUSPENDED])) {
                throw new \DomainException(
                    "El draft #{$draftId} no está activo (estado actual: {$draft->status})."
                );
            }

            // ── 2. Cargar items y validar que no esté vacío ───────────────────
            // orderBy(id) explícito: el zip posicional con $v2Lines (Descuentos
            // v2) depende de releer los draft items en su orden de inserción.
            $draftItems = $draft->items()->with(['product.paymentMethod', 'product.images'])->orderBy('id')->get();

            if ($draftItems->isEmpty()) {
                throw new \DomainException('No hay productos en la venta.');
            }

            if ($v2Lines !== null && count($v2Lines) !== $draftItems->count()) {
                // Invariante del zip posicional — si truena, hay un bug de plomería.
                throw new \DomainException('Inconsistencia interna en el cálculo de descuentos (v2Lines != items).');
            }

            // ── 2b. Restricciones de pago: del producto y de la promo aplicada ──
            SalePaymentRules::assertPaymentMethodsAllowed($draftItems, $paymentsData, $v2Lines);

            // ── 3. Calcular montos ────────────────────────────────────────────
            // Aumentos (2026-09-29): el rollup sale de las líneas v2 (legacy = 0).
            $subtotal        = round($draftItems->sum('total'), 2);
            $discountAmount  = round($discount, 2);
            $surchargeAmount = $v2Lines !== null
                ? round(array_sum(array_column($v2Lines, 'surcharge_amount')), 2)
                : 0.0;
            $total           = round($subtotal - $discountAmount + $surchargeAmount, 2);

            if ($total < 0) {
                throw new \DomainException('El descuento no puede superar el subtotal.');
            }

            // Validar que la suma de pagos coincida con el total (tolerancia 1 centavo)
            // Pago de $0 solo cuando TODO es regalo (2026-10-31): con total > 0
            // un pago en cero sería un renglón basura en el corte.
            if ($total > 0) {
                foreach ($paymentsData as $p) {
                    if ((float) $p['amount'] < 0.01) {
                        throw new \DomainException('Cada pago debe ser de al menos $0.01.');
                    }
                }
            }

            $paymentsTotal = round(array_sum(array_column($paymentsData, 'amount')), 2);
            if (abs($paymentsTotal - $total) > 0.01) {
                throw new \DomainException(
                    "Los pagos ({$paymentsTotal}) no coinciden con el total ({$total})."
                );
            }

            // ── 4. Verificar stock con lockForUpdate ──────────────────────────
            // Retorna un mapa product_id → Inventory (el registro que se descontará)
            // Paquetes virtuales (2026-12-09): un paquete se vende de sus piezas.
            // Una consulta para su composición, solo si el carrito trae paquetes.
            $bundleIds = $draftItems->filter(fn ($i) => $i->product?->isBundle())->pluck('product_id')->map(fn ($id) => (int) $id)->unique()->values()->all();
            $bundleComponents = BundleStock::componentsFor($bundleIds);
            foreach ($bundleIds as $bundleId) {
                if (empty($bundleComponents[$bundleId])) {
                    $bundleName = $draftItems->firstWhere('product_id', $bundleId)?->product?->name ?? "ID:{$bundleId}";
                    throw new \DomainException("El paquete '{$bundleName}' no tiene piezas: edítalo en Paquetes.");
                }
            }
            $inventoryMap = $this->reserveStock($draft->store_id, $draftItems, $bundleComponents);

            // ── 5. Crear Sale ─────────────────────────────────────────────────
            [$totalCommission, $paymentsWithCommission] = SalePaymentRules::calculateCommissions($paymentsData);

            $sale = Sale::create([
                'store_id'            => $draft->store_id,
                'register_session_id' => $draft->register_session_id,
                'user_id'             => $userId,
                'customer_id'         => $draft->customer_id,
                'draft_id'            => $draft->id,
                'subtotal'            => $subtotal,
                'discount'            => $discountAmount,
                'surcharge'           => $surchargeAmount,
                'total'               => $total,
                'commission_amount'   => $totalCommission,
                // Dólares físicos recibidos + TC usado (informativo; el MXN ya
                // está en payments/total). Solo se guarda si entraron dólares.
                'cash_received_usd'   => ($cashReceivedUsd !== null && $cashReceivedUsd > 0) ? round($cashReceivedUsd, 2) : null,
                'exchange_rate'       => ($cashReceivedUsd !== null && $cashReceivedUsd > 0) ? $exchangeRate : null,
                // Efectivo entregado (MXN, incluye USD convertido) + cambio. Solo
                // para pagos en efectivo — tarjeta/transferencia llegan como null.
                'cash_received'       => ($cashReceived !== null && $cashReceived > 0) ? round($cashReceived, 2) : null,
                'change_amount'       => ($cashReceived !== null && $cashReceived > 0) ? round(max(0, $change ?? 0), 2) : null,
                'status'              => Sale::STATUS_COMPLETED,
            ]);

            // ── 6. Crear SaleItems ────────────────────────────────────────────
            // Snap del cost del producto al momento EXACTO del INSERT (la
            // invariante que mantiene `sale_items.cost` inmutable aunque el
            // admin re-precie `products.cost` después). El producto ya viene
            // eager-loaded en línea 111 (`->with('product')`), sin query extra.
            $saleItemsByIdx = [];
            foreach ($draftItems->values() as $idx => $draftItem) {
                // Descuentos v2: columnas de beneficio por línea (zip posicional
                // con el resultado de SaleCalculator). `total` sigue siendo BRUTO
                // (qty×price) — el neto es derivable (total − discount_amount) y
                // sales.discount es el rollup, así los reportes viejos no cambian.
                $meta = $v2Lines[$idx] ?? null;
                $isGift = (bool) ($meta['is_gift'] ?? false);

                $saleItem = SaleItem::create([
                    'sale_id'    => $sale->id,
                    'product_id' => $draftItem->product_id,
                    'manga_id'   => $draftItem->manga_id,
                    // Snapshot de identidad (2026-08-18, mismo espíritu que
                    // `cost`): si el producto se elimina después, la línea
                    // conserva su nombre/SKU en historial/reportes/ticket.
                    'product_name' => $draftItem->product?->name,
                    'product_sku'  => $draftItem->product?->sku,
                    // Snapshot de imagen (2026-10-10): congelada al checkout,
                    // igual que nombre/SKU — si el producto cambia de foto o se
                    // borra después, esta línea conserva la que se vendió.
                    'product_image' => $draftItem->product?->images
                        ?->first(fn ($img) => $img->image_path && $img->image_path !== '0')
                        ?->image_path,
                    'quantity'   => $draftItem->quantity,
                    'price'      => $draftItem->price,
                    'total'      => $draftItem->total,
                    // Regalo: costo 0 SOLO en esta venta (nunca NULL — los
                    // reportes caerían al costo del catálogo). products.cost
                    // no se toca; el costo real queda en sale_gifts.
                    'cost'       => $isGift ? 0 : $draftItem->product?->cost,
                    'benefit_type'           => $meta['benefit_type'] ?? null,
                    'discount_kind'          => $meta['discount_kind'] ?? null,
                    'discount_basis'         => $meta['discount_basis'] ?? null,
                    'discount_value'         => $meta['discount_value'] ?? null,
                    'discount_amount'        => $meta['discount_amount'] ?? 0,
                    'discount_reason'        => $meta['discount_reason'] ?? null,
                    'discount_note'          => $meta['discount_note'] ?? null,
                    'discount_authorized_by' => $meta['discount_authorized_by'] ?? null,
                    'applied_promotion_id'   => $meta['applied_promotion_id'] ?? null,
                    'promo_name'             => $meta['promo_name'] ?? null,
                    'promo_free_qty'         => $meta['promo_free_qty'] ?? null,
                    'promo_amount'           => $meta['promo_amount'] ?? null,
                    'surcharge_kind'          => $meta['surcharge_kind'] ?? null,
                    'surcharge_basis'         => $meta['surcharge_basis'] ?? null,
                    'surcharge_value'         => $meta['surcharge_value'] ?? null,
                    'surcharge_amount'        => $meta['surcharge_amount'] ?? 0,
                    'surcharge_reason'        => $meta['surcharge_reason'] ?? null,
                    'surcharge_note'          => $meta['surcharge_note'] ?? null,
                    'surcharge_authorized_by' => $meta['surcharge_authorized_by'] ?? null,
                    'comment'                 => $meta['comment'] ?? null,
                ]);
                $saleItemsByIdx[$idx] = $saleItem;

                if ($isGift) {
                    $gift = SaleGift::create([
                        'sale_id'       => $sale->id,
                        'sale_item_id'  => $saleItem->id,
                        'product_id'    => $draftItem->product_id,
                        'store_id'      => $sale->store_id,
                        'quantity'      => $draftItem->quantity,
                        'list_price'    => $meta['gift_list_price'] ?? 0,
                        'unit_cost'     => $draftItem->product?->cost,
                        'note'          => $meta['gift_note'] ?? null,
                        'authorized_by' => $userId,
                    ]);
                    GiftAudit::given($sale, $saleItem, $gift, $userId);
                }
            }

            // ── 7. Registrar Payments ─────────────────────────────────────────
            foreach ($paymentsWithCommission as $paymentData) {
                Payment::create([
                    'sale_id'           => $sale->id,
                    'payment_method_id' => $paymentData['payment_method_id'],
                    'terminal_id'       => $paymentData['terminal_id'] ?? null,
                    'amount'            => $paymentData['amount'],
                    'commission_amount' => $paymentData['commission_amount'],
                ]);
            }

            // ── 8. Descontar inventario + registrar movimientos ───────────────
            // Un paquete no mueve su propia fila: salen sus piezas, y queda qué
            // salió y de dónde (sale_item_bundle_components) para regresarlo exacto.
            foreach ($draftItems->values() as $idx => $draftItem) {
                $components = $bundleComponents[(int) $draftItem->product_id] ?? null;
                if ($components === null) {
                    $this->takeStock($inventoryMap[$draftItem->product_id], (int) $draftItem->product_id, (float) $draftItem->quantity, $sale->id, null, $userId);
                    continue;
                }

                $sku = $draftItem->product?->sku ?? "#{$draftItem->product_id}";
                foreach ($components as $c) {
                    $qty = (float) $draftItem->quantity * $c['quantity'];
                    $inventory = $inventoryMap[$c['product_id']];
                    $this->takeStock($inventory, $c['product_id'], $qty, $sale->id, "Paquete {$sku}", $userId);
                    SaleItemBundleComponent::create([
                        'sale_item_id'   => $saleItemsByIdx[$idx]->id,
                        'product_id'     => $c['product_id'],
                        'warehouse_id'   => $inventory->warehouse_id,
                        'product_name'   => $c['name'],
                        'qty_per_bundle' => $c['quantity'],
                        'quantity'       => $qty,
                    ]);
                }
            }

            // ── 9. Cerrar draft ───────────────────────────────────────────────
            $draft->update(['status' => SalesDraft::STATUS_COMPLETED]);

            return $sale->load(['items.product', 'items.product.images', 'items.gift.authorizer:id,name', 'payments.paymentMethod', 'customer']);
        });
    }

    // ─── Helpers privados ─────────────────────────────────────────────────────

    private function takeStock(Inventory $inventory, int $productId, float $quantity, int $saleId, ?string $notes, int $userId): void
    {
        $inventory->decrement('quantity', $quantity);

        InventoryMovement::create([
            'product_id'   => $productId,
            'warehouse_id' => $inventory->warehouse_id,
            'type'         => 'venta',
            'quantity'     => $quantity,
            'reference'    => "VENTA-{$saleId}",
            'notes'        => $notes,
            'user_id'      => $userId,
        ]);
    }

    /**
     * Valida que el precio de cada item coincida con un nivel del catálogo del
     * producto (precio base o precio por tienda), salvo que el item esté marcado
     * `is_damaged` (precio manual permitido para mercancía dañada).
     *
     * Si el producto no tiene ningún precio definido, no se valida (no hay contra
     * qué comparar). Tolerancia de 1 centavo.
     *
     * @param array<int,array{product_id:int,price:float,is_damaged?:bool,price_level?:string}> $items
     * @return array<int,float> product_id → precio NORMAL (nivel 1) de la
     *   tienda (override por tienda o base); solo productos que lo tienen.
     * @throws \DomainException si un precio no dañado cae fuera del catálogo
     */
    private function assertPricesMatchCatalog(int $storeId, array $items): array
    {
        $productIds = array_values(array_unique(array_map(
            static fn ($i) => (int) $i['product_id'],
            $items,
        )));

        if (empty($productIds)) {
            return [];
        }

        $products = Product::query()
            ->with([
                'price',
                'storePrices' => fn ($q) => $q->where('store_id', $storeId),
            ])
            ->whereIn('id', $productIds)
            ->get()
            ->keyBy('id');

        $normalPrices = [];
        foreach ($products as $product) {
            $normal = $product->storePrices->firstWhere('price_level', 1)?->price
                ?? $product->price?->price_1;
            if ($normal !== null && (float) $normal > 0) {
                $normalPrices[(int) $product->id] = round((float) $normal, 2);
            }
        }

        foreach ($items as $item) {
            if (! empty($item['is_damaged'])) {
                continue; // dañado → precio manual permitido
            }

            $product = $products->get((int) $item['product_id']);
            if (! $product) {
                continue; // exists:products ya lo validó; defensivo
            }

            $allowed   = $this->allowedPricesFor($product);
            if (empty($allowed)) {
                // Precargado sin precio (2026-12-04): un producto sin ningún
                // precio no se cobra en $0 por accidente. El regalo sí pasa
                // (ya va en $0) y un precio manual > 0 sigue como siempre.
                if (empty($item['is_gift']) && round((float) $item['price'], 2) <= 0) {
                    throw new \DomainException(
                        "'{$product->name}' no tiene precio. Captúralo en Productos antes de venderlo."
                    );
                }

                continue; // sin precios de catálogo → nada que validar
            }

            $price = round((float) $item['price'], 2);
            $match = false;
            foreach ($allowed as $valid) {
                if (abs($valid - $price) <= 0.01) {
                    $match = true;
                    break;
                }
            }

            if (! $match) {
                $validList = implode(', ', array_map(
                    static fn ($v) => '$' . number_format($v, 2),
                    $allowed,
                ));
                throw new \DomainException(
                    "Precio \${$price} fuera del catálogo para '{$product->name}' "
                    . "(precios válidos: {$validList}). Si es mercancía dañada, márcala como dañada."
                );
            }
        }

        return $normalPrices;
    }

    /**
     * Conjunto de precios válidos de un producto para la tienda: por cada nivel
     * 1–5, el precio por tienda si existe, sino el precio base. Solo > 0.
     *
     * @return array<int,float>
     */
    private function allowedPricesFor(Product $product): array
    {
        $base      = $product->price; // ProductPrice (price_1..price_5) o null
        $overrides = $product->storePrices->keyBy('price_level'); // nivel(int) → row

        $allowed = [];
        for ($level = 1; $level <= 5; $level++) {
            $value = $overrides->get($level)?->price
                ?? $base?->{"price_{$level}"};
            if ($value !== null && (float) $value > 0) {
                $allowed[] = round((float) $value, 2);
            }
        }

        return array_values(array_unique($allowed));
    }

    /**
     * Verifica stock para todos los ítems y retorna el mapa product_id → Inventory.
     * Usa lockForUpdate() para prevenir race conditions entre cajeros.
     *
     * Caja vende SOLO de Exhibición (`warehouses.type='store'`): el front de la
     * tienda. La Bodega (`type='bodega'`) es backstock no vendible — para vender
     * de ahí hay que mover el stock a Exhibición primero.
     *
     * Paquetes virtuales (2026-12-09): un paquete no tiene stock propio. Su línea
     * pide sus PIEZAS (qty del paquete × qty de la pieza) y se suman a lo que pida
     * la misma pieza suelta en el carrito. Si una no alcanza, el error nombra al
     * PAQUETE (así Caja ajusta esa línea) y dice qué pieza falta.
     *
     * @param  array<int, list<array{product_id:int, quantity:int, name:string, sku:string}>> $bundleComponents
     * @return array<int, Inventory>
     * @throws \DomainException si falta stock para algún producto
     */
    private function reserveStock(int $storeId, Collection $draftItems, array $bundleComponents = []): array
    {
        $inventoryMap = [];

        // El mismo producto puede venir en 2+ líneas (p. ej. una pieza dañada
        // aparte) o dentro de un paquete. El stock se valida contra el TOTAL
        // pedido del producto: por línea, stock 1 con dos líneas de 1 pasaba y
        // dejaba el inventario en −1.
        $neededByProduct = [];
        $names = [];
        foreach ($draftItems as $draftItem) {
            $pid = (int) $draftItem->product_id;
            $qty = (float) $draftItem->quantity;
            if (isset($bundleComponents[$pid])) {
                foreach ($bundleComponents[$pid] as $c) {
                    $neededByProduct[$c['product_id']] = ($neededByProduct[$c['product_id']] ?? 0.0) + $qty * $c['quantity'];
                    $names[$c['product_id']] = $c['name'];
                }
                continue;
            }
            $neededByProduct[$pid] = ($neededByProduct[$pid] ?? 0.0) + $qty;
            $names[$pid] ??= $draftItem->product?->name ?? "producto ID:{$pid}";
        }

        // Orden de lock determinístico por product_id. Sin esto, dos cajeros que
        // cobran simultáneo con orden distinto de items pueden hacer deadlock
        // (A bloquea producto 1→2, B bloquea 2→1 → Postgres aborta una transacción).
        ksort($neededByProduct);

        // Prefetch de bodegas activas de la tienda — una sola query antes del
        // loop reemplaza N×2 subqueries correlacionadas (`whereHas`) por item.
        $warehouseIds = \App\Models\Warehouse::query()
            ->where('store_id', $storeId)
            ->where('type', 'store') // Solo Exhibición — la Bodega no se vende en Caja
            ->where('active', true)
            ->pluck('id')
            ->all();

        $locked = [];
        foreach ($neededByProduct as $pid => $needed) {
            // ADR-014: el carrito vive client-side. El lockForUpdate de abajo
            // impide oversell entre dos checkouts simultáneos: el primero gana,
            // el segundo lee el stock ya descontado y falla.
            //
            // Una sola query trae TODAS las filas de inventario de este producto
            // en las bodegas de la tienda, con lock.
            $locked[$pid] = empty($warehouseIds)
                ? collect()
                : Inventory::query()
                    ->lockForUpdate()
                    ->where('product_id', $pid)
                    ->whereIn('warehouse_id', $warehouseIds)
                    ->orderByDesc('quantity')
                    ->get();
        }

        foreach ($neededByProduct as $pid => $needed) {
            $inventories = $locked[$pid];
            $stockInStore = (float) $inventories->sum('quantity');

            if ($stockInStore < $needed) {
                throw new \DomainException(
                    $this->shortageMessage($storeId, $pid, $names[$pid], $stockInStore, $needed, $draftItems, $bundleComponents, $locked, $neededByProduct)
                );
            }

            // Asignar a UNA bodega con stock suficiente para el descuento físico.
            // Preferimos la de mayor cantidad para minimizar fragmentación.
            $inventory = $inventories->first(fn ($inv) => (float) $inv->quantity >= $needed);

            // Fallback raro: stock total alcanza pero ninguna bodega individual
            // tiene la cantidad solicitada — inventario fragmentado entre varias
            // bodegas. Hoy no soportamos descuento split.
            if (! $inventory) {
                throw new \DomainException(
                    "Stock disponible para '{$names[$pid]}' pero ninguna bodega individual tiene {$needed} unidades — inventario fragmentado, contacta admin."
                );
            }

            $inventoryMap[$pid] = $inventory;
        }

        return $inventoryMap;
    }

    /**
     * Mensaje de «no alcanza». Formato compatible con el regex del frontend
     * (SellPage.handleCheckoutError), que ajusta la cantidad de la línea al
     * disponible real: `Stock insuficiente en Exhibición para '{nombre}'.
     * Disponible: N, solicitado: M.`
     *
     * Si la pieza que falta va dentro de un paquete, el nombre es el del PAQUETE
     * y N = cuántos paquetes salen con lo que dejan las demás líneas.
     *
     * @param array<int, list<array{product_id:int, quantity:int, name:string, sku:string}>> $bundleComponents
     * @param array<int, Collection> $locked
     * @param array<int, float> $neededByProduct
     */
    private function shortageMessage(
        int $storeId,
        int $pid,
        string $name,
        float $stockInStore,
        float $needed,
        Collection $draftItems,
        array $bundleComponents,
        array $locked,
        array $neededByProduct,
    ): string {
        // Pista de bodega: si hay backstock atrás, avisar para que lo muevan a
        // Exhibición en vez de pensar que no hay nada.
        $bodegaQty = (float) Inventory::query()
            ->where('product_id', $pid)
            ->whereHas('warehouse', fn ($wq) => $wq
                ->where('store_id', $storeId)
                ->where('type', 'bodega')
                ->where('active', true))
            ->sum('quantity');
        $fmt = static fn (float $n) => rtrim(rtrim(number_format($n, 2, '.', ''), '0'), '.');

        // ¿La pieza va dentro de un paquete del carrito? El primero en el orden
        // del carrito es el que se reporta.
        $bundleLine = $draftItems->first(function ($item) use ($bundleComponents, $pid) {
            foreach ($bundleComponents[(int) $item->product_id] ?? [] as $c) {
                if ($c['product_id'] === $pid) {
                    return true;
                }
            }

            return false;
        });

        if ($bundleLine !== null) {
            $bundleId = (int) $bundleLine->product_id;
            $bundleQty = (float) $draftItems->where('product_id', $bundleId)->sum('quantity');
            $possible = PHP_INT_MAX;
            foreach ($bundleComponents[$bundleId] as $c) {
                $stock = max(0.0, (float) $locked[$c['product_id']]->sum('quantity'));
                $others = ($neededByProduct[$c['product_id']] ?? 0.0) - $bundleQty * $c['quantity'];
                $possible = min($possible, (int) floor(max(0.0, $stock - $others) / $c['quantity']));
            }
            $possible = max(0, $possible);
            $bundleName = $bundleLine->product?->name ?? "paquete ID:{$bundleId}";
            $where = 'hay ' . $fmt(max(0.0, $stockInStore)) . ' en Exhibición'
                . ($bodegaQty > 0 ? ', ' . $fmt($bodegaQty) . ' en bodega' : '');

            return "Stock insuficiente en Exhibición para '{$bundleName}'. Disponible: {$possible}, solicitado: {$fmt($bundleQty)}. "
                . "Falta «{$name}»: {$where}" . ($needed > $bundleQty * $this->qtyOf($bundleComponents[$bundleId], $pid) ? ' (también va suelta en la venta).' : '.');
        }

        $suffix = $bodegaQty > 0
            ? " Hay {$fmt($bodegaQty)} en bodega — muévelo a Exhibición para venderlo."
            : ($stockInStore <= 0 ? ' Otro cajero acaba de vender las últimas unidades.' : '');

        return "Stock insuficiente en Exhibición para '{$name}'. Disponible: {$fmt($stockInStore)}, solicitado: {$fmt($needed)}.{$suffix}";
    }

    /** @param list<array{product_id:int, quantity:int}> $components */
    private function qtyOf(array $components, int $pid): int
    {
        foreach ($components as $c) {
            if ($c['product_id'] === $pid) {
                return $c['quantity'];
            }
        }

        return 0;
    }
}
