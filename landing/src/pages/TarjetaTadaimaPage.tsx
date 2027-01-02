import { useState, useCallback, useEffect, useRef } from "react";
import {
  Search, Users, CreditCard, ChevronRight, Loader2, RefreshCw,
  ShieldCheck, ShieldX, ShieldAlert, Clock, MapPin,
  Phone, Mail, Star, ArrowLeft, Image, Trash2, Pencil, Plus,
  UserCog, Bell, Send, X, KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getSocios, getSocioProfile, getSucursalesTadaima,
  procesarMembresia, canjearCodigo,
  getBanners, createBanner, updateBanner, deleteBanner,
  getStaff, createStaffMember, updateStaffMember, resetStaffPassword,
  getNotificaciones, createNotificacion, updateNotificacion, deleteNotificacion, sendNotificacion,
  type SocioFilterParams, type MembresiaAccion,
  type Banner, type StaffMember, type Notificacion,
} from "@tadaima/api";
import { isAdmin } from "@/lib/permisos";
import { useAuth } from "@tadaima/auth";

// ─── Colores por estatus ─────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  Activa:    { bg: "#D0F7D1", text: "#008409", label: "Activa" },
  Vencida:   { bg: "#F0F0F0", text: "#7B7B7B", label: "Vencida" },
  Inactiva:  { bg: "#F8F0CA", text: "#B59700", label: "Por Activar" },
  Suspendida: { bg: "#F7C1B2", text: "#F54927", label: "Suspendida" },
};

function statusStyle(status: string | null | undefined) {
  return STATUS_STYLES[status ?? ""] ?? { bg: "#F0F0F0", text: "#7B7B7B", label: status ?? "—" };
}

function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  try {
    return new Date(date).toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return "—";
  }
}

// ─── FilterDropdown ──────────────────────────────────────────────────────────

