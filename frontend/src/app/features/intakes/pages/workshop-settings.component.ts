import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { IntakePreset, money, Part, ServiceIntake, WorkshopSettings } from '../../../core/models';
import { ApiService, ToastService } from '../../../core/services';
import { ClearZeroOnFocusDirective, IconComponent } from '../../../shared/components';
import { printIntakeReceipt, ReceiptFormat } from '../utils/receipt-print';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, IconComponent, ClearZeroOnFocusDirective],
  template: `
    <div class="max-w-4xl mx-auto space-y-6">
      <!-- Header -->
      <div>
        <a routerLink="/intakes" class="text-xs font-black text-black/70 hover:text-black inline-flex items-center gap-1 no-underline mb-1">
          <dt-icon name="chevron-left" sizeClass="w-3.5 h-3.5" />
          <span>Volver a ingresos</span>
        </a>
        <div class="inline-block nb-badge bg-[#FFE600] text-black uppercase text-[10px] tracking-wider mb-1 ml-2 font-black">
          Solo Administrador
        </div>
        <h1 class="text-2xl sm:text-3xl font-black text-black leading-tight">
          Ajustes del Taller y Accesos Rápidos
        </h1>
        <p class="text-xs sm:text-sm font-bold text-black/70 mt-1">
          Personaliza los datos del comprobante (80mm y A4), la tarifa de revisión y los perfiles de reparaciones frecuentes.
        </p>
      </div>

      @if (loading) {
        <div class="nb-card p-10 text-center flex flex-col items-center justify-center rounded-lg">
          <div class="w-9 h-9 border-4 border-black border-t-[#FFE600] rounded-full animate-spin mb-3"></div>
          <p class="text-xs font-black">Cargando configuración del taller…</p>
        </div>
      } @else {
        <!-- Section 1: Receipt & Review Fee Settings -->
        <section class="nb-card p-4 sm:p-6 rounded-lg space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-black">
            <h2 class="text-base font-black uppercase tracking-wider flex items-center gap-2">
              <dt-icon name="printer" sizeClass="w-5 h-5" />
              <span>Comprobante y tarifa de revisión</span>
            </h2>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1.5 rounded-md text-xs font-black gap-1"
                (click)="previewSample('80mm')"
              >
                <dt-icon name="printer" sizeClass="w-3.5 h-3.5" />
                <span>Probar 80mm</span>
              </button>
              <button
                type="button"
                class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1.5 rounded-md text-xs font-black gap-1"
                (click)="previewSample('a4')"
              >
                <dt-icon name="receipt" sizeClass="w-3.5 h-3.5" />
                <span>Probar A4</span>
              </button>
            </div>
          </div>

          <form class="space-y-4" (ngSubmit)="saveSettings()">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label for="shop-name" class="block text-xs font-black uppercase mb-1">Nombre del local</label>
                <input
                  id="shop-name"
                  type="text"
                  name="shopName"
                  [(ngModel)]="shopName"
                  required
                  class="nb-input w-full px-3 py-2 text-sm rounded-md"
                />
              </div>
              <div>
                <label for="shop-ruc" class="block text-xs font-black uppercase mb-1">RUC / Identificación (opcional)</label>
                <input
                  id="shop-ruc"
                  type="text"
                  name="shopRuc"
                  [(ngModel)]="shopRuc"
                  placeholder="Ej. 0999999999001"
                  class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                />
              </div>
              <div>
                <label for="shop-address" class="block text-xs font-black uppercase mb-1">Dirección (opcional)</label>
                <input
                  id="shop-address"
                  type="text"
                  name="shopAddress"
                  [(ngModel)]="shopAddress"
                  placeholder="Dirección del local"
                  class="nb-input w-full px-3 py-2 text-sm rounded-md"
                />
              </div>
              <div>
                <label for="shop-phone" class="block text-xs font-black uppercase mb-1">Teléfono / WhatsApp (opcional)</label>
                <input
                  id="shop-phone"
                  type="text"
                  name="shopPhone"
                  [(ngModel)]="shopPhone"
                  placeholder="Ej. 099 000 0000"
                  class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label for="default-review-fee" class="block text-xs font-black uppercase mb-1">Valor revisión por defecto ($)</label>
                <input
                  id="default-review-fee"
                  type="number"
                  step="0.01"
                  min="0"
                  dtClearZero
                  name="defaultReviewFeeDollars"
                  [(ngModel)]="defaultReviewFeeDollars"
                  class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                />
              </div>
              <div class="sm:col-span-2">
                <label for="receipt-footer" class="block text-xs font-black uppercase mb-1">Pie del comprobante / condiciones</label>
                <textarea
                  id="receipt-footer"
                  name="receiptFooter"
                  [(ngModel)]="receiptFooter"
                  rows="2"
                  placeholder="Ej. Para retirar el equipo es obligatorio presentar la cédula del titular."
                  class="nb-input w-full px-3 py-2 text-xs sm:text-sm rounded-md"
                ></textarea>
              </div>
            </div>

            <div class="flex justify-end">
              <button
                type="submit"
                class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-5 py-2.5 rounded-lg text-xs sm:text-sm font-black gap-2"
                [disabled]="savingSettings || !shopName.trim()"
              >
                <dt-icon name="check" sizeClass="w-4 h-4" />
                <span>{{ savingSettings ? 'Guardando…' : 'Guardar configuración' }}</span>
              </button>
            </div>
          </form>
        </section>

        <!-- Section 2: Quick Access Presets -->
        <section class="nb-card p-4 sm:p-6 rounded-lg space-y-5">
          <div class="pb-3 border-b-2 border-black">
            <h2 class="text-base font-black uppercase tracking-wider flex items-center gap-2">
              <dt-icon name="bolt" sizeClass="w-5 h-5" />
              <span>Perfiles de acceso rápido</span>
            </h2>
            <p class="text-xs font-bold text-black/60 mt-0.5">
              Aparecen como botones directos al crear un nuevo ingreso (ej. Cambio de pin de carga, Cambio de pantalla).
            </p>
          </div>

          <!-- Existing Presets -->
          @if (presets.length) {
            <div class="space-y-2.5">
              @for (preset of presets; track preset.id) {
                <div class="p-3.5 bg-[#FFFDF0] border-2 border-black rounded-lg flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <strong class="text-sm font-black">{{ preset.name }}</strong>
                      <span class="nb-badge bg-[#FFE600] text-black font-mono text-[11px] font-black">
                        {{ money(preset.labor_cents) }}
                      </span>
                      <span class="nb-badge bg-[#38BDF8] text-black text-[10px] font-black">
                        {{ preset.initial_status === 'in_repair' ? 'Directo a reparación' : 'En revisión' }}
                      </span>
                    </div>
                    @if (preset.default_issue) {
                      <p class="text-xs font-bold text-black/70 mt-1">{{ preset.default_issue }}</p>
                    }
                    @if (preset.suggested_part) {
                      <p class="text-[11px] font-bold text-black/60 mt-0.5">
                        Repuesto sugerido: <strong class="text-black">{{ preset.suggested_part.name }}</strong> ({{ preset.suggested_part.sku }})
                      </p>
                    }
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1.5 rounded text-xs font-black"
                      (click)="startEditPreset(preset)"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      class="nb-btn bg-white hover:bg-red-50 text-red-600 w-8 h-8 rounded p-0"
                      (click)="deletePreset(preset)"
                      aria-label="Eliminar acceso rápido"
                    >
                      <dt-icon name="trash" sizeClass="w-4 h-4" />
                    </button>
                  </div>
                </div>
              }
            </div>
          } @else {
            <p class="text-xs font-bold text-black/60 bg-[#F8F6EE] p-4 rounded-lg border-2 border-dashed border-black/25">
              Aún no hay perfiles de acceso rápido. Crea el primero abajo (por ejemplo «Cambio de pin de carga»).
            </p>
          }

          <!-- Create / Edit Preset Form -->
          <form class="p-4 bg-[#F8F6EE] border-2 border-black rounded-lg space-y-3.5" (ngSubmit)="savePreset()">
            <div class="flex items-center justify-between">
              <strong class="text-xs font-black uppercase tracking-wider">
                {{ editingPresetId ? 'Editar perfil rápido' : 'Nuevo perfil rápido' }}
              </strong>
              @if (editingPresetId) {
                <button
                  type="button"
                  class="text-xs font-black underline bg-transparent border-0 p-0 cursor-pointer"
                  style="min-height: auto; min-width: auto;"
                  (click)="resetPresetForm()"
                >
                  Cancelar edición
                </button>
              }
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="preset-name" class="block text-xs font-black uppercase mb-1">Nombre del acceso rápido *</label>
                <input
                  id="preset-name"
                  type="text"
                  name="presetName"
                  [(ngModel)]="presetName"
                  placeholder="Ej. Cambio de pin de carga"
                  required
                  class="nb-input w-full px-3 py-2 text-sm rounded-md"
                />
              </div>
              <div>
                <label for="preset-labor" class="block text-xs font-black uppercase mb-1">Mano de obra sugerida ($)</label>
                <input
                  id="preset-labor"
                  type="number"
                  step="0.01"
                  min="0"
                  dtClearZero
                  name="presetLaborDollars"
                  [(ngModel)]="presetLaborDollars"
                  class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                />
              </div>
            </div>

            <div>
              <label for="preset-issue" class="block text-xs font-black uppercase mb-1">Descripción precargada del daño / trabajo</label>
              <input
                id="preset-issue"
                type="text"
                name="presetIssue"
                [(ngModel)]="presetIssue"
                placeholder="Ej. Celular no carga / cambio de pin de carga"
                class="nb-input w-full px-3 py-2 text-sm rounded-md"
              />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="preset-status" class="block text-xs font-black uppercase mb-1">Fase inicial al usarlo</label>
                <select
                  id="preset-status"
                  name="presetInitialStatus"
                  [(ngModel)]="presetInitialStatus"
                  class="nb-input w-full px-3 py-2 text-sm rounded-md"
                >
                  <option value="in_repair">Directo a En reparación</option>
                  <option value="in_review">Iniciar En revisión</option>
                </select>
              </div>
              <div>
                <label for="preset-category" class="block text-xs font-black uppercase mb-1">Categoría de repuesto (opcional)</label>
                <select
                  id="preset-category"
                  name="presetCategory"
                  [(ngModel)]="presetCategory"
                  class="nb-input w-full px-3 py-2 text-sm rounded-md"
                >
                  <option value="">Ninguna</option>
                  @for (cat of categories; track cat.id) {
                    <option [value]="cat.name">{{ cat.name }}</option>
                  }
                </select>
              </div>
            </div>

            <!-- Optional suggested inventory part -->
            <div>
              <label for="preset-part-search" class="block text-xs font-black uppercase mb-1">Repuesto del inventario sugerido (opcional)</label>
              @if (presetSelectedPart) {
                <div class="flex items-center justify-between gap-2 p-2.5 bg-white border-2 border-black rounded-md text-xs">
                  <span class="font-black">{{ presetSelectedPart.name }} ({{ presetSelectedPart.sku }})</span>
                  <button
                    type="button"
                    class="text-xs font-black text-red-600 underline bg-transparent border-0 p-0 cursor-pointer"
                    style="min-height: auto; min-width: auto;"
                    (click)="presetSelectedPart = null"
                  >
                    Quitar
                  </button>
                </div>
              } @else {
                <input
                  id="preset-part-search"
                  type="search"
                  name="presetPartQuery"
                  [(ngModel)]="presetPartQuery"
                  (ngModelChange)="searchPresetPartLater()"
                  placeholder="Busca un repuesto si este acceso usa siempre el mismo (ej. pin universal)…"
                  class="nb-input w-full px-3 py-2 text-xs rounded-md"
                />
                @if (presetPartMatches.length) {
                  <div class="mt-1.5 max-h-40 overflow-y-auto divide-y-2 divide-black/10 border-2 border-black rounded bg-white">
                    @for (part of presetPartMatches; track part.id) {
                      <button
                        type="button"
                        class="w-full text-left px-3 py-2 text-xs font-black hover:bg-[#FFE600] text-black flex items-center justify-between gap-2"
                        (click)="selectPresetPart(part)"
                      >
                        <span>{{ part.name }} ({{ part.sku }})</span>
                        <span class="font-mono text-[11px]">{{ money(part.sale_cents) }}</span>
                      </button>
                    }
                  </div>
                }
              }
            </div>

            <div class="flex justify-end">
              <button
                type="submit"
                class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-5 py-2.5 rounded-lg text-xs sm:text-sm font-black gap-1.5"
                [disabled]="savingPreset || !presetName.trim()"
              >
                <dt-icon name="plus" sizeClass="w-4 h-4" />
                <span>{{ savingPreset ? 'Guardando…' : editingPresetId ? 'Actualizar perfil' : 'Agregar acceso rápido' }}</span>
              </button>
            </div>
          </form>
        </section>
      }
    </div>
  `,
})
export class WorkshopSettingsComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly money = money;

  loading = true;
  savingSettings = false;
  savingPreset = false;

  // Settings
  shopName = 'DawerTech';
  shopRuc = '';
  shopAddress = '';
  shopPhone = '';
  receiptFooter = '';
  defaultReviewFeeDollars = 5;

  // Presets
  presets: IntakePreset[] = [];
  categories: { id: number; name: string }[] = [];
  editingPresetId: number | null = null;
  presetName = '';
  presetIssue = '';
  presetLaborDollars = 0;
  presetInitialStatus: 'in_repair' | 'in_review' = 'in_repair';
  presetCategory = '';
  presetPartQuery = '';
  presetPartMatches: Part[] = [];
  presetSelectedPart: { id: number; sku: string; name: string } | null = null;

  private partTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    void this.load();
  }

  ngOnDestroy(): void {
    if (this.partTimer) clearTimeout(this.partTimer);
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const [settings, presetsRes, cats] = await Promise.all([
        this.api.workshopSettings(),
        this.api.intakePresets(true),
        this.api.categories(),
      ]);
      this.applySettings(settings);
      this.presets = presetsRes.items;
      this.categories = cats;
    } catch {
      this.toast.show('No se pudo cargar la configuración del taller.', 'error');
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  private applySettings(settings: WorkshopSettings): void {
    this.shopName = settings.shop_name;
    this.shopRuc = settings.shop_ruc;
    this.shopAddress = settings.shop_address;
    this.shopPhone = settings.shop_phone;
    this.receiptFooter = settings.receipt_footer;
    this.defaultReviewFeeDollars = settings.default_review_fee_cents / 100;
  }

  private toCents(dollars: number | string): number {
    const num = Number(dollars);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.round(num * 100);
  }

  async saveSettings(): Promise<void> {
    if (this.savingSettings || !this.shopName.trim()) return;
    this.savingSettings = true;
    try {
      const updated = await this.api.updateWorkshopSettings({
        shop_name: this.shopName.trim(),
        shop_ruc: this.shopRuc.trim(),
        shop_address: this.shopAddress.trim(),
        shop_phone: this.shopPhone.trim(),
        receipt_footer: this.receiptFooter.trim(),
        default_review_fee_cents: this.toCents(this.defaultReviewFeeDollars),
      });
      this.applySettings(updated);
      this.toast.show('Configuración del comprobante guardada.', 'success');
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo guardar la configuración.', 'error');
    } finally {
      this.savingSettings = false;
      this.cdr.markForCheck();
    }
  }

  previewSample(format: ReceiptFormat): void {
    const sampleSettings: WorkshopSettings = {
      shop_name: this.shopName.trim() || 'DawerTech',
      shop_ruc: this.shopRuc.trim(),
      shop_address: this.shopAddress.trim(),
      shop_phone: this.shopPhone.trim(),
      receipt_footer: this.receiptFooter.trim(),
      default_review_fee_cents: this.toCents(this.defaultReviewFeeDollars),
      updated_at: new Date().toISOString(),
    };
    const now = new Date().toISOString();
    const sampleIntake: ServiceIntake = {
      id: 1,
      code: 'ING-0001',
      status: 'delivered',
      billing_mode: 'repair',
      device_id: null,
      device_label: 'Samsung Galaxy A54 5G',
      device_color: 'Negro',
      device_imei: '',
      device_passcode: '',
      customer_name: 'Cliente de Ejemplo',
      customer_id_number: '0912345678',
      customer_phone: '',
      customer_issue: 'No carga correctamente',
      technical_notes: 'Cambio de pin de carga y limpieza de placa',
      estimated_pickup_note: '',
      preset_id: null,
      labor_cents: 1500,
      review_fee_cents: sampleSettings.default_review_fee_cents,
      advance_cents: 500,
      parts_total_cents: 800,
      total_cents: 2300,
      balance_due_cents: 1800,
      refund_due_cents: 0,
      pickup_by_third_party: false,
      pickup_person_name: '',
      pickup_notes: '',
      active_parts_count: 1,
      id_photo_id: null,
      id_photo_ids: [],
      evidence_photo_ids: [],
      evidence_count: 2,
      id_photo_count: 1,
      pickup_photo_count: 0,
      created_at: now,
      updated_at: now,
      delivered_at: now,
      parts: [
        {
          id: 1,
          part_id: 1,
          part_sku: 'PIN-A54',
          part_name: 'Pin de carga USB-C',
          part_variant: 'Original',
          quantity: 1,
          unit_price_cents: 800,
          subtotal_cents: 800,
          released_at: null,
          created_at: now,
        },
      ],
      photos: [],
    };
    printIntakeReceipt(sampleIntake, sampleSettings, format);
  }

  startEditPreset(preset: IntakePreset): void {
    this.editingPresetId = preset.id;
    this.presetName = preset.name;
    this.presetIssue = preset.default_issue;
    this.presetLaborDollars = preset.labor_cents / 100;
    this.presetInitialStatus = preset.initial_status;
    this.presetCategory = preset.suggested_category;
    this.presetSelectedPart = preset.suggested_part
      ? { id: preset.suggested_part.id, sku: preset.suggested_part.sku, name: preset.suggested_part.name }
      : null;
    this.presetPartQuery = '';
    this.presetPartMatches = [];
  }

  resetPresetForm(): void {
    this.editingPresetId = null;
    this.presetName = '';
    this.presetIssue = '';
    this.presetLaborDollars = 0;
    this.presetInitialStatus = 'in_repair';
    this.presetCategory = '';
    this.presetSelectedPart = null;
    this.presetPartQuery = '';
    this.presetPartMatches = [];
  }

  searchPresetPartLater(): void {
    if (this.partTimer) clearTimeout(this.partTimer);
    const q = this.presetPartQuery.trim();
    if (q.length < 2) {
      this.presetPartMatches = [];
      return;
    }
    this.partTimer = setTimeout(async () => {
      try {
        const res = await this.api.parts(q, 1);
        this.presetPartMatches = res.items.slice(0, 6);
      } catch {
        this.presetPartMatches = [];
      } finally {
        this.cdr.markForCheck();
      }
    }, 220);
  }

  selectPresetPart(part: Part): void {
    this.presetSelectedPart = { id: part.id, sku: part.sku, name: part.name };
    this.presetPartQuery = '';
    this.presetPartMatches = [];
  }

  async savePreset(): Promise<void> {
    if (this.savingPreset || !this.presetName.trim()) return;
    this.savingPreset = true;
    try {
      const payload = {
        name: this.presetName.trim(),
        default_issue: this.presetIssue.trim(),
        labor_cents: this.toCents(this.presetLaborDollars),
        initial_status: this.presetInitialStatus,
        suggested_category: this.presetCategory,
        suggested_part_id: this.presetSelectedPart?.id ?? null,
      };
      if (this.editingPresetId) {
        await this.api.updateIntakePreset(this.editingPresetId, payload);
        this.toast.show('Perfil rápido actualizado.', 'success');
      } else {
        await this.api.createIntakePreset(payload);
        this.toast.show('Perfil rápido creado.', 'success');
      }
      this.resetPresetForm();
      const res = await this.api.intakePresets(true);
      this.presets = res.items;
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo guardar el acceso rápido.', 'error');
    } finally {
      this.savingPreset = false;
      this.cdr.markForCheck();
    }
  }

  async deletePreset(preset: IntakePreset): Promise<void> {
    try {
      await this.api.deleteIntakePreset(preset.id);
      this.presets = this.presets.filter(p => p.id !== preset.id);
      if (this.editingPresetId === preset.id) this.resetPresetForm();
      this.toast.show(`Acceso rápido «${preset.name}» eliminado.`, 'info');
    } catch {
      this.toast.show('No se pudo eliminar el acceso rápido.', 'error');
    } finally {
      this.cdr.markForCheck();
    }
  }
}
