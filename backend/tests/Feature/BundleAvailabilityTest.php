<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\BundleAssembly;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Paquetes virtuales (2026-12-09): cuántos se pueden vender por tienda sale de
 * sus piezas en Exhibición (la Bodega no se vende en Caja). Escenario en Macro:
 * A exh 10 / B exh 3 + bod 2, paquete = 2A + 1B → se pueden vender 3 (B limita).
 */
class BundleAvailabilityTest extends TestCase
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
        $this->stock($this->a, $this->exhA, 10);
        $this->stock($this->b, $this->exhA, 3);
        $this->stock($this->b, $this->bodA, 2);
    }

    public function test_se_pueden_vender_por_tienda_desde_exhibicion(): void
    {
        $res = $this->actingAs($this->admin)->getJson("/api/v1/bundles/{$this->bundle->id}?store_id={$this->storeA->id}");
        $res->assertOk()
            ->assertJsonCount(1, 'data.availability')
            ->assertJsonPath('data.availability.0.store_name', 'Macro')
            ->assertJsonPath('data.availability.0.sellable', 3)
            ->assertJsonPath('data.availability.0.max_buildable', 3)
            ->assertJsonPath('data.availability.0.stock_exhibicion', 3)
            ->assertJsonPath('data.availability.0.stock_bodega', 0)
            ->assertJsonPath('data.availability.0.components.0.max_from_exhibicion', 5)
            ->assertJsonPath('data.availability.0.components.0.limiting', false)
            ->assertJsonPath('data.availability.0.components.1.stock_exhibicion', 3)
            ->assertJsonPath('data.availability.0.components.1.stock_bodega', 2)
            ->assertJsonPath('data.availability.0.components.1.limiting', true)
            ->assertJsonPath('data.stock_total', 3)
            ->assertJsonPath('data.composition_locked', false);

        // Admin sin store_id → todas las tiendas (Centro sin piezas → 0).
        $all = $this->actingAs($this->admin)->getJson("/api/v1/bundles/{$this->bundle->id}");
        $all->assertOk()->assertJsonCount(2, 'data.availability');
        $centro = collect($all->json('data.availability'))->firstWhere('store_name', 'Centro');
        $this->assertSame(0, $centro['sellable']);

        // El listado trae la misma disponibilidad.
        $this->actingAs($this->admin)->getJson("/api/v1/bundles?store_id={$this->storeA->id}")
            ->assertOk()
            ->assertJsonPath('data.data.0.availability.0.sellable', 3)
            ->assertJsonPath('data.pagination.total', 1);
    }

    public function test_vender_una_pieza_suelta_baja_lo_que_se_puede_vender(): void
    {
        $this->stock($this->b, $this->exhA, 1);

        $this->actingAs($this->admin)->getJson("/api/v1/bundles/{$this->bundle->id}?store_id={$this->storeA->id}")
            ->assertOk()->assertJsonPath('data.availability.0.sellable', 1);
    }

    public function test_preview_antes_de_guardar(): void
    {
        $res = $this->actingAs($this->admin)->postJson('/api/v1/bundles/preview', [
            'store_id' => $this->storeA->id,
            'components' => [['product_id' => $this->a->id, 'quantity' => 2], ['product_id' => $this->b->id, 'quantity' => 1]],
        ]);
        $res->assertOk()
            ->assertJsonPath('data.suggested_price_sum', 320)
            ->assertJsonPath('data.cost_sum', 200)
            ->assertJsonPath('data.availability.0.sellable', 3)
            ->assertJsonPath('data.components.0.name', 'Funko Goku');
    }

    public function test_preview_con_bundle_id_que_no_es_paquete_422(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/bundles/preview', [
            'bundle_id' => $this->a->id,
            'components' => [['product_id' => $this->b->id, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonFragment(['El producto indicado no es un paquete.']);
    }

    /** Los armados de antes quedan como historial de solo lectura. */
    public function test_historial_de_armados_viejos_se_sigue_viendo(): void
    {
        BundleAssembly::create([
            'bundle_product_id' => $this->bundle->id, 'store_id' => $this->storeA->id,
            'warehouse_id' => $this->exhA->id, 'user_id' => $this->admin->id,
            'type' => 'armado', 'quantity' => 2, 'components_snapshot' => [],
        ]);

        $this->actingAs($this->admin)->getJson("/api/v1/bundles/{$this->bundle->id}/assemblies")
            ->assertOk()
            ->assertJsonPath('data.pagination.total', 1)
            ->assertJsonPath('data.data.0.type', 'armado');
        $this->actingAs($this->admin)->getJson("/api/v1/bundles/{$this->bundle->id}")
            ->assertOk()->assertJsonCount(1, 'data.assemblies');
    }

    public function test_el_stock_de_un_paquete_no_se_toca_a_mano(): void
    {
        $this->actingAs($this->admin)->putJson("/api/v1/inventory/{$this->bundle->id}/{$this->exhA->id}", ['quantity' => 9])
            ->assertStatus(422)
            ->assertJsonFragment(['error' => 'Un paquete no tiene stock propio: se vende de sus piezas. Cambia el stock de cada pieza.']);
        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhA));

        $this->actingAs($this->admin)->postJson('/api/v1/inventory/movements', [
            'product_id' => $this->bundle->id, 'warehouse_id' => $this->exhA->id, 'type' => 'entrada', 'quantity' => 3,
        ])->assertStatus(422);

        $this->actingAs($this->admin)->postJson('/api/v1/inventory/move', [
            'product_id' => $this->bundle->id, 'from_warehouse_id' => $this->exhA->id,
            'to_warehouse_id' => $this->bodA->id, 'quantity' => 1,
        ])->assertStatus(422);
    }
}
