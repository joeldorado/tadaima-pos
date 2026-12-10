<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\SaleItem;
use App\Models\SaleItemBundleComponent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Paquetes virtuales (2026-12-09, decisión de Joel): un paquete no tiene stock
 * propio. Venderlo descuenta sus PIEZAS de Exhibición; si a una no le alcanza,
 * el cobro se detiene; cancelar regresa las piezas que salieron.
 */
class BundleCheckoutTest extends TestCase
{
    use BuildsBundleWorld;
    use RefreshDatabase;

    private Product $a;

    private Product $b;

    private Product $bundle;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildBundleWorld();
        $this->a = $this->makeProduct('Funko Goku', 70, 110);
        $this->b = $this->makeProduct('Funko Vegeta', 60, 100);
        // 1 Goku + 2 Vegeta por paquete.
        $this->bundle = $this->createBundle([
            ['product_id' => $this->a->id, 'quantity' => 1],
            ['product_id' => $this->b->id, 'quantity' => 2],
        ], 250);
        $this->stock($this->a, $this->exhA, 10);
        $this->stock($this->b, $this->exhA, 10);
    }

    private function checkout(array $items, float $amount): TestResponse
    {
        $session = $this->openSession($this->cajeroA, $this->storeA);

        return $this->actingAs($this->cajeroA)->postJson('/api/v1/sales', [
            'store_id' => $this->storeA->id,
            'register_session_id' => $session->id,
            'calc_version' => 2,
            'items' => $items,
            'payments' => [['payment_method_id' => $this->cashMethod()->id, 'amount' => $amount]],
        ]);
    }

    private function bundleLine(int $qty = 1, array $extra = []): array
    {
        return array_merge(['product_id' => $this->bundle->id, 'quantity' => $qty, 'price' => 250], $extra);
    }

    public function test_vender_paquete_descuenta_sus_piezas(): void
    {
        $res = $this->checkout([$this->bundleLine(2)], 500);
        $res->assertStatus(201);
        $saleId = (int) $res->json('data.id');

        $this->assertSame(8.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(6.0, $this->qty($this->b, $this->exhA));
        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhA)); // sin fila propia

        $item = SaleItem::first();
        $this->assertSame($this->bundle->id, $item->product_id);
        $this->assertSame('PAQ-0001', $item->product_sku);
        $this->assertEqualsWithDelta(190.0, (float) $item->cost, 0.001); // 70 + 2×60

        $venta = InventoryMovement::where('type', 'venta')->orderBy('product_id')->get();
        $this->assertCount(2, $venta);
        $this->assertEquals([$this->a->id => 2.0, $this->b->id => 4.0], $venta->mapWithKeys(fn ($m) => [$m->product_id => (float) $m->quantity])->all());
        $this->assertTrue($venta->every(fn ($m) => $m->reference === "VENTA-{$saleId}" && $m->notes === 'Paquete PAQ-0001'));

        $pieces = SaleItemBundleComponent::where('sale_item_id', $item->id)->orderBy('product_id')->get();
        $this->assertCount(2, $pieces);
        $this->assertSame([1, 2], $pieces->pluck('qty_per_bundle')->all());
        $this->assertSame([2.0, 4.0], $pieces->pluck('quantity')->all());
        $this->assertTrue($pieces->every(fn ($p) => $p->warehouse_id === $this->exhA->id));
    }

    public function test_si_falta_una_pieza_se_detiene_el_cobro(): void
    {
        $this->stock($this->b, $this->exhA, 3);
        $this->stock($this->b, $this->bodA, 5);

        $res = $this->checkout([$this->bundleLine(2)], 500);

        $res->assertStatus(422);
        $this->assertSame(
            "Stock insuficiente en Exhibición para 'Paquete Test'. Disponible: 1, solicitado: 2. Falta «Funko Vegeta»: hay 3 en Exhibición, 5 en bodega.",
            $res->json('error'),
        );
        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->b, $this->exhA));
        $this->assertSame(0, SaleItem::count());
    }

    public function test_pieza_suelta_y_paquete_en_la_misma_venta_suman(): void
    {
        $this->stock($this->a, $this->exhA, 1);

        $res = $this->checkout([
            $this->bundleLine(1),
            ['product_id' => $this->a->id, 'quantity' => 1, 'price' => 110],
        ], 360);

        $res->assertStatus(422);
        $this->assertStringContainsString("para 'Paquete Test'. Disponible: 0, solicitado: 1. Falta «Funko Goku»", (string) $res->json('error'));
        $this->assertStringContainsString('también va suelta', (string) $res->json('error'));
        $this->assertSame(1.0, $this->qty($this->a, $this->exhA));

        // Con 2 sí alcanza para las dos cosas.
        $this->stock($this->a, $this->exhA, 2);
        $this->checkout([
            $this->bundleLine(1),
            ['product_id' => $this->a->id, 'quantity' => 1, 'price' => 110],
        ], 360)->assertStatus(201);
        $this->assertSame(0.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(8.0, $this->qty($this->b, $this->exhA));
    }

    public function test_cancelar_parcial_y_total_regresa_las_piezas(): void
    {
        $res = $this->checkout([$this->bundleLine(3)], 750);
        $res->assertStatus(201);
        $saleId = (int) $res->json('data.id');
        $itemId = (int) SaleItem::first()->id;
        $this->assertSame(7.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(4.0, $this->qty($this->b, $this->exhA));

        $this->actingAs($this->cajeroA)->postJson("/api/v1/sales/{$saleId}/cancel", [
            'reason_code' => 'otro', 'items' => [['sale_item_id' => $itemId, 'quantity' => 1]],
        ])->assertOk();
        $this->assertSame(8.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(6.0, $this->qty($this->b, $this->exhA));

        $this->actingAs($this->cajeroA)->postJson("/api/v1/sales/{$saleId}/cancel", ['reason_code' => 'otro'])->assertOk();
        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(10.0, $this->qty($this->b, $this->exhA));
        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhA));
        $this->assertSame(2, InventoryMovement::where('type', 'devolucion')->where('product_id', $this->a->id)->count());
    }

    public function test_cancelar_regresa_lo_que_salio_aunque_cambie_la_composicion(): void
    {
        $c = $this->makeProduct('Funko Gohan', 50, 90);
        $this->stock($c, $this->exhA, 4);
        $res = $this->checkout([$this->bundleLine(1)], 250);
        $res->assertStatus(201);

        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$this->bundle->id}", [
            'components' => [['product_id' => $this->a->id, 'quantity' => 1], ['product_id' => $c->id, 'quantity' => 1]],
        ])->assertOk();

        $this->actingAs($this->cajeroA)->postJson('/api/v1/sales/'.$res->json('data.id').'/cancel', ['reason_code' => 'otro'])->assertOk();

        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(10.0, $this->qty($this->b, $this->exhA));
        $this->assertSame(4.0, $this->qty($c, $this->exhA));
    }

    /** Venta de un paquete de antes del cambio (sin registro de piezas): regresan las piezas de hoy. */
    public function test_cancelar_venta_vieja_sin_registro_regresa_la_composicion_actual(): void
    {
        $res = $this->checkout([$this->bundleLine(1)], 250);
        $res->assertStatus(201);
        SaleItemBundleComponent::query()->delete();

        $this->actingAs($this->cajeroA)->postJson('/api/v1/sales/'.$res->json('data.id').'/cancel', ['reason_code' => 'otro'])->assertOk();

        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(10.0, $this->qty($this->b, $this->exhA));
        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhA));
    }

    public function test_borrar_el_corte_regresa_las_piezas_del_paquete(): void
    {
        $res = $this->checkout([$this->bundleLine(2)], 500);
        $res->assertStatus(201);
        $sessionId = (int) $res->json('data.register_session_id');
        $this->assertSame(8.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(6.0, $this->qty($this->b, $this->exhA));

        $preview = $this->actingAs($this->admin)->getJson("/api/v1/cash/sessions/{$sessionId}/delete-preview")
            ->assertOk()->json('data');
        $this->assertSame([], $preview['blockers']);

        $this->actingAs($this->admin)->deleteJson("/api/v1/cash/sessions/{$sessionId}", [
            'confirm' => 'BORRAR', 'expected' => $preview['counts'], 'acknowledge_cross' => false,
        ])->assertOk();

        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(10.0, $this->qty($this->b, $this->exhA));
        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhA));
    }

    public function test_regalar_un_paquete_tambien_descuenta_sus_piezas(): void
    {
        $res = $this->checkout([$this->bundleLine(1, ['is_gift' => true])], 0);

        $res->assertStatus(201);
        $this->assertSame(9.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(8.0, $this->qty($this->b, $this->exhA));
    }

    /** Precio socio (2026-10-19): el paquete se cobra a su price_2 como cualquier producto. */
    public function test_vender_paquete_a_precio_socio(): void
    {
        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$this->bundle->id}", [
            'prices' => ['price_1' => 250, 'price_2' => 230, 'price_3' => 220, 'price_4' => 210, 'price_5' => 200],
        ])->assertOk()
            ->assertJsonPath('data.prices.price_2', 230);

        $res = $this->checkout([$this->bundleLine(1, ['price' => 230, 'price_level' => 'b'])], 230);
        $res->assertStatus(201);

        $this->assertEqualsWithDelta(230.0, (float) SaleItem::first()->price, 0.001);
        $this->assertSame(9.0, $this->qty($this->a, $this->exhA));
    }

    public function test_precio_fuera_de_catalogo_se_rechaza(): void
    {
        $this->checkout([$this->bundleLine(1, ['price' => 150])], 150)->assertStatus(422);
        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
    }

    public function test_un_paquete_no_se_aparta(): void
    {
        $customer = Customer::create(['name' => 'Cliente', 'company_id' => $this->company->id]);

        $res = $this->actingAs($this->gerenteA)->postJson('/api/v1/layaways', [
            'store_id' => $this->storeA->id, 'customer_id' => $customer->id, 'product_id' => $this->bundle->id,
            'quantity' => 1, 'down_payment' => 50, 'payment_method_id' => $this->cashMethod()->id,
        ]);

        $res->assertStatus(422);
        $this->assertStringContainsString('Un paquete no se aparta', (string) $res->json('error'));
        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
    }

    public function test_armar_y_desarmar_ya_no_existen(): void
    {
        $this->assemble($this->bundle, $this->storeA, 1)->assertStatus(422)
            ->assertJsonPath('error', 'Los paquetes ya no se arman: se venden directo de sus piezas en Exhibición.');
        $this->disassemble($this->bundle, $this->storeA, 1)->assertStatus(422);
        $this->assertSame(10.0, $this->qty($this->a, $this->exhA));
    }
}
