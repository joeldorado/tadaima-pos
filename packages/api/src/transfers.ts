import { apiClient } from './client'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TransferItem {
  id: number
  transfer_id: number
  product_id: number
  quantity: number
  product: { id: number; name: string; sku: string; image_url?: string | null } | null
  created_at: string
}

export interface Transfer {
  id: number
  from_warehouse_id: number
  to_warehouse_id: number
  user_id: number
  status: 'pending' | 'completed' | 'cancelled'
  notes: string | null
  /** Cuándo salieron las piezas de la tienda origen. null = traslado anterior a «en tránsito». */
  stock_out_at?: string | null
  /** Pendiente y sus piezas ya salieron del origen (2026-12-07). */
  in_transit?: boolean
  from_warehouse: { id: number; name: string; store_id?: number } | null
  to_warehouse: { id: number; name: string; store_id?: number } | null
  user: { id: number; name: string } | null
  items: TransferItem[] | null
  created_at: string
  updated_at: string
}

export interface TransferListResponse {
  data: Transfer[]
  pagination: {
    total: number
    per_page: number
    current_page: number
    last_page: number
  }
}

export interface CreateTransferPayload {
  from_warehouse_id: number
  to_warehouse_id: number
  notes?: string
  items: Array<{ product_id: number; quantity: number }>
}

/** Traslado PENDIENTE que trae un producto hacia una tienda (aviso al subir stock a mano). */
export interface IncomingTransfer {
  transfer_id: number
  /** Folio del traslado: `TRASLADO-48`. */
  reference: string
  /** Piezas de ese producto en el traslado. */
  quantity: number
  to_warehouse_id: number
  to_store_id: number | null
  to_store_name: string | null
  from_store_id: number | null
  from_store_name: string | null
  requested_by: string | null
  created_at: string | null
}

/** Producto de un traslado al que ya le sumaron stock a mano en la tienda destino. */
export interface TransferManualIncrease {
  product_id: number
  product_name: string
  sku: string | null
  /** Neto sumado a mano en la tienda destino desde que se pidió el traslado. */
  added: number
  /** Piezas de ese producto que trae el traslado. */
  transfer_quantity: number
  last_at: string | null
}

export interface TransferReceivePreview {
  manual_increases: TransferManualIncrease[]
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

export async function getTransfers(params?: {
  from_warehouse_id?: number
  to_warehouse_id?: number
  status?: 'pending' | 'completed' | 'cancelled'
  from?: string
  to?: string
  per_page?: number
}): Promise<TransferListResponse> {
  const response = await apiClient.get<TransferListResponse>('/transfers', { params })
  return response.data
}

export async function getTransfer(id: number): Promise<Transfer> {
  const response = await apiClient.get<Transfer>(`/transfers/${id}`)
  return response.data
}

export async function createTransfer(payload: CreateTransferPayload): Promise<Transfer> {
  const response = await apiClient.post<Transfer>('/transfers', payload)
  return response.data
}

export async function completeTransfer(id: number): Promise<Transfer> {
  const response = await apiClient.put<Transfer>(`/transfers/${id}/complete`)
  return response.data
}

export async function cancelTransfer(id: number): Promise<Transfer> {
  const response = await apiClient.put<Transfer>(`/transfers/${id}/cancel`)
  return response.data
}

export async function getTransferItems(id: number): Promise<TransferItem[]> {
  const response = await apiClient.get<TransferItem[]>(`/transfers/${id}/items`)
  return response.data
}

/**
 * Traslados pendientes que traen este producto hacia la tienda del usuario
 * (admin: todas, o `storeId`). Solo lectura.
 */
export async function getIncomingTransfers(productId: number, storeId?: number): Promise<IncomingTransfer[]> {
  const response = await apiClient.get<IncomingTransfer[]>(
    `/products/${productId}/incoming-transfers`,
    storeId !== undefined ? { params: { store_id: storeId } } : {},
  )
  return response.data
}

/** Antes de «Recibir»: productos a los que ya les sumaron stock a mano en el destino. */
export async function getTransferReceivePreview(id: number): Promise<TransferReceivePreview> {
  const response = await apiClient.get<TransferReceivePreview>(`/transfers/${id}/receive-preview`)
  return response.data
}
