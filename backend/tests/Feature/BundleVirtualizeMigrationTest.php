<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Migración 2026_12_09_000002: los paquetes que estaban armados en prod se
 * desarman solos (sus piezas regresan a Exhibición) y el paquete se queda.
 */
class BundleVirtualizeMigrationTest extends TestCase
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
        $this->a = $this->makeProduct('Pieza A');
        $this->b = $this->makeProduct('Pieza B');
        $this->bundle = $this->createBundle([
            ['product_id' => $this->a->id, 'quantity' => 1],
            ['product_id' => $this->b->id, 'quantity' => 2],
        ]);
        $this->stock($this->a, $this->exhA, 4);
    }

    private function migrate(): void
    {
        $migration = require database_path('migrations/2026_12_09_000002_disassemble_bundles_for_virtual_stock.php');
        $migration->up();
    }

    public function test_desarma_los_armados_y_deja_el_paquete(): void
    {
        // Así estaba en prod: un paquete armado en Exhibición (sus piezas ya habían salido).
        $this->stock($this->bundle, $this->exhA, 2);

        $this->migrate();

        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhA));
        $this->assertSame(6.0, $this->qty($this->a, $this->exhA));   // 4 + 2×1
        $this->assertSame(4.0, $this->qty($this->b, $this->exhA));   // fila nueva: 2×2
        $this->assertNotNull(Product::find($this->bundle->id));
        $this->assertSame(3, DB::table('inventory_movements')->where('reference', "PAQ-{$this->bundle->id}")->count());
        $this->assertSame(1, DB::table('bundle_assemblies')->where('type', 'desarmado')->count());
        $this->assertSame(1, DB::table('system_logs')->where('action', 'bundle.virtualized')->count());

        // Idempotente: correrla otra vez no mueve nada.
        $this->migrate();
        $this->assertSame(6.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(1, DB::table('system_logs')->where('action', 'bundle.virtualized')->count());
    }

    public function test_paquete_en_negativo_queda_en_cero_sin_mover_piezas(): void
    {
        $this->stock($this->bundle, $this->exhB, -1);

        $this->migrate();

        $this->assertSame(0.0, $this->qty($this->bundle, $this->exhB));
        $this->assertSame(4.0, $this->qty($this->a, $this->exhA));
        $this->assertSame(0.0, $this->qty($this->a, $this->exhB));
        $this->assertSame(0, DB::table('bundle_assemblies')->count());
        $this->assertSame(1, DB::table('system_logs')->where('action', 'bundle.virtualized')->count());
    }
}
