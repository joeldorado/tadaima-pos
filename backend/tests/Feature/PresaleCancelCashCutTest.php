<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\CashMovement;
use App\Models\CashRegister;
use App\Models\CashRegisterSession;
use App\Models\Company;
use App\Models\Customer;
use App\Models\PaymentMethod;
use App\Models\PreSaleCatalog;
use App\Models\PreSaleOrder;
use App\Models\PreSaleOrderItem;
use App\Models\PreSaleOrderPayment;
use App\Models\SaleCancellation;
use App\Models\Store;
use App\Models\User;
use App\Support\DateRange;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Esperado del corte cuando se cancela un folio de preventa o se revierte su
 * entrega (caso de prod: reversa de $4,200 del 2026-11-14).
 *
 * El dinero de una preventa devuelta sale del cajón UNA vez. En ventas eso ya
 * se cumple: la venta cancelada se sigue contando (`completed` + `returned`) y
 * la salida de caja resta una sola vez. Aquí se pide lo mismo:
 *
 *  - Misma caja: cobro $X y devuelvo $X → el cajón queda igual que al abrir.
 *  - Otra caja: el corte donde se cobró NO cambia después de cerrado; el
 *    corte donde se devolvió baja $X (su salida).
 *
 * Arreglo: el pago ya no se borra, se marca devuelto (`reverted_at`). Cuenta en
 * el corte donde entró (pesos y dólares) y nada más lo ve: saldo del folio,
 * reportes, otra reversa. La migración 2026_12_08_000003 regresa así el pago
 * que la reversa del 13-nov borró.
 *
 * Reloj congelado y `created_at` explícitos (ver docblock de
 * CashReportRangeTest): en Postgres el default CURRENT_TIMESTAMP es la hora
 * de inicio de la transacción del test y la ventana del corte se compara
 * contra ella.
 */
class PresaleCancelCashCutTest extends TestCase
{
    use RefreshDatabase;

    private const DAY = '2026-11-14';

    private Store $store;
    private User $cashier;
    private Customer $customer;
    private PaymentMethod $cash;
    private CashRegister $register;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(Carbon::parse(self::DAY . ' 18:00:00', DateRange::timezone()));

        $company        = Company::create(['name' => 'Test Co']);
        $this->store    = Store::create(['company_id' => $company->id, 'name' => 'Centro']);
        $this->cashier  = User::create([
            'name' => 'Cajero', 'email' => 'cajero@test.com', 'password' => bcrypt('x'),
            'company_id' => $company->id, 'store_id' => $this->store->id,
        ]);
        $this->customer = Customer::create(['name' => 'Ana Torres']);
        $this->cash     = PaymentMethod::create([
            'name' => 'Efectivo', 'allow_cash' => true, 'allow_card' => false, 'active' => true,
        ]);
        $this->register = CashRegister::create(['store_id' => $this->store->id, 'name' => 'Caja 1', 'active' => true]);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function openSession(float $opening, Carbon $openedAt): CashRegisterSession
    {
        return CashRegisterSession::create([
            'register_id' => $this->register->id, 'user_id' => $this->cashier->id,
            'opening_cash' => $opening, 'opened_at' => $openedAt->copy()->utc(),
            'status' => CashRegisterSession::STATUS_OPEN,
        ]);
    }

    /** Cierra con hora explícita y lo que el cajero contó en el cajón. */
    private function closeSession(CashRegisterSession $session, Carbon $closedAt, float $counted): void
    {
        $session->update([
            'status' => CashRegisterSession::STATUS_CLOSED,
            'closed_at' => $closedAt->copy()->utc(),
            'closing_cash' => $counted,
        ]);
    }

    private function at(string $time): Carbon
    {
        return Carbon::parse(self::DAY . ' ' . $time, DateRange::timezone());
    }

