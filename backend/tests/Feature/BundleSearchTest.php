<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/** Paquetes (2026-10-07): Caja lo encuentra como producto; Productos no lo lista. */
class BundleSearchTest extends TestCase
{
    use BuildsBundleWorld;
    use RefreshDatabase;

    private Product $bundle;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildBundleWorld();
        $a = $this->makeProduct('A', 10, 50);
        $b = $this->makeProduct('B', 10, 50);
        $this->bundle = $this->createBundle([['product_id' => $a->id, 'quantity' => 1], ['product_id' => $b->id, 'quantity' => 1]], 90);
        $this->stock($a, $this->exhA, 2);
        $this->stock($b, $this->exhA, 3);
    }

    public function test_caja_lo_encuentra_por_sku_y_barcode(): void
    {
        $bySku = $this->actingAs($this->cajeroA)->getJson("/api/v1/products?light=1&store_id={$this->storeA->id}&search=PAQ-0001");
        $bySku->assertOk();
        $row = collect($bySku->json('data.data') ?? $bySku->json('data'))->firstWhere('sku', 'PAQ-0001');
        $this->assertNotNull($row);
        $this->assertSame('bundle', $row['product_type']);
        // Paquetes virtuales (2026-12-09): lo que hay sale de sus piezas (A limita a 2).
        $this->assertSame(2.0, (float) $row['stock_total']);
        $this->assertSame(0.0, (float) $row['stock_bodega']);
        $this->assertTrue($row['is_assigned']);
        $this->assertSame([2.0, 3.0], array_map(fn ($c) => (float) $c['stock'], $row['bundle_components']));
        $this->assertSame([1, 1], array_column($row['bundle_components'], 'quantity'));
        $this->assertSame(90.0, (float) $row['prices']['price_1']);

        $byBarcode = $this->actingAs($this->cajeroA)->getJson("/api/v1/products?light=1&store_id={$this->storeA->id}&search={$this->bundle->barcode}");
        $byBarcode->assertOk();
        $this->assertNotNull(collect($byBarcode->json('data.data') ?? $byBarcode->json('data'))->firstWhere('id', $this->bundle->id));

        $this->actingAs($this->cajeroA)->getJson('/api/v1/products/lookup?code=paq-0001')
            ->assertOk()->assertJsonPath('data.0.id', $this->bundle->id);
    }

    /** La lista vendible de Caja (?in_stock=1) trae el paquete solo si sus piezas alcanzan. */
    public function test_lista_de_caja_trae_el_paquete_solo_si_sus_piezas_alcanzan(): void
    {
        $url = "/api/v1/products?light=1&in_stock=1&sort=top&include_unassigned=1&store_id={$this->storeA->id}";
        $ids = fn () => collect($this->actingAs($this->cajeroA)->getJson($url)->assertOk()->json('data'))->pluck('id');

        $this->assertTrue($ids()->contains($this->bundle->id));

        $a = Product::where('name', 'A')->firstOrFail();
        $this->stock($a, $this->exhA, 0);
        $this->stock($a, $this->bodA, 5); // en Bodega no cuenta
        $this->assertFalse($ids()->contains($this->bundle->id));

        // En otra tienda no hay piezas: tampoco sale.
        $urlB = "/api/v1/products?light=1&in_stock=1&store_id={$this->storeB->id}";
        $this->assertFalse(collect($this->actingAs($this->admin)->getJson($urlB)->json('data'))->pluck('id')->contains($this->bundle->id));
    }

    public function test_purga_sin_stock_respeta_componentes_y_paquetes(): void
    {
        $a = Product::where('name', 'A')->firstOrFail();
        $this->stock($a, $this->exhA, 0);

        $this->artisan('tadaima:purge-no-stock', [
            '--connection' => config('database.default'), '--unsafe-host' => true,
            '--user' => (string) $this->admin->id, '--force' => true,
        ])->assertExitCode(0);

        $this->assertDatabaseHas('products', ['id' => $a->id]);
        $this->assertDatabaseHas('products', ['id' => $this->bundle->id]);
    }

    public function test_productos_no_lo_lista_y_stats_lo_separa(): void
    {
        $list = $this->actingAs($this->admin)->getJson('/api/v1/products?type=product');
        $list->assertOk();
        $ids = collect($list->json('data.data') ?? $list->json('data'))->pluck('id');
        $this->assertFalse($ids->contains($this->bundle->id));

        $bundles = $this->actingAs($this->admin)->getJson('/api/v1/products?type=bundle');
        $this->assertTrue(collect($bundles->json('data.data') ?? $bundles->json('data'))->pluck('id')->contains($this->bundle->id));

        $this->actingAs($this->admin)->getJson('/api/v1/products/stats')
            ->assertOk()
            ->assertJsonPath('data.total', 3)
            ->assertJsonPath('data.total_bundles', 1)
            ->assertJsonPath('data.total_productos', 2);
    }
}
