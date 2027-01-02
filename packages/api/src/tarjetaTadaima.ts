import { apiClient } from './client'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SocioDashboard {
  id: string
  nombre: string
  apellidos: string
  email: string
  telefono: string | null
  foto_url: string | null
  activo: boolean
  id_socio: string
  nivel_membresia: string | null
  puntos_acumulados: number
  fecha_activacion_membresia: string | null
  fecha_vencimiento_membresia: string | null
  estatus_membresia_actual: string | null
  sucursal_nombre: string | null
  sucursal_id: string | null
  en_periodo_renovacion: boolean
}

export interface SocioListResponse {
  data: SocioDashboard[]
  pagination: {
    total: number
    per_page: number
    current_page: number
  }
}

export interface SucursalOption {
  id: string
  nombre: string
}

export type MembresiaAccion = 'activar' | 'renovar' | 'suspender' | 'reactivar'

export interface SocioFilterParams {
  search?: string | undefined
  status?: string | undefined
  sucursal_id?: string | undefined
  proximos_vencer?: boolean | undefined
  page?: number | undefined
  limit?: number | undefined
}

// ─── Socios ──────────────────────────────────────────────────────────────────

export async function getSocios(params: SocioFilterParams): Promise<SocioListResponse> {
  const response = await apiClient.get<SocioListResponse>('/tarjeta-tadaima/socios', {
    params: {
      ...params,
      proximos_vencer: params.proximos_vencer ? '1' : undefined,
    },
  })
  return response.data
}

export async function getSocioProfile(id: string): Promise<SocioDashboard> {
  const response = await apiClient.get<SocioDashboard>(`/tarjeta-tadaima/socios/${encodeURIComponent(id)}`)
  return response.data
}

export async function getSocioByCode(code: string): Promise<SocioDashboard> {
  const response = await apiClient.get<SocioDashboard>(
    `/tarjeta-tadaima/socios/by-code/${encodeURIComponent(code)}`,
  )
  return response.data
}

// ─── Crear / editar socio ───────────────────────────────────────────────────

export interface CreateSocioData {
  nombre: string
  apellidos?: string | undefined
  email?: string | undefined
  telefono?: string | undefined
  sucursal_id?: string | undefined
  activar_membresia?: boolean | undefined
}

export interface UpdateSocioData {
  nombre?: string | undefined
  apellidos?: string | undefined
  email?: string | null | undefined
  telefono?: string | null | undefined
  sucursal_id?: string | null | undefined
  activo?: boolean | undefined
}

export async function createSocio(data: CreateSocioData): Promise<Record<string, unknown>> {
  const response = await apiClient.post<Record<string, unknown>>('/tarjeta-tadaima/socios', data)
  return response.data
}

export async function updateSocio(id: string, data: UpdateSocioData): Promise<Record<string, unknown>> {
  const response = await apiClient.put<Record<string, unknown>>(
    `/tarjeta-tadaima/socios/${encodeURIComponent(id)}`,
    data,
  )
  return response.data
}

// ─── Sucursales ──────────────────────────────────────────────────────────────

export async function getSucursalesTadaima(): Promise<SucursalOption[]> {
  const response = await apiClient.get<SucursalOption[]>('/tarjeta-tadaima/sucursales')
  return response.data
}

// ─── Acciones de membresía ───────────────────────────────────────────────────

export async function procesarMembresia(socioId: string, accion: MembresiaAccion): Promise<void> {
  await apiClient.post(`/tarjeta-tadaima/socios/${encodeURIComponent(socioId)}/membresia`, {
    accion,
  })
}

export async function canjearCodigo(socioId: string, codigo: string): Promise<{ success: boolean; message: string }> {
  const response = await apiClient.post<{ success: boolean; message: string }>(
    `/tarjeta-tadaima/socios/${encodeURIComponent(socioId)}/canjear-codigo`,
    { codigo },
  )
  return response.data
}

// ─── Banners ────────────────────────────────────────────────────────────────