    /** Folio LISTO con una partida que ya llegó (costo capturado). */
    private function makeOrder(float $price): array
    {
        $catalog = PreSaleCatalog::create([
            'product_name' => 'Figura', 'price_1' => $price, 'cost' => round($price * 0.6, 2),
            'status' => PreSaleCatalog::STATUS_ARRIVED, 'created_by' => $this->cashier->id,
        ]);
        $catalog->storeLimits()->create(['store_id' => $this->store->id, 'limit_qty' => 50]);

        $order = PreSaleOrder::create([
            'code' => 'PREV-' . uniqid(), 'store_id' => $this->store->id,
            'user_id' => $this->cashier->id, 'customer_id' => $this->customer->id,
            'status' => PreSaleOrder::STATUS_READY,
        ]);
        $item = $order->items()->create([
            'pre_sale_catalog_id' => $catalog->id, 'quantity' => 1, 'price_level' => 1,
            'unit_price' => $price, 'cost' => $catalog->cost,
            'status' => PreSaleOrderItem::STATUS_PENDING,
        ]);

        return [$order, $item];
    }

    /**
     * Anticipo en efectivo con hora explícita dentro de la ventana del corte.
     *
     * @param  array<string, float>  $usd  cash_received_usd / exchange_rate
     */
    private function payAdvance(PreSaleOrder $order, float $amount, Carbon $paidAt, array $usd = []): PreSaleOrderPayment
    {
        return PreSaleOrderPayment::forceCreate([
            'pre_sale_order_id' => $order->id, 'amount' => $amount,
            'payment_method_id' => $this->cash->id, 'cashier_id' => $this->cashier->id,
            'notes' => 'Anticipo inicial', 'created_at' => $paidAt->copy()->utc(),
        ] + $usd);
    }

