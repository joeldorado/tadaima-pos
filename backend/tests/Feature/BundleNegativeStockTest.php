<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Paquetes virtuales (2026-12-09): una pieza en negativo (ajuste viejo) cuenta
 * como 0 al calcular cuántos paquetes se pueden vender, y el cobro tampoco la
 * «presta». Una fila vieja del paquete ya no bloquea borrar ni editar.
 */
class BundleNegativeStockTest extends TestCase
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
        $this->bundle = $this->createBundle([
            ['product_id' => $this->a->id, 'quantity' => 2],
            ['product_id' => $this->b->id, 'quantity' => 1],
        ]);
    }

    public function test_pieza_en_negativo_cuenta_como_cero(): void
    {
        $this->stock($this->a, $this->exhA, -4);
        $this->stock($this->a, $this->bodA, 10);
        $this->stock($this->b, $this->exhA, 3);

        $res = $this->actingAs($this->admin)->getJson("/api/v1/bundles/{$this->bundle->id}?store_id={$this->storeA->id}")->assertOk();
        $av = collect($res->json('data.availability'))->firstWhere('store_id', $this->storeA->id);
        $this->assertSame(0, $av['sellable']);
        $compA = collect($av['components'])->firstWhere('product_id', $this->a->id);
        $this->assertSame(0.0, (float) $compA['stock_exhibicion']);
        $this->assertSame(10.0, (float) $compA['stock_bodega']);
        $this->assertTrue($compA['limiting']);
    }

    public function test_fila_vieja_del_paquete_no_bloquea_borrar_ni_editar(): void
    {
        $this->stock($this->bundle, $this->exhB, -2);

        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$this->bundle->id}", [
            'components' => [['product_id' => $this->a->id, 'quantity' => 1], ['product_id' => $this->b->id, 'quantity' => 1]],
        ])->assertOk();
        $this->actingAs($this->admin)->deleteJson("/api/v1/products/{$this->bundle->id}")->assertOk();
        $this->assertDatabaseMissing('products', ['id' => $this->bundle->id]);
    }
}
