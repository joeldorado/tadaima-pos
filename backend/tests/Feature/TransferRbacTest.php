<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Product;
use App\Models\Store;
use App\Models\Transfer;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * RBAC de traslados — flujo 2026-06-11 (alineado a la UI de Ruben):
 * - Solo admin y gerente crean traslados (cajero 403).
 * - Gerente solicita viendo stock de TODAS las tiendas: origen libre, pero su
 *   tienda debe ser origen o destino.
 * - Recibe (completa, mueve inventario) admin o el gerente de la tienda origen
 *   o destino (2026-10-24); un gerente de una tercera tienda y el cajero no.
 * - Cancela admin, el gerente que creó la solicitud o (2026-12-07) el gerente
 *   de la tienda ORIGEN, que es a quien se le apartan las piezas.
 */
class TransferRbacTest extends TestCase
{
    use RefreshDatabase;

    private Company $company;
    private Store $storeA;
    private Store $storeB;
    private Warehouse $whA;
    private Warehouse $whB;
    private Product $product;
    private User $admin;
    private User $managerA;
    private User $managerB;
    private User $cashierA;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA  = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB  = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda B', 'active' => true]);
        $this->whA = Warehouse::create(['company_id' => $this->company->id, 'store_id' => $this->storeA->id, 'name' => 'Bodega A', 'type' => 'store', 'active' => true]);
        $this->whB = Warehouse::create(['company_id' => $this->company->id, 'store_id' => $this->storeB->id, 'name' => 'Bodega B', 'type' => 'store', 'active' => true]);

        $this->product = Product::create([
            'company_id' => $this->company->id,
            'name' => 'Producto Test',
            'sku' => 'TEST-001',
            'price_1' => 100,
            'active' => true,
        ]);
        // Stock en bodega B (la "otra tienda" desde la que pide el gerente A).
        DB::table('inventory')->insert([
            ['product_id' => $this->product->id, 'warehouse_id' => $this->whB->id, 'quantity' => 10],
            ['product_id' => $this->product->id, 'warehouse_id' => $this->whA->id, 'quantity' => 10],
        ]);