    private function makeAdmin(): User
    {
        $admin = User::create([
            'name' => 'Admin', 'email' => 'admin@test.com', 'password' => bcrypt('x'),
            'company_id' => $this->store->company_id, 'store_id' => null,
        ]);
        $roleId = DB::table('roles')->where('name', 'admin')->value('id')
            ?? DB::table('roles')->insertGetId(['name' => 'admin', 'guard_name' => 'api', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('model_has_roles')->insert(['role_id' => $roleId, 'model_type' => User::class, 'model_id' => $admin->id]);

        return $admin;
    }

    /** Entrega con cobro desde Caja; fija la hora del pago dentro del corte. */
    private function deliverWithPayment(PreSaleOrder $order, PreSaleOrderItem $item, float $amount, Carbon $paidAt): void
    {
        $this->actingAs($this->cashier)
            ->patchJson("/api/v1/pre-sale-orders/{$order->id}/status", [
                'status'   => 'delivered',
                'item_ids' => [$item->id],
                'payment'  => ['amount' => $amount, 'payment_method_id' => $this->cash->id],
            ])
            ->assertOk();

        $paymentId = $order->payments()->orderByDesc('id')->value('id');
        DB::table('pre_sale_order_payments')->where('id', $paymentId)
            ->update(['created_at' => $paidAt->copy()->utc()]);
    }

    private function cancel(PreSaleOrder $order, string $mode, CashRegisterSession $session): TestResponse
    {
        return $this->actingAs($this->cashier)
            ->postJson("/api/v1/pre-sale-orders/{$order->id}/cancel", [
                'mode' => $mode, 'reason_code' => 'cliente_devuelve',
                'cash_session_id' => $session->id,
            ]);
    }

    /** @return array<string, mixed> el renglón del corte en GET /reports/cash */
    private function cut(CashRegisterSession $session): array
    {
        $rows = $this->actingAs($this->cashier)
            ->getJson('/api/v1/reports/cash?from=' . self::DAY . '&to=' . self::DAY)
            ->assertOk()
            ->json('data.sessions');

        $row = collect($rows)->firstWhere('id', $session->id);
        $this->assertNotNull($row, "El corte {$session->id} no salió en el reporte");

        return $row;
    }

    // ── Misma caja ────────────────────────────────────────────────────────────

    public function test_cancelar_folio_en_la_misma_caja_no_resta_dos_veces(): void
    {
        [$order] = $this->makeOrder(1000);
        $session = $this->openSession(500, $this->at('09:00'));
        $this->payAdvance($order, 1000, $this->at('10:00'));

        $this->cancel($order, 'full', $session)->assertOk();
        $this->closeSession($session, $this->at('18:30'), 500);

        // Cajón: 500 de fondo + 1000 del anticipo − 1000 devueltos = 500.
        $cut = $this->cut($session);
        $this->assertEquals(500.0, $cut['expected_cash']);
        $this->assertEquals(500.0, $cut['expected_cash_mxn']);
        $this->assertEquals(0.0, $cut['difference']);
    }

    public function test_revertir_entrega_en_la_misma_caja_no_resta_dos_veces(): void
    {
        [$order, $item] = $this->makeOrder(4800);
        $session = $this->openSession(500, $this->at('09:00'));
        $this->payAdvance($order, 600, $this->at('10:00'));
        $this->deliverWithPayment($order, $item, 4200, $this->at('11:00'));

        $this->cancel($order, 'liquidation_rollback', $session)->assertOk();
        $this->closeSession($session, $this->at('18:30'), 1100);

        // Cajón: 500 + 600 de anticipo + 4200 de liquidación − 4200 devueltos = 1100.
        $cut = $this->cut($session);
        $this->assertEquals(1100.0, $cut['expected_cash']);
        $this->assertEquals(0.0, $cut['difference']);
        // El anticipo sigue cobrado: el folio vuelve a «listo» con su anticipo.
        $this->assertEquals(600.0, (float) $order->payments()->sum('amount'));

        // La liquidación no se borró: quedó devuelta y ligada a su cancelación.
        $reverted = PreSaleOrderPayment::onlyTrashed()->where('pre_sale_order_id', $order->id)->sole();
        $this->assertEquals(4200.0, $reverted->amount);
        $this->assertSame(SaleCancellation::sole()->id, (int) $reverted->sale_cancellation_id);

        // Desglose del corte: el cobro sale marcado y su salida en movimientos.
        $detail = $this->actingAs($this->cashier)
            ->getJson("/api/v1/reports/cash/{$session->id}/detail")
            ->assertOk()
            ->json('data');
        $payments = collect($detail['pre_sale_payments']);
        $this->assertEquals([600.0, 4200.0], $payments->pluck('amount')->map(fn ($a) => (float) $a)->all());
        $this->assertSame([false, true], $payments->pluck('reverted')->all());
        $this->assertEquals(4200.0, (float) collect($detail['movements'])->firstWhere('type', 'salida')['amount']);

        // Lo informativo no cuenta lo devuelto.
        $this->assertEquals(600.0, $cut['total_pre_sale_payments']);
    }

    public function test_cancelar_el_folio_despues_de_revertir_devuelve_solo_lo_vigente(): void
    {
        [$order, $item] = $this->makeOrder(4800);
        $session = $this->openSession(500, $this->at('09:00'));
        $this->payAdvance($order, 600, $this->at('10:00'));
        $this->deliverWithPayment($order, $item, 4200, $this->at('11:00'));

        $this->cancel($order, 'liquidation_rollback', $session)->assertOk();
        $this->cancel($order, 'full', $session)
            ->assertOk()
            ->assertJsonPath('data.cancellation.amount_refunded', 600);
        $this->closeSession($session, $this->at('18:30'), 500);

        // 500 + 600 + 4200 − 4200 − 600 = 500. La liquidación devuelta no se devuelve dos veces.
        $cut = $this->cut($session);
        $this->assertEquals(500.0, $cut['expected_cash']);
        $this->assertEquals(0.0, $cut['difference']);
        $this->assertSame(2, PreSaleOrderPayment::onlyTrashed()->where('pre_sale_order_id', $order->id)->count());
        $this->assertSame(0, $order->payments()->count());
    }

    // ── Otra caja ─────────────────────────────────────────────────────────────

    public function test_cancelar_en_otra_caja_no_cambia_el_corte_donde_se_cobro(): void
    {
        [$order] = $this->makeOrder(1000);

        // Mañana: cobra el anticipo y cierra cuadrado (500 + 1000).
        $morning = $this->openSession(500, $this->at('08:00'));
        $this->payAdvance($order, 1000, $this->at('09:00'));
        $this->closeSession($morning, $this->at('12:00'), 1500);
        $this->assertEquals(1500.0, $this->cut($morning)['expected_cash']);

        // Tarde: abre otra caja y devuelve el anticipo.
        $afternoon = $this->openSession(2000, $this->at('13:00'));
        $this->cancel($order, 'full', $afternoon)->assertOk();
        $this->closeSession($afternoon, $this->at('18:30'), 1000);

        // El corte de la mañana ya cerró cuadrado: no puede cambiar.
        $morningCut = $this->cut($morning);
        $this->assertEquals(1500.0, $morningCut['expected_cash']);
        $this->assertEquals(0.0, $morningCut['difference']);

        // El de la tarde baja lo devuelto: 2000 − 1000 = 1000.
        $afternoonCut = $this->cut($afternoon);
        $this->assertEquals(1000.0, $afternoonCut['expected_cash']);
        $this->assertEquals(0.0, $afternoonCut['difference']);
    }

    // ── Dólares ───────────────────────────────────────────────────────────────

    public function test_anticipo_con_dolares_devuelto_en_la_misma_caja(): void
    {
        [$order] = $this->makeOrder(1000);
        $session = $this->openSession(2000, $this->at('09:00'));
        // US$50 @ 18 ($900) + $100 en pesos. La devolución sale en pesos ($1,000).
        $this->payAdvance($order, 1000, $this->at('10:00'), ['cash_received_usd' => 50, 'exchange_rate' => 18]);

        $this->cancel($order, 'full', $session)->assertOk();

        // Cajón: pesos 2000 + 100 − 1000 = 1100; los US$50 se quedan.
        $this->closeSession($session, $this->at('18:30'), 1100);
        $session->update(['closing_cash_usd' => 50]);

        $cut = $this->cut($session);
        $this->assertEquals(1100.0, $cut['expected_cash_mxn']);
        $this->assertEquals(50.0, $cut['expected_usd']);
        $this->assertEquals(0.0, $cut['difference_mxn']);
        $this->assertEquals(0.0, $cut['difference_usd']);
    }

    public function test_anticipo_con_dolares_devuelto_en_otra_caja_no_cambia_el_corte_donde_entro(): void
    {
        [$order] = $this->makeOrder(1000);

        $morning = $this->openSession(500, $this->at('08:00'));
        $this->payAdvance($order, 1000, $this->at('09:00'), ['cash_received_usd' => 50, 'exchange_rate' => 18]);
        $this->closeSession($morning, $this->at('12:00'), 600);
        $morning->update(['closing_cash_usd' => 50]);
        $before = $this->cut($morning);

        $afternoon = $this->openSession(2000, $this->at('13:00'));
        $this->cancel($order, 'full', $afternoon)->assertOk();
        $this->closeSession($afternoon, $this->at('18:30'), 1000);

        $after = $this->cut($morning);
        $this->assertEquals(600.0, $after['expected_cash_mxn']);
        $this->assertEquals(50.0, $after['expected_usd']);
        $this->assertSame(
            [$before['expected_cash_mxn'], $before['expected_usd'], $before['difference']],
            [$after['expected_cash_mxn'], $after['expected_usd'], $after['difference']],
        );
        $this->assertEquals(1000.0, $this->cut($afternoon)['expected_cash_mxn']);
    }

    // ── Borrar corte ──────────────────────────────────────────────────────────

    public function test_borrar_corte_no_se_lleva_un_pago_devuelto_de_otro_corte(): void
    {
        [$order, $item] = $this->makeOrder(4800);
        // El folio se crea en el corte de la mañana (su anticipo ahí)...
        $morning = $this->openSession(500, $this->at('17:00'));
        $this->payAdvance($order, 600, $this->at('17:30'));
        $this->closeSession($morning, $this->at('18:10'), 1100);

        // ...y en la tarde se liquida y se revierte esa entrega.
        $afternoon = $this->openSession(500, $this->at('18:20'));
        $this->deliverWithPayment($order, $item, 4200, $this->at('18:40'));
        $this->cancel($order, 'liquidation_rollback', $afternoon)->assertOk();

        // Borrar el corte de la mañana borraría el folio y, en cascada, la
        // liquidación devuelta que cuenta en el corte de la tarde.
        $preview = $this->actingAs($this->makeAdmin())
            ->getJson("/api/v1/cash/sessions/{$morning->id}/delete-preview")
            ->assertOk()
            ->json('data');
        $this->assertSame([], $preview['presales']);
        $this->assertNotEmpty(array_filter($preview['blockers'], fn ($b) => str_contains($b, $order->code)));
    }

    // ── Migración: el pago que borró la reversa del 13-nov ───────────────────

    public function test_migracion_regresa_como_devuelto_el_pago_borrado(): void
    {
        [$order] = $this->makeOrder(5000);
        $session = $this->openSession(0, $this->at('09:00'));
        $this->payAdvance($order, 800, $this->at('09:30'));
        $liquidation = $this->payAdvance($order, 4200, $this->at('10:00'));

        // Como lo dejaba el código de antes: salida de caja, snapshot y pago BORRADO.
        $movement = CashMovement::create([
            'register_session_id' => $session->id, 'type' => 'salida', 'amount' => 4200,
            'description' => "Cancelación preventa {$order->code} · liquidation_rollback · otro",
        ]);
        $cancellation = SaleCancellation::create([
            'pre_sale_order_id' => $order->id, 'mode' => 'liquidation_rollback', 'reason_code' => 'otro',
            'amount_refunded' => 4200, 'cash_movement_id' => $movement->id, 'cash_session_id' => $session->id,
            'items_snapshot' => [], 'cancelled_by' => $this->cashier->id, 'cancelled_at' => $this->at('17:34')->utc(),
            'payment_snapshot' => [
                'payment_id' => $liquidation->id, 'amount' => 4200, 'payment_method' => 'Efectivo',
                'cashier' => 'Cajero', 'cashier_id' => $this->cashier->id,
                'paid_at' => $this->at('10:00')->utc()->toISOString(), 'notes' => null,
            ],
        ]);
        // Otra cancelación vieja con un método que ya no existe: no se toca.
        SaleCancellation::create([
            'pre_sale_order_id' => $order->id, 'mode' => 'full', 'reason_code' => 'otro',
            'amount_refunded' => 10, 'items_snapshot' => [], 'cancelled_by' => $this->cashier->id,
            'cancelled_at' => $this->at('17:40')->utc(),
            'payment_snapshot' => ['payments' => [[
                'payment_id' => 999999, 'amount' => 10, 'payment_method' => 'Vales',
                'cashier_id' => $this->cashier->id, 'paid_at' => $this->at('10:30')->utc()->toISOString(),
            ]]],
        ]);
        DB::table('pre_sale_order_payments')->where('id', $liquidation->id)->delete();
        $this->closeSession($session, $this->at('18:30'), 800);
        $this->assertEquals(-3400.0, $this->cut($session)['expected_cash']);

        $migration = require database_path('migrations/2026_12_08_000003_restore_reverted_presale_payments.php');
        $migration->up();
        $migration->up(); // idempotente

        $restored = PreSaleOrderPayment::onlyTrashed()->sole();
        $this->assertSame($liquidation->id, $restored->id);
        $this->assertEquals(4200.0, $restored->amount);
        $this->assertSame($this->cash->id, (int) $restored->payment_method_id);
        $this->assertSame($this->cashier->id, (int) $restored->cashier_id);
        $this->assertSame($cancellation->id, (int) $restored->sale_cancellation_id);
        // Horas crudas en UTC, como las guarda la base (Eloquent las leería en la
        // zona del reloj congelado del test).
        $raw = DB::table('pre_sale_order_payments')->where('id', $liquidation->id)->first(['created_at', 'reverted_at']);
        $this->assertStringStartsWith('2026-11-14 18:00:00', (string) $raw->created_at);
        $this->assertStringStartsWith('2026-11-15 01:34:00', (string) $raw->reverted_at);
        $this->assertNull(PreSaleOrderPayment::withTrashed()->find(999999));

        // El corte cuadra (0 + 800 + 4200 − 4200) y el folio sigue con su anticipo.
        $cut = $this->cut($session);
        $this->assertEquals(800.0, $cut['expected_cash']);
        $this->assertEquals(0.0, $cut['difference']);
        $this->assertEquals(800.0, (float) $order->payments()->sum('amount'));
    }
}
