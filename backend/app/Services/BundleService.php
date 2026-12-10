<?php

declare(strict_types=1);

namespace App\Services;

use App\Http\Controllers\Api\ProductController;
use App\Models\Product;
use App\Models\ProductBundleItem;
use App\Models\SystemLog;
use App\Models\User;
use App\Support\BundleCodes;
use App\Support\BundleCost;
use App\Support\BundleKind;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Paquetes (2026-10-07): un paquete es una fila de `products`
 * (product_type='bundle') compuesta por 2+ productos con cantidad.
 *
 * Paquetes virtuales (2026-12-09, decisión de Joel): el paquete YA NO tiene
 * stock propio ni se arma. Al venderlo, `CheckoutService` descuenta sus piezas
 * de Exhibición; lo que hay de un paquete = min_i floor(exh_i / qty_i)
 * (`App\Support\BundleStock`). Aquí solo queda el CRUD (composición siempre
 * editable: cada venta guarda qué piezas salieron) y el costo (Σ piezas).
 * `bundle_assemblies` queda como historial de solo lectura de los armados viejos.
 */
final class BundleService
{
    public const MIN_COMPONENTS = 2;

    private const CREATE_ATTEMPTS = 3;

    // ─── CRUD ─────────────────────────────────────────────────────────────────

    /**
     * @param array{
     *   name:string, description?:?string, sku?:?string, barcode?:?string,
     *   active?:bool, catalog_visible?:bool, bundle_kind?:?string,
     *   prices:array<string,float|int|string|null>,
     *   components:list<array{product_id:int|string, quantity:int|string}>
     * } $data
     */
    public function create(array $data, User $user): Product
    {
        $clientSku = $this->cleanCode($data['sku'] ?? null);
        $clientBarcode = $this->cleanCode($data['barcode'] ?? null);
        $kind = BundleKind::normalize(isset($data['bundle_kind']) ? (string) $data['bundle_kind'] : null);

        for ($attempt = 1; $attempt <= self::CREATE_ATTEMPTS; $attempt++) {
            // Los códigos se calculan FUERA de la transacción: en Postgres una
            // violación unique aborta toda la transacción, así que el reintento
            // envuelve DB::transaction completo.
            $sku = $clientSku ?? BundleCodes::nextSku($kind);
            $barcode = $clientBarcode ?? BundleCodes::generateBarcode();

            try {
                return DB::transaction(function () use ($data, $user, $sku, $barcode, $kind) {
                    $components = $this->loadAndValidateComponents($data['components'], $kind);

                    $bundle = Product::create([
                        'name' => trim((string) $data['name']),
                        'sku' => $sku,
                        'barcode' => $barcode,
                        'description' => $this->cleanText($data['description'] ?? null),
                        'active' => (bool) ($data['active'] ?? true),
                        'product_type' => Product::TYPE_BUNDLE,
                        'bundle_kind' => $kind,
                        'catalog_visible' => (bool) ($data['catalog_visible'] ?? false),
                    ]);

                    $this->writeComponents($bundle, $components);
                    ProductController::syncPrices($bundle, (array) ($data['prices'] ?? []));
                    $cost = $this->syncCost($bundle);

                    SystemLog::write(
                        action: 'bundle.created',
                        description: "Paquete creado: {$bundle->name} (SKU {$bundle->sku})",
                        userId: $user->id,
                        entityType: 'bundle',
                        entityId: $bundle->id,
                        meta: [
                            'sku' => $bundle->sku,
                            'barcode' => $bundle->barcode,
                            'bundle_kind' => $kind,
                            'components' => $components->map(fn (array $c) => ['product_id' => $c['product']->id, 'quantity' => $c['quantity']])->values()->all(),
                            'cost' => $cost,
                        ],
                    );

                    return $bundle;
                });
            } catch (UniqueConstraintViolationException $e) {
                if ($clientSku !== null || $clientBarcode !== null || $attempt === self::CREATE_ATTEMPTS) {
                    throw new \DomainException('Ese SKU o código de barras ya lo tiene otro producto. Cambia el código e intenta de nuevo.');
                }
            }
        }

        throw new \DomainException('No se pudo generar un código único para el paquete. Intenta de nuevo.');
    }

