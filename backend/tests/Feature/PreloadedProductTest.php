<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\CashRegister;
use App\Models\CashRegisterSession;
use App\Models\Company;
use App\Models\Inventory;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Store;
use App\Models\SystemLog;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Precargado rápido (2026-12-04, pedido de Pier): el admin da de alta un
 * producto o tomo con lo mínimo (sin stock, a veces sin precio) y la tienda lo
 * completa cuando llega la mercancía.
 *
 *  - Solo el admin deja la marca; de otro rol `preloaded` se ignora.
 *  - Chip «Precargados»: filtro `?preloaded=1` y contador en /products/stats.
 *  - La marca se quita sola con stock > 0 y precio Normal > 0.
 *  - Un producto sin precio no se cobra en $0 (sí como regalo).
 *  - La purga de productos sin stock no los toca.
 */
class PreloadedProductTest extends TestCase
{
    use RefreshDatabase;

    private Company $company;
    private Store $store;
    private Warehouse $warehouse;
    private User $admin;
    private User $gerente;
    private User $cajero;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->store = Store::create(['company_id' => $this->company->id, 'name' => 'Centro', 'active' => true]);
        $this->warehouse = Warehouse::create([
            'company_id' => $this->company->id, 'store_id' => $this->store->id,
            'name' => 'Exhibición', 'type' => 'store', 'active' => true,
        ]);
        $this->admin = $this->makeUser('pier@test.com', 'admin', null);
        $this->gerente = $this->makeUser('gerente@test.com', 'gerente', $this->store->id);
        $this->cajero = $this->makeUser('cajero@test.com', 'cajero', $this->store->id);
    }

    // ─── Alta ────────────────────────────────────────────────────────────────

    public function test_admin_precarga_un_producto_con_solo_nombre_y_costo(): void
    {
        $res = $this->actingAs($this->admin)->postJson('/api/v1/products', [
            'name' => 'Figura que viene en camino', 'sku' => 'PEND-TEST-1',
            'cost' => 250, 'preloaded' => true,
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('data.preloaded_by_name', 'pier@test.com')
            ->assertJsonPath('data.prices.price_1', null);
        $this->assertNotNull($res->json('data.preloaded_at'));

        $product = Product::findOrFail($res->json('data.id'));
        $this->assertNotNull($product->preloaded_at);
        $this->assertSame($this->admin->id, (int) $product->preloaded_by);
        $this->assertSame(0, Inventory::where('product_id', $product->id)->count());
        $this->assertTrue((bool) SystemLog::where('action', 'product.created')->latest('id')->first()->meta['preloaded']);
    }

    public function test_admin_precarga_un_tomo(): void
    {
        $res = $this->actingAs($this->admin)->postJson('/api/v1/mangas', [
            'name' => 'Chainsaw Man', 'volume_number' => 18,
            'public_price' => 159, 'profit_margin_percent' => 30, 'price_1' => 159,
            'preloaded' => true,
        ]);

        $res->assertStatus(201)->assertJsonPath('data.preloaded_by_name', 'pier@test.com');
        $this->assertNotNull(Product::findOrFail($res->json('data.id'))->preloaded_at);
    }

    public function test_gerente_y_cajero_no_dejan_la_marca(): void
    {
        foreach ([$this->gerente, $this->cajero] as $i => $user) {
            $res = $this->actingAs($user)->postJson('/api/v1/products', [
                'name' => "Producto {$i}", 'sku' => "ROL-{$i}", 'preloaded' => true,
                'prices' => ['price_1' => 100],
            ]);

            $res->assertStatus(201)->assertJsonPath('data.preloaded_at', null);
            $this->assertNull(Product::findOrFail($res->json('data.id'))->preloaded_at);

            $manga = $this->actingAs($user)->postJson('/api/v1/mangas', [
                'name' => "Tomo {$i}", 'public_price' => 100, 'profit_margin_percent' => 30,
                'preloaded' => true,
            ]);
            $manga->assertStatus(201)->assertJsonPath('data.preloaded_at', null);
        }
    }

    public function test_sin_el_campo_el_alta_queda_igual_que_siempre(): void
    {
        // Lo que manda la app móvil: nombre, SKU y precios, sin `preloaded`.
        $res = $this->actingAs($this->admin)->postJson('/api/v1/products', [
            'name' => 'Alta normal', 'sku' => 'APP-1', 'prices' => ['price_1' => 99],
        ]);

        $res->assertStatus(201)->assertJsonPath('data.preloaded_at', null);
    }

    // ─── Chip y contador ─────────────────────────────────────────────────────

    public function test_filtro_y_contador_de_precargados(): void
    {
        $pre = $this->makeProduct('Precargado', preloaded: true);
        $this->makeProduct('Normal');
        $tomoPre = $this->makeProduct('Tomo precargado', type: Product::TYPE_MANGA, preloaded: true);
        $this->makeProduct('Tomo normal', type: Product::TYPE_MANGA);

        $ids = $this->actingAs($this->admin)
            ->getJson('/api/v1/products?preloaded=1&type=product&per_page=50')
            ->assertOk()->json('data.*.id');
        $this->assertSame([$pre->id], $ids);

        $tomos = $this->actingAs($this->admin)
            ->getJson('/api/v1/mangas?preloaded=1')
            ->assertOk()->json('data.data.*.id');
        $this->assertSame([$tomoPre->id], $tomos);

        // El cajero también los ve: es quien les pone stock.
        $this->actingAs($this->cajero)
            ->getJson('/api/v1/products/stats?type=product')
            ->assertOk()->assertJsonPath('data.precargados', 1);
        $this->actingAs($this->admin)
            ->getJson('/api/v1/products/stats?type=manga')
            ->assertOk()->assertJsonPath('data.precargados', 1);
    }

    public function test_existencias_por_tienda_y_el_aviso_de_codigo_dicen_cual_esta_precargado(): void
    {
        $pre = $this->makeProduct('Precargado', preloaded: true);
        $normal = $this->makeProduct('Normal');

        $rows = collect($this->actingAs($this->cajero)
            ->getJson('/api/v1/inventory/products-stock')
            ->assertOk()->json('data.data'))->keyBy('id');
        $this->assertTrue($rows[$pre->id]['preloaded']);
        $this->assertFalse($rows[$normal->id]['preloaded']);

        // El aviso «este código ya existe» del alta (GET /products/lookup).
        $this->actingAs($this->cajero)
            ->getJson('/api/v1/products/lookup?code=' . $pre->sku)
            ->assertOk()
            ->assertJsonPath('data.0.id', $pre->id)
            ->assertJsonPath('data.0.preloaded_by_name', $this->admin->name);
    }

    // ─── La marca se quita sola ──────────────────────────────────────────────

    public function test_al_ponerle_stock_con_precio_deja_de_estar_precargado(): void
    {
        $product = $this->makeProduct('Con precio', price: 120, preloaded: true);

        // El cajero le pone stock en su tienda.
        $this->actingAs($this->cajero)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->warehouse->id}", ['quantity' => 5])
            ->assertOk();

        $product->refresh();
        $this->assertNull($product->preloaded_at);
        $this->assertNull($product->preloaded_by);
        $this->assertSame(1, SystemLog::where('action', 'product.preload_completed')
            ->where('entity_id', $product->id)->count());
    }

    public function test_con_stock_pero_sin_precio_sigue_precargado_hasta_que_le_ponen_precio(): void
    {
        $product = $this->makeProduct('Sin precio', price: null, preloaded: true);

        $this->actingAs($this->cajero)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->warehouse->id}", ['quantity' => 3])
            ->assertOk();
        $this->assertNotNull($product->refresh()->preloaded_at);

        // El gerente le captura el precio: ya está completo.
        $this->actingAs($this->gerente)
            ->putJson("/api/v1/products/{$product->id}", ['prices' => ['price_1' => 300]])
            ->assertOk()
            ->assertJsonPath('data.preloaded_at', null);
        $this->assertNull($product->refresh()->preloaded_at);
    }

    public function test_guardar_stock_en_cero_no_quita_la_marca(): void
    {
        $product = $this->makeProduct('En cero', price: 120, preloaded: true);

        $this->actingAs($this->admin)
            ->putJson("/api/v1/inventory/{$product->id}/{$this->warehouse->id}", ['quantity' => 0])
            ->assertOk();

        $this->assertNotNull($product->refresh()->preloaded_at);
    }

    public function test_un_tomo_precargado_se_completa_con_su_stock(): void
    {
        $tomo = $this->makeProduct('Tomo', price: 159, type: Product::TYPE_MANGA, preloaded: true);

        $this->actingAs($this->cajero)
            ->putJson("/api/v1/manga-inventory/{$tomo->id}/{$this->warehouse->id}", ['quantity' => 4])
            ->assertOk();

        $this->assertNull($tomo->refresh()->preloaded_at);
    }

    public function test_una_entrada_de_mercancia_tambien_lo_completa(): void
    {
        $product = $this->makeProduct('Por entrada', price: 80, preloaded: true);

        $this->actingAs($this->admin)->postJson('/api/v1/inventory/movements', [
            'product_id' => $product->id, 'warehouse_id' => $this->warehouse->id,
            'type' => 'entrada', 'quantity' => 6,
        ])->assertStatus(201);

        $this->assertNull($product->refresh()->preloaded_at);
    }

    // ─── Candado: sin precio no se vende en $0 ───────────────────────────────

    public function test_un_producto_sin_precio_no_se_cobra_en_cero(): void
    {
        [$session, $cash] = $this->openCash();
        $conPrecio = $this->makeProduct('Con precio', price: 200, stock: 5);
        $sinPrecio = $this->makeProduct('Precargado sin precio', price: null, stock: 5, preloaded: true);

        $res = $this->checkout($session, $cash, [
            ['product_id' => $conPrecio->id, 'quantity' => 1, 'price' => 200],
            ['product_id' => $sinPrecio->id, 'quantity' => 1, 'price' => 0],
        ], 200);

        $res->assertStatus(422);
        $this->assertStringContainsString('no tiene precio', (string) $res->json('error'));
        $this->assertSame(5.0, (float) Inventory::where('product_id', $sinPrecio->id)->value('quantity'));
    }

    public function test_un_producto_sin_precio_si_se_puede_regalar(): void
    {
        [$session, $cash] = $this->openCash();
        $conPrecio = $this->makeProduct('Con precio', price: 200, stock: 5);
        $sinPrecio = $this->makeProduct('Sin precio', price: null, stock: 5);

        $this->checkout($session, $cash, [
            ['product_id' => $conPrecio->id, 'quantity' => 1, 'price' => 200],
            ['product_id' => $sinPrecio->id, 'quantity' => 1, 'price' => 0, 'is_gift' => true],
        ], 200)->assertStatus(201);
    }

    public function test_un_producto_sin_precio_con_precio_manual_sigue_como_siempre(): void
    {
        [$session, $cash] = $this->openCash();
        $sinPrecio = $this->makeProduct('Sin precio', price: null, stock: 5);

        $this->checkout($session, $cash, [
            ['product_id' => $sinPrecio->id, 'quantity' => 1, 'price' => 75],
        ], 75)->assertStatus(201);
    }

    // ─── La purga no los toca ────────────────────────────────────────────────

    public function test_la_purga_de_productos_sin_stock_respeta_los_precargados(): void
    {
        $pre = $this->makeProduct('Precargado', preloaded: true);
        $basura = $this->makeProduct('Sin stock de verdad');

        $conn = config('database.default');
        $destino = config("database.connections.{$conn}.host") ?: $conn;
        $this->artisan('tadaima:purge-no-stock', [
            '--connection' => $conn, '--unsafe-host' => true, '--user' => (string) $this->admin->id,
        ])->expectsConfirmation("¿Borrar 1 y desactivar 0 productos en {$destino}?", 'yes')
            ->assertExitCode(0);

        $this->assertDatabaseHas('products', ['id' => $pre->id]);
        $this->assertDatabaseMissing('products', ['id' => $basura->id]);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private function makeProduct(
        string $name,
        ?float $price = 100,
        float $stock = 0,
        string $type = Product::TYPE_PRODUCT,
        bool $preloaded = false,
    ): Product {
        $product = Product::create([
            'name' => $name, 'sku' => 'SKU-' . uniqid(), 'active' => true, 'product_type' => $type,
        ]);
        if ($price !== null) {
            $product->price()->create(['price_1' => $price]);
        }
        if ($stock > 0) {
            Inventory::create(['product_id' => $product->id, 'warehouse_id' => $this->warehouse->id, 'quantity' => $stock]);
        }
        if ($preloaded) {
            $product->forceFill(['preloaded_at' => now(), 'preloaded_by' => $this->admin->id])->save();
        }

        return $product;
    }

    /** @return array{0: CashRegisterSession, 1: PaymentMethod} */
    private function openCash(): array
    {
        $register = CashRegister::create(['store_id' => $this->store->id, 'name' => 'Caja 1', 'active' => true]);
        $session = CashRegisterSession::create([
            'register_id' => $register->id, 'user_id' => $this->cajero->id,
            'opening_cash' => 0, 'status' => 'open', 'opened_at' => now(),
        ]);

        return [$session, PaymentMethod::firstOrCreate(['name' => 'Efectivo'], ['active' => true])];
    }

    private function checkout(CashRegisterSession $session, PaymentMethod $cash, array $items, float $amount): TestResponse
    {
        return $this->actingAs($this->cajero)->postJson('/api/v1/sales', [
            'store_id'            => $this->store->id,
            'register_session_id' => $session->id,
            'calc_version'        => 2,
            'items'               => $items,
            'payments'            => [['payment_method_id' => $cash->id, 'amount' => $amount]],
        ]);
    }

    private function makeUser(string $email, string $roleName, ?int $storeId): User
    {
        $user = User::create([
            'name' => $email, 'email' => $email, 'password' => bcrypt('password'),
            'company_id' => $this->company->id, 'store_id' => $storeId, 'active' => true,
        ]);

        $roleId = DB::table('roles')->where('name', $roleName)->value('id')
            ?? DB::table('roles')->insertGetId([
                'name' => $roleName, 'guard_name' => 'api',
                'created_at' => now(), 'updated_at' => now(),
            ]);

        DB::table('model_has_roles')->insert([
            'role_id' => $roleId, 'model_type' => User::class, 'model_id' => $user->id,
        ]);

        return $user;
    }
}
