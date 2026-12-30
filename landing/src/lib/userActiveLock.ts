/**
 * Interruptor «Usuario Activo» del formulario de Usuarios (2026-12-29).
 *
 * El servidor no deja desactivar la cuenta propia e ignora el cambio de estado al
 * editar si quien edita no es administrador. Sin este candado la pantalla decía
 * «Usuario actualizado» y la cuenta seguía activa.
 */

interface UserActiveContext {
  /** Alta de una cuenta nueva: ahí sí se elige si nace activa. */
  isNew: boolean;
  isOwnAccount: boolean;
  /** Rol de quien edita, no el de la cuenta editada. */
  isAdmin: boolean;
}

/** Por qué no se puede cambiar el estado de la cuenta, o null si sí se puede. */
export function userActiveLockReason({ isNew, isOwnAccount, isAdmin }: UserActiveContext): string | null {
  if (isNew) return null;
  if (isOwnAccount) return "No puedes desactivar tu propia cuenta.";
  if (!isAdmin) return "Solo un administrador lo cambia aquí. Para dar de baja a alguien usa «Eliminar» en la lista.";
  return null;
}