    /**
     * @param array<string,mixed> $data  Campos presentes = campos a cambiar.
     */
    public function update(Product $bundle, array $data, User $user): Product
    {
        return DB::transaction(function () use ($bundle, $data, $user) {
            $locked = $this->lockProduct($bundle->id);
            $this->assertIsBundle($locked);

            $before = $locked->only(['name', 'description', 'sku', 'barcode', 'active', 'catalog_visible']);
            $payload = [];
            if (array_key_exists('name', $data)) {
                $payload['name'] = trim((string) $data['name']);
            }
            if (array_key_exists('description', $data)) {
                $payload['description'] = $this->cleanText($data['description']);
            }
            if (array_key_exists('sku', $data) && $this->cleanCode($data['sku']) !== null) {
                $payload['sku'] = $this->cleanCode($data['sku']);
            }
            if (array_key_exists('barcode', $data) && $this->cleanCode($data['barcode']) !== null) {
                $payload['barcode'] = $this->cleanCode($data['barcode']);
            }
            if (array_key_exists('active', $data)) {
                $payload['active'] = (bool) $data['active'];
            }
            if (array_key_exists('catalog_visible', $data)) {
                $payload['catalog_visible'] = (bool) $data['catalog_visible'];
            }
            if ($payload !== []) {
                $locked->update($payload);
            }

            if (! empty($data['prices'])) {
                ProductController::syncPrices($locked, (array) $data['prices']);
            }

            $componentsDiff = null;
            if (array_key_exists('components', $data) && $data['components'] !== null) {
                $old = $locked->bundleItems()->get()->map(fn (ProductBundleItem $i) => ['product_id' => $i->component_product_id, 'quantity' => $i->quantity])->values()->all();
                $components = $this->loadAndValidateComponents($data['components'], BundleKind::of($locked), $locked->id);
                $locked->bundleItems()->delete();
                $this->writeComponents($locked, $components);
                $componentsDiff = [
                    'old' => $old,
                    'new' => $components->map(fn (array $c) => ['product_id' => $c['product']->id, 'quantity' => $c['quantity']])->values()->all(),
                ];
            }

            $cost = $this->syncCost($locked);
            $locked->unsetRelation('bundleItems');

            SystemLog::write(
                action: 'bundle.updated',
                description: "Paquete actualizado: {$locked->name} (SKU {$locked->sku})",
                userId: $user->id,
                entityType: 'bundle',
                entityId: $locked->id,
                meta: [
                    'old' => $before,
                    'new' => $locked->only(['name', 'description', 'sku', 'barcode', 'active', 'catalog_visible']),
                    'components' => $componentsDiff,
                    'cost' => $cost,
                ],
            );

            return $locked;
        });
    }

    /**
     * Borra el paquete (sin apartados). Desde 2026-12-09 el paquete no tiene stock
     * propio (se vende de sus piezas), así que no hay nada que desarmar antes.
     * Devuelve cuántas ventas lo referencian.
     */
    public function delete(Product $bundle, User $user): int
    {
        $this->assertIsBundle($bundle);
        $imagePaths = $bundle->images->pluck('image_path')->all();

        // Todo bajo el lock del producto: una edición concurrente no se cruza con el borrado.
        $salesCount = DB::transaction(function () use ($bundle, $user) {
            $locked = $this->lockProduct($bundle->id);

            $layaways = DB::table('layaways')->where('product_id', $locked->id)->count();
            if ($layaways > 0) {
                throw new \DomainException("No se puede eliminar: el paquete tiene {$layaways} apartado(s). Puedes desactivarlo.");
            }

            $snapshot = [
                'id' => $locked->id,
                'name' => $locked->name,
                'sku' => $locked->sku,
                'barcode' => $locked->barcode,
                'components' => $locked->bundleItems()->get()->map(fn (ProductBundleItem $i) => ['product_id' => $i->component_product_id, 'quantity' => $i->quantity])->values()->all(),
                'assemblies_count' => $locked->bundleAssemblies()->count(),
            ];

            $salesCount = ProductController::snapshotAndDelete($locked);

            SystemLog::write(
                action: 'bundle.deleted',
                description: "Paquete eliminado: {$snapshot['name']} (SKU {$snapshot['sku']})",
                userId: $user->id,
                entityType: 'bundle',
                entityId: $snapshot['id'],
                meta: ['snapshot' => $snapshot, 'sales_kept' => $salesCount],
            );

            return $salesCount;
        });

        // Los archivos se borran después del commit: si la transacción falla, la foto sigue ahí.
        foreach ($imagePaths as $path) {
            Storage::delete($path);
        }

        return $salesCount;
    }

    /** Un producto que es componente de algún paquete no se borra (FK restrict + este aviso). */
    public function assertNotComponent(Product $product): void
    {
        $bundle = Product::query()
            ->whereIn('id', ProductBundleItem::query()->where('component_product_id', $product->id)->select('bundle_product_id'))
            ->orderBy('name')
            ->first(['id', 'name', 'sku']);
        if ($bundle !== null) {
            throw new \DomainException(
                "No se puede eliminar: es componente del paquete «{$bundle->name}» ({$bundle->sku}). Quítalo del paquete (o elimina el paquete) primero."
            );
        }
    }