        $this->admin    = $this->makeUser('admin@test.com', 'admin', null);
        $this->managerA = $this->makeUser('gerentea@test.com', 'gerente', $this->storeA->id);
        $this->managerB = $this->makeUser('gerenteb@test.com', 'gerente', $this->storeB->id);
        $this->cashierA = $this->makeUser('cajeroa@test.com', 'cajero', $this->storeA->id);
    }

    private function makeUser(string $email, string $role, ?int $storeId): User
    {
        $user = User::create([
            'name' => $email,
            'email' => $email,
            'password' => bcrypt('password'),
            'company_id' => $this->company->id,
            'store_id' => $storeId,
            'active' => true,
        ]);
        $roleId = DB::table('roles')->where('name', $role)->value('id')
            ?? DB::table('roles')->insertGetId([
                'name' => $role,
                'guard_name' => 'api',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        DB::table('model_has_roles')->insert([
            'role_id' => $roleId,
            'model_type' => User::class,
            'model_id' => $user->id,
        ]);

        return $user;
    }

    private function transferPayload(int $fromWhId, int $toWhId): array
    {
        return [
            'from_warehouse_id' => $fromWhId,
            'to_warehouse_id'   => $toWhId,
            'items' => [['product_id' => $this->product->id, 'quantity' => 1]],
        ];
    }

    public function test_gerente_puede_solicitar_desde_bodega_de_otra_tienda_hacia_la_suya(): void
    {
        $this->actingAs($this->managerA)
            ->postJson('/api/v1/transfers', $this->transferPayload($this->whB->id, $this->whA->id))
            ->assertCreated();
    }

    public function test_gerente_puede_crear_traslado_entre_tiendas_ajenas(): void
    {
        // Decisión 2026-10-26: gerentes pueden solicitar traslados entre
        // cualquier par de tiendas, no solo las que tocan la suya.
        $storeC = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda C', 'active' => true]);
        $whC = Warehouse::create(['company_id' => $this->company->id, 'store_id' => $storeC->id, 'name' => 'Bodega C', 'type' => 'store', 'active' => true]);
        DB::table('inventory')->insert([
            ['product_id' => $this->product->id, 'warehouse_id' => $whC->id, 'quantity' => 5],
        ]);

        $this->actingAs($this->managerA)
            ->postJson('/api/v1/transfers', $this->transferPayload($this->whB->id, $whC->id))
            ->assertCreated();
    }

    public function test_cajero_no_puede_crear_traslados(): void
    {
        $this->actingAs($this->cashierA)
            ->postJson('/api/v1/transfers', $this->transferPayload($this->whA->id, $this->whB->id))
            ->assertForbidden();
    }

    public function test_cajero_no_puede_recibir(): void
    {
        $transfer = $this->createPendingTransfer($this->admin);

        $this->actingAs($this->cashierA)
            ->putJson("/api/v1/transfers/{$transfer->id}/complete")
            ->assertForbidden();
    }

    public function test_gerente_de_tercera_tienda_no_puede_recibir(): void
    {
        $transfer = $this->createPendingTransfer($this->admin);
        $storeC = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda C', 'active' => true]);
        $managerC = $this->makeUser('gerentec@test.com', 'gerente', $storeC->id);

        $this->actingAs($managerC)
            ->putJson("/api/v1/transfers/{$transfer->id}/complete")
            ->assertForbidden();
    }

    public function test_gerente_destino_puede_recibir(): void
    {
        $transfer = $this->createPendingTransfer($this->admin);

        $this->actingAs($this->managerA)
            ->putJson("/api/v1/transfers/{$transfer->id}/complete")
            ->assertOk();
    }

    public function test_gerente_origen_puede_recibir_y_mueve_inventario(): void
    {
        // Traslado B → A creado por admin; lo recibe el gerente de la tienda ORIGEN.
        $transfer = $this->createPendingTransfer($this->admin);

        $this->actingAs($this->managerB)
            ->putJson("/api/v1/transfers/{$transfer->id}/complete")
            ->assertOk()
            ->assertJsonPath('message', 'Traslado recibido. Inventario actualizado.');
        $this->assertSame(9.0, (float) DB::table('inventory')->where('warehouse_id', $this->whB->id)->value('quantity'));
        $this->assertSame(11.0, (float) DB::table('inventory')->where('warehouse_id', $this->whA->id)->value('quantity'));
    }

    public function test_admin_puede_recibir(): void
    {
        $transfer = $this->createPendingTransfer($this->managerA);

        $this->actingAs($this->admin)
            ->putJson("/api/v1/transfers/{$transfer->id}/complete")
            ->assertOk();
    }

    public function test_gerente_destino_ve_traslado_entrante_creado_por_admin(): void
    {
        // Caso real (Pier admin → Mario Macroplaza): el traslado lo crea un
        // admin sin tienda y el gerente destino debe verlo para recibirlo.
        $transfer = $this->createPendingTransfer($this->admin);

        $ids = collect($this->actingAs($this->managerA)->getJson('/api/v1/transfers')->assertOk()->json('data.data'))
            ->pluck('id')->all();
        $this->assertContains($transfer->id, $ids);
    }

    public function test_cancela_admin_gerente_creador_o_gerente_origen(): void
    {
        // Traslado B → A creado por admin: el gerente A (destino, NO creador)
        // no puede cancelar; el cajero tampoco.
        $transfer = $this->createPendingTransfer($this->admin);
        $this->actingAs($this->managerA)
            ->putJson("/api/v1/transfers/{$transfer->id}/cancel")
            ->assertForbidden();
        $this->actingAs($this->cashierA)
            ->putJson("/api/v1/transfers/{$transfer->id}/cancel")
            ->assertForbidden();

        // El gerente B (tienda origen, NO creador) sí: son sus piezas (2026-12-07).
        $this->actingAs($this->managerB)
            ->putJson("/api/v1/transfers/{$transfer->id}/cancel")
            ->assertOk();

        // El gerente creador sí.
        $transfer = $this->createPendingTransfer($this->managerA);
        $this->actingAs($this->managerA)
            ->putJson("/api/v1/transfers/{$transfer->id}/cancel")
            ->assertOk();

        // Admin también (sobre una solicitud nueva).
        $transfer2 = $this->createPendingTransfer($this->managerA);
        $this->actingAs($this->admin)
            ->putJson("/api/v1/transfers/{$transfer2->id}/cancel")
            ->assertOk();
    }

    private function createPendingTransfer(User $creator): Transfer
    {
        $res = $this->actingAs($creator)
            ->postJson('/api/v1/transfers', $this->transferPayload($this->whB->id, $this->whA->id))
            ->assertCreated();

        return Transfer::findOrFail($res->json('data.id'));
    }
}