function FilterDropdown({ label, placeholder, value, options, onChange }: {
  label?: string;
  placeholder?: string;
  value: string | undefined;
  options: ({ label: string; value: string } | string)[];
  onChange: (v: string) => void;
}) {
  const active = !!value;
  const displayLabel = label ?? placeholder ?? "Filtro";
  const normalizedOptions = options.map(o => typeof o === "string" ? { label: o.charAt(0).toUpperCase() + o.slice(1), value: o } : o);
  return (
    <div className="relative group">
      <select
        value={value ?? ""}
        onChange={e => onChange(e.target.value)}
        className={`appearance-none cursor-pointer pl-4 pr-8 py-2.5 rounded-full text-sm font-semibold transition-colors ${
          active
            ? "bg-gray-900 text-white"
            : "bg-white/15 text-white/70 hover:bg-white/25 border border-white/20"
        }`}
      >
        {!normalizedOptions.some(o => o.value === "") && <option value="" className="text-gray-900">{displayLabel}</option>}
        {normalizedOptions.map(o => <option key={o.value} value={o.value} className="text-gray-900">{o.label}</option>)}
      </select>
      <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
        <svg className={`w-3.5 h-3.5 ${active ? "text-white" : "text-white/50"}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
      </div>
    </div>
  );
}

// ─── Query keys ──────────────────────────────────────────────────────────────

const SOCIOS_KEY = ["tarjeta-tadaima", "socios"] as const;
const SUCURSALES_KEY = ["tarjeta-tadaima", "sucursales"] as const;
const SOCIO_PROFILE_KEY = (id: string) => ["tarjeta-tadaima", "socio", id] as const;
const BANNERS_KEY = ["tarjeta-tadaima", "banners"] as const;
const STAFF_KEY = ["tarjeta-tadaima", "staff"] as const;
const NOTIFICACIONES_KEY = ["tarjeta-tadaima", "notificaciones"] as const;

// ─── Tabs ───────────────────────────────────────────────────────────────────

type TabId = "socios" | "banners" | "staff" | "notificaciones";

const TABS: { id: TabId; label: string; icon: React.ReactNode; adminOnly: boolean }[] = [
  { id: "socios", label: "Socios", icon: <Users className="w-4 h-4" />, adminOnly: false },
  { id: "banners", label: "Banners", icon: <Image className="w-4 h-4" />, adminOnly: true },
  { id: "staff", label: "Staff", icon: <UserCog className="w-4 h-4" />, adminOnly: true },
  { id: "notificaciones", label: "Notificaciones", icon: <Bell className="w-4 h-4" />, adminOnly: true },
];

// ─── Page ────────────────────────────────────────────────────────────────────

export default function TarjetaTadaimaPage() {
  const { user } = useAuth();
  const userIsAdmin = isAdmin(user?.roles);
  const [activeTab, setActiveTab] = useState<TabId>("socios");
  const [selectedSocioId, setSelectedSocioId] = useState<string | null>(null);

  if (selectedSocioId) {
    return <SocioProfileView socioId={selectedSocioId} onBack={() => setSelectedSocioId(null)} />;
  }

  const visibleTabs = TABS.filter(t => !t.adminOnly || userIsAdmin);

  const today = new Date().toLocaleDateString("es-MX", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  const containerRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = containerRef.current;
    const glow = glowRef.current;
    if (!el || !glow) return;
    const onMove = (e: MouseEvent) => {
      glow.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      glow.style.opacity = "1";
    };
    const onLeave = () => { glow.style.opacity = "0"; };
    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    return () => { el.removeEventListener("mousemove", onMove); el.removeEventListener("mouseleave", onLeave); };
  }, []);

  return (
    <div ref={containerRef} className="relative flex flex-col gap-0 min-h-screen">
      {/* Cursor glow */}
      <div
        ref={glowRef}
        className="pointer-events-none fixed top-0 left-0 z-50 opacity-0 transition-opacity duration-300"
        style={{ width: 300, height: 300, marginLeft: -150, marginTop: -150, borderRadius: "50%", background: "radial-gradient(circle, rgba(245,158,11,0.15) 0%, transparent 70%)" }}
      />
      {/* Fondo manga sutil */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{ backgroundImage: "url(/fondo_manga.jpg)", opacity: 0.15, backgroundSize: "cover", backgroundPosition: "center" }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between px-8 pt-6 pb-4">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
            <Users className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">SOCIOS</h1>
            <p className="text-xs text-gray-400 uppercase tracking-widest mt-0.5">{today}</p>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="relative z-10 flex gap-1 px-8 border-b border-white/10 mb-6">
        {visibleTabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === tab.id
                ? "border-amber-500 text-amber-400"
                : "border-transparent text-gray-500 hover:text-gray-300 hover:border-gray-600"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="relative z-10 px-8 pb-8">
        {activeTab === "socios" && <SociosListView onSelectSocio={setSelectedSocioId} />}
        {activeTab === "banners" && userIsAdmin && <BannersView />}
        {activeTab === "staff" && userIsAdmin && <StaffView />}
        {activeTab === "notificaciones" && userIsAdmin && <NotificacionesView />}
      </div>
    </div>
  );
}

// ─── Lista de socios ─────────────────────────────────────────────────────────

function SociosListView({ onSelectSocio }: { onSelectSocio: (id: string) => void }) {
  const [filters, setFilters] = useState<SocioFilterParams>({ page: 1, limit: 50 });
  const [searchInput, setSearchInput] = useState("");

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [...SOCIOS_KEY, filters],
    queryFn: () => getSocios(filters),
    placeholderData: (prev) => prev,
  });

  const { data: sucursales } = useQuery({
    queryKey: [...SUCURSALES_KEY],
    queryFn: getSucursalesTadaima,
    staleTime: 5 * 60 * 1000,
  });

  const handleSearch = useCallback(() => {
    setFilters(prev => {
      const next: SocioFilterParams = { ...prev, page: 1 };
      next.search = searchInput.trim() || undefined;
      return next;
    });
  }, [searchInput]);

  const DUMMY_SOCIOS = Array.from({ length: 20 }, (_, i) => {
    const nombres = ["Carlos", "María", "José", "Ana", "Luis", "Sofía", "Pedro", "Laura", "Miguel", "Daniela", "Fernando", "Valeria", "Ricardo", "Camila", "Alejandro", "Gabriela", "Diego", "Fernanda", "Andrés", "Isabella"];
    const apellidos = ["García López", "Hernández Ruiz", "Martínez Soto", "López Reyes", "González Torres", "Rodríguez Flores", "Pérez Castro", "Sánchez Morales", "Ramírez Díaz", "Torres Mendoza", "Flores Vargas", "Rivera Cruz", "Gómez León", "Díaz Ortega", "Cruz Navarro", "Morales Ramos", "Ortega Silva", "Silva Rojas", "Rojas Medina", "Medina Aguilar"];
    const estatuses = ["Activa", "Activa", "Activa", "Vencida", "Activa", "Inactiva", "Activa", "Activa", "Suspendida", "Activa", "Vencida", "Activa", "Activa", "Inactiva", "Activa", "Activa", "Vencida", "Activa", "Activa", "Activa"];
    const sucursalesNombres = ["Macroplaza", "Centro", "Macroplaza", "Centro", "Macroplaza"];
    const d = new Date(); d.setDate(d.getDate() + (i * 15 - 60));
    return {
      id: `dummy-${i}`,
      nombre: nombres[i],
      apellidos: apellidos[i],
      id_socio: `TAD-${String(1000 + i).padStart(4, "0")}`,
      email: `${nombres[i].toLowerCase()}${i}@correo.com`,
      telefono: `664${String(1000000 + i * 37).slice(0, 7)}`,
      estatus_membresia_actual: estatuses[i],
      fecha_vencimiento_membresia: d.toISOString().slice(0, 10),
      sucursal: sucursalesNombres[i % sucursalesNombres.length],
    };
  });

  const apiSocios = data?.data ?? [];
  const socios = apiSocios.length > 0 ? apiSocios : DUMMY_SOCIOS;
  const total = apiSocios.length > 0 ? (data?.pagination?.total ?? 0) : 20;
  const currentPage = filters.page ?? 1;
  const perPage = filters.limit ?? 50;
  const totalPages = Math.ceil(total / perPage);

  return (
    <div className="flex flex-col gap-6">
      {/* Búsqueda */}
      <div className="rounded-2xl p-6 shadow-sm border border-white/20" style={{ background: "rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}>
        <p className="text-xs font-bold text-gray-300 uppercase tracking-widest mb-4">Búsqueda de socios</p>
        <div className="flex gap-3 items-center">
          <div className="flex-1 relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              className="w-full pl-11 pr-4 py-3.5 rounded-full border border-gray-200 text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 focus:bg-white transition-colors"
              placeholder="Busca por nombre, apellido, email, teléfono o ID de socio"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleSearch()}
            />
          </div>
          <button onClick={handleSearch} className="px-6 py-3.5 bg-gray-900 text-white text-sm font-bold rounded-full hover:bg-gray-800 transition-colors whitespace-nowrap">
            BUSCAR SOCIO
          </button>
          <button
            onClick={() => { setSearchInput(""); setFilters({ page: 1, limit: 50 }); }}
            className="px-6 py-3.5 bg-gray-900 text-white text-sm font-bold rounded-full hover:bg-gray-800 transition-colors whitespace-nowrap flex items-center gap-2"
          >
            <X className="w-4 h-4" /> LIMPIAR
          </button>
          <button
            onClick={() => toast.info("Crear socio — próximamente")}
            className="px-6 py-3.5 bg-amber-500 text-white text-sm font-bold rounded-full hover:bg-amber-600 transition-colors whitespace-nowrap flex items-center gap-2 ml-auto"
          >
            <Plus className="w-4 h-4" /> NUEVO SOCIO
          </button>
        </div>

        {/* Filter chips */}
        <div className="flex flex-wrap gap-3 mt-5">
          <FilterDropdown
            label="Estatus"
            value={filters.status}
            options={[
              { label: "Todos", value: "" },
              { label: "Activa", value: "Activa" },
              { label: "Vencida", value: "Vencida" },
              { label: "Por Activar", value: "Inactiva" },
              { label: "Suspendida", value: "Suspendida" },
            ]}
            onChange={v => setFilters(prev => ({ ...prev, page: 1, status: v || undefined }))}
          />
          <FilterDropdown
            label="Sucursales"
            value={filters.sucursal_id}
            options={[
              { label: "Todas las sucursales", value: "" },
              ...(sucursales?.map(s => ({ label: s.nombre, value: s.id })) ?? []),
            ]}
            onChange={v => setFilters(prev => ({ ...prev, page: 1, sucursal_id: v || undefined }))}
          />
          <button
            onClick={() => setFilters(prev => ({ ...prev, page: 1, proximos_vencer: prev.proximos_vencer ? undefined : true }))}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors ${
              filters.proximos_vencer
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
            }`}
          >
            Próximos a vencer (30 días)
            {filters.proximos_vencer && <span className="text-xs">✓</span>}
          </button>
        </div>
      </div>

      {/* Tabla */}
      <div className="rounded-2xl shadow-sm overflow-hidden border border-white/20" style={{ background: "rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}>
        {isLoading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        ) : socios.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-gray-400">
            <Users className="w-12 h-12 mb-3 opacity-50" />
            <p className="text-sm font-medium">No se encontraron socios</p>
          </div>
        ) : (
          <>
            <div className="px-6 py-4 flex items-center justify-between">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{total} socios encontrados</p>
              {isFetching && !isLoading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] font-bold text-gray-400 uppercase tracking-widest border-y border-gray-100">
                    <th className="px-6 py-3 text-left">Nombre</th>
                    <th className="px-6 py-3 text-left">Apellido</th>
                    <th className="px-6 py-3 text-left">ID Socio</th>
                    <th className="px-6 py-3 text-left">Correo</th>
                    <th className="px-6 py-3 text-left">Teléfono</th>
                    <th className="px-6 py-3 text-center">Estatus</th>
                    <th className="px-6 py-3 text-left">Vigencia</th>
                    <th className="px-6 py-3 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {socios.map(socio => {
                    const st = statusStyle(socio.estatus_membresia_actual);
                    return (
                      <tr key={socio.id} className="border-b border-gray-50 hover:bg-gray-50/60 transition-colors">
                        <td className="px-6 py-3.5 font-semibold text-gray-900">{socio.nombre}</td>
                        <td className="px-6 py-3.5 text-gray-600">{socio.apellidos}</td>
                        <td className="px-6 py-3.5 text-gray-500 font-mono text-xs">{socio.id_socio}</td>
                        <td className="px-6 py-3.5 text-gray-500">{socio.email}</td>
                        <td className="px-6 py-3.5 text-gray-500">{socio.telefono ?? "—"}</td>
                        <td className="px-6 py-3.5 text-center">
                          <span
                            className="inline-flex items-center justify-center min-w-[100px] px-3 py-1 rounded-full text-xs font-bold border"
                            style={{ backgroundColor: st.bg, color: st.text, borderColor: st.text + "40" }}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-gray-500 text-xs">{formatDate(socio.fecha_vencimiento_membresia)}</td>
                        <td className="px-6 py-3.5 text-center">
                          <button
                            onClick={() => onSelectSocio(socio.id)}
                            className="px-4 py-1.5 rounded-full text-xs font-bold bg-gray-900 text-white hover:bg-gray-800 transition-colors"
                          >
                            VER PERFIL
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 text-sm">
                <span className="text-gray-400 font-medium">Página {currentPage} de {totalPages}</span>
                <div className="flex gap-2">
                  <button disabled={currentPage <= 1} onClick={() => setFilters(prev => ({ ...prev, page: currentPage - 1 }))} className="px-4 py-2 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium text-xs">Anterior</button>
                  <button disabled={currentPage >= totalPages} onClick={() => setFilters(prev => ({ ...prev, page: currentPage + 1 }))} className="px-4 py-2 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium text-xs">Siguiente</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Perfil del socio ────────────────────────────────────────────────────────

function SocioProfileView({ socioId, onBack }: { socioId: string; onBack: () => void }) {
  const { user } = useAuth();
  const userIsAdmin = isAdmin(user?.roles);
  const queryClient = useQueryClient();

  const { data: socio, isLoading } = useQuery({
    queryKey: SOCIO_PROFILE_KEY(socioId),
    queryFn: () => getSocioProfile(socioId),
  });

  const membershipMutation = useMutation({
    mutationFn: (accion: MembresiaAccion) => procesarMembresia(socioId, accion),
    onSuccess: () => {
      toast.success("Membresía actualizada");
      queryClient.invalidateQueries({ queryKey: SOCIO_PROFILE_KEY(socioId) });
      queryClient.invalidateQueries({ queryKey: [...SOCIOS_KEY] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Error al procesar membresía");
    },
  });

  const [codigoInput, setCodigoInput] = useState("");
  const canjeaMutation = useMutation({
    mutationFn: () => canjearCodigo(socioId, codigoInput.trim()),
    onSuccess: (result) => {
      toast.success(result.message || "Código canjeado");
      setCodigoInput("");
      queryClient.invalidateQueries({ queryKey: SOCIO_PROFILE_KEY(socioId) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Error al canjear código");
    },
  });

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  }

  if (!socio) {
    return (
      <div className="p-6">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 mb-4"><ArrowLeft className="w-4 h-4" /> Volver</button>
        <p className="text-gray-500">Socio no encontrado.</p>
      </div>
    );
  }

  const st = statusStyle(socio.estatus_membresia_actual);
  const status = socio.estatus_membresia_actual ?? "";
  const isActiva = status === "Activa";
  const isVencida = status === "Vencida";
  const isPorActivar = status === "Inactiva";
  const isSuspendida = status === "Suspendida";

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 mb-6"><ArrowLeft className="w-4 h-4" /> Volver a la lista</button>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-bold text-gray-900">{socio.nombre} {socio.apellidos}</h2>
              <p className="text-sm text-gray-500 font-mono mt-0.5">{socio.id_socio}</p>
            </div>
            <span className="inline-block px-3 py-1.5 rounded-full text-xs font-bold" style={{ backgroundColor: st.bg, color: st.text }}>{st.label}</span>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <InfoRow icon={<Phone className="w-4 h-4" />} label="Teléfono" value={socio.telefono ?? "—"} />
          <InfoRow icon={<Mail className="w-4 h-4" />} label="Correo" value={socio.email} />
          <InfoRow icon={<MapPin className="w-4 h-4" />} label="Sucursal" value={socio.sucursal_nombre ?? "—"} />
          <InfoRow icon={<Clock className="w-4 h-4" />} label="Vigencia" value={formatDate(socio.fecha_vencimiento_membresia)} />
          <InfoRow icon={<Star className="w-4 h-4" />} label="Nivel" value={socio.nivel_membresia ?? "—"} />
          <InfoRow icon={<Star className="w-4 h-4" />} label="Puntos" value={String(socio.puntos_acumulados ?? 0)} />
        </div>

        {userIsAdmin && (
          <div className="p-6 border-t border-gray-100 space-y-3">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Acciones de membresía</h3>
            <div className="flex flex-wrap gap-2">
              {isPorActivar && <ActionButton icon={<ShieldCheck className="w-4 h-4" />} label="Activar membresía" color="green" loading={membershipMutation.isPending} onClick={() => membershipMutation.mutate("activar")} />}
              {(isVencida || (isActiva && socio.en_periodo_renovacion)) && <ActionButton icon={<RefreshCw className="w-4 h-4" />} label="Renovar membresía" color="blue" loading={membershipMutation.isPending} onClick={() => membershipMutation.mutate("renovar")} />}
              {isActiva && <ActionButton icon={<ShieldX className="w-4 h-4" />} label="Suspender" color="red" loading={membershipMutation.isPending} onClick={() => membershipMutation.mutate("suspender")} />}
              {isSuspendida && <ActionButton icon={<ShieldAlert className="w-4 h-4" />} label="Reactivar" color="amber" loading={membershipMutation.isPending} onClick={() => membershipMutation.mutate("reactivar")} />}
            </div>

            {isActiva && (
              <div className="mt-4 flex gap-2 items-end">
                <div className="flex-1">
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1 block">Canjear código de promoción</label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                    placeholder="Código…"
                    value={codigoInput}
                    onChange={e => setCodigoInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && codigoInput.trim() && canjeaMutation.mutate()}
                  />
                </div>
                <button
                  disabled={!codigoInput.trim() || canjeaMutation.isPending}
                  onClick={() => canjeaMutation.mutate()}
                  className="px-4 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 transition-colors disabled:opacity-50"
                >
                  {canjeaMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Canjear"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Banners ─────────────────────────────────────────────────────────────────

function BannersView() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editBanner, setEditBanner] = useState<Banner | null>(null);

  const { data: banners, isLoading } = useQuery({
    queryKey: [...BANNERS_KEY],
    queryFn: getBanners,
  });

  const deleteMut = useMutation({
    mutationFn: deleteBanner,
    onSuccess: () => { toast.success("Banner eliminado"); queryClient.invalidateQueries({ queryKey: [...BANNERS_KEY] }); },
    onError: () => toast.error("Error al eliminar banner"),
  });

  const DUMMY_BANNERS: Banner[] = [
    { id: "d1", titulo: "One Piece Vol. 18", tipo: "promocional", orden: 1, imagen_url: "https://placehold.co/400x200/1a1a2e/e94560?text=One+Piece+18", enlace: "https://tadaimamexico.com" },
    { id: "d2", titulo: "Torneo TCG Dragon Ball", tipo: "evento", orden: 2, imagen_url: "https://placehold.co/400x200/16213e/0f3460?text=Torneo+DBS", enlace: "" },
    { id: "d3", titulo: "Figuras - 20% Descuento", tipo: "promocional", orden: 3, imagen_url: "https://placehold.co/400x200/1b1b2f/e23e57?text=Figuras+-20%25", enlace: "" },
    { id: "d4", titulo: "Nuevos Mangas Shibuya", tipo: "informativo", orden: 4, imagen_url: "https://placehold.co/400x200/2d132c/ee4540?text=Shibuya", enlace: "https://tadaimamexico.com/catalogo" },
    { id: "d5", titulo: "Hazte Socio Tadaima", tipo: "promocional", orden: 5, imagen_url: "https://placehold.co/400x200/0c0032/190061?text=Socio+Tadaima", enlace: "" },
  ] as Banner[];

  const displayBanners = banners?.length ? banners : DUMMY_BANNERS;

  const glassStyle = { background: "rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" } as const;

  return (
    <div className="flex flex-col gap-6">
      {/* Header con botón */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{displayBanners.length} banners registrados</p>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-6 py-3 bg-amber-500 text-white text-sm font-bold rounded-full hover:bg-amber-600 transition-colors">
          <Plus className="w-4 h-4" /> NUEVO BANNER
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : !displayBanners.length ? (
        <div className="rounded-2xl border border-white/20 flex flex-col items-center py-20 text-gray-400" style={glassStyle}><Image className="w-12 h-12 mb-3 opacity-50" /><p className="text-sm">No hay banners</p></div>
      ) : (
        <div className="rounded-2xl border border-white/20 shadow-sm overflow-hidden" style={glassStyle}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] font-bold text-gray-400 uppercase tracking-widest border-b border-white/10">
                <th className="px-6 py-3 text-left">Vista previa</th>
                <th className="px-6 py-3 text-left">Título del banner</th>
                <th className="px-6 py-3 text-center">Orden</th>
                <th className="px-6 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {displayBanners.map(b => (
                <tr key={b.id} className="border-b border-white/5 hover:bg-white/10 transition-colors">
                  <td className="px-6 py-3">
                    <img src={b.imagen_url} alt={b.titulo} className="w-24 h-14 object-cover rounded-xl border border-white/20 shadow-sm" />
                  </td>
                  <td className="px-6 py-3 font-semibold text-white">{b.titulo}</td>
                  <td className="px-6 py-3 text-center">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/10 text-white text-xs font-bold">{b.orden}</span>
                  </td>
                  <td className="px-6 py-3 text-center">
                    <div className="flex justify-center gap-2">
                      <button onClick={() => setEditBanner(b)} className="px-4 py-1.5 rounded-full text-xs font-bold bg-white/10 text-white hover:bg-white/20 transition-colors flex items-center gap-1.5">
                        <Pencil className="w-3.5 h-3.5" /> EDITAR
                      </button>
                      <button onClick={() => { if (confirm(`¿Eliminar "${b.titulo}"?`)) deleteMut.mutate(b.id); }} className="px-4 py-1.5 rounded-full text-xs font-bold bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors flex items-center gap-1.5">
                        <Trash2 className="w-3.5 h-3.5" /> ELIMINAR
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && <BannerCreateDialog onClose={() => setShowCreate(false)} />}
      {editBanner && <BannerEditDialog banner={editBanner} onClose={() => setEditBanner(null)} />}
    </div>
  );
}

function ImageDropZone({ file, onFile, existingUrl }: { file: File | null; onFile: (f: File | null) => void; existingUrl?: string }) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = file ? URL.createObjectURL(file) : existingUrl ?? null;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && /\.(png|jpe?g)$/i.test(f.name)) onFile(f);
  };

  return (
    <div>
      <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Imagen *</p>
      {preview ? (
        <div className="relative rounded-xl overflow-hidden border border-gray-200">
          <img src={preview} alt="Preview" className="w-full h-48 object-cover" />
          <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
            <button onClick={() => inputRef.current?.click()} className="px-4 py-2 rounded-full bg-white/90 text-gray-900 text-xs font-bold hover:bg-white transition-colors">
              CAMBIAR
            </button>
            <button onClick={() => onFile(null)} className="px-4 py-2 rounded-full bg-red-500/90 text-white text-xs font-bold hover:bg-red-500 transition-colors">
              QUITAR
            </button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-8 flex flex-col items-center justify-center gap-3 transition-colors ${
            dragOver ? "border-amber-500 bg-amber-500/5" : "border-gray-300 hover:border-gray-400 hover:bg-gray-50"
          }`}
        >
          <Image className="w-10 h-10 text-gray-300" />
          <p className="text-sm font-semibold text-gray-500">SUBIR O ARRASTAR IMAGEN</p>
          <p className="text-xs text-gray-400">Formatos: PNG, JPG, JPEG. Máx: 5MB</p>
        </div>
      )}
      <input ref={inputRef} type="file" accept=".png,.jpg,.jpeg" onChange={e => onFile(e.target.files?.[0] ?? null)} className="hidden" />
    </div>
  );
}

function BannerCreateDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [orden, setOrden] = useState("0");
  const [enlace, setEnlace] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const mut = useMutation({
    mutationFn: (fd: FormData) => createBanner(fd),
    onSuccess: () => { toast.success("Banner creado"); queryClient.invalidateQueries({ queryKey: [...BANNERS_KEY] }); onClose(); },
    onError: () => toast.error("Error al crear banner"),
  });

  const handleSubmit = () => {
    if (!titulo.trim() || !file) return;
    const fd = new FormData();
    fd.append("titulo", titulo.trim());
    fd.append("orden", orden);
    if (enlace.trim()) fd.append("enlace", enlace.trim());
    fd.append("imagen", file);
    mut.mutate(fd);
  };

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Nuevo banner</h3>
      <div className="space-y-4">
        <FormField label="Título *"><input type="text" value={titulo} onChange={e => setTitulo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" placeholder="Título del banner" /></FormField>
        <FormField label="Enlace"><input type="text" value={enlace} onChange={e => setEnlace(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" placeholder="https://..." /></FormField>
        <FormField label="Orden"><input type="number" value={orden} onChange={e => setOrden(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" min={0} /></FormField>
        <ImageDropZone file={file} onFile={setFile} />
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={handleSubmit} disabled={!titulo.trim() || !file || mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Crear"}
        </button>
      </div>
    </DialogOverlay>
  );
}

function BannerEditDialog({ banner, onClose }: { banner: Banner; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [titulo, setTitulo] = useState(banner.titulo);
  const [orden, setOrden] = useState(String(banner.orden));
  const [enlace, setEnlace] = useState(banner.accion_navegacion ?? "");

  const mut = useMutation({
    mutationFn: () => updateBanner(banner.id, { titulo: titulo.trim(), orden: Number(orden), enlace: enlace.trim() || undefined }),
    onSuccess: () => { toast.success("Banner actualizado"); queryClient.invalidateQueries({ queryKey: [...BANNERS_KEY] }); onClose(); },
    onError: () => toast.error("Error al actualizar banner"),
  });

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Editar banner</h3>
      <div className="mb-4">
        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Imagen actual</p>
        <div className="rounded-xl overflow-hidden border border-gray-200">
          <img src={banner.imagen_url} alt="" className="w-full h-48 object-cover" />
        </div>
        <p className="text-xs text-gray-400 mt-1.5">La imagen no se puede cambiar al editar</p>
      </div>
      <div className="space-y-4">
        <FormField label="Título"><input type="text" value={titulo} onChange={e => setTitulo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        <FormField label="Enlace"><input type="text" value={enlace} onChange={e => setEnlace(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" placeholder="https://..." /></FormField>
        <FormField label="Orden"><input type="number" value={orden} onChange={e => setOrden(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" min={0} /></FormField>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={() => mut.mutate()} disabled={!titulo.trim() || mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Guardar"}
        </button>
      </div>
    </DialogOverlay>
  );
}

// ─── Staff ───────────────────────────────────────────────────────────────────

function StaffView() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<StaffMember | null>(null);
  const [resetPwId, setResetPwId] = useState<string | null>(null);

  const { data: staff, isLoading } = useQuery({ queryKey: [...STAFF_KEY], queryFn: getStaff });

  const toggleMut = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) => updateStaffMember(id, { activo }),
    onSuccess: () => { toast.success("Staff actualizado"); queryClient.invalidateQueries({ queryKey: [...STAFF_KEY] }); },
    onError: () => toast.error("Error al actualizar"),
  });

  const DUMMY_STAFF: StaffMember[] = [
    { id: "ds1", user_id: "ds1", nombre: "Joel", apellidos: "Dorado Aguilar", rol: "admin", activo: true, created_at: null, usuarios: { id: "ds1", email: "joel@tadaima.com", nombre: "Joel Dorado" }, staff: { sucursal_asignada_id: "s1", sucursales: { nombre: "Macroplaza" } } },
    { id: "ds2", user_id: "ds2", nombre: "Pier", apellidos: "Dorado Aguilar", rol: "admin", activo: true, created_at: null, usuarios: { id: "ds2", email: "pier@tadaima.com", nombre: "Pier Dorado" }, staff: { sucursal_asignada_id: "s2", sucursales: { nombre: "Centro" } } },
    { id: "ds3", user_id: "ds3", nombre: "Mario", apellidos: "Sánchez López", rol: "gerente", activo: true, created_at: null, usuarios: { id: "ds3", email: "mario@tadaima.com", nombre: "Mario Sánchez" }, staff: { sucursal_asignada_id: "s1", sucursales: { nombre: "Macroplaza" } } },
    { id: "ds4", user_id: "ds4", nombre: "Laura", apellidos: "Gómez Ruiz", rol: "cajero", activo: false, created_at: null, usuarios: { id: "ds4", email: "laura@tadaima.com", nombre: "Laura Gómez" }, staff: { sucursal_asignada_id: "s2", sucursales: { nombre: "Centro" } } },
    { id: "ds5", user_id: "ds5", nombre: "Carlos", apellidos: "Mendoza Torres", rol: "cajero", activo: true, created_at: null, usuarios: { id: "ds5", email: "carlos@tadaima.com", nombre: "Carlos Mendoza" }, staff: { sucursal_asignada_id: "s1", sucursales: { nombre: "Macroplaza" } } },
  ];

  const [staffSearch, setStaffSearch] = useState("");
  const [staffRolFilter, setStaffRolFilter] = useState("");
  const [staffSucFilter, setStaffSucFilter] = useState("");

  const allStaff = staff?.length ? staff : DUMMY_STAFF;
  const displayStaff = allStaff.filter(s => {
    if (staffSearch) {
      const q = staffSearch.toLowerCase();
      const fullName = `${s.nombre ?? ""} ${s.apellidos ?? ""}`.toLowerCase();
      if (!fullName.includes(q) && !(s.usuarios?.email ?? "").toLowerCase().includes(q)) return false;
    }
    if (staffRolFilter && s.rol !== staffRolFilter) return false;
    if (staffSucFilter && s.staff?.sucursales?.nombre !== staffSucFilter) return false;
    return true;
  });
  const glassStyle = { background: "rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" } as const;

  const sucursalOptions = [...new Set(allStaff.map(s => s.staff?.sucursales?.nombre).filter(Boolean))] as string[];

  return (
    <div className="flex flex-col gap-6">
      {/* Search, Filters & Action row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text" placeholder="Buscar por nombre o email..." value={staffSearch} onChange={e => setStaffSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white/10 border border-white/20 rounded-full text-sm text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          />
        </div>
        <FilterDropdown value={staffSucFilter} onChange={setStaffSucFilter} options={sucursalOptions} placeholder="Sucursal" />
        <FilterDropdown value={staffRolFilter} onChange={setStaffRolFilter} options={["admin", "gerente", "cajero"]} placeholder="Rol" />
        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest whitespace-nowrap">{displayStaff.length} staff</p>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-6 py-3 bg-amber-500 text-white text-sm font-bold rounded-full hover:bg-amber-600 transition-colors whitespace-nowrap">
          <Plus className="w-4 h-4" /> NUEVO USUARIO
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : !displayStaff.length ? (
        <div className="rounded-2xl border border-white/20 flex flex-col items-center py-20 text-gray-400" style={glassStyle}><UserCog className="w-12 h-12 mb-3 opacity-50" /><p className="text-sm">No hay staff</p></div>
      ) : (
        <div className="rounded-2xl border border-white/20 shadow-sm overflow-hidden" style={glassStyle}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] font-bold text-gray-400 uppercase tracking-widest border-b border-white/10">
                <th className="px-6 py-3 text-left">Nombre(s)</th>
                <th className="px-6 py-3 text-left">Apellido(s)</th>
                <th className="px-6 py-3 text-left">Sucursal</th>
                <th className="px-6 py-3 text-left">Email</th>
                <th className="px-6 py-3 text-center">Rol</th>
                <th className="px-6 py-3 text-center">Estado</th>
                <th className="px-6 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {displayStaff.map(s => (
                <tr key={s.id} className="border-b border-white/5 hover:bg-white/10 transition-colors">
                  <td className="px-6 py-3.5 font-semibold text-white">{s.nombre ?? "—"}</td>
                  <td className="px-6 py-3.5 text-gray-300">{s.apellidos ?? "—"}</td>
                  <td className="px-6 py-3.5 text-gray-300">{s.staff?.sucursales?.nombre ?? "—"}</td>
                  <td className="px-6 py-3.5 text-gray-300">{s.usuarios?.email ?? "—"}</td>
                  <td className="px-6 py-3.5 text-center">
                    <span className="inline-flex items-center justify-center min-w-[90px] px-3 py-1 rounded-full text-xs font-bold bg-white/10 text-white border border-white/20">
                      {s.rol ?? "—"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-center">
                    <span className={`inline-flex items-center justify-center min-w-[90px] px-3 py-1 rounded-full text-xs font-bold border ${
                      s.activo ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-red-500/20 text-red-400 border-red-500/30"
                    }`}>
                      {s.activo ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-center">
                    <div className="flex justify-center gap-2">
                      <button onClick={() => setEditItem(s)} className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/10 text-white hover:bg-white/20 transition-colors flex items-center gap-1.5" title="Editar">
                        <Pencil className="w-3.5 h-3.5" /> EDITAR
                      </button>
                      <button onClick={() => setResetPwId(s.user_id ?? s.id)} className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 transition-colors flex items-center gap-1.5" title="Restablecer contraseña">
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => toggleMut.mutate({ id: s.user_id ?? s.id, activo: !s.activo })} className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors flex items-center gap-1.5 ${
                        s.activo ? "bg-red-500/20 text-red-400 hover:bg-red-500/30" : "bg-green-500/20 text-green-400 hover:bg-green-500/30"
                      }`} title={s.activo ? "Suspender" : "Reactivar"}>
                        {s.activo ? <ShieldX className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && <StaffCreateDialog onClose={() => setShowCreate(false)} />}
      {editItem && <StaffEditDialog item={editItem} onClose={() => setEditItem(null)} />}
      {resetPwId && <ResetPasswordDialog userId={resetPwId} onClose={() => setResetPwId(null)} />}
    </div>
  );
}

function StaffCreateDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nombre, setNombre] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [rol, setRol] = useState("cajero");
  const [sucursalId, setSucursalId] = useState("");

  const mut = useMutation({
    mutationFn: () => createStaffMember({ email, password, nombre, apellidos, rol, sucursal_id: sucursalId }),
    onSuccess: () => { toast.success("Usuario creado"); queryClient.invalidateQueries({ queryKey: [...STAFF_KEY] }); onClose(); },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Error al crear"),
  });

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Nuevo usuario de staff</h3>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Nombre(s) *"><input type="text" value={nombre} onChange={e => setNombre(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
          <FormField label="Apellido(s) *"><input type="text" value={apellidos} onChange={e => setApellidos(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        </div>
        <FormField label="Correo electrónico *"><input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        <FormField label="Contraseña *"><input type="password" value={password} onChange={e => setPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Rol">
            <select value={rol} onChange={e => setRol(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 bg-white">
              <option value="admin">Admin</option>
              <option value="gerente">Gerente</option>
              <option value="cajero">Cajero</option>
            </select>
          </FormField>
          <FormField label="Sucursal">
            <select value={sucursalId} onChange={e => setSucursalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 bg-white">
              <option value="">Sin asignar</option>
              <option value="macro">Macroplaza</option>
              <option value="centro">Centro</option>
            </select>
          </FormField>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={() => mut.mutate()} disabled={!nombre || !apellidos || !email || !password || mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Crear"}
        </button>
      </div>
    </DialogOverlay>
  );
}

function StaffEditDialog({ item, onClose }: { item: StaffMember; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [nombre, setNombre] = useState(item.nombre ?? "");
  const [apellidos, setApellidos] = useState(item.apellidos ?? "");
  const [rol, setRol] = useState(item.rol ?? "cajero");
  const [sucursalId, setSucursalId] = useState(item.staff?.sucursal_asignada_id ?? "");

  const mut = useMutation({
    mutationFn: () => updateStaffMember(item.user_id ?? item.id, { nombre, apellidos, rol, sucursal_id: sucursalId }),
    onSuccess: () => { toast.success("Staff actualizado"); queryClient.invalidateQueries({ queryKey: [...STAFF_KEY] }); onClose(); },
    onError: () => toast.error("Error al actualizar"),
  });

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Editar staff</h3>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Nombre(s)"><input type="text" value={nombre} onChange={e => setNombre(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
          <FormField label="Apellido(s)"><input type="text" value={apellidos} onChange={e => setApellidos(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Rol">
            <select value={rol} onChange={e => setRol(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 bg-white">
              <option value="admin">Admin</option>
              <option value="gerente">Gerente</option>
              <option value="cajero">Cajero</option>
            </select>
          </FormField>
          <FormField label="Sucursal">
            <select value={sucursalId} onChange={e => setSucursalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 bg-white">
              <option value="">Sin asignar</option>
              <option value="macro">Macroplaza</option>
              <option value="centro">Centro</option>
            </select>
          </FormField>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={() => mut.mutate()} disabled={mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Guardar"}
        </button>
      </div>
    </DialogOverlay>
  );
}

function ResetPasswordDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [password, setPassword] = useState("");

  const mut = useMutation({
    mutationFn: () => resetStaffPassword(userId, password),
    onSuccess: () => { toast.success("Contraseña restablecida"); onClose(); },
    onError: () => toast.error("Error al restablecer contraseña"),
  });

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Restablecer contraseña</h3>
      <FormField label="Nueva contraseña *"><input type="password" value={password} onChange={e => setPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={() => mut.mutate()} disabled={!password || password.length < 6 || mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Restablecer"}
        </button>
      </div>
    </DialogOverlay>
  );
}

// ─── Notificaciones ──────────────────────────────────────────────────────────

function NotificacionesView() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<Notificacion | null>(null);

  const { data: notifs, isLoading } = useQuery({ queryKey: [...NOTIFICACIONES_KEY], queryFn: getNotificaciones });

  const deleteMut = useMutation({
    mutationFn: deleteNotificacion,
    onSuccess: () => { toast.success("Notificación eliminada"); queryClient.invalidateQueries({ queryKey: [...NOTIFICACIONES_KEY] }); },
    onError: () => toast.error("Error al eliminar"),
  });

  const sendMut = useMutation({
    mutationFn: sendNotificacion,
    onSuccess: () => { toast.success("Notificación enviada"); queryClient.invalidateQueries({ queryKey: [...NOTIFICACIONES_KEY] }); },
    onError: () => toast.error("Error al enviar"),
  });

  const TIPO_STYLES: Record<string, string> = {
    general: "bg-white/10 text-white border border-white/20",
    promo: "bg-purple-500/20 text-purple-300 border border-purple-500/30",
    alerta: "bg-red-500/20 text-red-300 border border-red-500/30",
    info: "bg-blue-500/20 text-blue-300 border border-blue-500/30",
  };

  const DUMMY_NOTIFS: Notificacion[] = [
    { id: "dn1", titulo: "¡Bienvenido a Tadaima!", mensaje: "Tu membresía de socio está activa. Disfruta de precios exclusivos.", tipo: "info", enviada: true, created_at: "2027-01-01T10:00:00Z" },
    { id: "dn2", titulo: "Promo Año Nuevo", mensaje: "2x1 en mangas seleccionados del 1 al 5 de enero.", tipo: "promo", enviada: true, created_at: "2026-12-30T15:00:00Z" },
    { id: "dn3", titulo: "Tu membresía vence pronto", mensaje: "Renueva antes del 15 de enero para no perder tus beneficios.", tipo: "alerta", enviada: false, created_at: "2026-12-28T09:00:00Z" },
    { id: "dn4", titulo: "Nuevas figuras disponibles", mensaje: "Llegaron las figuras de Dragon Ball y Demon Slayer a Macroplaza.", tipo: "general", enviada: true, created_at: "2026-12-25T12:00:00Z" },
    { id: "dn5", titulo: "Horario especial", mensaje: "Del 1 al 3 de enero abrimos de 11am a 7pm.", tipo: "info", enviada: false, created_at: "2026-12-24T18:00:00Z" },
  ];

  const displayNotifs = notifs?.length ? notifs : DUMMY_NOTIFS;
  const glassStyle = { background: "rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" } as const;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{displayNotifs.length} notificaciones</p>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-6 py-3 bg-amber-500 text-white text-sm font-bold rounded-full hover:bg-amber-600 transition-colors">
          <Plus className="w-4 h-4" /> NUEVA NOTIFICACIÓN
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : !displayNotifs.length ? (
        <div className="rounded-2xl border border-white/20 flex flex-col items-center py-20 text-gray-400" style={glassStyle}><Bell className="w-12 h-12 mb-3 opacity-50" /><p className="text-sm">No hay notificaciones</p></div>
      ) : (
        <div className="rounded-2xl border border-white/20 shadow-sm overflow-hidden" style={glassStyle}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] font-bold text-gray-400 uppercase tracking-widest border-b border-white/10">
                <th className="px-6 py-3 text-left">Título</th>
                <th className="px-6 py-3 text-left">Mensaje</th>
                <th className="px-6 py-3 text-center">Tipo</th>
                <th className="px-6 py-3 text-center">Enviada</th>
                <th className="px-6 py-3 text-left">Fecha</th>
                <th className="px-6 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {displayNotifs.map(n => (
                <tr key={n.id} className="border-b border-white/5 hover:bg-white/10 transition-colors">
                  <td className="px-6 py-3.5 font-semibold text-white max-w-[200px] truncate">{n.titulo}</td>
                  <td className="px-6 py-3.5 text-gray-300 max-w-[300px] truncate">{n.mensaje}</td>
                  <td className="px-6 py-3.5 text-center"><span className={`inline-flex items-center justify-center min-w-[80px] px-3 py-1 rounded-full text-xs font-bold ${TIPO_STYLES[n.tipo] ?? TIPO_STYLES.general}`}>{n.tipo}</span></td>
                  <td className="px-6 py-3.5 text-center">
                    <span className={`inline-flex items-center justify-center min-w-[50px] px-3 py-1 rounded-full text-xs font-bold border ${
                      n.enviada ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-white/10 text-gray-400 border-white/20"
                    }`}>
                      {n.enviada ? "Sí" : "No"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-gray-400 text-xs">{formatDate(n.created_at)}</td>
                  <td className="px-6 py-3.5 text-center">
                    <div className="flex justify-center gap-2">
                      {!n.enviada && <button onClick={() => { if (confirm(`¿Enviar "${n.titulo}"?`)) sendMut.mutate(n.id); }} className="px-3 py-1.5 rounded-full text-xs font-bold bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors flex items-center gap-1.5" title="Enviar"><Send className="w-3.5 h-3.5" /> ENVIAR</button>}
                      <button onClick={() => setEditItem(n)} className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/10 text-white hover:bg-white/20 transition-colors flex items-center gap-1.5" title="Editar"><Pencil className="w-3.5 h-3.5" /> EDITAR</button>
                      <button onClick={() => { if (confirm(`¿Eliminar "${n.titulo}"?`)) deleteMut.mutate(n.id); }} className="px-3 py-1.5 rounded-full text-xs font-bold bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors flex items-center gap-1.5" title="Eliminar"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && <NotificacionCreateDialog onClose={() => setShowCreate(false)} />}
      {editItem && <NotificacionEditDialog notif={editItem} onClose={() => setEditItem(null)} />}
    </div>
  );
}

function NotificacionCreateDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [tipo, setTipo] = useState("general");
  const [file, setFile] = useState<File | null>(null);

  const mut = useMutation({
    mutationFn: (fd: FormData) => createNotificacion(fd),
    onSuccess: () => { toast.success("Notificación creada"); queryClient.invalidateQueries({ queryKey: [...NOTIFICACIONES_KEY] }); onClose(); },
    onError: () => toast.error("Error al crear notificación"),
  });

  const handleSubmit = () => {
    if (!titulo.trim() || !mensaje.trim()) return;
    const fd = new FormData();
    fd.append("titulo", titulo.trim());
    fd.append("mensaje", mensaje.trim());
    fd.append("tipo", tipo);
    if (file) fd.append("imagen", file);
    mut.mutate(fd);
  };

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Nueva notificación</h3>
      <div className="space-y-4">
        <FormField label="Título *"><input type="text" value={titulo} onChange={e => setTitulo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        <FormField label="Mensaje *"><textarea value={mensaje} onChange={e => setMensaje(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 min-h-[80px]" /></FormField>
        <FormField label="Tipo">
          <select value={tipo} onChange={e => setTipo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 bg-white">
            <option value="general">General</option>
            <option value="promo">Promoción</option>
            <option value="alerta">Alerta</option>
            <option value="info">Información</option>
          </select>
        </FormField>
        <FormField label="Imagen (opcional)"><ImageDropZone file={file} onFile={setFile} /></FormField>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={handleSubmit} disabled={!titulo.trim() || !mensaje.trim() || mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Crear"}
        </button>
      </div>
    </DialogOverlay>
  );
}

function NotificacionEditDialog({ notif, onClose }: { notif: Notificacion; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [titulo, setTitulo] = useState(notif.titulo);
  const [mensaje, setMensaje] = useState(notif.mensaje);
  const [tipo, setTipo] = useState(notif.tipo);

  const mut = useMutation({
    mutationFn: () => updateNotificacion(notif.id, { titulo: titulo.trim(), mensaje: mensaje.trim(), tipo }),
    onSuccess: () => { toast.success("Notificación actualizada"); queryClient.invalidateQueries({ queryKey: [...NOTIFICACIONES_KEY] }); onClose(); },
    onError: () => toast.error("Error al actualizar"),
  });

  return (
    <DialogOverlay onClose={onClose}>
      <h3 className="text-lg font-bold text-gray-900 mb-4">Editar notificación</h3>
      <div className="space-y-4">
        <FormField label="Título"><input type="text" value={titulo} onChange={e => setTitulo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50" /></FormField>
        <FormField label="Mensaje"><textarea value={mensaje} onChange={e => setMensaje(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 min-h-[80px]" /></FormField>
        <FormField label="Tipo">
          <select value={tipo} onChange={e => setTipo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 bg-white">
            <option value="general">General</option>
            <option value="promo">Promoción</option>
            <option value="alerta">Alerta</option>
            <option value="info">Información</option>
          </select>
        </FormField>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={() => mut.mutate()} disabled={!titulo.trim() || !mensaje.trim() || mut.isPending} className="px-4 py-2 text-sm text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Guardar"}
        </button>
      </div>
    </DialogOverlay>
  );
}

// ─── Shared UI ───────────────────────────────────────────────────────────────

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-gray-400">{icon}</span>
      <div>
        <p className="text-xs text-gray-500 uppercase tracking-wide">{label}</p>
        <p className="text-gray-900 font-medium">{value}</p>
      </div>
    </div>
  );
}

const ACTION_COLORS = {
  green: "bg-emerald-600 hover:bg-emerald-700",
  blue: "bg-blue-600 hover:bg-blue-700",
  red: "bg-red-600 hover:bg-red-700",
  amber: "bg-amber-600 hover:bg-amber-700",
};

function ActionButton({ icon, label, color, loading, onClick }: {
  icon: React.ReactNode; label: string; color: keyof typeof ACTION_COLORS; loading: boolean; onClick: () => void;
}) {
  return (
    <button disabled={loading} onClick={onClick} className={`flex items-center gap-2 px-4 py-2 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 ${ACTION_COLORS[color]}`}>
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : icon}
      {label}
    </button>
  );
}

function DialogOverlay({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 p-6 relative max-h-[90vh] overflow-y-auto">
        <button onClick={onClose} className="absolute top-4 right-4 p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
        {children}
      </div>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1 block">{label}</label>
      {children}
    </div>
  );
}
