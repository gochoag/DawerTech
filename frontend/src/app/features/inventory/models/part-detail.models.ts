import type { Part } from '../../../core/models';

export interface CatalogOption {
  id: number;
  name: string;
}

export type CatalogModalKind = 'category' | 'variant';

export interface CatalogModalRequest {
  kind: CatalogModalKind;
  prefill: string;
}

export type MovementKind = 'entry' | 'exit' | 'adjustment';

export interface PartFormState {
  sku: string;
  name: string;
  category: string;
  variant: string;
  purchase: number;
  sale: number;
  minimum: number;
  initial: number;
  is_universal: boolean;
}

export interface MovementFormState {
  kind: MovementKind;
  quantity: number;
  target: number;
  reason: string;
}

export function createEmptyPartForm(): PartFormState {
  return {
    sku: '',
    name: '',
    category: '',
    variant: '',
    purchase: 0,
    sale: 0,
    minimum: 0,
    initial: 0,
    is_universal: false,
  };
}

export function createEmptyMovementForm(): MovementFormState {
  return {
    kind: 'entry',
    quantity: 1,
    target: 0,
    reason: '',
  };
}

export function partToFormState(part: Part): PartFormState {
  return {
    sku: part.sku,
    name: part.name,
    category: part.category,
    variant: part.variant,
    purchase: part.purchase_cents / 100,
    sale: part.sale_cents / 100,
    minimum: part.min_stock,
    initial: 0,
    is_universal: !!part.is_universal,
  };
}

export function normalizeQualityText(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isSamePartQuality(currentVariant: string, matchVariant: string): boolean {
  return !!currentVariant.trim() && normalizeQualityText(matchVariant) === normalizeQualityText(currentVariant);
}

export function validatePartForm(form: PartFormState): string | null {
  if (
    !form.name.trim() ||
    !form.category.trim() ||
    [form.purchase, form.sale, form.minimum, form.initial].some(v => !Number.isFinite(v) || v < 0) ||
    !Number.isInteger(form.minimum) ||
    !Number.isInteger(form.initial)
  ) {
    return 'Revisa los campos obligatorios (nombre comercial y categoría) y usa cantidades enteras.';
  }
  return null;
}

export function buildPartPayload(
  form: PartFormState,
  sku: string,
  selectedIds: number[],
): Record<string, unknown> {
  return {
    sku,
    name: form.name.trim(),
    category: form.category.trim(),
    variant: form.variant.trim(),
    purchase_cents: Math.round(form.purchase * 100),
    sale_cents: Math.round(form.sale * 100),
    min_stock: form.minimum,
    is_universal: form.is_universal,
    device_ids: form.is_universal ? [] : selectedIds,
  };
}

export function validateMovementForm(movement: MovementFormState): string | null {
  if (
    !movement.reason.trim() ||
    (movement.kind === 'adjustment'
      ? !Number.isInteger(movement.target) || movement.target < 0
      : !Number.isInteger(movement.quantity) || movement.quantity < 1)
  ) {
    return 'Ingresa una cantidad entera válida y una justificación.';
  }
  return null;
}

export function movementKindLabel(kind: MovementKind): string {
  return kind === 'entry' ? 'Entrada' : kind === 'exit' ? 'Salida' : 'Ajuste';
}

export function buildMovementPayload(
  partId: number,
  movement: MovementFormState,
): Record<string, unknown> {
  return {
    part_id: partId,
    kind: movement.kind,
    reason: movement.reason.trim(),
    ...(movement.kind === 'adjustment' ? { target_stock: movement.target } : { quantity: movement.quantity }),
  };
}

export function extractApiErrorMessage(error: unknown, fallback: string): string {
  const message = (error as { error?: { error?: { message?: string } } })?.error?.error?.message;
  return typeof message === 'string' ? message : fallback;
}
