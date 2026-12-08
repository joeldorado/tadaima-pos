<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Avisos contra el doble conteo de un traslado (2026-12-07, reporte de Mario):
 * la mercancía llega, alguien la suma a mano y luego se da «Recibir».
 *
 *  - `GET /products/{id}/incoming-transfers`: traslados PENDIENTES hacia la
 *    tienda que traen ese producto (aviso al subir stock a mano).
 *  - `GET /transfers/{id}/receive-preview`: productos del traslado a los que ya
 *    les sumaron stock a mano en la tienda destino (aviso al dar «Recibir»).
 *
 * Son solo de lectura: ninguno bloquea ni cambia stock.
 */
class TransferStockAlertTest extends TestCase
{
    use BuildsBundleWorld;
    use RefreshDatabase;

    private Product $p;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildBundleWorld();
        $this->p = $this->makeProduct('Pillow Miku', 70, 110);
        $this->stock($this->p, $this->exhB, 5);
    }

    /** Solicita un traslado (queda pendiente) y regresa su id. */
    private function solicitar(Warehouse $from, Warehouse $to, int $qty, ?Product $product = null): int
    {
        return (int) $this->actingAs($this->admin)->postJson('/api/v1/transfers', [
            'from_warehouse_id' => $from->id,
            'to_warehouse_id' => $to->id,
            'items' => [['product_id' => ($product ?? $this->p)->id, 'quantity' => $qty]],
        ])->assertSuccessful()->json('data.id');
    }

    private function ajustar(Warehouse $warehouse, float $qty, ?Product $product = null): void
    {
        $id = ($product ?? $this->p)->id;
        $this->actingAs($this->admin)
            ->putJson("/api/v1/inventory/{$id}/{$warehouse->id}", ['quantity' => $qty])
            ->assertOk();
    }

    // ── Traslados pendientes hacia la tienda ─────────────────────────────────

    public function test_lista_el_traslado_pendiente_hacia_mi_tienda(): void
    {
        $id = $this->solicitar($this->exhB, $this->exhA, 2);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.transfer_id', $id)
            ->assertJsonPath('data.0.reference', "TRASLADO-{$id}")
            ->assertJsonPath('data.0.quantity', 2)
            ->assertJsonPath('data.0.to_store_id', $this->storeA->id)
            ->assertJsonPath('data.0.to_store_name', $this->storeA->name)
            ->assertJsonPath('data.0.from_store_name', $this->storeB->name);
    }

    public function test_no_lista_recibidos_cancelados_ni_los_que_salen_de_mi_tienda(): void
    {
        $this->stock($this->p, $this->exhA, 5);

        $recibido = $this->solicitar($this->exhB, $this->exhA, 1);
        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$recibido}/complete")->assertOk();

        $cancelado = $this->solicitar($this->exhB, $this->exhA, 1);
        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$cancelado}/cancel")->assertOk();

        // Sale de A hacia B: para la tienda A no es mercancía por llegar.
        $this->solicitar($this->exhA, $this->exhB, 1);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers")
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_no_lista_traslados_de_otro_producto(): void
    {
        $otro = $this->makeProduct('Funko Goku', 70, 110);
        $this->stock($otro, $this->exhB, 5);
        $this->solicitar($this->exhB, $this->exhA, 1, $otro);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers")
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_el_cajero_tambien_lo_ve_en_su_tienda(): void
    {
        $this->solicitar($this->exhB, $this->exhA, 2);

        $this->actingAs($this->cajeroA)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers")
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    public function test_gerente_no_consulta_otra_tienda(): void
    {
        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers?store_id={$this->storeB->id}")
            ->assertStatus(403);
    }

    public function test_admin_ve_todas_las_tiendas_o_filtra_una(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $this->solicitar($this->exhB, $this->exhA, 2);
        $this->solicitar($this->exhA, $this->exhB, 3);

        $this->actingAs($this->admin)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers")
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->actingAs($this->admin)
            ->getJson("/api/v1/products/{$this->p->id}/incoming-transfers?store_id={$this->storeB->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.quantity', 3);
    }

    // ── Vista previa de «Recibir» ────────────────────────────────────────────

    public function test_avisa_si_ya_sumaron_a_mano_en_la_tienda_destino(): void
    {
        $id = $this->solicitar($this->exhB, $this->exhA, 2);
        $this->ajustar($this->exhA, 2);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertOk()
            ->assertJsonCount(1, 'data.manual_increases')
            ->assertJsonPath('data.manual_increases.0.product_id', $this->p->id)
            ->assertJsonPath('data.manual_increases.0.product_name', 'Pillow Miku')
            ->assertJsonPath('data.manual_increases.0.added', 2)
            ->assertJsonPath('data.manual_increases.0.transfer_quantity', 2);
    }

    public function test_sin_ajustes_a_mano_no_avisa(): void
    {
        $id = $this->solicitar($this->exhB, $this->exhA, 2);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertOk()
            ->assertJsonCount(0, 'data.manual_increases');
    }

    public function test_sumar_y_corregir_no_avisa(): void
    {
        $id = $this->solicitar($this->exhB, $this->exhA, 2);
        $this->ajustar($this->exhA, 2);
        $this->ajustar($this->exhA, 0);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertOk()
            ->assertJsonCount(0, 'data.manual_increases');
    }

    public function test_mover_de_bodega_a_piso_no_avisa(): void
    {
        $this->stock($this->p, $this->bodA, 3);
        $id = $this->solicitar($this->exhB, $this->exhA, 2);
        // Lo mismo que hace la pantalla al pasar piezas de Bodega a Exhibición.
        $this->ajustar($this->bodA, 1);
        $this->ajustar($this->exhA, 2);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertOk()
            ->assertJsonCount(0, 'data.manual_increases');
    }

    public function test_no_cuenta_ajustes_anteriores_al_traslado_ni_de_la_tienda_origen(): void
    {
        $this->ajustar($this->exhA, 4);
        $this->travel(5)->minutes();

        $id = $this->solicitar($this->exhB, $this->exhA, 2);
        $this->ajustar($this->exhB, 9);

        $this->actingAs($this->gerenteA)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertOk()
            ->assertJsonCount(0, 'data.manual_increases');
    }

    public function test_un_traslado_ya_recibido_no_avisa(): void
    {
        $id = $this->solicitar($this->exhB, $this->exhA, 2);
        $this->ajustar($this->exhA, 2);
        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/complete")->assertOk();

        $this->actingAs($this->admin)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertOk()
            ->assertJsonCount(0, 'data.manual_increases');
    }

    public function test_la_vista_previa_respeta_el_acceso_al_traslado(): void
    {
        $id = $this->solicitar($this->exhB, $this->exhA, 2);
        $ajeno = $this->makeUser('gerente.sin.tienda@test.mx', 'gerente', null);

        $this->actingAs($ajeno)
            ->getJson("/api/v1/transfers/{$id}/receive-preview")
            ->assertStatus(403);
    }
}
