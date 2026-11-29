import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config';
import {
  Device,
  IntakeListResult,
  IntakePhoto,
  IntakePhotoKind,
  IntakePreset,
  Movement,
  PageResult,
  Part,
  PartNameMatch,
  ServiceIntake,
  User,
  WorkshopSettings,
} from '../models';
import { AuthService } from './auth.service';
import { prepareImageForUpload } from '../http/prepare-image';

export interface Dashboard {
  part_count: number;
  unit_count: number;
  low_stock_count: number;
  low_stock: Part[];
  recent_movements: Movement[];
  active_intakes_count: number;
  ready_intakes_count: number;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);

  dashboard(): Promise<Dashboard> {
    return firstValueFrom(this.http.get<Dashboard>(`${this.baseUrl}/dashboard`));
  }

  parts(q = '', page = 1, deviceId?: number): Promise<PageResult<Part>> {
    const params: Record<string, string> = { q, page: String(page), limit: '30' };
    if (deviceId) params['device_id'] = String(deviceId);
    return firstValueFrom(this.http.get<PageResult<Part>>(`${this.baseUrl}/parts`, { params }));
  }

  part(id: number): Promise<Part> {
    return firstValueFrom(this.http.get<Part>(`${this.baseUrl}/parts/${id}`));
  }

  partNameMatches(name: string, page = 1, excludeId?: number): Promise<PageResult<PartNameMatch>> {
    const params: Record<string, string> = { name, page: String(page), limit: '5' };
    if (excludeId) params['exclude_id'] = String(excludeId);
    return firstValueFrom(this.http.get<PageResult<PartNameMatch>>(`${this.baseUrl}/parts/name-matches`, { params }));
  }

  createPart(data: Record<string, unknown>): Promise<Part> {
    return firstValueFrom(this.http.post<Part>(`${this.baseUrl}/parts`, data));
  }

  async suggestSku(category = '', name = ''): Promise<string> {
    const res = await firstValueFrom(
      this.http.get<{ sku: string }>(`${this.baseUrl}/parts/suggest-sku`, {
        params: { category, name },
      })
    );
    return res.sku;
  }

  updatePart(id: number, data: Record<string, unknown>): Promise<Part> {
    return firstValueFrom(this.http.patch<Part>(`${this.baseUrl}/parts/${id}`, data));
  }

  categories(): Promise<{ id: number; name: string }[]> {
    return firstValueFrom(this.http.get<{ id: number; name: string }[]>(`${this.baseUrl}/categories`));
  }

  createCategory(name: string): Promise<{ id: number; name: string }> {
    return firstValueFrom(this.http.post<{ id: number; name: string }>(`${this.baseUrl}/categories`, { name }));
  }

  variants(): Promise<{ id: number; name: string }[]> {
    return firstValueFrom(this.http.get<{ id: number; name: string }[]>(`${this.baseUrl}/variants`));
  }

  createVariant(name: string): Promise<{ id: number; name: string }> {
    return firstValueFrom(this.http.post<{ id: number; name: string }>(`${this.baseUrl}/variants`, { name }));
  }

  devices(q = '', page = 1): Promise<PageResult<Device>> {
    return firstValueFrom(this.http.get<PageResult<Device>>(`${this.baseUrl}/devices`, { params: { q, page, limit: 50 } }));
  }

  devicesByIds(ids: number[]): Promise<PageResult<Device>> {
    return firstValueFrom(this.http.get<PageResult<Device>>(`${this.baseUrl}/devices`, { params: { ids: ids.join(','), limit: 100 } }));
  }

  createDevice(brand: string, name: string, code: string): Promise<Device> {
    return firstValueFrom(this.http.post<Device>(`${this.baseUrl}/devices`, { brand, name, code }));
  }

  movements(partId?: number, page = 1): Promise<PageResult<Movement>> {
    const params: Record<string, string> = { page: String(page), limit: '30' };
    if (partId) params['part_id'] = String(partId);
    return firstValueFrom(this.http.get<PageResult<Movement>>(`${this.baseUrl}/movements`, { params }));
  }

  createMovement(data: Record<string, unknown>): Promise<{ movement: Movement; stock: number }> {
    return firstValueFrom(this.http.post<{ movement: Movement; stock: number }>(`${this.baseUrl}/movements`, data));
  }

  async uploadImage(partId: number, file: File): Promise<void> {
    const form = new FormData();
    form.append('image', await prepareImageForUpload(file));
    return firstValueFrom(this.http.post<void>(`${this.baseUrl}/parts/${partId}/image`, form));
  }

  image(partId: number): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.baseUrl}/parts/${partId}/image`, { responseType: 'blob' }));
  }

  deleteImage(partId: number): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.baseUrl}/parts/${partId}/image`));
  }

  async uploadDeviceImage(deviceId: number, file: File): Promise<void> {
    const form = new FormData();
    form.append('image', await prepareImageForUpload(file));
    return firstValueFrom(this.http.post<void>(`${this.baseUrl}/devices/${deviceId}/image`, form));
  }

  deviceImageUrl(deviceId: number): string {
    const token = this.auth.accessToken();
    const base = `${this.baseUrl}/devices/${deviceId}/image`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  }

  partImageUrl(partId: number): string {
    const token = this.auth.accessToken();
    const base = `${this.baseUrl}/parts/${partId}/image`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  }

  previewCsv(file: File): Promise<{ rows: Record<string, unknown>[]; errors: { row: number; message: string }[]; count: number }> {
    const form = new FormData();
    form.append('file', file);
    return firstValueFrom(this.http.post<{ rows: Record<string, unknown>[]; errors: { row: number; message: string }[]; count: number }>(`${this.baseUrl}/imports/preview`, form));
  }

  commitCsv(rows: Record<string, unknown>[]): Promise<{ count: number }> {
    return firstValueFrom(this.http.post<{ count: number }>(`${this.baseUrl}/imports/commit`, { rows }));
  }

  template(): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.baseUrl}/imports/template`, { responseType: 'blob' }));
  }

  excelTemplate(): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.baseUrl}/imports/template.xlsx`, { responseType: 'blob' }));
  }

  users(): Promise<{ items: User[] }> {
    return firstValueFrom(this.http.get<{ items: User[] }>(`${this.baseUrl}/users`));
  }

  createUser(data: Record<string, unknown>): Promise<User> {
    return firstValueFrom(this.http.post<User>(`${this.baseUrl}/users`, data));
  }

  updateUser(id: number, data: Record<string, unknown>): Promise<User> {
    return firstValueFrom(this.http.patch<User>(`${this.baseUrl}/users/${id}`, data));
  }

  changePassword(oldPassword: string, newPassword: string): Promise<void> {
    return firstValueFrom(this.http.post<void>(`${this.baseUrl}/auth/password`, { old_password: oldPassword, new_password: newPassword }));
  }

  // --- Ingresos de taller, accesos rápidos y ajustes de comprobante ---

  workshopSettings(): Promise<WorkshopSettings> {
    return firstValueFrom(this.http.get<WorkshopSettings>(`${this.baseUrl}/workshop/settings`));
  }

  updateWorkshopSettings(data: Partial<WorkshopSettings>): Promise<WorkshopSettings> {
    return firstValueFrom(this.http.patch<WorkshopSettings>(`${this.baseUrl}/workshop/settings`, data));
  }

  intakePresets(includeInactive = false): Promise<{ items: IntakePreset[] }> {
    const params: Record<string, string> = includeInactive ? { all: 'true' } : {};
    return firstValueFrom(this.http.get<{ items: IntakePreset[] }>(`${this.baseUrl}/workshop/presets`, { params }));
  }

  createIntakePreset(data: Record<string, unknown>): Promise<IntakePreset> {
    return firstValueFrom(this.http.post<IntakePreset>(`${this.baseUrl}/workshop/presets`, data));
  }

  updateIntakePreset(id: number, data: Record<string, unknown>): Promise<IntakePreset> {
    return firstValueFrom(this.http.patch<IntakePreset>(`${this.baseUrl}/workshop/presets/${id}`, data));
  }

  deleteIntakePreset(id: number): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.baseUrl}/workshop/presets/${id}`));
  }

  intakes(status = 'active', q = '', page = 1): Promise<IntakeListResult> {
    const params: Record<string, string> = { status, q, page: String(page), limit: '30' };
    return firstValueFrom(this.http.get<IntakeListResult>(`${this.baseUrl}/intakes`, { params }));
  }

  intake(id: number): Promise<ServiceIntake> {
    return firstValueFrom(this.http.get<ServiceIntake>(`${this.baseUrl}/intakes/${id}`));
  }

  createIntake(data: Record<string, unknown>): Promise<ServiceIntake> {
    return firstValueFrom(this.http.post<ServiceIntake>(`${this.baseUrl}/intakes`, data));
  }

  updateIntake(id: number, data: Record<string, unknown>): Promise<ServiceIntake> {
    return firstValueFrom(this.http.patch<ServiceIntake>(`${this.baseUrl}/intakes/${id}`, data));
  }

  deliverIntake(id: number, data: Record<string, unknown> = {}): Promise<ServiceIntake> {
    return firstValueFrom(this.http.post<ServiceIntake>(`${this.baseUrl}/intakes/${id}/deliver`, data));
  }

  rejectIntake(id: number, data: Record<string, unknown> = {}): Promise<ServiceIntake> {
    return firstValueFrom(this.http.post<ServiceIntake>(`${this.baseUrl}/intakes/${id}/reject`, data));
  }

  addIntakePart(intakeId: number, data: { part_id: number; quantity: number; unit_price_cents?: number }): Promise<ServiceIntake> {
    return firstValueFrom(this.http.post<ServiceIntake>(`${this.baseUrl}/intakes/${intakeId}/parts`, data));
  }

  updateIntakePart(intakeId: number, itemId: number, unitPriceCents: number): Promise<ServiceIntake> {
    return firstValueFrom(
      this.http.patch<ServiceIntake>(`${this.baseUrl}/intakes/${intakeId}/parts/${itemId}`, {
        unit_price_cents: unitPriceCents,
      }),
    );
  }

  deleteIntakePart(intakeId: number, itemId: number): Promise<ServiceIntake> {
    return firstValueFrom(this.http.delete<ServiceIntake>(`${this.baseUrl}/intakes/${intakeId}/parts/${itemId}`));
  }

  async uploadIntakePhotos(intakeId: number, files: File[], kind: IntakePhotoKind, caption = ''): Promise<{ photos: IntakePhoto[] }> {
    // Sube de una en una ya comprimidas en cliente para mantener estable el consumo de RAM del VPS.
    const uploaded: IntakePhoto[] = [];
    for (const file of files) {
      const form = new FormData();
      form.append('kind', kind);
      if (caption.trim()) form.append('caption', caption.trim());
      form.append('images', await prepareImageForUpload(file));
      const res = await firstValueFrom(this.http.post<{ photos: IntakePhoto[] }>(`${this.baseUrl}/intakes/${intakeId}/photos`, form));
      uploaded.push(...res.photos);
    }
    return { photos: uploaded };
  }

  deleteIntakePhoto(intakeId: number, photoId: number): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.baseUrl}/intakes/${intakeId}/photos/${photoId}`));
  }

  intakePhoto(intakeId: number, photoId: number): Promise<Blob> {
    // Carga autenticada vía Authorization: Bearer (sin exponer JWT en la URL ni logs).
    return firstValueFrom(this.http.get(`${this.baseUrl}/intakes/${intakeId}/photos/${photoId}`, { responseType: 'blob' }));
  }
}

