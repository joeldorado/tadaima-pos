<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Ajuste absoluto con «lo que yo vi» (2026-12-07, reporte de Tadaima Macro:
 * «el stock se regresa»). Un formulario abierto con el número viejo pisaba una
 * venta o un traslado recibido mientras tanto. Con `expected` el servidor
 * rechaza el guardado si el stock ya no es el que la pantalla mostraba.
 *
 * Sin `expected` (app móvil) el endpoint hace lo de siempre.
 */
class StockAdjustmentExpectedTest extends TestCase
{
    use BuildsBundleWorld;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildBundleWorld();
    }

    private function movements(Product $product): int
    {
        return DB::table('inventory_movements')->where('product_id', $product->id)->count();
    }

    public function test_guarda_cuando_el_stock_sigue_siendo_el_que_vio_la_pantalla(): void
    {
        $product = $this->makeProduct('Funko');
        $this->stock($product, $this->exhA, 3);

        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->exhA->id}", ['quantity' => 8, 'expected' => 3])
            ->assertOk();

        $this->assertSame(8.0, $this->qty($product, $this->exhA));
        $this->assertSame(1, $this->movements($product));
    }

    public function test_rechaza_cuando_el_stock_cambio_desde_que_se_abrio_la_pantalla(): void
    {
        $product = $this->makeProduct('Funko');
        // La pantalla vio 3; mientras tanto se vendió una pieza: hay 2.
        $this->stock($product, $this->exhA, 2);

        $response = $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->exhA->id}", ['quantity' => 8, 'expected' => 3])
            ->assertStatus(422);

        $this->assertSame('STOCK_CHANGED', $response->json('errors.code.0'));
        $this->assertSame(2.0, (float) $response->json('errors.current.0'));
        $this->assertStringContainsString('ahora hay 2', (string) $response->json('error'));

        $this->assertSame(2.0, $this->qty($product, $this->exhA), 'no se pisa el stock real');
        $this->assertSame(0, $this->movements($product));
    }

    public function test_no_rechaza_si_el_stock_ya_es_el_que_se_quiere_dejar(): void
    {
        $product = $this->makeProduct('Funko');
        $this->stock($product, $this->exhA, 5);

        // Vio 3 y quiere dejar 5: ya hay 5, no hay nada que pisar.
        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->exhA->id}", ['quantity' => 5, 'expected' => 3])
            ->assertOk();

        $this->assertSame(5.0, $this->qty($product, $this->exhA));
        $this->assertSame(0, $this->movements($product));
    }

    public function test_un_almacen_sin_fila_cuenta_como_cero(): void
    {
        $product = $this->makeProduct('Funko');

        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->bodA->id}", ['quantity' => 4, 'expected' => 0])
            ->assertOk();
        $this->assertSame(4.0, $this->qty($product, $this->bodA));

        // Otra pantalla que seguía viendo 0 ya no puede pisar el 4.
        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->bodA->id}", ['quantity' => 1, 'expected' => 0])
            ->assertStatus(422)
            ->assertJsonPath('errors.code.0', 'STOCK_CHANGED');
        $this->assertSame(4.0, $this->qty($product, $this->bodA));
    }

    public function test_sin_expected_sigue_fijando_el_numero_como_siempre(): void
    {
        $product = $this->makeProduct('Funko');
        $this->stock($product, $this->exhA, 2);

        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->exhA->id}", ['quantity' => 8])
            ->assertOk();

        $this->assertSame(8.0, $this->qty($product, $this->exhA));
    }

    public function test_tomos_tambien_rechazan_un_stock_que_cambio(): void
    {
        $tomo = $this->makeProduct('Tomo 1', 70, 100, Product::TYPE_MANGA);
        $this->stock($tomo, $this->exhA, 2);

        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/manga-inventory/{$tomo->id}/{$this->exhA->id}", ['quantity' => 6, 'expected' => 3])
            ->assertStatus(422)
            ->assertJsonPath('errors.code.0', 'STOCK_CHANGED');
        $this->assertSame(2.0, $this->qty($tomo, $this->exhA));

        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/manga-inventory/{$tomo->id}/{$this->exhA->id}", ['quantity' => 6, 'expected' => 2])
            ->assertOk();
        $this->assertSame(6.0, $this->qty($tomo, $this->exhA));
    }
}
