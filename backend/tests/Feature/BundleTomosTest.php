<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use App\Models\ProductBundleItem;
use App\Models\SystemLog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Concerns\BuildsBundleWorld;
use Tests\TestCase;

/**
 * Paquetes de tomos (2026-11-30): mismo módulo que los paquetes de productos,
 * pero aparte. Un paquete de tomos lleva solo tomos (SKU PAQT-0001, numeración
 * propia) y uno de productos no lleva tomos. Los paquetes viejos (bundle_kind
 * NULL) cuentan como de productos.
 */
class BundleTomosTest extends TestCase
{
    use BuildsBundleWorld;
    use RefreshDatabase;

    private Product $tomo1;

    private Product $tomo2;

    private Product $funko;

    private Product $funko2;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildBundleWorld();
        $this->tomo1 = $this->makeProduct('Tomo 1 Frieren', 70, 100, Product::TYPE_MANGA);
        $this->tomo2 = $this->makeProduct('Tomo 2 Frieren', 70, 100, Product::TYPE_MANGA);
        $this->funko = $this->makeProduct('Funko Goku', 40, 110);
        $this->funko2 = $this->makeProduct('Funko Vegeta', 60, 100);
    }

    /** @return list<array{product_id:int, quantity:int}> */
    private function tomos(): array
    {
        return [['product_id' => $this->tomo1->id, 'quantity' => 1], ['product_id' => $this->tomo2->id, 'quantity' => 1]];
    }

    /** @return list<array{product_id:int, quantity:int}> */
    private function funkos(): array
    {
        return [['product_id' => $this->funko->id, 'quantity' => 1], ['product_id' => $this->funko2->id, 'quantity' => 1]];
    }

    public function test_paquete_de_tomos_lleva_paqt_con_numeracion_propia(): void
    {
        $this->createBundle($this->funkos());

        $res = $this->actingAs($this->admin)->postJson('/api/v1/bundles', $this->bundlePayload($this->tomos(), 180, ['bundle_kind' => 'manga']));
        $res->assertStatus(201)
            ->assertJsonPath('data.product_type', 'bundle')
            ->assertJsonPath('data.bundle_kind', 'manga')
            ->assertJsonPath('data.sku', 'PAQT-0001')
            ->assertJsonPath('data.cost', 140);

        $second = $this->createBundle($this->tomos(), 180, ['bundle_kind' => 'manga']);
        $this->assertSame('PAQT-0002', $second->sku);
        $this->assertSame('manga', $second->bundle_kind);

        // El de productos sigue su propia cuenta.
        $this->assertSame('PAQ-0002', $this->createBundle($this->funkos())->sku);

        $log = SystemLog::where('action', 'bundle.created')->where('entity_id', (int) $res->json('data.id'))->firstOrFail();
        $this->assertSame('manga', $log->meta['bundle_kind'] ?? null);
    }

    public function test_sin_tipo_es_paquete_de_productos(): void
    {
        $res = $this->actingAs($this->admin)->postJson('/api/v1/bundles', $this->bundlePayload($this->funkos()));
        $res->assertStatus(201)->assertJsonPath('data.bundle_kind', 'product')->assertJsonPath('data.sku', 'PAQ-0001');
    }

    public function test_paquete_de_tomos_rechaza_un_producto(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/bundles', $this->bundlePayload([
            ['product_id' => $this->tomo1->id, 'quantity' => 1],
            ['product_id' => $this->funko->id, 'quantity' => 1],
        ], 200, ['bundle_kind' => 'manga']))
            ->assertStatus(422)
            ->assertJsonFragment(['«Funko Goku» no es un tomo: un paquete de tomos lleva solo tomos.']);
    }

    public function test_paquete_de_productos_rechaza_un_tomo(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/bundles', $this->bundlePayload([
            ['product_id' => $this->tomo1->id, 'quantity' => 1],
            ['product_id' => $this->funko->id, 'quantity' => 1],
        ]))
            ->assertStatus(422)
            ->assertJsonFragment(['«Tomo 1 Frieren» es un tomo: va en un paquete de tomos, no en uno de productos.']);
    }

    public function test_tipo_invalido_es_422(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/bundles', $this->bundlePayload($this->tomos(), 180, ['bundle_kind' => 'figura']))
            ->assertStatus(422)
            ->assertJsonValidationErrors('bundle_kind');
    }

    public function test_editar_no_cambia_el_tipo_y_la_composicion_respeta_el_tipo(): void
    {
        $bundle = $this->createBundle($this->tomos(), 180, ['bundle_kind' => 'manga']);

        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$bundle->id}", ['name' => 'Frieren 1-2', 'bundle_kind' => 'product'])
            ->assertOk()
            ->assertJsonPath('data.bundle_kind', 'manga');

        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$bundle->id}", ['components' => $this->funkos()])
            ->assertStatus(422);

        $tomo3 = $this->makeProduct('Tomo 3 Frieren', 70, 100, Product::TYPE_MANGA);
        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$bundle->id}", ['components' => [
            ['product_id' => $this->tomo1->id, 'quantity' => 1],
            ['product_id' => $tomo3->id, 'quantity' => 1],
        ]])->assertOk();
    }

    public function test_paquete_viejo_revuelto_se_sigue_editando_en_nombre_y_precio(): void
    {
        // Antes del 2026-11-30 un paquete podía llevar tomo + producto (bundle_kind NULL).
        $old = Product::create(['name' => 'Combo viejo', 'sku' => 'PAQ-0099', 'active' => true, 'product_type' => 'bundle']);
        $old->price()->create(['price_1' => 250]);
        ProductBundleItem::create(['bundle_product_id' => $old->id, 'component_product_id' => $this->tomo1->id, 'quantity' => 1, 'position' => 0]);
        ProductBundleItem::create(['bundle_product_id' => $old->id, 'component_product_id' => $this->funko->id, 'quantity' => 1, 'position' => 1]);
        $this->assertNull(DB::table('products')->where('id', $old->id)->value('bundle_kind'));

        $this->actingAs($this->admin)->putJson("/api/v1/bundles/{$old->id}", ['name' => 'Combo viejo 2', 'prices' => ['price_1' => 260]])
            ->assertOk()
            ->assertJsonPath('data.bundle_kind', 'product')
            ->assertJsonPath('data.name', 'Combo viejo 2');
    }

    public function test_preview_valida_el_tipo(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/bundles/preview', [
            'bundle_kind' => 'manga',
            'components' => [['product_id' => $this->funko->id, 'quantity' => 1]],
        ])->assertStatus(422);

        $this->actingAs($this->admin)->postJson('/api/v1/bundles/preview', [
            'bundle_kind' => 'manga',
            'components' => [['product_id' => $this->tomo1->id, 'quantity' => 2]],
        ])->assertOk()->assertJsonPath('data.suggested_price_sum', 200);
    }

    public function test_lista_filtra_por_tipo(): void
    {
        $tomos = $this->createBundle($this->tomos(), 180, ['bundle_kind' => 'manga']);
        $productos = $this->createBundle($this->funkos());
        $viejo = Product::create(['name' => 'Viejo', 'sku' => 'PAQ-0050', 'active' => true, 'product_type' => 'bundle']);

        $ids = fn (string $q) => collect($this->actingAs($this->admin)->getJson("/api/v1/bundles?{$q}")->assertOk()->json('data.data'))
            ->pluck('id')->sort()->values()->all();

        $this->assertSame([$tomos->id], $ids('bundle_kind=manga'));
        $this->assertSame(collect([$productos->id, $viejo->id])->sort()->values()->all(), $ids('bundle_kind=product'));
        $this->assertCount(3, $ids(''));
    }

    public function test_caja_ve_el_tipo_en_la_busqueda_ligera(): void
    {
        $bundle = $this->createBundle($this->tomos(), 180, ['bundle_kind' => 'manga']);

        $res = $this->actingAs($this->admin)->getJson('/api/v1/products?light=1&search=PAQT-0001')->assertOk();
        $row = collect($res->json('data.data') ?? $res->json('data'))->firstWhere('id', $bundle->id);

        $this->assertNotNull($row);
        $this->assertSame('manga', $row['bundle_kind']);
    }
}
