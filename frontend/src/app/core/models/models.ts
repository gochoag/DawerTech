export interface User {
  id: number;
  email: string;
  name: string;
  role: 'owner' | 'coadmin';
  active: boolean;
  must_change_password: boolean;
}

export interface Device {
  id: number;
  brand: string;
  name: string;
  code: string | null;
  has_image?: boolean;
}

export interface Part {
  id: number;
  sku: string;
  name: string;
  variant: string;
  category: string;
  purchase_cents: number;
  sale_cents: number;
  min_stock: number;
  stock: number;
  low_stock: boolean;
  has_image: boolean;
  archived: boolean;
  is_universal?: boolean;
  compatible_count?: number;
  device_ids: number[];
}

export interface Movement {
  id: number;
  part_id: number;
  part_name: string;
  user_name: string;
  kind: 'entry' | 'exit' | 'adjustment';
  quantity_delta: number;
  reason: string;
  unit_price_cents: number | null;
  created_at: string;
}

export type PartNameMatch = Pick<Part, 'id' | 'sku' | 'name' | 'variant' | 'category' | 'archived'>;

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface TokenResponse {
  user: User;
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export type IntakeStatus = 'in_review' | 'in_repair' | 'ready' | 'delivered';
export type BillingMode = 'repair' | 'review_only';
export type IntakePhotoKind = 'id_card' | 'evidence' | 'pickup_id';

export interface WorkshopSettings {
  shop_name: string;
  shop_ruc: string;
  shop_address: string;
  shop_phone: string;
  receipt_footer: string;
  default_review_fee_cents: number;
  updated_at: string;
}

export interface IntakePresetPart {
  id: number;
  sku: string;
  name: string;
  sale_cents: number;
  stock: number;
}

export interface IntakePreset {
  id: number;
  name: string;
  default_issue: string;
  labor_cents: number;
  initial_status: 'in_review' | 'in_repair';
  suggested_category: string;
  suggested_part_id: number | null;
  suggested_part: IntakePresetPart | null;
  active: boolean;
  sort_order: number;
}

export interface IntakePart {
  id: number;
  part_id: number;
  part_sku: string;
  part_name: string;
  part_variant: string;
  quantity: number;
  unit_price_cents: number;
  subtotal_cents: number;
  released_at: string | null;
  created_at: string;
}

export interface IntakePhoto {
  id: number;
  intake_id: number;
  kind: IntakePhotoKind;
  caption: string;
  created_at: string;
}

export interface ServiceIntake {
  id: number;
  code: string;
  status: IntakeStatus;
  billing_mode: BillingMode;
  device_id: number | null;
  device_label: string;
  device_color: string;
  device_imei: string;
  device_passcode: string;
  customer_name: string;
  customer_id_number: string;
  customer_phone: string;
  customer_issue: string;
  technical_notes: string;
  estimated_pickup_note: string;
  preset_id: number | null;
  labor_cents: number;
  review_fee_cents: number;
  advance_cents: number;
  parts_total_cents: number;
  total_cents: number;
  balance_due_cents: number;
  refund_due_cents: number;
  pickup_by_third_party: boolean;
  pickup_person_name: string;
  pickup_notes: string;
  active_parts_count: number;
  id_photo_id: number | null;
  id_photo_ids: number[];
  evidence_photo_ids: number[];
  evidence_count: number;
  id_photo_count: number;
  pickup_photo_count: number;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
  parts?: IntakePart[];
  photos?: IntakePhoto[];
  released_parts_count?: number;
}

export interface IntakeListResult extends PageResult<ServiceIntake> {
  counts: Record<IntakeStatus | 'active' | 'all', number>;
}

export const INTAKE_STATUS_LABEL: Record<IntakeStatus, string> = {
  in_review: 'En revisión',
  in_repair: 'En reparación',
  ready: 'Listo para retirar',
  delivered: 'Entregado',
};

export const INTAKE_STATUS_BADGE_CLASS: Record<IntakeStatus, string> = {
  in_review: 'bg-[#FFE600] text-black',
  in_repair: 'bg-[#38BDF8] text-black',
  ready: 'bg-[#4ADE80] text-black',
  delivered: 'bg-neutral-200 text-black',
};

export function formatDeviceLabel(brand: string, name: string): string {
  const cleanBrand = (brand || '').trim();
  const cleanName = (name || '').trim();
  if (!cleanBrand) return cleanName;
  if (cleanName.toLowerCase().startsWith(cleanBrand.toLowerCase())) return cleanName;
  return `${cleanBrand} ${cleanName}`.trim();
}

export function money(cents: number): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function localDate(iso: string): string {
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' }).format(new Date(iso));
}

