<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\CashRegister;
use App\Models\CashRegisterSession;
use App\Models\Company;
use App\Models\Customer;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\PreSaleCatalog;
use App\Models\PreSaleOrder;
use App\Models\PreSaleOrderItem;
use App\Models\PreSaleOrderPayment;
use App\Models\Sale;
use App\Models\SaleCancellation;
use App\Models\Store;
use App\Models\User;
use App\Support\DateRange;
use Illuminate\Support\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Dólares + pesos en preventas (2026-12-07, pedido de Joel).
 *
 * Caja cobra en Efectivo con dólares y pesos juntos (calculadora de dólares).
 * Una venta ya guardaba los dólares en `sales.cash_received_usd`; una preventa
 * no tenía dónde, y en una mesa solo con preventa los dólares se perdían: el
 * corte esperaba pesos y los billetes en dólares sobraban.
 *
 * Regla: los dólares son del TICKET. Se guardan en un solo registro: la venta si
 * la mesa la tiene; si no, el pago en efectivo de la liquidación; si no, el del
 * anticipo. Solo con Efectivo (Mixto sigue sin dólares).
 */
class PresaleUsdCashTest extends TestCase
{
    use RefreshDatabase;

    private Store $store;

    private User $admin;

    private Customer $customer;

    private PaymentMethod $cash;

    private PaymentMethod $card;

    private PaymentMethod $transfer;

    private CashRegisterSession $session;

