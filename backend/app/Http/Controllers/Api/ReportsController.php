<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CashRegisterSession;
use App\Models\Inventory;
use App\Models\ProductImage;
use App\Models\Sale;
use App\Support\DateRange;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReportsController extends Controller
{
    /**
     * Ingreso NETO por línea para rankings (2026-09-29). Ventas v2 (con montos
     * por línea): total − discount_amount + surcharge_amount, exacto por
     * producto. Ventas legacy (descuento global sin montos por línea): se
     * prorratea total/subtotal como siempre. Antes todo se prorrateaba por
     * venta y una venta solo-con-aumentos salía a bruto.
     */
    private const LINE_REVENUE_SQL = 'COALESCE(SUM(CASE
        WHEN sales.discount > 0 AND NOT EXISTS (
            SELECT 1 FROM sale_items adj
            WHERE adj.sale_id = sales.id
              AND (adj.discount_amount > 0 OR COALESCE(adj.surcharge_amount, 0) > 0)
        ) THEN sale_items.total * sales.total * 1.0 / NULLIF(sales.subtotal, 0)
        ELSE sale_items.total - COALESCE(sale_items.discount_amount, 0) + COALESCE(sale_items.surcharge_amount, 0)
    END), 0)';

    /**
     * Scope de tienda por rol para reportes (QA roles 2026-06-10): admin filtra
     * libre por query string; gerente/cajero SIEMPRE quedan anclados a su
     * tienda (el store_id del request se ignora). Sin tienda asignada → -1
     * (no matchea nada, fail-closed). Solo /reports/cash tenía esto antes.
     */
    private function scopedStoreId(Request $request): ?int
    {
        $user = $request->user();
        if ($user && ! $user->isAdminRole()) {
            return $user->store_id ?? -1;
        }

        return $request->integer('store_id') ?: null;
    }

    // ─── Sales ────────────────────────────────────────────────────────────────

    /**
     * GET /reports/sales
     * Filters: from (date), to (date), store_id, user_id
     *
     * Returns summary totals, breakdown by payment method, and daily trend.
     */
    public function sales(Request $request): JsonResponse
    {
        $from    = $request->input('from', now()->startOfMonth()->toDateString());
        $to      = $request->input('to',   now()->toDateString());
        // Fechas sueltas (no consecutivas), opcional: cuando viene, gana sobre
        // from/to en los filtros de este endpoint (pestaña Ventas únicamente).
        $dates   = DateRange::parseDatesParam($request->input('dates'));
        $storeId = $this->scopedStoreId($request);
        $userId  = $request->integer('user_id')  ?: null;

        $base = Sale::query()
            ->where('status', Sale::STATUS_COMPLETED)
            ->tap(fn ($q) => DateRange::applyDates($q, 'sold_at', $dates, $from, $to))
            ->when($storeId, fn ($q) => $q->where('store_id', $storeId))
            ->when($userId,  fn ($q) => $q->where('user_id',  $userId));

        // ── Summary ───────────────────────────────────────────────────────────
        $summary = (clone $base)->selectRaw(
            'COUNT(*) as total_count,
             COALESCE(SUM(total), 0) as total_revenue,
             COALESCE(SUM(discount), 0) as total_discount,
             COALESCE(SUM(surcharge), 0) as total_surcharge,
             COALESCE(SUM(commission_amount), 0) as total_commission'
        )->first();

        // ── By payment method ─────────────────────────────────────────────────
        $byPaymentMethod = DB::table('payments')
            ->join('sales', 'sales.id', '=', 'payments.sale_id')
            ->join('payment_methods', 'payment_methods.id', '=', 'payments.payment_method_id')
            ->where('sales.status', Sale::STATUS_COMPLETED)
            ->tap(fn ($q) => DateRange::applyDates($q, 'sales.sold_at', $dates, $from, $to))
            ->when($storeId, fn ($q) => $q->where('sales.store_id', $storeId))
            ->when($userId,  fn ($q) => $q->where('sales.user_id',  $userId))
            ->selectRaw('payment_methods.name as payment_method, COUNT(DISTINCT payments.sale_id) as count, COALESCE(SUM(payments.amount), 0) as amount')
            ->groupBy('payment_methods.id', 'payment_methods.name')
            ->orderByDesc('amount')
            ->get();

        // ── Daily breakdown ───────────────────────────────────────────────────
        $byDayRaw = (clone $base)->selectRaw(
            "sold_at, total"
        )->get();
        $tz = DateRange::timezone();
        $byDay = $byDayRaw->groupBy(fn ($r) => Carbon::parse($r->sold_at)->setTimezone($tz)->toDateString())
            ->map(fn ($rows, $date) => (object)[
                'date'   => $date,
                'count'  => $rows->count(),
                'amount' => $rows->sum('total'),
            ])
            ->sortKeys()
            ->values();

        // ── By store (only when no store filter) ──────────────────────────────
        $byStore = null;
        if (!$storeId) {
            $byStore = (clone $base)
                ->join('stores', 'stores.id', '=', 'sales.store_id')
                ->selectRaw('stores.id as store_id, stores.name as store, COUNT(*) as count, COALESCE(SUM(sales.total), 0) as amount')
                ->groupBy('stores.id', 'stores.name')
                ->orderByDesc('amount')
                ->get();
        }

        // ── Pre-sale payments (esquema nuevo) ───────────────────────────────
        // Sin pagos devueltos (2026-12-07): antes se borraban; solo el corte los cuenta.
        $preSaleSummary = DB::table('pre_sale_order_payments')
            ->join('pre_sale_orders', 'pre_sale_orders.id', '=', 'pre_sale_order_payments.pre_sale_order_id')
            ->whereNull('pre_sale_order_payments.reverted_at')
            ->tap(fn ($q) => DateRange::applyDates($q, 'pre_sale_order_payments.created_at', $dates, $from, $to))
            ->when($storeId, fn ($q) => $q->where('pre_sale_orders.store_id', $storeId))
            ->selectRaw('COUNT(*) as total_count, COALESCE(SUM(pre_sale_order_payments.amount), 0) as total_amount')
            ->first();

        $preSaleByDayRaw = DB::table('pre_sale_order_payments')
            ->join('pre_sale_orders', 'pre_sale_orders.id', '=', 'pre_sale_order_payments.pre_sale_order_id')
            ->whereNull('pre_sale_order_payments.reverted_at')
            ->tap(fn ($q) => DateRange::applyDates($q, 'pre_sale_order_payments.created_at', $dates, $from, $to))
            ->when($storeId, fn ($q) => $q->where('pre_sale_orders.store_id', $storeId))
            ->selectRaw("pre_sale_order_payments.created_at, pre_sale_order_payments.amount")
            ->get();
        $preSaleByDay = $preSaleByDayRaw
            ->groupBy(fn ($r) => Carbon::parse($r->created_at)->setTimezone($tz)->toDateString())
            ->map(fn ($rows, $date) => (object)[
                'date'   => $date,
                'count'  => $rows->count(),
                'amount' => $rows->sum('amount'),
            ])
            ->sortKeys()
            ->values();

        return $this->success([
            'period'  => ['from' => $from, 'to' => $to],
            'summary' => [
                'total_count'      => (int) $summary->total_count,
                'total_revenue'    => round((float) $summary->total_revenue, 2),
                'total_discount'   => round((float) $summary->total_discount, 2),
                // Aumentos de precio por línea (2026-09-29).
                'total_surcharge'  => round((float) $summary->total_surcharge, 2),
                'total_commission' => round((float) $summary->total_commission, 2),
            ],
            'pre_sale_summary' => [
                'total_count'  => (int) $preSaleSummary->total_count,
                'total_amount' => round((float) $preSaleSummary->total_amount, 2),
            ],
            'by_payment_method' => $byPaymentMethod->map(fn ($r) => [
                'payment_method' => $r->payment_method,
                'count'          => (int) $r->count,
                'amount'         => round((float) $r->amount, 2),
            ]),
            'by_day' => $byDay->map(fn ($r) => [
                'date'   => $r->date,
                'count'  => (int) $r->count,
                'amount' => round((float) $r->amount, 2),
            ]),
            'pre_sale_by_day' => $preSaleByDay->map(fn ($r) => [
                'date'   => $r->date,
                'count'  => (int) $r->count,
                'amount' => round((float) $r->amount, 2),
            ]),
            'by_store' => $byStore?->map(fn ($r) => [
                'store_id' => $r->store_id,
                'store'    => $r->store,
                'count'    => (int) $r->count,
                'amount'   => round((float) $r->amount, 2),
            ]),
        ]);
    }

    // ─── Inventory ────────────────────────────────────────────────────────────

    /**
     * GET /reports/inventory
     * Filters: warehouse_id, store_id, low_stock (boolean), threshold (default 5)
     *
     * Returns current stock levels. If low_stock=true, only items at or below threshold.
     */
    public function inventory(Request $request): JsonResponse
    {
        $warehouseId = $request->integer('warehouse_id') ?: null;
        $storeId     = $this->scopedStoreId($request);
        $lowStock    = filter_var($request->input('low_stock', false), FILTER_VALIDATE_BOOLEAN);
        $threshold   = (float) ($request->input('threshold', 5));

        $rows = DB::table('inventory')
            ->join('products',   'products.id',   '=', 'inventory.product_id')
            ->join('warehouses', 'warehouses.id', '=', 'inventory.warehouse_id')
            ->leftJoin('stores', 'stores.id', '=', 'warehouses.store_id')
            ->when($warehouseId, fn ($q) => $q->where('inventory.warehouse_id', $warehouseId))
            ->when($storeId,     fn ($q) => $q->where('warehouses.store_id', $storeId))
            ->when($lowStock,    fn ($q) => $q->where('inventory.quantity', '<=', $threshold))
            ->select([
                'inventory.id',
                'inventory.product_id',
                'products.name as product_name',
                'products.sku  as product_sku',
                'inventory.warehouse_id',
                'warehouses.name as warehouse_name',
                'stores.name as store_name',
                'inventory.quantity',
            ])
            ->orderBy('products.name')
            ->orderBy('warehouses.name')
            ->get();

        $totals = [
            'total_skus'     => $rows->count(),
            'total_quantity' => round($rows->sum('quantity'), 2),
        ];

        return $this->success([
            'filters' => [
                'warehouse_id' => $warehouseId,
                'store_id'     => $storeId,
                'low_stock'    => $lowStock,
                'threshold'    => $threshold,
            ],
            'summary' => $totals,
            'data'    => $rows->map(fn ($r) => [
                'product'   => ['id' => $r->product_id, 'name' => $r->product_name, 'sku' => $r->product_sku],
                'warehouse' => ['id' => $r->warehouse_id, 'name' => $r->warehouse_name, 'store' => $r->store_name],
                'quantity'  => (float) $r->quantity,
            ]),
        ]);
    }

    // ─── Cash ─────────────────────────────────────────────────────────────────

    /**
     * GET /reports/cash
     * Filters: from (date), to (date), store_id, register_id
     *
     * Returns cash sessions with movement totals and expected closing balance.
     */
    public function cash(Request $request): JsonResponse
    {
        $from       = $request->input('from', now()->startOfMonth()->toDateString());
        $to         = $request->input('to',   now()->toDateString());
        $storeId    = $request->integer('store_id')    ?: null;
        $registerId = $request->integer('register_id') ?: null;
        $userId     = $request->integer('user_id')     ?: null;

        $user    = $request->user();
        $isAdmin = $user && $user->hasRole(['admin', 'super_admin', 'owner', 'dueño']);

        // RBAC: gerente Y cajero anclados a su tienda (ven los cortes de todos
        // los de su tienda — Joel 2026-09-27, para cerrar el día sin gerente);
        // admin libre. ?user_id= sigue filtrando dentro de la tienda.
        if (! $isAdmin) {
            // Fail-closed: sin tienda asignada NO cae al filtro del request.
            $storeId = $user?->store_id ?? -1;
        }

        // Rango en zona del NEGOCIO → UTC (mismo patrón que ventas). Antes
        // whereDate comparaba la fecha UTC del timestamp: una caja abierta a
        // las 7pm Tijuana (= 02:00 UTC del día sig.) se salía del filtro.
        $fromUtc = DateRange::fromUtc($from);
        $toUtc   = DateRange::toUtc($to);

        $sessions = CashRegisterSession::with(['register.store', 'user'])
            // Cortes con `local_date` (fecha del dispositivo del cajero,
            // mandada por la UI al cerrar — Joel 2026-06-11) se filtran por
            // ese día directo. Cortes sin la fecha (abiertos, legacy) caen al
            // TRASLAPE con la vida de la sesión: una caja puede abrir un día
            // y cerrar al siguiente — el corte sale en cualquier día que
            // toque su vida [opened_at, closed_at|ahora].
            ->when($fromUtc || $toUtc, fn ($q) => $q->where(fn ($outer) => $outer
                ->where(fn ($byDate) => $byDate
                    ->whereNotNull('local_date')
                    ->where('local_date', '>=', $from)
                    ->where('local_date', '<=', $to))
                ->orWhere(fn ($overlap) => $overlap
                    ->whereNull('local_date')
                    ->when($toUtc,   fn ($o) => $o->where('opened_at', '<=', $toUtc))
                    ->when($fromUtc, fn ($o) => $o->where(fn ($w) => $w
                        ->whereNull('closed_at')
                        ->orWhere('closed_at', '>=', $fromUtc))))))
            ->when($registerId, fn ($q) => $q->where('register_id', $registerId))
            ->when($userId,     fn ($q) => $q->where('user_id',     $userId))
            ->when($storeId, fn ($q) => $q->whereHas('register', fn ($r) => $r->where('store_id', $storeId)))
            ->orderByDesc('opened_at')
            ->get();

        // Para cada sesión calculamos:
        //  - ventas totales (referencia operativa, incluye tarjeta)
        //  - cobros que SÍ entraron físicamente a caja (solo efectivo/dólares)
        //  - anticipos/liquidaciones de preventa en la ventana del corte
        // El descuadre se basa solo en dinero físico. Antes `expected_cash`
        // sumaba `sales.total` completo (una tarjeta inflaba el "faltante"),
        // y hasta 2026-07-23 el filtro era de EXCLUSIÓN (solo quitaba
        // '%tarjeta%'): una Transferencia contaba como billetes en el cajón.
        // Ahora la clasificación es de INCLUSIÓN (PaymentMethod::isCashLike).
        $sessionIds = $sessions->pluck('id');

        $cashCond = \App\Models\PaymentMethod::cashLikeSqlCondition('pm.name');
        $cardCond = "LOWER(COALESCE(pm.name, '')) LIKE '%tarjeta%'";

        $movementTotals = DB::table('cash_movements')
            ->whereIn('register_session_id', $sessionIds)
            ->selectRaw('register_session_id, type, COALESCE(SUM(amount), 0) as total')
            ->groupBy('register_session_id', 'type')
            ->get()
            ->groupBy('register_session_id');

        $saleTotals = DB::table('sales')
            ->whereIn('register_session_id', $sessionIds)
            ->where('status', Sale::STATUS_COMPLETED)
            ->selectRaw('register_session_id, COUNT(*) as count, COALESCE(SUM(total), 0) as amount, COALESCE(SUM(cash_received_usd), 0) as usd_received, COALESCE(SUM(cash_received_usd * exchange_rate), 0) as usd_mxn_equiv')
            ->groupBy('register_session_id')
            ->get()
            ->keyBy('register_session_id');

        // cash_paid incluye 'returned' para evitar doble resta: la cancelación
        // ya registra su reverso como cash_movement 'salida'. Si se excluyera
        // la venta, el efectivo se restaría dos veces (bug Mario/Macro
        // 2026-08-17: venta $188 efectivo cancelada → esperado −188 en vez de
        // 0). card_paid y other_paid excluyen 'returned': el reembolso va por
        // terminal/banco, no por cash_movement, así que la venta cancelada no
        // debería aparecer en "Cobrado en el turno" (bug 2026-10-08).
        $salePaymentTotals = DB::table('payments')
            ->join('sales', 'sales.id', '=', 'payments.sale_id')
            ->leftJoin('payment_methods as pm', 'pm.id', '=', 'payments.payment_method_id')
            ->whereIn('sales.register_session_id', $sessionIds)
            ->whereIn('sales.status', [Sale::STATUS_COMPLETED, Sale::STATUS_RETURNED])
            ->selectRaw("
                sales.register_session_id,
                COALESCE(SUM(payments.amount), 0) as total_paid,
                COALESCE(SUM(CASE WHEN {$cashCond} THEN payments.amount ELSE 0 END), 0) as cash_paid,
                COALESCE(SUM(CASE WHEN {$cashCond} AND sales.status = 'returned' THEN payments.amount ELSE 0 END), 0) as cash_returned,
                COALESCE(SUM(CASE WHEN {$cardCond} AND sales.status != 'returned' THEN payments.amount ELSE 0 END), 0) as card_paid,
                COALESCE(SUM(CASE WHEN ({$cashCond} OR {$cardCond} OR sales.status = 'returned') THEN 0 ELSE payments.amount END), 0) as other_paid
            ")
            ->groupBy('sales.register_session_id')
            ->get()
            ->keyBy('register_session_id');

        $preSaleTotals = DB::table('cash_register_sessions as sessions')
            ->join('pre_sale_order_payments as psop', 'psop.cashier_id', '=', 'sessions.user_id')
            ->leftJoin('payment_methods as pm', 'pm.id', '=', 'psop.payment_method_id')
            ->join('pre_sale_orders as pso', 'pso.id', '=', 'psop.pre_sale_order_id')
            ->whereIn('sessions.id', $sessionIds)
            ->whereRaw('psop.created_at >= sessions.opened_at')
            ->whereRaw('psop.created_at <= COALESCE(sessions.closed_at, CURRENT_TIMESTAMP)')
            // Pago DEVUELTO (cancelación o reversa, 2026-12-07): su efectivo y
            // sus dólares siguen contando en el corte donde entró — como una
            // venta `returned` en cash_paid — porque la cancelación ya creó su
            // salida de caja. Antes se borraba y el dinero salía dos veces
            // (corte #114, PREV-00084). Lo informativo (cobrado, tarjeta,
            // transferencia) no lo cuenta, como antes.
            ->selectRaw("
                sessions.id as register_session_id,
                COALESCE(SUM(CASE WHEN psop.reverted_at IS NULL THEN psop.amount ELSE 0 END), 0) as total_paid,
                COALESCE(SUM(CASE WHEN {$cashCond} THEN psop.amount ELSE 0 END), 0) as cash_paid,
                COALESCE(SUM(CASE WHEN {$cardCond} AND psop.reverted_at IS NULL THEN psop.amount ELSE 0 END), 0) as card_paid,
                COALESCE(SUM(CASE WHEN {$cashCond} OR {$cardCond} OR psop.reverted_at IS NOT NULL THEN 0 ELSE psop.amount END), 0) as other_paid,
                COALESCE(SUM(psop.cash_received_usd), 0) as usd_received,
                COALESCE(SUM(psop.cash_received_usd * psop.exchange_rate), 0) as usd_mxn_equiv
            ")
            ->groupBy('sessions.id')
            ->get()
            ->keyBy('register_session_id');

        // Compras de insumos por sesión (Fase 2). El efectivo ya está restado
        // vía su cash_movement 'salida' linkeado — esto es drill-down
        // informativo para el corte, NUNCA se re-resta de expected_cash.
        $supplyTotals = DB::table('supply_movements')
            ->whereIn('register_session_id', $sessionIds)
            ->where('type', \App\Models\SupplyMovement::TYPE_PURCHASE)
            ->selectRaw('register_session_id, COUNT(*) as count, COALESCE(SUM(amount), 0) as total')
            ->groupBy('register_session_id')
            ->get()
            ->keyBy('register_session_id');

        // TC de respaldo para valorar dólares contados cuando la sesión no
        // tuvo ventas en USD (raro: billetes contados sin venta que los meta).
        $fallbackTc = (float) (\App\Models\SystemSetting::where('key', 'exchange_rate')->value('value') ?? 0);

        $data = $sessions->map(function ($s) use ($movementTotals, $saleTotals, $salePaymentTotals, $preSaleTotals, $supplyTotals, $fallbackTc) {
            $movements = $movementTotals->get($s->id, collect());
            $entradas  = (float) ($movements->firstWhere('type', 'entrada')?->total ?? 0);
            $salidas   = (float) ($movements->firstWhere('type', 'salida')?->total ?? 0);
            $ajustes   = (float) ($movements->firstWhere('type', 'ajuste')?->total ?? 0);
            $sales     = $saleTotals->get($s->id);
            $salePay   = $salePaymentTotals->get($s->id);
            $preSales  = $preSaleTotals->get($s->id);
            $salesAmt  = (float) ($sales?->amount ?? 0);
            $salesCnt  = (int)   ($sales?->count  ?? 0);
            $cashSales = (float) ($salePay?->cash_paid ?? 0);
            $cashSalesReturned = (float) ($salePay?->cash_returned ?? 0);
            $preSaleAmt = (float) ($preSales?->total_paid ?? 0);
            $cashPreSales = (float) ($preSales?->cash_paid ?? 0);
            $cashCollected = round($cashSales + $cashPreSales, 2);
            // Efectivo NETO (para mostrar en "Cobrado en el turno"): descuenta
            // el efectivo de ventas canceladas. El expected_cash sigue usando
            // el bruto porque la cancelación ya creó su cash_movement salida.
            $cashCollectedNet = round($cashSales - $cashSalesReturned + $cashPreSales, 2);
            // Fuera del cajón (informativo, ventas + anticipos). `transfer`
            // agrupa TODO lo no-efectivo no-tarjeta: hoy en la práctica son
            // transferencias; un método futuro cae aquí (nunca al esperado).
            $cardTotal = round((float) ($salePay?->card_paid ?? 0) + (float) ($preSales?->card_paid ?? 0), 2);
            $transferTotal = round((float) ($salePay?->other_paid ?? 0) + (float) ($preSales?->other_paid ?? 0), 2);

            $expected = round($s->opening_cash + $entradas - $salidas + $ajustes + $cashCollected, 2);

            // Desglose por moneda (Joel 2026-07-30): los dólares recibidos se
            // quedan ÍNTEGROS en el cajón (el cambio siempre se da en pesos),
            // así que el lado USD del esperado es la suma de cash_received_usd
            // y su equivalente en pesos (usd × tc snapshot de cada venta) se
            // descuenta del lado MXN. Salidas/entradas/insumos son pesos.
            // Desde 2026-12-07 también los dólares de anticipos y liquidaciones
            // de preventa (pre_sale_order_payments, mismas columnas).
            $usdReceived = round((float) ($sales?->usd_received ?? 0) + (float) ($preSales?->usd_received ?? 0), 2);
            $usdMxnEquiv = round((float) ($sales?->usd_mxn_equiv ?? 0) + (float) ($preSales?->usd_mxn_equiv ?? 0), 2);
            $expectedUsd = $usdReceived;
            $expectedMxn = round($expected - $usdMxnEquiv, 2);
            $closingUsd  = $s->closing_cash_usd !== null ? (float) $s->closing_cash_usd : null;

            $differenceMxn = null;
            $differenceUsd = null;
            if ($s->closing_cash !== null && $closingUsd !== null) {
                $differenceMxn = round((float) $s->closing_cash - $expectedMxn, 2);
                $differenceUsd = round($closingUsd - $expectedUsd, 2);
            }

            // Compat: cortes sin dólares capturados (sesiones viejas o cajero
            // que no llenó el campo) conservan la diferencia de siempre. Con
            // dólares contados, el total se expresa en MXN usando el TC
            // promedio de la sesión.
            if ($s->closing_cash === null) {
                $difference = null;
            } elseif ($closingUsd === null) {
                $difference = round((float) $s->closing_cash - $expected, 2);
            } else {
                $tcProm = $expectedUsd > 0 ? $usdMxnEquiv / $expectedUsd : $fallbackTc;
                $difference = round($differenceMxn + $differenceUsd * $tcProm, 2);
            }

            return [
                'id'              => $s->id,
                'register'        => ['id' => $s->register->id, 'name' => $s->register->name],
                'store'           => $s->register->store ? ['id' => $s->register->store->id, 'name' => $s->register->store->name] : null,
                'user'            => ['id' => $s->user->id, 'name' => $s->user->name],
                'status'          => $s->status,
                'opened_at'       => $s->opened_at?->toISOString(),
                'closed_at'       => $s->closed_at?->toISOString(),
                'opening_cash'    => (float) $s->opening_cash,
                'closing_cash'    => $s->closing_cash !== null ? (float) $s->closing_cash : null,
                'total_entradas'  => $entradas,
                'total_salidas'   => $salidas,
                'total_ajustes'   => $ajustes,
                'total_sales'     => $salesAmt,
                'total_cash_sales' => round($cashSales, 2),
                'total_card'      => $cardTotal,
                'total_transfer'  => $transferTotal,
                'total_usd_received' => $usdReceived,
                'total_pre_sale_payments' => round($preSaleAmt, 2),
                'total_cash_pre_sale_payments' => round($cashPreSales, 2),
                'cash_collected'      => $cashCollected,
                'cash_collected_net' => $cashCollectedNet,
                'cash_refunded'      => round($cashSalesReturned, 2),
                'sales_count'     => $salesCnt,
                // Insumos comprados con efectivo de esta caja (ya incluidos en
                // total_salidas — informativo, no volver a restar).
                'total_supplies'  => round((float) ($supplyTotals->get($s->id)?->total ?? 0), 2),
                'supplies_count'  => (int) ($supplyTotals->get($s->id)?->count ?? 0),
                'expected_cash'   => $expected,
                // Desglose por moneda del esperado/contado (2026-07-30).
                'usd_mxn_equiv'     => $usdMxnEquiv,
                'expected_cash_mxn' => $expectedMxn,
                'expected_usd'      => $expectedUsd,
                'closing_cash_usd'  => $closingUsd,
                'difference_mxn'    => $differenceMxn,
                'difference_usd'    => $differenceUsd,
                'difference'        => $difference,
            ];
        });

        $summary = [
            'total_sessions'  => $data->count(),
            'total_sales'     => round($data->sum('total_sales'), 2),
            'total_cash_collected' => round($data->sum('cash_collected'), 2),
            'total_card'      => round($data->sum('total_card'), 2),
            'total_transfer'  => round($data->sum('total_transfer'), 2),
            'total_usd_received' => round($data->sum('total_usd_received'), 2),
            'total_pre_sale_payments' => round($data->sum('total_pre_sale_payments'), 2),
            'total_entradas'  => round($data->sum('total_entradas'), 2),
            'total_salidas'   => round($data->sum('total_salidas'), 2),
            'total_supplies'  => round($data->sum('total_supplies'), 2),
        ];

        return $this->success([
            'period'   => ['from' => $from, 'to' => $to],
            'summary'  => $summary,
            'sessions' => $data,
        ]);
    }

    /**
     * GET /reports/cash/{session}/detail
     *
     * Desglose completo de un corte (Joel 2026-06-10): cada ticket de la sesión
     * con sus items y pagos, los abonos/liquidaciones de preventa que cobró ese
     * cajero durante la sesión, y los movimientos de caja (entradas/salidas,
     * incluye reversos de cancelación). RBAC igual que /reports/cash.
     */
    public function cashDetail(Request $request, CashRegisterSession $session): JsonResponse
    {
        $user    = $request->user();
        $isAdmin = $user && $user->isAdminRole();

        $session->load(['register.store', 'user']);

        // Cajero y gerente: cualquier corte de SU tienda (2026-09-27).
        if (! $isAdmin) {
            $sessionStoreId = $session->register?->store_id;
            if ($sessionStoreId === null || (int) $sessionStoreId !== (int) ($user->store_id ?? -1)) {
                return $this->error('No tienes acceso a este corte.', 403);
            }
        }

        // ── Tickets de la sesión, desglosados ────────────────────────────────
        $tickets = Sale::with(['items.product:id,name,sku', 'items.gift:id,sale_item_id', 'payments.paymentMethod:id,name', 'customer:id,name', 'user:id,name'])
            ->where('register_session_id', $session->id)
            ->orderBy('sold_at')
            ->get()
            ->map(fn ($sale) => [
                'id'                  => $sale->id,
                'sold_at'             => $sale->sold_at?->toISOString(),
                'cashier'             => $sale->user?->name,
                'customer'            => $sale->customer?->name,
                'status'              => $sale->status,
                'cancellation_status' => $sale->cancellation_status,
                'subtotal'            => (float) $sale->subtotal,
                'discount'            => (float) $sale->discount,
                'surcharge'           => (float) ($sale->surcharge ?? 0),
                'total'               => (float) $sale->total,
                // Dinero físico recibido (desglose USD del corte, 2026-07-30).
                'cash_received'       => $sale->cash_received !== null ? (float) $sale->cash_received : null,
                'change_amount'       => $sale->change_amount !== null ? (float) $sale->change_amount : null,
                'cash_received_usd'   => $sale->cash_received_usd !== null ? (float) $sale->cash_received_usd : null,
                'exchange_rate'       => $sale->exchange_rate !== null ? (float) $sale->exchange_rate : null,
                'items'               => $sale->items->map(fn ($i) => [
                    // product borrado → cae al snapshot de la línea (2026-08-18).
                    'name'     => $i->product?->name ?? $i->product_name ?? "#{$i->product_id}",
                    'sku'      => $i->product?->sku ?? $i->product_sku,
                    'quantity' => (float) $i->quantity,
                    'price'    => (float) $i->price,
                    'total'    => (float) $i->total,
                    // Neto de la línea (2026-09-29): total − descuento + aumento.
                    'discount_amount'  => (float) ($i->discount_amount ?? 0),
                    'surcharge_amount' => (float) ($i->surcharge_amount ?? 0),
                    'net'              => round((float) $i->total - (float) ($i->discount_amount ?? 0) + (float) ($i->surcharge_amount ?? 0), 2),
                    'is_gift'          => $i->gift !== null,
                ])->values(),
                'payments'            => $sale->payments->map(fn ($p) => [
                    'method' => $p->paymentMethod?->name ?? '—',
                    'amount' => (float) $p->amount,
                ])->values(),
            ])->values();

        // ── Abonos/liquidaciones de preventa cobrados en esta sesión ─────────
        // (la tabla no liga sesión: se toma cajero + ventana del corte)
        // Incluye los DEVUELTOS (`reverted: true`, 2026-12-07): cuentan en el
        // esperado de este corte y su salida viene en movements[], como una
        // venta cancelada viene en tickets[].
        $windowEnd = $session->closed_at ?? now();
        $preSalePayments = DB::table('pre_sale_order_payments')
            ->join('pre_sale_orders', 'pre_sale_orders.id', '=', 'pre_sale_order_payments.pre_sale_order_id')
            ->leftJoin('payment_methods', 'payment_methods.id', '=', 'pre_sale_order_payments.payment_method_id')
            ->where('pre_sale_order_payments.cashier_id', $session->user_id)
            ->whereBetween('pre_sale_order_payments.created_at', [$session->opened_at, $windowEnd])
            ->orderBy('pre_sale_order_payments.created_at')
            ->get([
                'pre_sale_order_payments.id',
                'pre_sale_order_payments.amount',
                'pre_sale_order_payments.created_at',
                'pre_sale_order_payments.cash_received_usd',
                'pre_sale_order_payments.exchange_rate',
                'pre_sale_order_payments.cash_received',
                'pre_sale_order_payments.change_amount',
                'pre_sale_order_payments.reverted_at',
                'pre_sale_orders.code',
                'pre_sale_orders.status as order_status',
                'payment_methods.name as method',
            ])
            ->map(fn ($p) => [
                'id'         => $p->id,
                'folio'      => $p->code,
                'status'     => $p->order_status,
                'method'     => $p->method ?? '—',
                'amount'     => (float) $p->amount,
                'created_at' => $this->rawUtcToIso($p->created_at),
                // Dólares + pesos (2026-12-07): efectivo recibido del ticket.
                'cash_received_usd' => $p->cash_received_usd !== null ? (float) $p->cash_received_usd : null,
                'exchange_rate'     => $p->exchange_rate !== null ? (float) $p->exchange_rate : null,
                'cash_received'     => $p->cash_received !== null ? (float) $p->cash_received : null,
                'change_amount'     => $p->change_amount !== null ? (float) $p->change_amount : null,
                'reverted'          => $p->reverted_at !== null,
            ]);

        // ── Movimientos de caja (incluye reversos de cancelación) ────────────
        $movements = DB::table('cash_movements')
            ->where('register_session_id', $session->id)
            ->orderBy('created_at')
            ->get(['id', 'type', 'amount', 'description', 'created_at'])
            ->map(fn ($m) => [
                'id'          => $m->id,
                'type'        => $m->type,
                'amount'      => (float) $m->amount,
                'description' => $m->description,
                'created_at'  => $this->rawUtcToIso($m->created_at),
            ]);

        return $this->success([
            'session' => [
                'id'           => $session->id,
                'register'     => $session->register?->name,
                'store'        => $session->register?->store?->name,
                'user'         => $session->user?->name,
                'status'       => $session->status,
                'opened_at'    => $session->opened_at?->toISOString(),
                'closed_at'    => $session->closed_at?->toISOString(),
                'opening_cash' => (float) $session->opening_cash,
                'closing_cash' => $session->closing_cash !== null ? (float) $session->closing_cash : null,
            ],
            'tickets'           => $tickets,
            'pre_sale_payments' => $preSalePayments,
            'movements'         => $movements,
            // Insumos comprados con efectivo de esta caja (drill-down del
            // corte; su salida ya viene en movements[]).
            'supply_purchases'  => DB::table('supply_movements')
                ->join('supplies', 'supplies.id', '=', 'supply_movements.supply_id')
                ->where('supply_movements.register_session_id', $session->id)
                ->where('supply_movements.type', \App\Models\SupplyMovement::TYPE_PURCHASE)
                ->orderBy('supply_movements.created_at')
                ->get([
                    'supply_movements.id',
                    'supplies.name',
                    'supplies.category',
                    'supply_movements.quantity',
                    'supply_movements.amount',
                    'supply_movements.note',
                    'supply_movements.created_at',
                ])
                ->map(fn ($p) => [
                    'id'         => $p->id,
                    'name'       => $p->name,
                    'category'   => $p->category,
                    'quantity'   => (float) $p->quantity,
                    'amount'     => (float) $p->amount,
                    'note'       => $p->note,
                    'created_at' => $this->rawUtcToIso($p->created_at),
                ]),
        ]);
    }

    /**
     * DB::table devuelve los timestamps como texto sin zona ("2026-11-03 21:23:20",
     * guardado en UTC). Sin la zona, el navegador los toma como hora local y
     * Cortes de Caja enseña la hora UTC como si fuera la de Tijuana (2026-11-03).
     */
    private function rawUtcToIso(string $timestamp): string
    {
        return Carbon::parse($timestamp, 'UTC')->toISOString();
    }

    // ─── Top Products ─────────────────────────────────────────────────────────

    /**
     * GET /reports/top-products
     * Filters: from, to, dates, store_id, limit (default 50, max 500), search, category_id,
     * item_type (product|manga|all), sort_by (name|unit_price|unit_cost|total_quantity|total_revenue|utilidad), sort_dir
     *
     * Pantalla Estadística (Ruben 2026-10-21): un renglón por producto + precio + costo
     * (socio vs normal, costo real de cada compra), con image_url. `unit_cost` solo va
     * a admin o a quien tiene can_view_cost (ADR-015); sin ese permiso tampoco se
     * puede ordenar por costo o utilidad.
     */
    public function topProducts(Request $request): JsonResponse
    {
        $from        = $request->input('from', now()->startOfMonth()->toDateString());
        $to          = $request->input('to',   now()->toDateString());
        $storeId     = $this->scopedStoreId($request);
        $limit       = min((int) ($request->input('limit', 50)), 500);
        $search      = trim((string) $request->input('search', ''));
        $dates       = DateRange::parseDatesParam($request->input('dates'));
        $categoryId  = $request->input('category_id');
        $itemType    = $request->input('item_type', 'all'); // product | manga | all
        $canViewCost = (bool) $request->user()?->canViewCost();

        // 'product' → solo regulares; 'manga' → solo tomos (product_type='manga' + legacy manga_id); 'all' → todo
        $includeProducts = true; // la query de productos siempre corre, se filtra por product_type
        $includeMangas   = $itemType !== 'product'; // legacy manga_id solo cuando no es filtro 'product'

        $sortBy  = $request->input('sort_by', 'total_revenue');
        $sortDir = strtolower((string) $request->input('sort_dir', 'desc')) === 'asc' ? 'asc' : 'desc';
        $allowedSorts = $canViewCost
            ? ['name', 'unit_price', 'unit_cost', 'total_quantity', 'total_revenue', 'utilidad']
            : ['name', 'unit_price', 'total_quantity', 'total_revenue'];
        if (! in_array($sortBy, $allowedSorts, true)) {
            $sortBy = 'total_revenue';
        }
        // Postgres acepta un alias solo si va solo en el ORDER BY; la utilidad es
        // una expresión, así que se escribe completa.
        $orderSql = fn (string $costSql): string => $sortBy === 'utilidad'
            ? '(' . self::LINE_REVENUE_SQL . ") - {$costSql} * COALESCE(SUM(sale_items.quantity), 0) {$sortDir}"
            : "{$sortBy} {$sortDir}";

        $products = collect();
        if ($includeProducts) {
            $products = DB::table('sale_items')
                ->join('sales',    'sales.id',    '=', 'sale_items.sale_id')
                ->leftJoin('products', 'products.id', '=', 'sale_items.product_id')
                // Regalos (2026-10-31): renglón aparte, no se mezcla con ventas
                // reales del mismo producto que también traigan costo 0.
                ->leftJoin('sale_gifts', 'sale_gifts.sale_item_id', '=', 'sale_items.id')
                ->when($categoryId, fn ($q) => $q
                    ->join('product_category_assignments', 'product_category_assignments.product_id', '=', 'sale_items.product_id')
                    ->where('product_category_assignments.category_id', $categoryId)
                )
                ->where('sales.status', Sale::STATUS_COMPLETED)
                ->tap(fn ($q) => DateRange::applyDates($q, 'sales.sold_at', $dates, $from, $to))
                ->where(fn ($q) => $q
                    ->whereNotNull('sale_items.product_id')
                    ->orWhereNotNull('sale_items.product_name'))
                // 'product' = todo menos tomos: paquetes de productos y productos ya
                // borrados (sin fila en products, tipo NULL) también son «Productos».
                // 'manga' = tomos y paquetes de tomos (bundle_kind='manga', 2026-11-30).
                ->when($itemType === 'product', fn ($q) => $q->where(fn ($w) => $w
                    ->whereNull('products.product_type')
                    ->orWhere(fn ($x) => $x
                        ->where('products.product_type', '!=', 'manga')
                        ->where(fn ($y) => $y
                            ->where('products.product_type', '!=', 'bundle')
                            ->orWhereNull('products.bundle_kind')
                            ->orWhere('products.bundle_kind', '!=', 'manga')))))
                ->when($itemType === 'manga', fn ($q) => $q->where(fn ($w) => $w
                    ->where('products.product_type', 'manga')
                    ->orWhere(fn ($x) => $x
                        ->where('products.product_type', 'bundle')
                        ->where('products.bundle_kind', 'manga'))))
                ->when($storeId, fn ($q) => $q->where('sales.store_id', $storeId))
                ->when($search !== '', fn ($q) => $q->where(fn ($w) => $w
                    ->whereLike(DB::raw('COALESCE(products.name, sale_items.product_name)'), "%{$search}%", caseSensitive: false)
                    ->orWhereLike(DB::raw('COALESCE(products.sku, sale_items.product_sku)'), "%{$search}%", caseSensitive: false)
                ))
                ->selectRaw('
                    sale_items.product_id as id,
                    COALESCE(products.name, sale_items.product_name) as name,
                    COALESCE(products.sku, sale_items.product_sku) as sku,
                    \'product\' as type,
                    CASE WHEN sale_items.product_id IS NULL THEN 1 ELSE 0 END as deleted,
                    sale_items.price as unit_price,
                    COALESCE(sale_items.cost, products.cost, 0) as unit_cost,
                    CASE WHEN sale_gifts.id IS NULL THEN 0 ELSE 1 END as is_gift,
                    COUNT(DISTINCT sale_items.sale_id) as times_sold,
                    COALESCE(SUM(sale_items.quantity), 0) as total_quantity,
                    ' . self::LINE_REVENUE_SQL . ' as total_revenue
                ')
                ->groupBy(
                    'sale_items.product_id',
                    DB::raw('COALESCE(products.name, sale_items.product_name)'),
                    DB::raw('COALESCE(products.sku, sale_items.product_sku)'),
                    'sale_items.price',
                    DB::raw('COALESCE(sale_items.cost, products.cost, 0)'),
                    DB::raw('CASE WHEN sale_gifts.id IS NULL THEN 0 ELSE 1 END'),
                )
                ->orderByRaw($orderSql('COALESCE(sale_items.cost, products.cost, 0)'))
                ->limit($limit)
                ->get();
        }

        $mangas = collect();
        if ($includeMangas && ! $categoryId) {
            $mangas = DB::table('sale_items')
                ->join('sales',  'sales.id',  '=', 'sale_items.sale_id')
                ->join('mangas', 'mangas.id', '=', 'sale_items.manga_id')
                ->where('sales.status', Sale::STATUS_COMPLETED)
                ->tap(fn ($q) => DateRange::applyDates($q, 'sales.sold_at', $dates, $from, $to))
                ->whereNotNull('sale_items.manga_id')
                ->when($storeId, fn ($q) => $q->where('sales.store_id', $storeId))
                ->when($search !== '', fn ($q) => $q->where(fn ($w) => $w
                    ->whereLike('mangas.name', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('mangas.code', "%{$search}%", caseSensitive: false)
                ))
                ->selectRaw('
                    sale_items.manga_id as id,
                    mangas.name,
                    mangas.code as sku,
                    \'manga\' as type,
                    mangas.image_path as image_path,
                    sale_items.price as unit_price,
                    COALESCE(sale_items.cost, mangas.cost, 0) as unit_cost,
                    0 as is_gift,
                    COUNT(DISTINCT sale_items.sale_id) as times_sold,
                    COALESCE(SUM(sale_items.quantity), 0) as total_quantity,
                    ' . self::LINE_REVENUE_SQL . ' as total_revenue
                ')
                ->groupBy('sale_items.manga_id', 'mangas.name', 'mangas.code', 'mangas.image_path', 'sale_items.price', DB::raw('COALESCE(sale_items.cost, mangas.cost, 0)'))
                ->orderByRaw($orderSql('COALESCE(sale_items.cost, mangas.cost, 0)'))
                ->limit($limit)
                ->get();
        }

        // Cada query ya viene ordenada y limitada; al juntarlas se reordena y se
        // vuelve a cortar para que el límite y el orden valgan sobre el total.
        $sortValue = fn ($r) => match ($sortBy) {
            'name'     => mb_strtolower((string) $r->name),
            'utilidad' => (float) $r->total_revenue - (float) $r->unit_cost * (float) $r->total_quantity,
            default    => (float) $r->{$sortBy},
        };
        $combined = $products->concat($mangas)
            ->sortBy($sortValue, SORT_REGULAR, $sortDir === 'desc')
            ->take($limit)
            ->values();

        // La foto se busca aparte: un JOIN a product_images duplicaba renglones
        // (y sumaba doble) cuando 2 fotos empatan en sort_order — subir una foto
        // siempre guarda 0.
        $productIds = $combined->where('type', 'product')->pluck('id')->filter()->unique()->values();
        $images = $productIds->isEmpty() ? collect() : ProductImage::query()
            ->whereIn('product_id', $productIds)
            ->whereNotNull('image_path')
            ->where('image_path', '!=', '0')
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get(['product_id', 'image_path'])
            ->unique('product_id')
            ->pluck('image_path', 'product_id');

        return $this->success([
            'period' => ['from' => $from, 'to' => $to],
            'data'   => $combined->map(fn ($r) => [
                'id'             => $r->id,
                'name'           => $r->name,
                'sku'            => $r->sku,
                'type'           => $r->type,
                'image_url'      => ProductImage::resolveUrl(
                    $r->type === 'product' ? ($images[$r->id] ?? null) : $r->image_path
                ),
                'unit_price'     => round((float) ($r->unit_price ?? 0), 2),
                ...($canViewCost ? ['unit_cost' => round((float) ($r->unit_cost ?? 0), 2)] : []),
                'times_sold'     => (int)   $r->times_sold,
                'total_quantity' => round((float) $r->total_quantity, 2),
                'total_revenue'  => round((float) $r->total_revenue,  2),
                'is_gift'        => (bool) $r->is_gift,
            ]),
        ]);
    }

    // ─── Customers ────────────────────────────────────────────────────────────

    /**
     * GET /reports/customers
     * Filters: from (date), to (date), store_id, limit (default 20, max 100)
     *
     * Returns top customers by spend. Also shows current credit balance.
     */
    public function customers(Request $request): JsonResponse
    {
        $from    = $request->input('from', now()->startOfMonth()->toDateString());
        $to      = $request->input('to',   now()->toDateString());
        $storeId = $this->scopedStoreId($request);
        $limit   = min((int) ($request->input('limit', 20)), 100);

        $rows = DB::table('sales')
            ->join('customers', 'customers.id', '=', 'sales.customer_id')
            ->where('sales.status', Sale::STATUS_COMPLETED)
            ->whereDate('sales.sold_at', '>=', $from)
            ->whereDate('sales.sold_at', '<=', $to)
            ->whereNotNull('sales.customer_id')
            ->when($storeId, fn ($q) => $q->where('sales.store_id', $storeId))
            ->selectRaw('
                customers.id,
                customers.name,
                customers.phone,
                COUNT(*) as total_purchases,
                COALESCE(SUM(sales.total), 0) as total_spent
            ')
            ->groupBy('customers.id', 'customers.name', 'customers.phone')
            ->orderByDesc('total_spent')
            ->limit($limit)
            ->get();

        // Attach current credit balances
        $customerIds = $rows->pluck('id');
        $credits = DB::table('customer_credit')
            ->whereIn('customer_id', $customerIds)
            ->selectRaw('customer_id, COALESCE(SUM(amount), 0) as balance')
            ->groupBy('customer_id')
            ->get()
            ->keyBy('customer_id');

        return $this->success([
            'period' => ['from' => $from, 'to' => $to],
            'data'   => $rows->map(fn ($r) => [
                'id'              => $r->id,
                'name'            => $r->name,
                'phone'           => $r->phone,
                'total_purchases' => (int)   $r->total_purchases,
                'total_spent'     => round((float) $r->total_spent, 2),
                'credit_balance'  => round((float) ($credits->get($r->id)?->balance ?? 0), 2),
            ]),
        ]);
    }

    // ─── Pre-sales ────────────────────────────────────────────────────────────

    /**
     * GET /reports/pre-sales
     * Filters: from, to, store_id
     *
     * Returns totals (orders, collected, pending) and daily breakdown.
     * UNIONs legacy pre_sale_payments + new pre_sale_order_payments.
     */
    public function preSales(Request $request): JsonResponse
    {
        $from    = $request->input('from', now()->startOfMonth()->toDateString());
        $to      = $request->input('to',   now()->toDateString());
        $storeId = $this->scopedStoreId($request);

        // New schema — total revenue from items, collected from payments
        $newOrders = DB::table('pre_sale_orders')
            ->whereDate('pre_sale_orders.created_at', '>=', $from)
            ->whereDate('pre_sale_orders.created_at', '<=', $to)
            ->when($storeId, fn ($q) => $q->where('pre_sale_orders.store_id', $storeId))
            ->count();

        $newRevenue = DB::table('pre_sale_order_items')
            ->join('pre_sale_orders', 'pre_sale_orders.id', '=', 'pre_sale_order_items.pre_sale_order_id')
            ->whereDate('pre_sale_orders.created_at', '>=', $from)
            ->whereDate('pre_sale_orders.created_at', '<=', $to)
            ->when($storeId, fn ($q) => $q->where('pre_sale_orders.store_id', $storeId))
            // Neto: con el descuento manual por partida (2026-11-16).
            ->sum(DB::raw('pre_sale_order_items.quantity * pre_sale_order_items.unit_price - COALESCE(pre_sale_order_items.discount_amount, 0)'));

        $newCollected = DB::table('pre_sale_order_payments')
            ->join('pre_sale_orders', 'pre_sale_orders.id', '=', 'pre_sale_order_payments.pre_sale_order_id')
            ->whereNull('pre_sale_order_payments.reverted_at')
            ->whereDate('pre_sale_order_payments.created_at', '>=', $from)
            ->whereDate('pre_sale_order_payments.created_at', '<=', $to)
            ->when($storeId, fn ($q) => $q->where('pre_sale_orders.store_id', $storeId))
            ->sum('pre_sale_order_payments.amount');

        // Daily breakdown (esquema nuevo)
        $daily = DB::table('pre_sale_order_payments')
            ->join('pre_sale_orders', 'pre_sale_orders.id', '=', 'pre_sale_order_payments.pre_sale_order_id')
            ->whereNull('pre_sale_order_payments.reverted_at')
            ->whereDate('pre_sale_order_payments.created_at', '>=', $from)
            ->whereDate('pre_sale_order_payments.created_at', '<=', $to)
            ->when($storeId, fn ($q) => $q->where('pre_sale_orders.store_id', $storeId))
            ->selectRaw('DATE(pre_sale_order_payments.created_at) as day, SUM(pre_sale_order_payments.amount) as collected')
            ->groupBy(DB::raw('DATE(pre_sale_order_payments.created_at)'))
            ->orderBy('day')
            ->get();

        return $this->success([
            'period'  => ['from' => $from, 'to' => $to],
            'summary' => [
                'total_orders'    => $newOrders,
                'total_revenue'   => round((float) $newRevenue, 2),
                'total_collected' => round((float) $newCollected, 2),
                'total_pending'   => round((float) ($newRevenue - $newCollected), 2),
            ],
            'daily'   => $daily->map(fn ($r) => [
                'day'       => $r->day,
                'collected' => round((float) $r->collected, 2),
            ]),
        ]);
    }
}
