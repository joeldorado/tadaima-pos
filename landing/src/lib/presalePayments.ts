/**
 * Reparto del cobro de una mesa de Caja entre sus bloques (2026-11-23,
 * autorizado por Pier: preventa con Tarjeta y Mixto).
 *
 * Una mesa puede cobrar hasta tres cosas en una sola operación: el folio que se
 * entrega, la venta regular y el anticipo de una preventa nueva. Cada bloque
 * viaja con sus propios pagos y el servidor exige que sumen su monto exacto.
 *
 *  - Un método (Efectivo, Transferencia, Tarjeta…): cada bloque lleva un pago
 *    por su monto; con Tarjeta, también la terminal.
 *  - Mixto (cualquier par de efectivo, tarjeta y transferencia desde
 *    2026-11-28): el monto que capturó el cajero (tarjeta o transferencia) se
 *    reparte en orden (folio → venta → preventa nueva) y lo demás de cada
 *    bloque va al otro método. Para el corte solo importa cuánto entró por
 *    cada método, y eso cuadra igual con cualquier orden. La terminal viaja
 *    solo en los renglones con tarjeta.
 *
 * Todo en centavos enteros: los bloques suman exacto lo que suma el total.
 */

export interface BlockPayment {
  amount: number
  payment_method_id: number
  /** Solo con Tarjeta. */
  terminal_id?: number
}

export type TablePayment =
  | {
      kind: "single"
      paymentMethodId: number
      /** Solo con Tarjeta. */
      terminalId?: number | undefined
    }
  | {
      kind: "mixto"
      /** Método que se lleva el resto de cada bloque. */
      rest: MixtoMethod
      /** Método del monto capturado (tarjeta o transferencia). */
      captured: MixtoMethod
      /** Monto capturado de TODO el ticket. */
      capturedAmount: number
    }

export interface MixtoMethod {
  methodId: number
  /** Solo con Tarjeta. */
  terminalId?: number | undefined
}

const toCents = (n: number): number => Math.round(n * 100)
const fromCents = (c: number): number => c / 100

/**
 * Pagos de cada bloque, en el mismo orden que `amounts`. Un bloque en $0 queda
 * sin pagos. En Mixto un bloque puede quedar con un solo pago (todo de un
 * método) si así cae el reparto.
 */
export function splitTablePayment(amounts: readonly number[], payment: TablePayment): BlockPayment[][] {
  if (payment.kind === "single") {
    return amounts.map((amount) => {
      const cents = toCents(amount)
      if (cents <= 0) return []
      return [{
        amount: fromCents(cents),
        payment_method_id: payment.paymentMethodId,
        ...(payment.terminalId != null ? { terminal_id: payment.terminalId } : {}),
      }]
    })
  }

  const row = (m: MixtoMethod, cents: number): BlockPayment => ({
    amount: fromCents(cents),
    payment_method_id: m.methodId,
    ...(m.terminalId != null ? { terminal_id: m.terminalId } : {}),
  })
  let capturedLeft = Math.max(0, toCents(payment.capturedAmount))
  return amounts.map((amount) => {
    const cents = Math.max(0, toCents(amount))
    const captured = Math.min(cents, capturedLeft)
    capturedLeft -= captured
    const rest = cents - captured
    return [
      ...(rest > 0 ? [row(payment.rest, rest)] : []),
      ...(captured > 0 ? [row(payment.captured, captured)] : []),
    ]
  })
}

/**
 * ¿El bloque viaja como lista (`payments`) o con los campos de siempre? La
 * lista solo hace falta con terminal o con dos pagos; un pago simple sigue
 * igual que antes (mismo payload que entiende cualquier versión del servidor).
 */
export function needsPaymentList(rows: readonly BlockPayment[]): boolean {
  return rows.length > 1 || rows.some((r) => r.terminal_id != null)
}