    protected function setUp(): void
    {
        parent::setUp();
        // Reloj fijo en el pasado, como CashReportRangeTest: el tope del corte es
        // CURRENT_TIMESTAMP de la base, que en un Postgres local con zona
        // America/Tijuana va 8 h atrás de los now() de PHP (UTC). Supabase va en
        // UTC y no lo sufre. TestCase lo restaura en el tearDown.
        Carbon::setTestNow(Carbon::parse('2026-11-20 20:20:00', DateRange::timezone()));

        $company = Company::create(['name' => 'Tadaima Test']);
        $this->store = Store::create(['company_id' => $company->id, 'name' => 'Centro', 'active' => true]);
        $this->admin = User::create([
            'name' => 'Admin', 'email' => 'admin@test.com', 'password' => bcrypt('x'),
            'company_id' => $company->id, 'store_id' => $this->store->id, 'active' => true,
        ]);
        $roleId = DB::table('roles')->where('name', 'admin')->value('id')
            ?? DB::table('roles')->insertGetId(['name' => 'admin', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('model_has_roles')->insert([
            'role_id' => $roleId, 'model_type' => User::class, 'model_id' => $this->admin->id,
        ]);

        $this->customer = Customer::create(['name' => 'Cliente USD']);
        $this->cash = PaymentMethod::create(['name' => 'Efectivo', 'active' => true]);
        $this->card = PaymentMethod::create(['name' => 'Tarjeta Débito', 'active' => true]);
        $this->transfer = PaymentMethod::create(['name' => 'Transferencia', 'active' => true]);

        $register = CashRegister::create(['store_id' => $this->store->id, 'name' => 'Caja 1', 'active' => true]);
        $this->session = CashRegisterSession::create([
            'register_id' => $register->id, 'user_id' => $this->admin->id,
            'opening_cash' => 500, 'opened_at' => now()->subHour(), 'status' => CashRegisterSession::STATUS_OPEN,
        ]);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function makeCatalog(float $price, bool $arrived): PreSaleCatalog
    {
        $catalog = PreSaleCatalog::create([
            'product_name' => 'Figura',
            'price_1' => $price,
            'cost' => round($price * 0.6, 2),
            'status' => $arrived ? PreSaleCatalog::STATUS_ARRIVED : PreSaleCatalog::STATUS_PUBLISHED,
            'created_by' => $this->admin->id,
        ]);
        $catalog->storeLimits()->create(['store_id' => $this->store->id, 'limit_qty' => 50]);

        return $catalog;
    }

    /** @param array<string, mixed> $extra */
    private function createOrder(PreSaleCatalog $catalog, array $extra): TestResponse
    {
        return $this->actingAs($this->admin)->postJson('/api/v1/pre-sale-orders', [
            'store_id' => $this->store->id,
            'customer_id' => $this->customer->id,
            'items' => [['catalog_id' => $catalog->id, 'quantity' => 1, 'price_level' => 1]],
        ] + $extra);
    }

    /** Folio LISTO de $1,000 con anticipo de $200 en efectivo (pagado otro día). */
    private function readyOrder(): array
    {
        $catalog = $this->makeCatalog(1000, true);
        $order = PreSaleOrder::create([
            'code' => 'PREV-'.uniqid(), 'store_id' => $this->store->id, 'user_id' => $this->admin->id,
            'customer_id' => $this->customer->id, 'status' => PreSaleOrder::STATUS_READY,
        ]);
        $item = $order->items()->create([
            'pre_sale_catalog_id' => $catalog->id, 'quantity' => 1, 'price_level' => 1,
            'unit_price' => 1000, 'cost' => 600, 'status' => PreSaleOrderItem::STATUS_PENDING,
        ]);
        $anticipo = $order->payments()->create([
            'amount' => 200, 'payment_method_id' => $this->cash->id,
            'cashier_id' => $this->admin->id, 'notes' => 'Anticipo inicial',
        ]);
        // Fuera de la ventana del corte de hoy.
        PreSaleOrderPayment::whereKey($anticipo->id)->update(['created_at' => now()->subDays(3)]);

        return [$order, $item];
    }

    /** @param array<string, mixed> $body */
    private function deliver(PreSaleOrder $order, PreSaleOrderItem $item, array $body): TestResponse
    {
        return $this->actingAs($this->admin)->patchJson("/api/v1/pre-sale-orders/{$order->id}/status", [
            'status' => 'delivered', 'item_ids' => [$item->id],
        ] + $body);
    }

    /**
     * En Postgres CURRENT_TIMESTAMP es la hora de INICIO de la transacción del test
     * (RefreshDatabase), así que un pago guardado durante el test queda después del
     * tope `COALESCE(closed_at, CURRENT_TIMESTAMP)` del corte. Misma regla que
     * CashReportRangeTest: los pagos de preventa llevan created_at explícito
     * dentro de la ventana del corte. SQLite no lo necesita.
     */
    private function presalePaymentsInsideCashWindow(): void
    {
        // Solo los cobrados durante el test: el anticipo viejo de readyOrder() se
        // queda hace 3 días, fuera del corte a propósito.
        PreSaleOrderPayment::where('created_at', '>=', $this->session->opened_at)
            ->update(['created_at' => $this->session->opened_at->copy()->addMinutes(10)]);
    }

    private function cashRow(): array
    {
        $this->presalePaymentsInsideCashWindow();
        $sessions = $this->actingAs($this->admin)
            ->getJson('/api/v1/reports/cash?from='.now()->subDay()->toDateString().'&to='.now()->addDay()->toDateString())
            ->assertOk()
            ->json('data.sessions');

        $row = collect($sessions)->firstWhere('id', $this->session->id);
        $this->assertNotNull($row);

        return $row;
    }

    // ── Anticipo de preventa nueva ────────────────────────────────────────────

    public function test_anticipo_con_dolares_y_pesos_guarda_lo_recibido(): void
    {
        $catalog = $this->makeCatalog(1000, false);

        // Anticipo de $500: US$20 @ 18 ($360) + $200 pesos = $560, cambio $60.
        $res = $this->createOrder($catalog, [
            'advance_amount' => 500,
            'payment_method_id' => $this->cash->id,
            'cash_received_usd' => 20,
            'exchange_rate' => 18,
            'cash_received' => 560,
            'change_amount' => 60,
        ])->assertStatus(200);

        $payment = PreSaleOrderPayment::sole();
        $this->assertSame(500.0, $payment->amount);
        $this->assertSame(20.0, $payment->cash_received_usd);
        $this->assertSame(18.0, $payment->exchange_rate);
        $this->assertSame(560.0, $payment->cash_received);
        $this->assertSame(60.0, $payment->change_amount);

        $res->assertJsonPath('data.payments.0.cash_received_usd', 20)
            ->assertJsonPath('data.payments.0.exchange_rate', 18);
    }

    public function test_anticipo_sin_campos_nuevos_queda_igual_que_antes(): void
    {
        $catalog = $this->makeCatalog(1000, false);

        $this->createOrder($catalog, ['advance_amount' => 300, 'payment_method_id' => $this->cash->id])
            ->assertStatus(200);

        $payment = PreSaleOrderPayment::sole();
        $this->assertNull($payment->cash_received_usd);
        $this->assertNull($payment->exchange_rate);
        $this->assertNull($payment->cash_received);
        $this->assertNull($payment->change_amount);
    }

    public function test_cero_dolares_no_ensucia_el_pago(): void
    {
        $catalog = $this->makeCatalog(1000, false);

        $this->createOrder($catalog, [
            'advance_amount' => 300, 'payment_method_id' => $this->cash->id,
            'cash_received_usd' => 0, 'cash_received' => 500, 'change_amount' => 200,
        ])->assertStatus(200);

        $payment = PreSaleOrderPayment::sole();
        $this->assertNull($payment->cash_received_usd);
        $this->assertNull($payment->exchange_rate);
        $this->assertSame(500.0, $payment->cash_received);
        $this->assertSame(200.0, $payment->change_amount);
    }

    public function test_dolares_con_tarjeta_se_rechazan(): void
    {
        $catalog = $this->makeCatalog(1000, false);

        $this->createOrder($catalog, [
            'advance_amount' => 500, 'payment_method_id' => $this->card->id,
            'cash_received_usd' => 20, 'exchange_rate' => 18,
        ])->assertStatus(422);

        $this->assertSame(0, PreSaleOrder::count());
    }

    public function test_dolares_sin_tipo_de_cambio_se_rechazan(): void
    {
        $catalog = $this->makeCatalog(1000, false);

        $this->createOrder($catalog, [
            'advance_amount' => 500, 'payment_method_id' => $this->cash->id,
            'cash_received_usd' => 20,
        ])->assertStatus(422);

        $this->assertSame(0, PreSaleOrder::count());
    }

    public function test_dolares_en_mixto_se_rechazan(): void
    {
        $catalog = $this->makeCatalog(1000, false);

        $this->createOrder($catalog, [
            'payments' => [
                ['amount' => 300, 'payment_method_id' => $this->cash->id],
                ['amount' => 200, 'payment_method_id' => $this->transfer->id],
            ],
            'cash_received_usd' => 10, 'exchange_rate' => 18,
        ])->assertStatus(422);

        $this->assertSame(0, PreSaleOrder::count());
    }

    // ── Liquidación de folio ──────────────────────────────────────────────────

    public function test_liquidacion_con_dolares_guarda_lo_recibido(): void
    {
        [$order, $item] = $this->readyOrder();

        // Saldo $800: US$40 @ 18 ($720) + $100 pesos = $820, cambio $20.
        $this->deliver($order, $item, [
            'payment' => ['amount' => 800, 'payment_method_id' => $this->cash->id],
            'cash_received_usd' => 40, 'exchange_rate' => 18,
            'cash_received' => 820, 'change_amount' => 20,
        ])->assertOk();

        $liquidacion = PreSaleOrderPayment::where('notes', 'Liquidación')->sole();
        $this->assertSame(40.0, $liquidacion->cash_received_usd);
        $this->assertSame(18.0, $liquidacion->exchange_rate);
        $this->assertSame(820.0, $liquidacion->cash_received);
        $this->assertSame(20.0, $liquidacion->change_amount);
    }

    public function test_revertir_entrega_deja_los_dolares_en_el_snapshot(): void
    {
        [$order, $item] = $this->readyOrder();
        $this->deliver($order, $item, [
            'payment' => ['amount' => 800, 'payment_method_id' => $this->cash->id],
            'cash_received_usd' => 40, 'exchange_rate' => 18,
            'cash_received' => 820, 'change_amount' => 20,
        ])->assertOk();

        $this->actingAs($this->admin)->postJson("/api/v1/pre-sale-orders/{$order->id}/cancel", [
            'mode' => 'liquidation_rollback', 'reason_code' => 'error_cajero',
            'cash_session_id' => $this->session->id,
        ])->assertOk();

        $snapshot = SaleCancellation::sole()->payment_snapshot;
        $this->assertEquals(40, $snapshot['cash_received_usd']);
        $this->assertEquals(18, $snapshot['exchange_rate']);
    }

    // ── Cobro mixto de Caja (POST /sales/mixed) ──────────────────────────────

    public function test_mesa_sin_venta_guarda_los_dolares_en_la_liquidacion(): void
    {
        [$order, $item] = $this->readyOrder();
        $nuevo = $this->makeCatalog(600, false);

        // Folio $800 + anticipo nuevo $200 = $1,000 → US$50 @ 18 ($900) + $150 pesos, cambio $50.
        $this->actingAs($this->admin)->postJson('/api/v1/sales/mixed', [
            'store_id' => $this->store->id,
            'register_session_id' => $this->session->id,
            'customer_id' => $this->customer->id,
            'liquidation' => [
                'pre_sale_order_id' => $order->id,
                'item_ids' => [$item->id],
                'payment' => ['amount' => 800, 'payment_method_id' => $this->cash->id],
                'cash_received_usd' => 50, 'exchange_rate' => 18,
                'cash_received' => 1050, 'change_amount' => 50,
            ],
            'new_order' => [
                'items' => [['catalog_id' => $nuevo->id, 'quantity' => 1, 'price_level' => 1]],
                'advance_amount' => 200, 'payment_method_id' => $this->cash->id,
            ],
        ])->assertStatus(201);

        $liquidacion = PreSaleOrderPayment::where('notes', 'Liquidación')->sole();
        $this->assertSame(50.0, $liquidacion->cash_received_usd);
        $this->assertSame(1050.0, $liquidacion->cash_received);

        $anticipo = PreSaleOrderPayment::where('notes', 'Anticipo inicial')
            ->where('pre_sale_order_id', '!=', $order->id)->sole();
        $this->assertNull($anticipo->cash_received_usd);

        // El corte: $1,000 en efectivo, de ellos $900 llegaron en dólares.
        $row = $this->cashRow();
        $this->assertEquals(1500.0, (float) $row['expected_cash']);
        $this->assertEquals(50.0, (float) $row['expected_usd']);
        $this->assertEquals(900.0, (float) $row['usd_mxn_equiv']);
        $this->assertEquals(600.0, (float) $row['expected_cash_mxn']);
        $this->assertEquals(50.0, (float) $row['total_usd_received']);
    }

    public function test_mesa_nueva_preventa_con_dolares_por_cobro_mixto(): void
    {
        [$order, $item] = $this->readyOrder();
        $nuevo = $this->makeCatalog(600, false);

        // Folio ya cubierto por partes: liquidación de $800 en transferencia, anticipo en efectivo con dólares.
        $this->actingAs($this->admin)->postJson('/api/v1/sales/mixed', [
            'store_id' => $this->store->id,
            'register_session_id' => $this->session->id,
            'customer_id' => $this->customer->id,
            'liquidation' => [
                'pre_sale_order_id' => $order->id,
                'item_ids' => [$item->id],
                'payment' => ['amount' => 800, 'payment_method_id' => $this->transfer->id],
            ],
            'new_order' => [
                'items' => [['catalog_id' => $nuevo->id, 'quantity' => 1, 'price_level' => 1]],
                'advance_amount' => 200, 'payment_method_id' => $this->cash->id,
                'cash_received_usd' => 12, 'exchange_rate' => 18,
                'cash_received' => 216, 'change_amount' => 16,
            ],
        ])->assertStatus(201);

        $anticipo = PreSaleOrderPayment::where('notes', 'Anticipo inicial')
            ->where('pre_sale_order_id', '!=', $order->id)->sole();
        $this->assertSame(12.0, $anticipo->cash_received_usd);
        $this->assertSame(16.0, $anticipo->change_amount);
    }

    // ── Corte ─────────────────────────────────────────────────────────────────

    public function test_corte_suma_dolares_de_ventas_y_preventas(): void
    {
        // Venta de $310 pagada con US$20 @ 15.50.
        $sale = Sale::create([
            'store_id' => $this->store->id, 'register_session_id' => $this->session->id,
            'user_id' => $this->admin->id, 'customer_id' => $this->customer->id,
            'subtotal' => 310, 'discount' => 0, 'total' => 310, 'status' => Sale::STATUS_COMPLETED,
            'cash_received' => 310, 'change_amount' => 0, 'cash_received_usd' => 20, 'exchange_rate' => 15.5,
        ]);
        Payment::create(['sale_id' => $sale->id, 'payment_method_id' => $this->cash->id, 'amount' => 310, 'commission_amount' => 0]);

        // Anticipo de $500: US$20 @ 18 + $200 pesos.
        $this->createOrder($this->makeCatalog(1000, false), [
            'advance_amount' => 500, 'payment_method_id' => $this->cash->id,
            'cash_received_usd' => 20, 'exchange_rate' => 18, 'cash_received' => 560, 'change_amount' => 60,
        ])->assertStatus(200);

        $row = $this->cashRow();
        // 500 apertura + 310 venta + 500 anticipo.
        $this->assertEquals(1310.0, (float) $row['expected_cash']);
        $this->assertEquals(40.0, (float) $row['expected_usd']);
        $this->assertEquals(670.0, (float) $row['usd_mxn_equiv']);     // 310 + 360
        $this->assertEquals(640.0, (float) $row['expected_cash_mxn']);  // 1310 − 670
        $this->assertEquals(40.0, (float) $row['total_usd_received']);

        $summary = $this->actingAs($this->admin)
            ->getJson('/api/v1/reports/cash?from='.now()->subDay()->toDateString().'&to='.now()->addDay()->toDateString())
            ->json('data.summary');
        $this->assertEquals(40.0, (float) $summary['total_usd_received']);
    }

    public function test_detalle_del_corte_expone_dolares_de_preventa(): void
    {
        $this->createOrder($this->makeCatalog(1000, false), [
            'advance_amount' => 500, 'payment_method_id' => $this->cash->id,
            'cash_received_usd' => 20, 'exchange_rate' => 18, 'cash_received' => 560, 'change_amount' => 60,
        ])->assertStatus(200);

        $this->presalePaymentsInsideCashWindow();
        $this->actingAs($this->admin)
            ->getJson("/api/v1/reports/cash/{$this->session->id}/detail")
            ->assertOk()
            ->assertJsonPath('data.pre_sale_payments.0.cash_received_usd', 20)
            ->assertJsonPath('data.pre_sale_payments.0.exchange_rate', 18)
            ->assertJsonPath('data.pre_sale_payments.0.cash_received', 560)
            ->assertJsonPath('data.pre_sale_payments.0.change_amount', 60);
    }
}