export interface Banner {
  id: string
  titulo: string
  imagen_url: string
  accion_navegacion: string | null
  orden: number
  activo: boolean
  creado_por: string | null
  created_at: string | null
}

export async function getBanners(): Promise<Banner[]> {
  const response = await apiClient.get<Banner[]>('/tarjeta-tadaima/banners')
  return response.data
}

export async function createBanner(formData: FormData): Promise<Banner> {
  const response = await apiClient.post<Banner>('/tarjeta-tadaima/banners', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function updateBanner(id: string, data: { titulo: string; orden: number; enlace?: string | undefined }): Promise<Banner> {
  const formData = new FormData()
  formData.append('titulo', data.titulo)
  formData.append('orden', String(data.orden))
  if (data.enlace) formData.append('enlace', data.enlace)
  const response = await apiClient.post<Banner>(`/tarjeta-tadaima/banners/${encodeURIComponent(id)}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function deleteBanner(id: string): Promise<void> {
  await apiClient.delete(`/tarjeta-tadaima/banners/${encodeURIComponent(id)}`)
}

// ─── Staff ──────────────────────────────────────────────────────────────────

export interface StaffMember {
  id: string
  user_id: string | null
  nombre: string | null
  apellidos: string | null
  rol: string | null
  activo: boolean
  created_at: string | null
  usuarios: {
    id: string
    email: string
    nombre: string | null
  } | null
  staff: {
    sucursal_asignada_id: string | null
    sucursales: { nombre: string } | null
  } | null
}

export async function getStaff(): Promise<StaffMember[]> {
  const response = await apiClient.get<StaffMember[]>('/tarjeta-tadaima/staff')
  return response.data
}

export async function createStaffMember(data: { email: string; password: string; nombre: string; apellidos: string; rol: string; sucursal_id: string }): Promise<unknown> {
  const response = await apiClient.post('/tarjeta-tadaima/staff', data)
  return response.data
}

export async function updateStaffMember(id: string, data: { nombre?: string; apellidos?: string; rol?: string; sucursal_id?: string; activo?: boolean }): Promise<unknown> {
  const response = await apiClient.put(`/tarjeta-tadaima/staff/${encodeURIComponent(id)}`, data)
  return response.data
}

export async function resetStaffPassword(id: string, password: string): Promise<unknown> {
  const response = await apiClient.post(`/tarjeta-tadaima/staff/${encodeURIComponent(id)}/reset-password`, { password })
  return response.data
}

// ─── Notificaciones ─────────────────────────────────────────────────────────

export interface Notificacion {
  id: string
  titulo: string
  mensaje: string
  tipo: string
  imagen_url: string | null
  enviada: boolean
  creado_por: string | null
  created_at: string | null
}

export async function getNotificaciones(): Promise<Notificacion[]> {
  const response = await apiClient.get<Notificacion[]>('/tarjeta-tadaima/notificaciones')
  return response.data
}

export async function createNotificacion(formData: FormData): Promise<Notificacion> {
  const response = await apiClient.post<Notificacion>('/tarjeta-tadaima/notificaciones', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function updateNotificacion(id: string, data: { titulo: string; mensaje: string; tipo: string }): Promise<Notificacion> {
  const formData = new FormData()
  formData.append('titulo', data.titulo)
  formData.append('mensaje', data.mensaje)
  formData.append('tipo', data.tipo)
  const response = await apiClient.post<Notificacion>(
    `/tarjeta-tadaima/notificaciones/${encodeURIComponent(id)}`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  )
  return response.data
}

export async function deleteNotificacion(id: string): Promise<void> {
  await apiClient.delete(`/tarjeta-tadaima/notificaciones/${encodeURIComponent(id)}`)
}

export async function sendNotificacion(id: string): Promise<unknown> {
  const response = await apiClient.post(`/tarjeta-tadaima/notificaciones/${encodeURIComponent(id)}/send`)
  return response.data
}
