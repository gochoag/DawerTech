import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Device, formatDeviceLabel, IntakePreset, money, WorkshopSettings } from '../../../core/models';
import { ApiService, AuthService, ToastService } from '../../../core/services';
import {
  ClearZeroOnFocusDirective,
  IconComponent,
  PickupTimePickerComponent,
  QuickCameraComponent,
  UnlockCodeInputComponent,
} from '../../../shared/components';

interface PendingPhoto {
  id: number;
  file: File;
  previewUrl: string;
}

@Component({
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    IconComponent,
    QuickCameraComponent,
    ClearZeroOnFocusDirective,
    UnlockCodeInputComponent,
    PickupTimePickerComponent,
  ],
  template: `
    <div class="max-w-3xl mx-auto space-y-5">
      <!-- Header -->
      <div class="flex items-center justify-between gap-3">
        <div>
          <a routerLink="/intakes" class="text-xs font-black text-black/70 hover:text-black inline-flex items-center gap-1 no-underline mb-1">
            <dt-icon name="chevron-left" sizeClass="w-3.5 h-3.5" />
            <span>Volver a ingresos</span>
          </a>
          <h1 class="text-2xl sm:text-3xl font-black text-black leading-tight">Nuevo Ingreso</h1>
        </div>
        @if (auth.user()?.role === 'owner') {
          <a routerLink="/intakes/settings" class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1.5 rounded-md text-xs font-black gap-1.5">
            <dt-icon name="bolt" sizeClass="w-4 h-4" />
            <span class="hidden sm:inline">Perfiles rápidos</span>
          </a>
        }
      </div>

      <!-- Quick Presets (created by admin for common repairs) -->
      @if (presets.length) {
        <section class="nb-card p-3.5 sm:p-4 rounded-lg bg-[#FFFDF0]">
          <div class="flex items-center gap-1.5 mb-2.5">
            <dt-icon name="bolt" sizeClass="w-4 h-4 text-black" />
            <span class="text-xs font-black uppercase tracking-wider text-black">Accesos rápidos</span>
          </div>
          <div class="flex flex-wrap gap-2">
            @for (preset of presets; track preset.id) {
              <button
                type="button"
                class="nb-btn px-3 py-2 rounded-lg text-xs font-black gap-1.5"
                [class.bg-[#FFE600]]="selectedPreset?.id === preset.id"
                [class.text-black]="selectedPreset?.id === preset.id"
                [class.bg-white]="selectedPreset?.id !== preset.id"
                (click)="applyPreset(preset)"
              >
                <span>{{ preset.name }}</span>
                @if (preset.labor_cents > 0) {
                  <span class="font-mono text-[11px] px-1.5 py-0.5 bg-white border border-black rounded text-black">
                    {{ money(preset.labor_cents) }}
                  </span>
                }
              </button>
            }
          </div>

          @if (selectedPreset?.suggested_part; as sp) {
            <div class="mt-3 pt-2.5 border-t-2 border-black/15 flex flex-wrap items-center justify-between gap-2">
              <div class="text-xs">
                <span class="font-black block">Repuesto sugerido: {{ sp.name }}</span>
                <span class="text-[11px] font-bold text-black/60">
                  Stock actual: {{ sp.stock }} · Venta: {{ money(sp.sale_cents) }}
                </span>
              </div>
              @if (sp.stock > 0) {
                <label class="inline-flex items-center gap-2 text-xs font-black cursor-pointer">
                  <input type="checkbox" name="includePresetPart" [(ngModel)]="includePresetPart" class="w-4 h-4 accent-black" />
                  <span>Descontar del inventario al registrar</span>
                </label>
              } @else {
                <span class="nb-badge bg-[#F87171] text-black text-[10px] font-black">Sin stock</span>
              }
            </div>
          }
        </section>
      }

      <form class="space-y-5" (ngSubmit)="submit()">
        <!-- 1. Celular y daño -->
        <section class="nb-card p-4 sm:p-5 rounded-lg space-y-4">
          <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
            <dt-icon name="phone" sizeClass="w-4 h-4" />
            <span>Equipo y falla</span>
          </h2>

          <!-- Device search / free text -->
          <div>
            <label for="intake-device" class="block text-xs font-black uppercase mb-1">
              Modelo del celular <span class="text-red-600">*</span>
            </label>
            <input
              id="intake-device"
              type="text"
              name="deviceLabel"
              [(ngModel)]="deviceLabel"
              (ngModelChange)="onDeviceInput()"
              placeholder="Ej. Samsung Galaxy A54, iPhone 13, Redmi Note 12…"
              class="nb-input w-full px-3 py-2.5 text-sm rounded-md"
              autocomplete="off"
              required
            />
            @if (selectedDevice) {
              <div class="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-black">
                <span class="nb-badge bg-[#4ADE80] text-black">
                  Catálogo: {{ formatDeviceLabel(selectedDevice.brand, selectedDevice.name) }}
                </span>
                <button
                  type="button"
                  class="text-xs font-black underline bg-transparent border-0 p-0 cursor-pointer"
                  style="min-height: auto; min-width: auto;"
                  (click)="clearSelectedDevice()"
                >
                  Cambiar
                </button>
              </div>
            }
            @if (deviceMatches.length && !selectedDevice) {
              <div class="mt-1.5 max-h-44 overflow-y-auto divide-y-2 divide-black/10 border-2 border-black rounded-md bg-[#F8F6EE]">
                @for (device of deviceMatches; track device.id) {
                  <button
                    type="button"
                    class="w-full text-left px-3 py-2 text-xs font-black hover:bg-[#FFE600] text-black flex items-center justify-between gap-2"
                    (click)="pickDevice(device)"
                  >
                    <span>{{ formatDeviceLabel(device.brand, device.name) }}</span>
                    <span class="text-[10px] font-bold text-black/60">Seleccionar</span>
                  </button>
                }
              </div>
            }
          </div>

          <!-- Customer issue -->
          <div>
            <label for="intake-issue" class="block text-xs font-black uppercase mb-1">
              Comentarios del cliente / Daño reportado
            </label>
            <textarea
              id="intake-issue"
              name="customerIssue"
              [(ngModel)]="customerIssue"
              rows="2"
              placeholder="Ej. No carga, pantalla trizada arriba a la derecha, se mojó ayer…"
              class="nb-input w-full px-3 py-2 text-sm rounded-md"
            ></textarea>
          </div>

          <!-- Initial phase -->
          <div>
            <span class="block text-xs font-black uppercase mb-1.5">Fase inicial</span>
            <div class="grid grid-cols-2 gap-2 max-w-sm">
              <button
                type="button"
                class="nb-btn py-2 px-3 rounded-md text-xs font-black"
                [class.bg-[#FFE600]]="status === 'in_review'"
                [class.text-black]="status === 'in_review'"
                [class.bg-white]="status !== 'in_review'"
                (click)="status = 'in_review'"
              >
                En revisión
              </button>
              <button
                type="button"
                class="nb-btn py-2 px-3 rounded-md text-xs font-black"
                [class.bg-[#38BDF8]]="status === 'in_repair'"
                [class.text-black]="status === 'in_repair'"
                [class.bg-white]="status !== 'in_repair'"
                (click)="status = 'in_repair'"
              >
                En reparación
              </button>
            </div>
          </div>

          <!-- Optional activable "Cuándo vuelve" picker -->
          <div class="pt-1">
            <dt-pickup-time-picker [(value)]="estimatedPickupNote" [disabled]="saving" />
          </div>
        </section>

        <!-- 2. Fotos (Cédula + Evidencia de llegada, mismo diseño que repuestos y adaptado PC/móvil) -->
        <section class="nb-card p-4 sm:p-5 rounded-lg space-y-5">
          <!-- ID Card Photo -->
          <div>
            <div class="flex items-center justify-between gap-2 mb-2">
              <h2 class="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                <dt-icon name="id-card" sizeClass="w-4 h-4" />
                <span>Foto de cédula (opcional)</span>
              </h2>
              @if (idPhotos.length) {
                <span class="nb-badge bg-[#4ADE80] text-black text-[10px] font-black">
                  {{ idPhotos.length }} {{ idPhotos.length === 1 ? 'foto' : 'fotos' }}
                </span>
              }
            </div>
            <dt-quick-camera
              label="Foto de la cédula del titular"
              emptyTitle="Añade foto de la cédula"
              cameraButtonLabel="Tomar foto"
              mobileHint="Para verificar al retirar el equipo. Puedes tomar frente y reverso."
              desktopHint="Para verificar al retirar. PNG, JPEG o WebP hasta 15 MB."
              [multiple]="false"
              guide="id-card"
              [disabled]="saving"
              (filesSelected)="addIdPhotos($event)"
            />
            @if (idPhotos.length) {
              <div class="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                @for (photo of idPhotos; track photo.id) {
                  <div class="relative border-2 border-black rounded-lg overflow-hidden bg-black aspect-[1.5/1]">
                    <img [src]="photo.previewUrl" alt="Cédula" class="w-full h-full object-cover" />
                    <button
                      type="button"
                      class="absolute top-1.5 right-1.5 nb-btn bg-[#DC2626] text-white w-7 h-7 rounded p-0"
                      style="min-width: 1.75rem; min-height: 1.75rem"
                      (click)="removePendingPhoto('id', photo.id)"
                      aria-label="Quitar foto de cédula"
                    >
                      <dt-icon name="trash" sizeClass="w-3.5 h-3.5" />
                    </button>
                  </div>
                }
              </div>
            }
          </div>

          <div class="border-t-2 border-black/15 pt-4">
            <div class="flex items-center justify-between gap-2 mb-2">
              <h2 class="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                <dt-icon name="camera" sizeClass="w-4 h-4" />
                <span>Evidencia de llegada del celular</span>
              </h2>
              @if (evidencePhotos.length) {
                <span class="nb-badge bg-[#38BDF8] text-black text-[10px] font-black">
                  {{ evidencePhotos.length }} {{ evidencePhotos.length === 1 ? 'foto' : 'fotos' }}
                </span>
              }
            </div>
            <dt-quick-camera
              label="Fotos de evidencia de llegada"
              emptyTitle="Añade fotos de cómo llegó el celular"
              cameraButtonLabel="Abrir cámara"
              mobileHint="Toma varias fotos seguidas (rayones, golpes, accesorios) o elige desde galería."
              desktopHint="Puedes seleccionar varias imágenes de golpes, rayones o accesorios."
              [multiple]="true"
              guide="none"
              [disabled]="saving"
              (filesSelected)="addEvidencePhotos($event)"
            />
            @if (evidencePhotos.length) {
              <div class="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
                @for (photo of evidencePhotos; track photo.id) {
                  <div class="relative border-2 border-black rounded-lg overflow-hidden bg-black aspect-square">
                    <img [src]="photo.previewUrl" alt="Evidencia de llegada" class="w-full h-full object-cover" />
                    <button
                      type="button"
                      class="absolute top-1 right-1 nb-btn bg-[#DC2626] text-white w-7 h-7 rounded p-0"
                      style="min-width: 1.75rem; min-height: 1.75rem"
                      (click)="removePendingPhoto('evidence', photo.id)"
                      aria-label="Quitar foto de evidencia"
                    >
                      <dt-icon name="trash" sizeClass="w-3.5 h-3.5" />
                    </button>
                  </div>
                }
              </div>
            }
          </div>
        </section>

        <!-- 3. Cobro y adelanto (opcionales, pero visibles directamente fuera del colapsable) -->
        <section class="nb-card p-4 sm:p-5 rounded-lg space-y-3.5">
          <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
            <dt-icon name="dollar" sizeClass="w-4 h-4" />
            <span>Cobro y adelanto (opcional)</span>
          </h2>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label for="intake-labor" class="block text-xs font-black uppercase mb-1">Mano de obra estimada ($)</label>
              <input
                id="intake-labor"
                type="number"
                step="0.01"
                min="0"
                dtClearZero
                name="laborDollars"
                [(ngModel)]="laborDollars"
                placeholder="0.00"
                class="nb-input w-full px-3 py-2 text-sm rounded-md font-mono"
              />
            </div>
            <div>
              <label for="intake-advance" class="block text-xs font-black uppercase mb-1">Abono / adelanto ($)</label>
              <input
                id="intake-advance"
                type="number"
                step="0.01"
                min="0"
                dtClearZero
                name="advanceDollars"
                [(ngModel)]="advanceDollars"
                placeholder="0.00"
                class="nb-input w-full px-3 py-2 text-sm rounded-md font-mono"
              />
            </div>
            <div>
              <label for="intake-review" class="block text-xs font-black uppercase mb-1">Valor revisión si rechaza ($)</label>
              <input
                id="intake-review"
                type="number"
                step="0.01"
                min="0"
                dtClearZero
                name="reviewFeeDollars"
                [(ngModel)]="reviewFeeDollars"
                placeholder="0.00"
                class="nb-input w-full px-3 py-2 text-sm rounded-md font-mono"
              />
            </div>
          </div>
        </section>

        <!-- 4. Cliente (opcional) + Botón "+" colapsable para datos extras del equipo/contacto -->
        <section class="nb-card p-4 sm:p-5 rounded-lg space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="intake-customer-name" class="block text-xs font-black uppercase mb-1">
                Nombre del cliente (opcional)
              </label>
              <input
                id="intake-customer-name"
                type="text"
                name="customerName"
                [(ngModel)]="customerName"
                placeholder="Para el comprobante"
                class="nb-input w-full px-3 py-2 text-sm rounded-md"
              />
            </div>
            <div>
              <label for="intake-customer-id" class="block text-xs font-black uppercase mb-1">
                Cédula (opcional)
              </label>
              <input
                id="intake-customer-id"
                type="text"
                name="customerIdNumber"
                [(ngModel)]="customerIdNumber"
                placeholder="Solo si desea en comprobante"
                class="nb-input w-full px-3 py-2 text-sm rounded-md font-mono"
              />
            </div>
          </div>

          <!-- Collapsible Extra Optional Fields with "+" Button (only extra contact/device details) -->
          <div class="pt-2 border-t-2 border-black/15">
            <button
              type="button"
              class="nb-btn bg-white hover:bg-[#FFE600] text-black px-3.5 py-2 rounded-md text-xs font-black gap-2 w-full sm:w-auto"
              (click)="showExtras = !showExtras"
              [attr.aria-expanded]="showExtras"
            >
              <dt-icon [name]="showExtras ? 'close' : 'plus'" sizeClass="w-4 h-4" />
              <span>{{ showExtras ? 'Ocultar datos opcionales' : 'Datos opcionales (teléfono, clave/patrón, color, IMEI)' }}</span>
            </button>

            @if (showExtras) {
              <div class="mt-4 space-y-4 pt-3 border-t-2 border-dashed border-black/20">
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label for="extra-phone" class="block text-xs font-black uppercase mb-1">Teléfono de contacto</label>
                    <input
                      id="extra-phone"
                      type="tel"
                      name="customerPhone"
                      [(ngModel)]="customerPhone"
                      placeholder="Si dejó otro número"
                      class="nb-input w-full px-3 py-2 text-sm rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label for="extra-color" class="block text-xs font-black uppercase mb-1">Color del equipo</label>
                    <input
                      id="extra-color"
                      type="text"
                      name="deviceColor"
                      [(ngModel)]="deviceColor"
                      placeholder="Ej. Negro, azul"
                      class="nb-input w-full px-3 py-2 text-sm rounded-md"
                    />
                  </div>
                  <div>
                    <label for="extra-imei" class="block text-xs font-black uppercase mb-1">IMEI / Serie</label>
                    <input
                      id="extra-imei"
                      type="text"
                      name="deviceImei"
                      [(ngModel)]="deviceImei"
                      placeholder="Opcional"
                      class="nb-input w-full px-3 py-2 text-sm rounded-md font-mono"
                    />
                  </div>
                </div>

                <!-- Interactive Clave / Patrón 3x3 selector -->
                <div class="pt-2 border-t-2 border-black/10">
                  <dt-unlock-code-input [(value)]="devicePasscode" [disabled]="saving" />
                </div>
              </div>
            }
          </div>
        </section>

        <!-- Submit -->
        <div class="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pb-4">
          <a routerLink="/intakes" class="nb-btn bg-white hover:bg-neutral-100 text-black px-5 py-3 rounded-lg text-xs sm:text-sm font-black text-center">
            Cancelar
          </a>
          <button
            type="submit"
            class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-6 py-3 rounded-lg text-sm font-black gap-2"
            [disabled]="saving || !deviceLabel.trim()"
          >
            <dt-icon name="check" sizeClass="w-5 h-5" />
            <span>{{ savingStatus || 'Registrar ingreso' }}</span>
          </button>
        </div>
      </form>
    </div>
  `,
})
export class IntakeNewComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly money = money;
  readonly formatDeviceLabel = formatDeviceLabel;

  presets: IntakePreset[] = [];
  selectedPreset: IntakePreset | null = null;
  includePresetPart = false;
  settings: WorkshopSettings | null = null;

  deviceLabel = '';
  selectedDevice: Device | null = null;
  deviceMatches: Device[] = [];

  customerIssue = '';
  status: 'in_review' | 'in_repair' = 'in_review';
  estimatedPickupNote = '';

  customerName = '';
  customerIdNumber = '';

  showExtras = false;
  customerPhone = '';
  devicePasscode = '';
  deviceColor = '';
  deviceImei = '';
  laborDollars = 0;
  advanceDollars = 0;
  reviewFeeDollars = 5;

  idPhotos: PendingPhoto[] = [];
  evidencePhotos: PendingPhoto[] = [];

  saving = false;
  savingStatus = '';

  private photoSeq = 0;
  private deviceTimer: ReturnType<typeof setTimeout> | null = null;
  private searchVersion = 0;
  private destroyed = false;

  ngOnInit(): void {
    void this.loadInitialData();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.deviceTimer) clearTimeout(this.deviceTimer);
    for (const p of [...this.idPhotos, ...this.evidencePhotos]) {
      URL.revokeObjectURL(p.previewUrl);
    }
  }

  private async loadInitialData(): Promise<void> {
    try {
      const [presetsRes, settings] = await Promise.all([
        this.api.intakePresets(false),
        this.api.workshopSettings(),
      ]);
      if (this.destroyed) return;
      this.presets = presetsRes.items;
      this.settings = settings;
      this.reviewFeeDollars = settings.default_review_fee_cents / 100;
    } catch {
      // No bloquear la creación si fallan los perfiles opcionales.
    } finally {
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }

  applyPreset(preset: IntakePreset): void {
    if (this.selectedPreset?.id === preset.id) {
      this.selectedPreset = null;
      this.includePresetPart = false;
      return;
    }
    this.selectedPreset = preset;
    this.customerIssue = preset.default_issue || preset.name;
    this.status = preset.initial_status;
    this.laborDollars = preset.labor_cents / 100;
    this.includePresetPart = Boolean(preset.suggested_part && preset.suggested_part.stock > 0);
  }

  onDeviceInput(): void {
    this.selectedDevice = null;
    this.searchVersion++;
    if (this.deviceTimer) clearTimeout(this.deviceTimer);
    const q = this.deviceLabel.trim();
    if (q.length < 2) {
      this.deviceMatches = [];
      return;
    }
    const version = this.searchVersion;
    this.deviceTimer = setTimeout(async () => {
      try {
        const res = await this.api.devices(q);
        if (this.destroyed || version !== this.searchVersion) return;
        this.deviceMatches = res.items.slice(0, 8);
      } catch {
        if (this.destroyed || version !== this.searchVersion) return;
        this.deviceMatches = [];
      } finally {
        if (!this.destroyed && version === this.searchVersion) this.cdr.markForCheck();
      }
    }, 220);
  }

  pickDevice(device: Device): void {
    this.selectedDevice = device;
    this.deviceLabel = formatDeviceLabel(device.brand, device.name);
    this.deviceMatches = [];
  }

  clearSelectedDevice(): void {
    this.selectedDevice = null;
    this.deviceLabel = '';
    this.deviceMatches = [];
  }

  addIdPhotos(files: File[]): void {
    const added = files.map(file => ({
      id: ++this.photoSeq,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    this.idPhotos = [...this.idPhotos, ...added];
  }

  addEvidencePhotos(files: File[]): void {
    const added = files.map(file => ({
      id: ++this.photoSeq,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    this.evidencePhotos = [...this.evidencePhotos, ...added];
  }

  removePendingPhoto(group: 'id' | 'evidence', id: number): void {
    const list = group === 'id' ? this.idPhotos : this.evidencePhotos;
    const found = list.find(p => p.id === id);
    if (found) URL.revokeObjectURL(found.previewUrl);
    if (group === 'id') {
      this.idPhotos = list.filter(p => p.id !== id);
    } else {
      this.evidencePhotos = list.filter(p => p.id !== id);
    }
  }

  private toCents(dollars: number | string | null | undefined): number {
    const num = Number(dollars);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.round(num * 100);
  }

  async submit(): Promise<void> {
    if (this.saving || !this.deviceLabel.trim()) return;
    this.saving = true;
    this.savingStatus = 'Guardando ingreso…';
    this.cdr.markForCheck();

    try {
      const initialParts =
        this.includePresetPart && this.selectedPreset?.suggested_part && this.selectedPreset.suggested_part.stock > 0
          ? [{ part_id: this.selectedPreset.suggested_part.id, quantity: 1 }]
          : [];

      const created = await this.api.createIntake({
        device_id: this.selectedDevice?.id ?? null,
        device_label: this.deviceLabel.trim(),
        customer_issue: this.customerIssue.trim(),
        status: this.status,
        estimated_pickup_note: this.estimatedPickupNote.trim(),
        customer_name: this.customerName.trim(),
        customer_id_number: this.customerIdNumber.trim(),
        customer_phone: this.customerPhone.trim(),
        device_passcode: this.devicePasscode.trim(),
        device_color: this.deviceColor.trim(),
        device_imei: this.deviceImei.trim(),
        labor_cents: this.toCents(this.laborDollars),
        advance_cents: this.toCents(this.advanceDollars),
        review_fee_cents: this.toCents(this.reviewFeeDollars),
        preset_id: this.selectedPreset?.id ?? null,
        initial_parts: initialParts,
      });

      if (this.idPhotos.length) {
        this.savingStatus = 'Subiendo foto de cédula…';
        this.cdr.markForCheck();
        await this.api.uploadIntakePhotos(
          created.id,
          this.idPhotos.map(p => p.file),
          'id_card',
        );
      }

      if (this.evidencePhotos.length) {
        this.savingStatus = `Subiendo ${this.evidencePhotos.length} fotos de evidencia…`;
        this.cdr.markForCheck();
        await this.api.uploadIntakePhotos(
          created.id,
          this.evidencePhotos.map(p => p.file),
          'evidence',
        );
      }

      this.toast.show(`Ingreso ${created.code} registrado con éxito.`, 'success');
      await this.router.navigate(['/intakes', created.id]);
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo registrar el ingreso.', 'error');
    } finally {
      this.saving = false;
      this.savingStatus = '';
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }
}