    /**
     * Costo del paquete = Σ(costo componente × qty); null si algún componente no
     * tiene costo (fórmula en BundleCost; cuando cambia el costo de una pieza lo
     * recalcula BundleCost::syncForComponents).
     */
    public function syncCost(Product $bundle): ?float
    {
        $items = ProductBundleItem::query()
            ->where('bundle_product_id', $bundle->id)
            ->with('component:id,cost')
            ->get();

        $new = BundleCost::compute($items->map(fn (ProductBundleItem $item) => [
            'cost' => $item->component?->cost,
            'quantity' => $item->quantity,
        ]));

        $current = $bundle->cost !== null ? round((float) $bundle->cost, 2) : null;
        if ($current !== $new) {
            $bundle->forceFill(['cost' => $new])->saveQuietly();
        }

        return $new;
    }

    // ─── Privados ─────────────────────────────────────────────────────────────

    /**
     * Serializa armar/desarmar/editar/borrar del MISMO paquete sin bloquear el
     * cobro: en Postgres `FOR UPDATE` choca con el `FOR KEY SHARE` que toman las
     * FKs de sale_items/inventory_movements al cobrar (deadlock real); `FOR NO
     * KEY UPDATE` sigue chocando consigo mismo pero no con las FKs.
     */
    private function lockProduct(int $id): Product
    {
        $query = Product::query()->whereKey($id);
        $query = DB::getDriverName() === 'pgsql' ? $query->lock('for no key update') : $query->lockForUpdate();

        return $query->firstOrFail();
    }

    private function assertIsBundle(Product $product): void
    {
        if (! $product->isBundle()) {
            throw new \DomainException('El producto no es un paquete.');
        }
    }

    /**
     * Valida y carga los componentes: existen, activos, no son paquetes, ≥ 2
     * distintos, qty ≥ 1, y del tipo del paquete (tomos en paquete de tomos,
     * sin tomos en paquete de productos). Dedup por product_id sumando cantidades.
     *
     * @param list<array{product_id:int|string, quantity:int|string}> $raw
     * @return Collection<int, array{product:Product, quantity:int}>
     */
    private function loadAndValidateComponents(array $raw, string $kind, ?int $selfId = null): Collection
    {
        $wanted = [];
        $order = [];
        foreach ($raw as $line) {
            $pid = (int) ($line['product_id'] ?? 0);
            $qty = (int) ($line['quantity'] ?? 0);
            if ($pid <= 0) {
                throw new \DomainException('Hay un componente sin producto.');
            }
            if ($qty < 1) {
                throw new \DomainException('Cada producto necesita cantidad de 1 o más.');
            }
            if (! isset($wanted[$pid])) {
                $order[] = $pid;
            }
            $wanted[$pid] = ($wanted[$pid] ?? 0) + $qty;
        }
        if (count($wanted) < self::MIN_COMPONENTS) {
            throw new \DomainException('Un paquete necesita al menos 2 productos distintos.');
        }
        if ($selfId !== null && isset($wanted[$selfId])) {
            throw new \DomainException('Un paquete no puede contenerse a sí mismo.');
        }

        $products = Product::query()->whereIn('id', array_keys($wanted))->get()->keyBy('id');
        $out = collect();
        foreach ($order as $pid) {
            $product = $products->get($pid);
            if (! $product) {
                throw new \DomainException("El producto #{$pid} no existe.");
            }
            if ($product->isBundle()) {
                throw new \DomainException("Un paquete no puede contener otro paquete («{$product->name}»).");
            }
            if (! $product->active) {
                throw new \DomainException("El producto «{$product->name}» está inactivo y no puede ir en un paquete.");
            }
            if (($kindError = BundleKind::componentError($kind, $product)) !== null) {
                throw new \DomainException($kindError);
            }
            $out->push(['product' => $product, 'quantity' => $wanted[$pid]]);
        }

        return $out;
    }

    /** @param Collection<int, array{product:Product, quantity:int}> $components */
    private function writeComponents(Product $bundle, Collection $components): void
    {
        foreach ($components->values() as $i => $c) {
            ProductBundleItem::create([
                'bundle_product_id' => $bundle->id,
                'component_product_id' => $c['product']->id,
                'quantity' => $c['quantity'],
                'position' => $i,
            ]);
        }
    }

    private function cleanCode(mixed $value): ?string
    {
        $v = trim((string) ($value ?? ''));

        return $v === '' ? null : $v;
    }

    private function cleanText(mixed $value): ?string
    {
        $v = trim((string) ($value ?? ''));

        return $v === '' ? null : $v;
    }
}
