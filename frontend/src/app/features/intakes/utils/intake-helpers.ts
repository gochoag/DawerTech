import { IntakeStatus, money, ServiceIntake } from '../../../core/models';

export interface PickupEtaDisplay {
  label: string;
  overdue: boolean;
}

const TIME_ZONE = 'America/Guayaquil';

export function isPatternPasscode(code: string): boolean {
  return (code || '').trim().toUpperCase().startsWith('PATRON:');
}

export function formatPickupEta(
  createdAtIso: string,
  note: string,
  status: IntakeStatus,
  now: Date = new Date(),
): PickupEtaDisplay | null {
  const trimmed = (note || '').trim();
  if (!trimmed) return null;

  const created = new Date(createdAtIso);
  const canBeOverdue = status !== 'ready' && status !== 'delivered';

  const hoursMatch = trimmed.match(/^En\s+(\d+)\s+horas?$/i);
  if (hoursMatch && !Number.isNaN(created.getTime())) {
    const hours = Number(hoursMatch[1]);
    const target = new Date(created.getTime() + hours * 3_600_000);
    const sameDay =
      new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(target) ===
      new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
    const timeStr = new Intl.DateTimeFormat('es-EC', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: TIME_ZONE,
    }).format(target);
    const dayPrefix = sameDay
      ? ''
      : `${new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', timeZone: TIME_ZONE }).format(target)} `;
    const overdue = canBeOverdue && now.getTime() > target.getTime();
    return {
      label: overdue ? `Vuelve ~${dayPrefix}${timeStr} (vencido)` : `Vuelve ~${dayPrefix}${timeStr}`,
      overdue,
    };
  }

  const daysMatch = trimmed.match(/^En\s+(\d+)\s+d[ií]as?$/i);
  if (daysMatch && !Number.isNaN(created.getTime())) {
    const days = Number(daysMatch[1]);
    const target = new Date(created.getTime() + days * 86_400_000);
    const dateStr = new Intl.DateTimeFormat('es-EC', {
      day: 'numeric',
      month: 'short',
      timeZone: TIME_ZONE,
    }).format(target);
    const overdue = canBeOverdue && now.getTime() > target.getTime();
    return {
      label: overdue ? `Vuelve ${dateStr} (vencido)` : `Vuelve ${dateStr}`,
      overdue,
    };
  }

  return { label: trimmed, overdue: false };
}

export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  // Celulares de Ecuador (09XXXXXXXX -> 5939XXXXXXXX)
  if (digits.length === 10 && digits.startsWith('09')) {
    return `593${digits.slice(1)}`;
  }
  return digits;
}

export function buildWhatsAppUrl(item: Pick<ServiceIntake, 'code' | 'device_label' | 'status' | 'customer_phone' | 'total_cents' | 'advance_cents' | 'balance_due_cents' | 'refund_due_cents'>): string | null {
  const digits = normalizeWhatsAppDigits(item.customer_phone);
  if (!digits) return null;

  let text = `Hola, le escribimos del taller sobre su ${item.device_label} (orden ${item.code}).`;
  if (item.status === 'ready') {
    const amountNote =
      item.refund_due_cents > 0
        ? ` Devolución a favor: ${money(item.refund_due_cents)}.`
        : item.advance_cents > 0
          ? ` Saldo pendiente: ${money(item.balance_due_cents)}.`
          : item.total_cents > 0
            ? ` Total: ${money(item.total_cents)}.`
            : '';
    text = `Hola, le escribimos del taller. Su ${item.device_label} (orden ${item.code}) ya está listo para retirar.${amountNote} Recuerde presentar la cédula del titular.`;
  } else if (item.status === 'in_review' && item.total_cents > 0) {
    text = `Hola, ya revisamos su ${item.device_label} (orden ${item.code}). Presupuesto estimado: ${money(item.total_cents)}. Por favor confírmenos si desea proceder con la reparación.`;
  }

  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
