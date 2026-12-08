<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\Transfer;
use App\Models\TransferItem;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Traslado «en tránsito» (2026-12-07, pedido de la tienda): al CREAR el
 * traslado las piezas salen de la tienda origen (piso primero, luego bodega) y
 * ya no se pueden vender ahí; entran al destino al dar «Recibir». Cancelar las
 * regresa al almacén de donde salieron.
 *
 * Solo salen al crear cuando lo crea el admin o el gerente de la tienda ORIGEN.
 * Una solicitud hecha desde otra tienda no le quita stock a nadie: queda como
 * antes (se mueve todo al recibir).
 *
 * Los traslados pendientes anteriores al cambio (`stock_out_at` NULL) siguen
 * como antes: todo el stock se mueve al recibir y cancelar no toca nada.
 */
class TransferInTransitTest extends TestCase
{
    use BuildsBundleWorld;
    use RefreshDatabase;

    private Product $p;

    private User $gerenteB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildBundleWorld();
        $this->p = $this->makeProduct('Funko Goku', 70, 110);
        $this->gerenteB = $this->makeUser('gerente.b@test.mx', 'gerente', $this->storeB->id);
    }

    /** @param list<array{0: Product, 1: int|float}> $items */
    private function crear(array $items, ?User $as = null, ?Warehouse $from = null, ?Warehouse $to = null): TestResponse
    {
        return $this->actingAs($as ?? $this->admin)->postJson('/api/v1/transfers', [
            'from_warehouse_id' => ($from ?? $this->exhA)->id,
            'to_warehouse_id' => ($to ?? $this->exhB)->id,
            'items' => array_map(fn (array $i) => ['product_id' => $i[0]->id, 'quantity' => $i[1]], $items),
        ]);
    }

    /** Traslado pendiente como los de antes del cambio: sin sacar stock del origen. */
    private function trasladoViejo(int $qty): Transfer
    {
        $transfer = Transfer::create([
            'from_warehouse_id' => $this->exhA->id,
            'to_warehouse_id' => $this->exhB->id,
            'user_id' => $this->admin->id,
            'status' => Transfer::STATUS_PENDING,
        ]);
        TransferItem::create(['transfer_id' => $transfer->id, 'product_id' => $this->p->id, 'quantity' => $qty]);

        return $transfer;
    }

    // ── Crear: sale del origen ───────────────────────────────────────────────

    public function test_crear_saca_las_piezas_del_origen_y_el_destino_no_cambia(): void
    {
        $this->stock($this->p, $this->exhA, 5);

        $res = $this->crear([[$this->p, 3]])->assertCreated();
        $id = $res->json('data.id');

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(0.0, $this->qty($this->p, $this->exhB));
        $res->assertJsonPath('data.status', 'pending')->assertJsonPath('data.in_transit', true);
        $this->assertNotNull($res->json('data.stock_out_at'));

        $mov = InventoryMovement::where('reference', "TRASLADO-{$id}")->get();
        $this->assertCount(1, $mov);
        $this->assertSame('transferencia', $mov[0]->type);
        $this->assertSame(-3.0, (float) $mov[0]->quantity);
        $this->assertSame($this->exhA->id, (int) $mov[0]->warehouse_id);
    }

    public function test_crear_toma_piso_primero_y_lo_que_falta_de_bodega(): void
    {
        $this->stock($this->p, $this->exhA, 2);
        $this->stock($this->p, $this->bodA, 5);

        $this->crear([[$this->p, 4]])->assertCreated();

        $this->assertSame(0.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->p, $this->bodA));
        $this->assertSame(2, InventoryMovement::where('type', 'transferencia')->where('quantity', '<', 0)->count());
    }

    public function test_piso_negativo_cuenta_como_cero_al_crear(): void
    {
        $this->stock($this->p, $this->exhA, -2);
        $this->stock($this->p, $this->bodA, 5);

        $this->crear([[$this->p, 3]])->assertCreated();

        $this->assertSame(-2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(2.0, $this->qty($this->p, $this->bodA));
    }

    public function test_sin_stock_suficiente_no_se_crea_ni_se_mueve_nada(): void
    {
        $otro = $this->makeProduct('Llavero Charizard', 20, 60);
        $this->stock($this->p, $this->exhA, 5);
        $this->stock($otro, $this->exhA, 1);

        $res = $this->crear([[$this->p, 2], [$otro, 3]])->assertStatus(422);

        $this->assertStringContainsString('Llavero Charizard', (string) $res->json('error'));
        $this->assertStringNotContainsString('Funko Goku', (string) $res->json('error'));
        $this->assertSame(0, Transfer::count());
        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(1.0, $this->qty($otro, $this->exhA));
        $this->assertSame(0, InventoryMovement::where('type', 'transferencia')->count());
    }

    // ── Recibir: entra al destino ────────────────────────────────────────────

    public function test_recibir_mete_al_destino_y_no_vuelve_a_descontar_del_origen(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $id = $this->crear([[$this->p, 3]])->json('data.id');

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/complete")
            ->assertOk()
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.in_transit', false);

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->p, $this->exhB));
        $this->assertSame(1, InventoryMovement::where('reference', "TRASLADO-{$id}")->where('quantity', '<', 0)->count());
        $this->assertSame(1, InventoryMovement::where('reference', "TRASLADO-{$id}")->where('quantity', '>', 0)->count());
    }

    public function test_recibir_no_depende_del_stock_que_quede_en_el_origen(): void
    {
        $this->stock($this->p, $this->exhA, 3);
        $id = $this->crear([[$this->p, 3]])->json('data.id');
        // El origen quedó en 0: las piezas ya van en camino.
        $this->assertSame(0.0, $this->qty($this->p, $this->exhA));

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/complete")->assertOk();

        $this->assertSame(0.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->p, $this->exhB));
    }

    public function test_recibir_dos_veces_no_duplica(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $id = $this->crear([[$this->p, 3]])->json('data.id');

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/complete")->assertOk();
        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/complete")->assertStatus(422);

        $this->assertSame(3.0, $this->qty($this->p, $this->exhB));
    }

    // ── Cancelar: regresa al origen ──────────────────────────────────────────

    public function test_cancelar_regresa_cada_pieza_al_almacen_de_donde_salio(): void
    {
        $this->stock($this->p, $this->exhA, 2);
        $this->stock($this->p, $this->bodA, 5);
        $id = $this->crear([[$this->p, 4]])->json('data.id');

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.in_transit', false);

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(5.0, $this->qty($this->p, $this->bodA));
        $this->assertSame(0.0, $this->qty($this->p, $this->exhB));

        $regresos = InventoryMovement::where('reference', "TRASLADO-{$id}-CANCELADO")->orderBy('warehouse_id')->get();
        $this->assertCount(2, $regresos);
        $this->assertSame(4.0, (float) $regresos->sum('quantity'));
        $this->assertSame(['transferencia'], $regresos->pluck('type')->unique()->all());
    }

    public function test_cancelar_dos_veces_no_regresa_doble(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $id = $this->crear([[$this->p, 3]])->json('data.id');

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/cancel")->assertOk();
        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/cancel")->assertStatus(422);

        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));
    }

    public function test_un_traslado_recibido_ya_no_se_cancela(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $id = $this->crear([[$this->p, 3]])->json('data.id');
        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/complete")->assertOk();

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$id}/cancel")->assertStatus(422);

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->p, $this->exhB));
    }

    public function test_el_gerente_de_la_tienda_origen_puede_cancelar_un_traslado_que_creo_el_admin(): void
    {
        // El admin manda piezas de A a B: salen del stock de A. El gerente de A
        // puede regresarlas (cancelar) sin esperar al admin.
        $this->stock($this->p, $this->exhA, 5);
        $id = $this->crear([[$this->p, 3]])->assertCreated()->json('data.id');
        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));

        $this->actingAs($this->gerenteA)->putJson("/api/v1/transfers/{$id}/cancel")->assertOk();

        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));
    }

    // ── Quién saca el stock al crear ─────────────────────────────────────────

    public function test_el_gerente_de_la_tienda_origen_lo_crea_en_transito(): void
    {
        $this->stock($this->p, $this->exhA, 5);

        $this->crear([[$this->p, 3]], as: $this->gerenteA)
            ->assertCreated()
            ->assertJsonPath('data.in_transit', true);

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
    }

    public function test_una_solicitud_desde_otra_tienda_no_le_quita_stock_al_origen(): void
    {
        // La tienda B le PIDE piezas a la A: el gerente de B no puede sacar el
        // stock de A. Queda como solicitud y se mueve todo al recibir.
        $this->stock($this->p, $this->exhA, 5);

        $res = $this->crear([[$this->p, 3]], as: $this->gerenteB)
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.in_transit', false);
        $id = $res->json('data.id');

        $this->assertNull($res->json('data.stock_out_at'));
        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(0, InventoryMovement::count());

        // El gerente de A (origen) la puede rechazar; no hay stock que regresar.
        $otra = $this->crear([[$this->p, 1]], as: $this->gerenteB)->json('data.id');
        $this->actingAs($this->gerenteA)->putJson("/api/v1/transfers/{$otra}/cancel")->assertOk();
        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));

        // Al recibir la primera, se mueve todo como antes.
        $this->actingAs($this->gerenteB)->putJson("/api/v1/transfers/{$id}/complete")->assertOk();
        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->p, $this->exhB));
    }

    public function test_una_solicitud_desde_otra_tienda_se_crea_aunque_no_alcance_el_stock(): void
    {
        // Como antes: una solicitud no revisa stock; se revisa al recibir.
        $this->stock($this->p, $this->exhA, 1);

        $id = $this->crear([[$this->p, 3]], as: $this->gerenteB)->assertCreated()->json('data.id');

        $this->actingAs($this->gerenteB)->putJson("/api/v1/transfers/{$id}/complete")->assertStatus(422);
        $this->assertSame(1.0, $this->qty($this->p, $this->exhA));
    }

    public function test_el_cajero_de_la_tienda_origen_no_cancela(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $id = $this->crear([[$this->p, 3]])->json('data.id');

        $this->actingAs($this->cajeroA)->putJson("/api/v1/transfers/{$id}/cancel")->assertForbidden();

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
    }

    // ── Traslados pendientes de antes del cambio ─────────────────────────────

    public function test_traslado_viejo_mueve_todo_al_recibir_como_antes(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $transfer = $this->trasladoViejo(3);

        $this->actingAs($this->admin)->getJson("/api/v1/transfers/{$transfer->id}")
            ->assertOk()->assertJsonPath('data.in_transit', false);
        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$transfer->id}/complete")->assertOk();

        $this->assertSame(2.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(3.0, $this->qty($this->p, $this->exhB));
    }

    public function test_cancelar_un_traslado_viejo_no_mueve_stock(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $transfer = $this->trasladoViejo(3);

        $this->actingAs($this->admin)->putJson("/api/v1/transfers/{$transfer->id}/cancel")->assertOk();

        $this->assertSame(5.0, $this->qty($this->p, $this->exhA));
        $this->assertSame(0, DB::table('inventory_movements')->count());
    }

    // ── Borrar un producto con piezas en tránsito ────────────────────────────

    public function test_la_vista_previa_de_borrado_avisa_de_las_piezas_en_transito(): void
    {
        $this->stock($this->p, $this->exhA, 5);
        $this->crear([[$this->p, 3]])->assertCreated();

        $warnings = implode(' ', $this->actingAs($this->admin)
            ->getJson("/api/v1/products/{$this->p->id}/delete-preview")
            ->assertOk()->json('data.warnings'));

        $this->assertStringContainsString('1 traslado(s) pendiente(s)', $warnings);
        $this->assertStringContainsString('3 pieza(s) en tránsito', $warnings);
    }
}
