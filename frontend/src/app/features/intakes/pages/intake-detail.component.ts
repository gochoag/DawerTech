import { ChangeDetectorRef, Component, HostListener, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import {
  INTAKE_STATUS_BADGE_CLASS,
  INTAKE_STATUS_LABEL,
  IntakePart,
  IntakePhoto,
  IntakeStatus,
  localDate,
  money,
  Part,
  ServiceIntake,
  WorkshopSettings,
} from '../../../core/models';
import { ApiService, ModalLockService, ToastService } from '../../../core/services';
import {
  ClearZeroOnFocusDirective,
  DialogSurfaceDirective,
  IconComponent,
  IntakePhotoComponent,
  PickupTimePickerComponent,
  QuickCameraComponent,
  UnlockCodeInputComponent,
} from '../../../shared/components';
import { DeliverIntakeModalComponent } from '../components/deliver-intake-modal.component';
import { printIntakeReceipt, ReceiptFormat } from '../utils/receipt-print';

interface StagedPhoto {
  id: number;
  file: File;
  previewUrl: string;
}

@Component({
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    DialogSurfaceDirective,
    IconComponent,
    IntakePhotoComponent,
    QuickCameraComponent,
    ClearZeroOnFocusDirective,
    UnlockCodeInputComponent,
    PickupTimePickerComponent,
    DeliverIntakeModalComponent,
  ],
  template: `
    <div class="max-w-4xl mx-auto space-y-5">
      <!-- Top Back Link + Subtle Auto-save Indicator -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <a routerLink="/intakes" class="text-xs font-black text-black/70 hover:text-black inline-flex items-center gap-1 no-underline">
          <dt-icon name="chevron-left" sizeClass="w-3.5 h-3.5" />
          <span>Volver a ingresos</span>
        </a>
        <div class="flex items-center gap-2">
          @if (autoSaveState === 'saving') {
            <span class="nb-badge bg-[#FFE600] text-black text-[10px] font-black">Guardando…</span>
          } @else if (autoSaveState === 'saved') {
            <span class="nb-badge bg-[#4ADE80] text-black text-[10px] font-black gap-1">
              <dt-icon name="check" sizeClass="w-3 h-3" />
              <span>Guardado</span>
            </span>
          }
          @if (intake) {
            <span class="text-[11px] font-bold text-black/60">Ingresó {{ localDate(intake.created_at) }}</span>
          }
        </div>
      </div>

      @if (loading) {
        <div class="nb-card p-10 text-center flex flex-col items-center justify-center rounded-lg">
          <div class="w-9 h-9 border-4 border-black border-t-[#FFE600] rounded-full animate-spin mb-3"></div>
          <p class="text-xs font-black">Cargando ingreso…</p>
        </div>
      } @else if (error || !intake) {
        <div class="p-4 bg-[#DC2626] text-white border-[2.5px] border-black nb-shadow rounded-lg text-xs font-bold flex items-center justify-between gap-3">
          <span>{{ error || 'No se encontró el ingreso.' }}</span>
          <button type="button" class="nb-btn bg-white text-black px-3 py-1.5 rounded text-xs font-black" (click)="load()">
            Reintentar
          </button>
        </div>
      } @else {
        <!-- Sticky / Prominent Header & Fast Phase Bar -->
        <section class="nb-card p-4 sm:p-5 rounded-lg space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div class="space-y-1 min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono text-sm font-black px-2.5 py-0.5 bg-black text-[#FFE600] rounded">
                  {{ intake.code }}
                </span>
                <span class="nb-badge text-xs font-black" [class]="statusBadgeClass[intake.status]">
                  {{ statusLabel[intake.status] }}
                </span>
                @if (intake.billing_mode === 'review_only') {
                  <span class="nb-badge bg-[#F87171] text-black text-xs font-black">Solo revisión</span>
                }
              </div>
              <h1 class="text-2xl sm:text-3xl font-black text-black leading-tight">{{ intake.device_label }}</h1>
              @if (intake.customer_name || intake.customer_id_number) {
                <p class="text-xs font-bold text-black/70">
                  {{ intake.customer_name || 'Sin nombre' }}
                  @if (intake.customer_id_number) {
                    · Cédula <span class="font-mono text-black">{{ intake.customer_id_number }}</span>
                  }
                </p>
              }
            </div>

            <!-- Primary 1-tap Action -->
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              @if (intake.status === 'delivered') {
                <button
                  type="button"
                  class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-3.5 py-2.5 rounded-lg text-xs font-black gap-1.5"
                  (click)="print('80mm')"
                >
                  <dt-icon name="printer" sizeClass="w-4 h-4" />
                  <span>Imprimir 80mm</span>
                </button>
                <button
                  type="button"
                  class="nb-btn bg-[#38BDF8] hover:bg-sky-300 text-black px-3.5 py-2.5 rounded-lg text-xs font-black gap-1.5"
                  (click)="print('a4')"
                >
                  <dt-icon name="receipt" sizeClass="w-4 h-4" />
                  <span>Imprimir A4</span>
                </button>
                <button
                  type="button"
                  class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-2.5 rounded-lg text-xs font-black"
                  [disabled]="busy"
                  (click)="changeStatus('ready')"
                >
                  Reabrir
                </button>
              } @else if (intake.status === 'ready') {
                <button
                  type="button"
                  class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-5 py-2.5 rounded-lg text-sm font-black gap-2 w-full sm:w-auto"
                  (click)="openDeliverModal()"
                >
                  <dt-icon name="check" sizeClass="w-5 h-5" />
                  <span>Entregar y cobrar</span>
                </button>
              } @else if (intake.status === 'in_repair') {
                <button
                  type="button"
                  class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-4 py-2.5 rounded-lg text-xs sm:text-sm font-black gap-1.5"
                  [disabled]="busy"
                  (click)="changeStatus('ready')"
                >
                  <dt-icon name="check" sizeClass="w-4 h-4" />
                  <span>Marcar listo para retirar</span>
                </button>
                <button
                  type="button"
                  class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-2.5 rounded-lg text-xs font-black"
                  (click)="openDeliverModal()"
                >
                  Entregar ya
                </button>
              } @else {
                <button
                  type="button"
                  class="nb-btn bg-[#38BDF8] hover:bg-sky-300 text-black px-4 py-2.5 rounded-lg text-xs sm:text-sm font-black gap-1.5"
                  [disabled]="busy"
                  (click)="changeStatus('in_repair')"
                >
                  <dt-icon name="wrench" sizeClass="w-4 h-4" />
                  <span>Iniciar reparación</span>
                </button>
                <button
                  type="button"
                  class="nb-btn bg-[#F87171] hover:bg-red-400 text-black px-3.5 py-2.5 rounded-lg text-xs font-black"
                  [disabled]="busy"
                  (click)="openRejectModal()"
                >
                  Rechazó (revisión)
                </button>
              }
            </div>
          </div>

          <!-- 1-tap Phase Selector Strip (active orders) -->
          @if (intake.status !== 'delivered') {
            <div class="pt-3 border-t-2 border-black/15">
              <div class="grid grid-cols-3 gap-2">
                @for (step of activeStatuses; track step) {
                  <button
                    type="button"
                    class="nb-btn px-2.5 py-1.5 rounded-md text-xs font-black gap-1.5"
                    [class]="intake.status === step ? statusBadgeClass[step] + ' cursor-default' : 'bg-white text-black hover:bg-neutral-100'"
                    [attr.aria-current]="intake.status === step ? 'step' : null"
                    [disabled]="busy"
                    (click)="changeStatus(step)"
                  >
                    @if (intake.status === step) {
                      <dt-icon name="check" sizeClass="w-3.5 h-3.5" />
                    }
                    <span>{{ statusLabel[step] }}</span>
                  </button>
                }
              </div>
            </div>
          } @else {
            <!-- Delivered pickup metadata -->
            <div class="pt-3 border-t-2 border-black/15 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
              <span>
                Entregado el <strong class="text-black">{{ intake.delivered_at ? localDate(intake.delivered_at) : '' }}</strong>
                · Retiró:
                <strong class="text-black">
                  {{ intake.pickup_by_third_party ? ('Tercero con cédula' + (intake.pickup_person_name ? ' (' + intake.pickup_person_name + ')' : '')) : 'Titular' }}
                </strong>
              </span>
            </div>
          }
        </section>

        <!-- Main 2-column Grid on Desktop, Stacked on Mobile -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <!-- Left / Primary Column (Billing & Parts + Photos) -->
          <div class="lg:col-span-7 space-y-5">
            <!-- Repuestos y Cobro -->
            <section class="nb-card p-4 sm:p-5 rounded-lg space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                  <dt-icon name="dollar" sizeClass="w-4 h-4" />
                  <span>Cobro y repuestos</span>
                </h2>
                @if (intake.status !== 'delivered') {
                  @if (intake.billing_mode === 'repair') {
                    <button
                      type="button"
                      class="nb-btn bg-[#F87171] hover:bg-red-400 text-black px-3 py-1.5 rounded-md text-[11px] font-black"
                      [disabled]="busy"
                      (click)="openRejectModal()"
                    >
                      Cliente rechazó · Solo revisión
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="nb-btn bg-[#38BDF8] hover:bg-sky-300 text-black px-3 py-1.5 rounded-md text-[11px] font-black"
                      [disabled]="busy"
                      (click)="switchToRepairMode()"
                    >
                      Cambiar a reparación
                    </button>
                  }
                }
              </div>

              @if (intake.billing_mode === 'review_only') {
                <div class="p-3 bg-[#FFE600] border-2 border-black rounded-lg text-xs font-black text-black">
                  Modalidad solo revisión: los repuestos asignados fueron liberados al inventario y solo se cobra la revisión técnica.
                </div>
              } @else {
                <!-- Active Parts List -->
                <div class="space-y-2.5">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-black uppercase">Repuestos del inventario</span>
                    @if (intake.status !== 'delivered') {
                      <button
                        type="button"
                        class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-3 py-1.5 rounded-md text-xs font-black gap-1"
                        (click)="togglePartSearch()"
                      >
                        <dt-icon [name]="partSearchOpen ? 'close' : 'plus'" sizeClass="w-3.5 h-3.5" />
                        <span>{{ partSearchOpen ? 'Cerrar buscador' : 'Agregar repuesto' }}</span>
                      </button>
                    }
                  </div>

                  <!-- Inline Part Picker -->
                  @if (partSearchOpen && intake.status !== 'delivered') {
                    <div class="p-3 bg-[#FFFDF0] border-2 border-black rounded-lg space-y-2.5">
                      <div class="flex flex-wrap items-center gap-2">
                        <input
                          type="search"
                          name="partQuery"
                          [(ngModel)]="partQuery"
                          (ngModelChange)="searchPartsLater()"
                          placeholder="Buscar repuesto por nombre, SKU o variante…"
                          class="nb-input flex-1 px-3 py-2 text-xs rounded-md"
                        />
                        @if (intake.device_id) {
                          <label class="inline-flex items-center gap-1.5 text-[11px] font-black cursor-pointer">
                            <input
                              type="checkbox"
                              name="onlyCompatible"
                              [(ngModel)]="onlyCompatibleParts"
                              (ngModelChange)="searchParts()"
                              class="w-4 h-4 accent-black"
                            />
                            <span>Compatibles</span>
                          </label>
                        }
                      </div>

                      @if (searchingParts) {
                        <p class="text-xs font-bold text-black/60">Buscando en inventario…</p>
                      } @else if (!partResults.length) {
                        <p class="text-xs font-bold text-black/60">Sin repuestos coincidentes.</p>
                      } @else {
                        <div class="max-h-56 overflow-y-auto divide-y-2 divide-black/10 border-2 border-black rounded bg-white">
                          @for (part of partResults; track part.id) {
                            <div class="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div class="min-w-0 flex-1">
                                <strong class="font-black block truncate">{{ part.name }}</strong>
                                <span class="text-[11px] font-bold text-black/60">
                                  {{ part.sku }}
                                  @if (part.variant) { · {{ part.variant }} }
                                  · Stock: <strong class="text-black">{{ part.stock }}</strong>
                                  · Venta: <strong class="font-mono text-black">{{ money(part.sale_cents) }}</strong>
                                </span>
                              </div>
                              <button
                                type="button"
                                class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-3 py-1.5 rounded text-xs font-black shrink-0"
                                [disabled]="busy || part.stock <= 0"
                                (click)="addPart(part)"
                              >
                                {{ part.stock > 0 ? '+ Usar (1)' : 'Sin stock' }}
                              </button>
                            </div>
                          }
                        </div>
                      }
                    </div>
                  }

                  @if (!activeParts.length) {
                    <p class="text-xs font-bold text-black/60 bg-[#F8F6EE] p-3 rounded border-2 border-dashed border-black/25">
                      Sin repuestos del inventario asignados. Se cobrará solo mano de obra.
                    </p>
                  } @else {
                    <div class="divide-y-2 divide-black/15 border-2 border-black rounded-lg bg-white overflow-hidden">
                      @for (item of activeParts; track item.id) {
                        <div class="p-3 flex flex-wrap items-center justify-between gap-2">
                          <div class="min-w-0 flex-1">
                            <strong class="text-xs sm:text-sm font-black block">{{ item.quantity }} × {{ item.part_name }}</strong>
                            <span class="text-[11px] font-mono font-bold text-black/60">
                              {{ item.part_sku }}
                              @if (item.part_variant) { · {{ item.part_variant }} }
                            </span>
                          </div>
                          <div class="flex items-center gap-2">
                            @if (intake.status !== 'delivered') {
                              <div class="flex items-center gap-1">
                                <span class="text-xs font-black">$</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  dtClearZero
                                  [ngModel]="item.unit_price_cents / 100"
                                  (blur)="updatePartPrice(item, $any($event.target).value)"
                                  aria-label="Precio unitario del repuesto"
                                  class="nb-input w-20 px-2 py-1 text-xs font-mono rounded text-right"
                                />
                              </div>
                              <button
                                type="button"
                                class="nb-btn bg-white hover:bg-red-50 text-red-600 w-8 h-8 rounded p-0"
                                [disabled]="busy"
                                (click)="removePart(item)"
                                title="Quitar repuesto y devolver al stock"
                                aria-label="Quitar repuesto y devolver al stock"
                              >
                                <dt-icon name="trash" sizeClass="w-4 h-4" />
                              </button>
                            } @else {
                              <span class="font-mono text-sm font-black">{{ money(item.subtotal_cents) }}</span>
                            }
                          </div>
                        </div>
                      }
                    </div>
                  }

                  @if (releasedParts.length) {
                    <div class="text-[11px] font-bold text-black/60 space-y-1 pt-1">
                      <span class="uppercase font-black block">Repuestos devueltos al inventario:</span>
                      @for (item of releasedParts; track item.id) {
                        <div class="line-through">
                          {{ item.quantity }} × {{ item.part_name }} ({{ item.part_sku }}) — devuelto
                        </div>
                      }
                    </div>
                  }
                </div>
              }

              <!-- Auto-saved Money Inputs (save on blur when value changes) -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t-2 border-black/15">
                @if (intake.billing_mode === 'repair') {
                  <div>
                    <label for="detail-labor" class="block text-xs font-black uppercase mb-1">Mano de obra ($)</label>
                    <input
                      id="detail-labor"
                      type="number"
                      step="0.01"
                      min="0"
                      dtClearZero
                      name="laborDollars"
                      [(ngModel)]="laborDollars"
                      (blur)="autoSaveMoney('labor_cents', $any($event.target).value)"
                      [disabled]="intake.status === 'delivered'"
                      class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                    />
                  </div>
                } @else {
                  <div>
                    <label for="detail-review-fee" class="block text-xs font-black uppercase mb-1">Valor revisión ($)</label>
                    <input
                      id="detail-review-fee"
                      type="number"
                      step="0.01"
                      min="0"
                      dtClearZero
                      name="reviewFeeDollars"
                      [(ngModel)]="reviewFeeDollars"
                      (blur)="autoSaveMoney('review_fee_cents', $any($event.target).value)"
                      [disabled]="intake.status === 'delivered'"
                      class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                    />
                  </div>
                }

                <div>
                  <label for="detail-advance" class="block text-xs font-black uppercase mb-1">Abono / adelanto ($)</label>
                  <input
                    id="detail-advance"
                    type="number"
                    step="0.01"
                    min="0"
                    dtClearZero
                    name="advanceDollars"
                    [(ngModel)]="advanceDollars"
                    (blur)="autoSaveMoney('advance_cents', $any($event.target).value)"
                    [disabled]="intake.status === 'delivered'"
                    class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
                  />
                </div>
              </div>

              <!-- High-Contrast Financial Summary Card (Rule 13: pure black text on #FFE600) -->
              <div class="p-4 bg-[#FFE600] border-2 border-black rounded-lg nb-shadow-sm text-black space-y-1.5">
                @if (intake.billing_mode === 'repair') {
                  <div class="flex justify-between text-xs font-bold text-black">
                    <span>Repuestos ({{ activeParts.length }})</span>
                    <span class="font-mono font-black">{{ money(intake.parts_total_cents) }}</span>
                  </div>
                  <div class="flex justify-between text-xs font-bold text-black">
                    <span>Mano de obra</span>
                    <span class="font-mono font-black">{{ money(intake.labor_cents) }}</span>
                  </div>
                } @else {
                  <div class="flex justify-between text-xs font-bold text-black">
                    <span>Revisión y diagnóstico</span>
                    <span class="font-mono font-black">{{ money(intake.review_fee_cents) }}</span>
                  </div>
                }
                <div class="flex justify-between text-base font-black text-black pt-1.5 border-t-2 border-black">
                  <span>TOTAL</span>
                  <span class="font-mono">{{ money(intake.total_cents) }}</span>
                </div>
                @if (intake.advance_cents > 0) {
                  <div class="flex justify-between text-xs font-bold text-black">
                    <span>Abono recibido</span>
                    <span class="font-mono font-black">- {{ money(intake.advance_cents) }}</span>
                  </div>
                  <div class="flex justify-between text-sm font-black text-black pt-1 border-t border-black/40">
                    <span>{{ intake.refund_due_cents > 0 ? 'Devolver al cliente' : 'Saldo pendiente' }}</span>
                    <span class="font-mono text-base">
                      {{ money(intake.refund_due_cents > 0 ? intake.refund_due_cents : intake.balance_due_cents) }}
                    </span>
                  </div>
                }
              </div>

              @if (intake.status === 'ready') {
                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-2 rounded-md text-xs font-black gap-1.5"
                    (click)="print('80mm')"
                  >
                    <dt-icon name="printer" sizeClass="w-4 h-4" />
                    <span>Previsualizar / 80mm</span>
                  </button>
                  <button
                    type="button"
                    class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-2 rounded-md text-xs font-black gap-1.5"
                    (click)="print('a4')"
                  >
                    <dt-icon name="receipt" sizeClass="w-4 h-4" />
                    <span>Imprimir A4</span>
                  </button>
                </div>
              }
            </section>

            <!-- Fotos de Cédula y Evidencias (subida explícita con vista previa + borrado con confirmación) -->
            <section class="nb-card p-4 sm:p-5 rounded-lg space-y-5">
              <!-- Cédula -->
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                    <dt-icon name="id-card" sizeClass="w-4 h-4" />
                    <span>Foto de cédula ({{ idPhotos.length }})</span>
                  </h2>
                </div>

                @if (idPhotos.length) {
                  <div class="grid grid-cols-2 gap-3">
                    @for (photo of idPhotos; track photo.id) {
                      <div class="relative border-2 border-black rounded-lg overflow-hidden bg-black aspect-[1.55/1] group">
                        <button
                          type="button"
                          class="w-full h-full p-0 border-0 bg-transparent cursor-pointer block"
                          (click)="openLightbox(photo)"
                          aria-label="Ver foto de cédula en grande"
                        >
                          <dt-intake-photo
                            [intakeId]="intake.id"
                            [photoId]="photo.id"
                            alt="Foto de cédula"
                            imgClass="w-full h-full object-cover"
                          />
                        </button>
                        @if (intake.status !== 'delivered') {
                          <button
                            type="button"
                            class="absolute top-1.5 right-1.5 nb-btn bg-[#DC2626] text-white w-7 h-7 rounded p-0"
                            style="min-width: 1.75rem; min-height: 1.75rem"
                            [disabled]="uploadingPhotos"
                            (click)="requestDeletePhoto(photo)"
                            aria-label="Eliminar foto de cédula"
                          >
                            <dt-icon name="trash" sizeClass="w-3.5 h-3.5" />
                          </button>
                        }
                      </div>
                    }
                  </div>
                } @else {
                  <p class="text-xs font-bold text-black/60">Sin foto de cédula registrada.</p>
                }

                <!-- Pending local ID photos (review before uploading) -->
                @if (pendingIdPhotos.length) {
                  <div class="p-3 bg-[#FFFDF0] border-2 border-black rounded-lg space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-black text-black">
                        Pendientes por subir ({{ pendingIdPhotos.length }})
                      </span>
                      <button
                        type="button"
                        class="text-xs font-black text-red-600 underline bg-transparent border-0 p-0 cursor-pointer"
                        style="min-height: auto; min-width: auto;"
                        [disabled]="uploadingPhotos"
                        (click)="clearStagedPhotos('id_card')"
                      >
                        Descartar todas
                      </button>
                    </div>
                    <div class="grid grid-cols-2 gap-2.5">
                      @for (photo of pendingIdPhotos; track photo.id) {
                        <div class="relative border-2 border-dashed border-black rounded-lg overflow-hidden bg-black aspect-[1.55/1]">
                          <img [src]="photo.previewUrl" alt="Vista previa de cédula" class="w-full h-full object-cover" />
                          <span class="absolute bottom-1 left-1 nb-badge bg-[#FFE600] text-black text-[9px] font-black">
                            Sin subir
                          </span>
                          <button
                            type="button"
                            class="absolute top-1 right-1 nb-btn bg-white text-black w-7 h-7 rounded p-0"
                            style="min-width: 1.75rem; min-height: 1.75rem"
                            [disabled]="uploadingPhotos"
                            (click)="removeStagedPhoto('id_card', photo.id)"
                            aria-label="Quitar vista previa"
                          >
                            <dt-icon name="close" sizeClass="w-3.5 h-3.5" />
                          </button>
                        </div>
                      }
                    </div>
                    <button
                      type="button"
                      class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black w-full py-2 rounded-md text-xs font-black gap-1.5"
                      [disabled]="uploadingPhotos"
                      (click)="commitStagedPhotos('id_card')"
                    >
                      <dt-icon name="upload" sizeClass="w-4 h-4" />
                      <span>{{ uploadingPhotos ? 'Subiendo…' : 'Guardar foto(s) de cédula' }}</span>
                    </button>
                  </div>
                }

                @if (intake.status !== 'delivered') {
                  <dt-quick-camera
                    label="Agregar foto de cédula"
                    emptyTitle="Añade foto de la cédula"
                    cameraButtonLabel="Tomar foto"
                    mobileHint="Se mostrará en vista previa antes de subirla al servidor."
                    desktopHint="PNG, JPEG o WebP hasta 15 MB. Se sube cuando pulses guardar."
                    [multiple]="false"
                    guide="id-card"
                    [disabled]="uploadingPhotos"
                    (filesSelected)="stagePhotos($event, 'id_card')"
                  />
                }
              </div>

              <!-- Evidencias de llegada -->
              <div class="space-y-3 pt-4 border-t-2 border-black/15">
                <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                  <dt-icon name="camera" sizeClass="w-4 h-4" />
                  <span>Evidencias de llegada ({{ evidencePhotos.length }})</span>
                </h2>

                @if (evidencePhotos.length) {
                  <div class="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    @for (photo of evidencePhotos; track photo.id) {
                      <div class="relative border-2 border-black rounded-lg overflow-hidden bg-black aspect-square">
                        <button
                          type="button"
                          class="w-full h-full p-0 border-0 bg-transparent cursor-pointer block"
                          (click)="openLightbox(photo)"
                          aria-label="Ver evidencia en grande"
                        >
                          <dt-intake-photo
                            [intakeId]="intake.id"
                            [photoId]="photo.id"
                            alt="Evidencia de llegada"
                            imgClass="w-full h-full object-cover"
                          />
                        </button>
                        @if (intake.status !== 'delivered') {
                          <button
                            type="button"
                            class="absolute top-1 right-1 nb-btn bg-[#DC2626] text-white w-7 h-7 rounded p-0"
                            style="min-width: 1.75rem; min-height: 1.75rem"
                            [disabled]="uploadingPhotos"
                            (click)="requestDeletePhoto(photo)"
                            aria-label="Eliminar foto de evidencia"
                          >
                            <dt-icon name="trash" sizeClass="w-3.5 h-3.5" />
                          </button>
                        }
                      </div>
                    }
                  </div>
                } @else {
                  <p class="text-xs font-bold text-black/60">Sin fotos de evidencia todavía.</p>
                }

                <!-- Pending local evidence photos (review before uploading) -->
                @if (pendingEvidencePhotos.length) {
                  <div class="p-3 bg-[#FFFDF0] border-2 border-black rounded-lg space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-black text-black">
                        Pendientes por subir ({{ pendingEvidencePhotos.length }})
                      </span>
                      <button
                        type="button"
                        class="text-xs font-black text-red-600 underline bg-transparent border-0 p-0 cursor-pointer"
                        style="min-height: auto; min-width: auto;"
                        [disabled]="uploadingPhotos"
                        (click)="clearStagedPhotos('evidence')"
                      >
                        Descartar todas
                      </button>
                    </div>
                    <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      @for (photo of pendingEvidencePhotos; track photo.id) {
                        <div class="relative border-2 border-dashed border-black rounded-lg overflow-hidden bg-black aspect-square">
                          <img [src]="photo.previewUrl" alt="Vista previa de evidencia" class="w-full h-full object-cover" />
                          <span class="absolute bottom-1 left-1 nb-badge bg-[#FFE600] text-black text-[9px] font-black">
                            Sin subir
                          </span>
                          <button
                            type="button"
                            class="absolute top-1 right-1 nb-btn bg-white text-black w-7 h-7 rounded p-0"
                            style="min-width: 1.75rem; min-height: 1.75rem"
                            [disabled]="uploadingPhotos"
                            (click)="removeStagedPhoto('evidence', photo.id)"
                            aria-label="Quitar vista previa"
                          >
                            <dt-icon name="close" sizeClass="w-3.5 h-3.5" />
                          </button>
                        </div>
                      }
                    </div>
                    <button
                      type="button"
                      class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black w-full py-2 rounded-md text-xs font-black gap-1.5"
                      [disabled]="uploadingPhotos"
                      (click)="commitStagedPhotos('evidence')"
                    >
                      <dt-icon name="upload" sizeClass="w-4 h-4" />
                      <span>
                        {{ uploadingPhotos ? 'Subiendo…' : 'Guardar ' + pendingEvidencePhotos.length + (pendingEvidencePhotos.length === 1 ? ' evidencia' : ' evidencias') }}
                      </span>
                    </button>
                  </div>
                }

                @if (intake.status !== 'delivered') {
                  <dt-quick-camera
                    label="Agregar evidencias de llegada"
                    emptyTitle="Añade fotos de evidencia"
                    cameraButtonLabel="Abrir cámara"
                    mobileHint="Revisa las fotos en vista previa y súbelas cuando estés seguro."
                    desktopHint="PNG, JPEG o WebP hasta 15 MB. Se suben cuando pulses guardar."
                    [multiple]="true"
                    guide="none"
                    [disabled]="uploadingPhotos"
                    (filesSelected)="stagePhotos($event, 'evidence')"
                  />
                }
              </div>
            </section>
          </div>

          <!-- Right / Secondary Column (Damage, Diagnosis, Customer & Optional Info — Auto-saved on blur) -->
          <div class="lg:col-span-5 space-y-5">
            <section class="nb-card p-4 sm:p-5 rounded-lg space-y-3.5">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                  <dt-icon name="wrench" sizeClass="w-4 h-4" />
                  <span>Diagnóstico y ficha</span>
                </h2>
                @if (intake.status !== 'delivered') {
                  <span class="text-[10px] font-bold text-black/60">Se guarda al salir de cada campo</span>
                }
              </div>

              <div>
                <label for="edit-issue" class="block text-xs font-black uppercase mb-1">Comentarios del cliente</label>
                <textarea
                  id="edit-issue"
                  name="editCustomerIssue"
                  [(ngModel)]="editCustomerIssue"
                  (blur)="autoSaveText('customer_issue', editCustomerIssue)"
                  rows="2"
                  [disabled]="intake.status === 'delivered'"
                  class="nb-input w-full px-3 py-2 text-xs sm:text-sm rounded-md"
                ></textarea>
              </div>

              <div>
                <label for="edit-tech-notes" class="block text-xs font-black uppercase mb-1">Diagnóstico / trabajo realizado</label>
                <textarea
                  id="edit-tech-notes"
                  name="editTechnicalNotes"
                  [(ngModel)]="editTechnicalNotes"
                  (blur)="autoSaveText('technical_notes', editTechnicalNotes)"
                  rows="3"
                  placeholder="Ej. Pin de carga desoldado, se reemplazó conector y se probó carga rápida…"
                  [disabled]="intake.status === 'delivered'"
                  class="nb-input w-full px-3 py-2 text-xs sm:text-sm rounded-md"
                ></textarea>
              </div>

              <div>
                <dt-pickup-time-picker
                  [(value)]="editEstimatedPickupNote"
                  (committed)="autoSaveText('estimated_pickup_note', $event)"
                  [disabled]="intake.status === 'delivered'"
                />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t-2 border-black/15">
                <div>
                  <label for="edit-cname" class="block text-xs font-black uppercase mb-1">Cliente (comprobante)</label>
                  <input
                    id="edit-cname"
                    type="text"
                    name="editCustomerName"
                    [(ngModel)]="editCustomerName"
                    (blur)="autoSaveText('customer_name', editCustomerName)"
                    [disabled]="intake.status === 'delivered'"
                    class="nb-input w-full px-3 py-2 text-xs rounded-md"
                  />
                </div>
                <div>
                  <label for="edit-cid" class="block text-xs font-black uppercase mb-1">Cédula (comprobante)</label>
                  <input
                    id="edit-cid"
                    type="text"
                    name="editCustomerId"
                    [(ngModel)]="editCustomerId"
                    (blur)="autoSaveText('customer_id_number', editCustomerId)"
                    [disabled]="intake.status === 'delivered'"
                    class="nb-input w-full px-3 py-2 text-xs font-mono rounded-md"
                  />
                </div>
              </div>

              <!-- Collapsible extra details -->
              <div class="pt-1">
                <button
                  type="button"
                  class="text-xs font-black underline bg-transparent border-0 p-0 cursor-pointer text-black dark:text-white"
                  style="min-height: auto; min-width: auto;"
                  (click)="showExtraDetails = !showExtraDetails"
                >
                  {{ showExtraDetails ? 'Ocultar datos opcionales' : '+ Teléfono, clave, color, IMEI' }}
                </button>
                @if (showExtraDetails) {
                  <div class="mt-2.5 space-y-2.5">
                    <div>
                      <label for="edit-phone" class="block text-[11px] font-black uppercase mb-1">Teléfono</label>
                      <input
                        id="edit-phone"
                        type="tel"
                        name="editCustomerPhone"
                        [(ngModel)]="editCustomerPhone"
                        (blur)="autoSaveText('customer_phone', editCustomerPhone)"
                        [disabled]="intake.status === 'delivered'"
                        class="nb-input w-full px-3 py-2 text-xs font-mono rounded-md"
                      />
                    </div>
                    <div>
                      <dt-unlock-code-input
                        [(value)]="editPasscode"
                        (committed)="autoSaveText('device_passcode', $event)"
                        [disabled]="intake.status === 'delivered'"
                      />
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                      <div>
                        <label for="edit-color" class="block text-[11px] font-black uppercase mb-1">Color</label>
                        <input
                          id="edit-color"
                          type="text"
                          name="editColor"
                          [(ngModel)]="editColor"
                          (blur)="autoSaveText('device_color', editColor)"
                          [disabled]="intake.status === 'delivered'"
                          class="nb-input w-full px-3 py-2 text-xs rounded-md"
                        />
                      </div>
                      <div>
                        <label for="edit-imei" class="block text-[11px] font-black uppercase mb-1">IMEI</label>
                        <input
                          id="edit-imei"
                          type="text"
                          name="editImei"
                          [(ngModel)]="editImei"
                          (blur)="autoSaveText('device_imei', editImei)"
                          [disabled]="intake.status === 'delivered'"
                          class="nb-input w-full px-3 py-2 text-xs font-mono rounded-md"
                        />
                      </div>
                    </div>
                  </div>
                }
              </div>
            </section>
          </div>
        </div>
      }
    </div>

    <!-- Fast Delivery Modal -->
    <dt-deliver-intake-modal
      [open]="deliverModalOpen"
      [intake]="intake"
      [settings]="settings"
      (closed)="deliverModalOpen = false"
      (delivered)="onDelivered($event)"
    />

    <!-- Reject Repair -> Review Fee Confirmation Modal -->
    @if (rejectModalOpen && intake) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
        (click)="closeRejectModal()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="closeRejectModal()"
          class="bg-white dark:bg-[#181A20] border-[3.5px] border-black nb-shadow-xl rounded-xl max-w-md w-full p-5 space-y-4"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between pb-3 border-b-2 border-black">
            <h3 class="text-base font-black text-black dark:text-white">Cliente rechazó la reparación</h3>
            <button
              type="button"
              class="nb-btn bg-white text-black w-8 h-8 rounded p-0"
              (click)="closeRejectModal()"
              aria-label="Cerrar"
            >
              <dt-icon name="close" sizeClass="w-4 h-4" />
            </button>
          </div>

          <p class="text-xs font-bold text-black/70 dark:text-gray-300">
            Se cobrará únicamente el valor de revisión y el equipo pasará a <strong>Listo para retirar</strong>.
          </p>

          @if (activeParts.length) {
            <div class="p-3 bg-[#FFE600] border-2 border-black rounded-lg text-xs font-black text-black">
              Se devolverán automáticamente {{ activeParts.length }} {{ activeParts.length === 1 ? 'repuesto' : 'repuestos' }} al inventario.
            </div>
          }

          <div>
            <label for="reject-fee" class="block text-xs font-black uppercase mb-1">Valor por revisión ($)</label>
            <input
              id="reject-fee"
              type="number"
              step="0.01"
              min="0"
              dtClearZero
              name="rejectReviewFeeDollars"
              [(ngModel)]="rejectReviewFeeDollars"
              class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
            />
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              class="nb-btn bg-white text-black px-4 py-2 rounded-md text-xs font-black"
              [disabled]="busy"
              (click)="closeRejectModal()"
            >
              Cancelar
            </button>
            <button
              type="button"
              class="nb-btn bg-[#F87171] hover:bg-red-400 text-black px-4 py-2 rounded-md text-xs font-black"
              [disabled]="busy"
              (click)="confirmReject()"
            >
              Confirmar solo revisión
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Confirm Delete Saved Photo Modal -->
    @if (photoDeleteTarget && intake) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
        (click)="closeDeletePhotoModal()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="closeDeletePhotoModal()"
          class="bg-white dark:bg-[#181A20] border-[3.5px] border-black nb-shadow-xl rounded-xl max-w-sm w-full p-5 space-y-4"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between pb-3 border-b-2 border-black">
            <h3 class="text-base font-black text-black dark:text-white">¿Eliminar fotografía?</h3>
            <button
              type="button"
              class="nb-btn bg-white text-black w-8 h-8 rounded p-0"
              (click)="closeDeletePhotoModal()"
              aria-label="Cerrar"
            >
              <dt-icon name="close" sizeClass="w-4 h-4" />
            </button>
          </div>

          <div class="w-full max-h-40 border-2 border-black rounded overflow-hidden bg-black flex items-center justify-center">
            <dt-intake-photo
              [intakeId]="intake.id"
              [photoId]="photoDeleteTarget.id"
              alt="Fotografía a eliminar"
              imgClass="w-full max-h-40 object-contain"
            />
          </div>

          <p class="text-xs font-bold text-black/70 dark:text-gray-300">
            Se eliminará del servidor esta foto de
            <strong>{{ photoDeleteTarget.kind === 'id_card' ? 'cédula' : 'evidencia' }}</strong>.
            Esta acción no se puede deshacer.
          </p>

          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              class="nb-btn bg-white text-black px-4 py-2 rounded-md text-xs font-black"
              [disabled]="uploadingPhotos"
              (click)="closeDeletePhotoModal()"
            >
              Cancelar
            </button>
            <button
              type="button"
              class="nb-btn bg-[#DC2626] text-white px-4 py-2 rounded-md text-xs font-black"
              [disabled]="uploadingPhotos"
              (click)="confirmDeletePhoto()"
            >
              {{ uploadingPhotos ? 'Eliminando…' : 'Sí, eliminar' }}
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Fullscreen Photo Lightbox Modal -->
    @if (lightboxPhoto && intake) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-3 sm:p-6"
        (click)="closeLightbox()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="closeLightbox()"
          class="relative max-w-4xl w-full flex flex-col items-center gap-3"
          (click)="$event.stopPropagation()"
        >
          <div class="w-full flex items-center justify-between text-white">
            <span class="text-xs font-black uppercase tracking-wider">
              {{ lightboxPhoto.kind === 'id_card' ? 'Foto de cédula' : 'Evidencia de llegada' }} · {{ localDate(lightboxPhoto.created_at) }}
            </span>
            <button
              type="button"
              class="nb-btn bg-white text-black w-9 h-9 rounded-md p-0"
              (click)="closeLightbox()"
              aria-label="Cerrar imagen"
            >
              <dt-icon name="close" sizeClass="w-4 h-4" />
            </button>
          </div>
          <dt-intake-photo
            [intakeId]="intake.id"
            [photoId]="lightboxPhoto.id"
            alt="Vista ampliada"
            imgClass="max-h-[82dvh] max-w-full mx-auto object-contain border-2 border-white rounded-lg bg-black"
          />
        </div>
      </div>
    }
  `,
})
export class IntakeDetailComponent implements OnInit, OnDestroy {
  readonly api = inject(ApiService);
  readonly modalLock = inject(ModalLockService);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly localDate = localDate;
  readonly money = money;
  readonly statusLabel = INTAKE_STATUS_LABEL;
  readonly statusBadgeClass = INTAKE_STATUS_BADGE_CLASS;
  readonly activeStatuses: IntakeStatus[] = ['in_review', 'in_repair', 'ready'];

  intakeId = 0;
  intake: ServiceIntake | null = null;
  settings: WorkshopSettings | null = null;
  loading = true;
  busy = false;
  uploadingPhotos = false;
  autoSaveState: 'idle' | 'saving' | 'saved' = 'idle';
  error = '';

  // Pricing form
  laborDollars = 0;
  reviewFeeDollars = 5;
  advanceDollars = 0;

  // Details form
  editCustomerIssue = '';
  editTechnicalNotes = '';
  editEstimatedPickupNote = '';
  editCustomerName = '';
  editCustomerId = '';
  editCustomerPhone = '';
  editPasscode = '';
  editColor = '';
  editImei = '';
  showExtraDetails = false;

  // Staged local photos (explicit upload)
  pendingIdPhotos: StagedPhoto[] = [];
  pendingEvidencePhotos: StagedPhoto[] = [];

  // Inline Part Search
  partSearchOpen = false;
  partQuery = '';
  onlyCompatibleParts = true;
  searchingParts = false;
  partResults: Part[] = [];

  // Modals
  deliverModalOpen = false;
  rejectModalOpen = false;
  rejectReviewFeeDollars = 5;
  photoDeleteTarget: IntakePhoto | null = null;
  lightboxPhoto: IntakePhoto | null = null;

  private routeSub: Subscription | null = null;
  private partTimer: ReturnType<typeof setTimeout> | null = null;
  private savedBadgeTimer: ReturnType<typeof setTimeout> | null = null;
  private saveChain: Promise<void> = Promise.resolve();
  private stagedSeq = 0;
  private destroyed = false;

  get activeParts(): IntakePart[] {
    return (this.intake?.parts ?? []).filter(item => !item.released_at);
  }

  get releasedParts(): IntakePart[] {
    return (this.intake?.parts ?? []).filter(item => Boolean(item.released_at));
  }

  get idPhotos(): IntakePhoto[] {
    return (this.intake?.photos ?? []).filter(photo => photo.kind === 'id_card');
  }

  get evidencePhotos(): IntakePhoto[] {
    return (this.intake?.photos ?? []).filter(photo => photo.kind === 'evidence');
  }

  ngOnInit(): void {
    void this.api.workshopSettings().then(s => {
      this.settings = s;
    }).catch(() => undefined);

    this.routeSub = this.route.paramMap.subscribe(params => {
      const id = Number(params.get('id'));
      if (id > 0) {
        this.intakeId = id;
        this.clearStagedPhotos('id_card');
        this.clearStagedPhotos('evidence');
        void this.load();
      }
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.routeSub?.unsubscribe();
    if (this.partTimer) clearTimeout(this.partTimer);
    if (this.savedBadgeTimer) clearTimeout(this.savedBadgeTimer);
    this.clearStagedPhotos('id_card');
    this.clearStagedPhotos('evidence');
    if (this.rejectModalOpen) {
      this.rejectModalOpen = false;
      this.modalLock.unlock();
    }
    if (this.photoDeleteTarget) {
      this.photoDeleteTarget = null;
      this.modalLock.unlock();
    }
    if (this.lightboxPhoto) {
      this.lightboxPhoto = null;
      this.modalLock.unlock();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.lightboxPhoto) {
      this.closeLightbox();
    } else if (this.photoDeleteTarget && !this.uploadingPhotos) {
      this.closeDeletePhotoModal();
    } else if (this.rejectModalOpen && !this.busy) {
      this.closeRejectModal();
    }
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const data = await this.api.intake(this.intakeId);
      if (this.destroyed) return;
      this.applyIntake(data);
    } catch {
      if (!this.destroyed) this.error = 'No se pudo cargar este ingreso.';
    } finally {
      this.loading = false;
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }

  private applyIntake(data: ServiceIntake): void {
    this.intake = data;
    this.laborDollars = data.labor_cents / 100;
    this.reviewFeeDollars = data.review_fee_cents / 100;
    this.advanceDollars = data.advance_cents / 100;
    this.editCustomerIssue = data.customer_issue;
    this.editTechnicalNotes = data.technical_notes;
    this.editEstimatedPickupNote = data.estimated_pickup_note;
    this.editCustomerName = data.customer_name;
    this.editCustomerId = data.customer_id_number;
    this.editCustomerPhone = data.customer_phone;
    this.editPasscode = data.device_passcode;
    this.editColor = data.device_color;
    this.editImei = data.device_imei;
    this.onlyCompatibleParts = Boolean(data.device_id);
    if (data.customer_phone || data.device_passcode || data.device_color || data.device_imei) {
      this.showExtraDetails = true;
    }
  }

  private toCents(dollars: number | string): number {
    const num = Number(dollars);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.round(num * 100);
  }

  autoSaveMoney(field: 'labor_cents' | 'review_fee_cents' | 'advance_cents', rawValue: string): void {
    if (!this.intake || this.intake.status === 'delivered') return;
    const cents = this.toCents(rawValue);
    if (this.intake[field] === cents) return;
    this.enqueueAutoSave({ [field]: cents });
  }

  autoSaveText(
    field:
      | 'customer_issue'
      | 'technical_notes'
      | 'estimated_pickup_note'
      | 'customer_name'
      | 'customer_id_number'
      | 'customer_phone'
      | 'device_passcode'
      | 'device_color'
      | 'device_imei',
    rawValue: string,
  ): void {
    if (!this.intake || this.intake.status === 'delivered') return;
    const clean = (rawValue ?? '').trim();
    if (this.intake[field] === clean) return;
    this.enqueueAutoSave({ [field]: clean });
  }

  private enqueueAutoSave(patch: Record<string, unknown>): void {
    const targetId = this.intake?.id;
    if (!targetId) return;

    this.autoSaveState = 'saving';
    if (this.savedBadgeTimer) clearTimeout(this.savedBadgeTimer);
    this.cdr.markForCheck();

    // Cola secuencial: actualiza solo `this.intake` (totales/estado) sin pisar otros campos que el usuario esté editando.
    this.saveChain = this.saveChain.then(async () => {
      if (this.destroyed || this.intake?.id !== targetId) return;
      try {
        const updated = await this.api.updateIntake(targetId, patch);
        if (this.destroyed || this.intake?.id !== targetId) return;
        this.intake = updated;
        this.autoSaveState = 'saved';
        if (this.savedBadgeTimer) clearTimeout(this.savedBadgeTimer);
        this.savedBadgeTimer = setTimeout(() => {
          this.autoSaveState = 'idle';
          if (!this.destroyed) this.cdr.markForCheck();
        }, 1800);
      } catch (err: any) {
        this.autoSaveState = 'idle';
        this.toast.show(err?.error?.error?.message || 'No se pudo guardar el cambio.', 'error');
      } finally {
        if (!this.destroyed) this.cdr.markForCheck();
      }
    });
  }

  async openDeliverModal(): Promise<void> {
    await this.saveChain;
    this.deliverModalOpen = true;
    this.cdr.markForCheck();
  }

  async changeStatus(status: IntakeStatus): Promise<void> {
    if (!this.intake || this.busy || this.intake.status === status) return;
    this.busy = true;
    try {
      await this.saveChain;
      const updated = await this.api.updateIntake(this.intake.id, { status });
      this.applyIntake(updated);
      this.toast.show(`Estado actualizado a ${this.statusLabel[status]}.`, 'success');
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo cambiar el estado.', 'error');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  togglePartSearch(): void {
    this.partSearchOpen = !this.partSearchOpen;
    if (this.partSearchOpen) {
      void this.searchParts();
    }
  }

  searchPartsLater(): void {
    if (this.partTimer) clearTimeout(this.partTimer);
    this.partTimer = setTimeout(() => void this.searchParts(), 220);
  }

  async searchParts(): Promise<void> {
    if (!this.intake) return;
    this.searchingParts = true;
    this.cdr.markForCheck();
    try {
      const deviceFilter = this.onlyCompatibleParts && this.intake.device_id ? this.intake.device_id : undefined;
      const res = await this.api.parts(this.partQuery.trim(), 1, deviceFilter);
      this.partResults = res.items;
    } catch {
      this.partResults = [];
    } finally {
      this.searchingParts = false;
      this.cdr.markForCheck();
    }
  }

  async addPart(part: Part): Promise<void> {
    if (!this.intake || this.busy) return;
    this.busy = true;
    try {
      await this.saveChain;
      const updated = await this.api.addIntakePart(this.intake.id, {
        part_id: part.id,
        quantity: 1,
        unit_price_cents: part.sale_cents,
      });
      this.applyIntake(updated);
      this.toast.show(`${part.name} descontado del inventario y sumado a la orden.`, 'success');
      void this.searchParts();
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo agregar el repuesto.', 'error');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  async updatePartPrice(item: IntakePart, rawValue: string): Promise<void> {
    if (!this.intake || this.busy) return;
    const cents = this.toCents(rawValue);
    if (cents === item.unit_price_cents) return;
    this.busy = true;
    try {
      const updated = await this.api.updateIntakePart(this.intake.id, item.id, cents);
      this.intake = updated;
      this.autoSaveState = 'saved';
      if (this.savedBadgeTimer) clearTimeout(this.savedBadgeTimer);
      this.savedBadgeTimer = setTimeout(() => {
        this.autoSaveState = 'idle';
        if (!this.destroyed) this.cdr.markForCheck();
      }, 1800);
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo actualizar el precio.', 'error');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  async removePart(item: IntakePart): Promise<void> {
    if (!this.intake || this.busy) return;
    this.busy = true;
    try {
      await this.saveChain;
      const updated = await this.api.deleteIntakePart(this.intake.id, item.id);
      this.applyIntake(updated);
      this.toast.show(`${item.part_name} devuelto al inventario.`, 'info');
      if (this.partSearchOpen) void this.searchParts();
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo devolver el repuesto.', 'error');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  openRejectModal(): void {
    if (!this.intake) return;
    this.rejectReviewFeeDollars = this.intake.review_fee_cents / 100;
    this.rejectModalOpen = true;
    this.modalLock.lock();
  }

  closeRejectModal(): void {
    if (!this.rejectModalOpen) return;
    this.rejectModalOpen = false;
    this.modalLock.unlock();
  }

  async confirmReject(): Promise<void> {
    if (!this.intake || this.busy) return;
    this.busy = true;
    try {
      await this.saveChain;
      const updated = await this.api.rejectIntake(this.intake.id, {
        review_fee_cents: this.toCents(this.rejectReviewFeeDollars),
      });
      this.closeRejectModal();
      this.applyIntake(updated);
      const returned = updated.released_parts_count ?? 0;
      const msg = returned > 0
        ? `Pasado a solo revisión y ${returned} repuesto(s) devuelto(s) al stock.`
        : 'Ingreso pasado a solo revisión y listo para retirar.';
      this.toast.show(msg, 'info');
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo aplicar el rechazo.', 'error');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  async switchToRepairMode(): Promise<void> {
    if (!this.intake || this.busy) return;
    this.busy = true;
    try {
      await this.saveChain;
      const updated = await this.api.updateIntake(this.intake.id, {
        billing_mode: 'repair',
        status: 'in_repair',
      });
      this.applyIntake(updated);
      this.toast.show('Cambiado nuevamente a modo reparación.', 'success');
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo cambiar la modalidad.', 'error');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  // --- Staged photos (explicit save to server) ---

  stagePhotos(files: File[], kind: 'id_card' | 'evidence'): void {
    if (!files.length) return;
    const staged = files.map(file => ({
      id: ++this.stagedSeq,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    if (kind === 'id_card') {
      this.pendingIdPhotos = [...this.pendingIdPhotos, ...staged];
    } else {
      this.pendingEvidencePhotos = [...this.pendingEvidencePhotos, ...staged];
    }
    this.cdr.markForCheck();
  }

  removeStagedPhoto(kind: 'id_card' | 'evidence', id: number): void {
    const list = kind === 'id_card' ? this.pendingIdPhotos : this.pendingEvidencePhotos;
    const target = list.find(p => p.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    if (kind === 'id_card') {
      this.pendingIdPhotos = list.filter(p => p.id !== id);
    } else {
      this.pendingEvidencePhotos = list.filter(p => p.id !== id);
    }
  }

  clearStagedPhotos(kind: 'id_card' | 'evidence'): void {
    const list = kind === 'id_card' ? this.pendingIdPhotos : this.pendingEvidencePhotos;
    for (const item of list) URL.revokeObjectURL(item.previewUrl);
    if (kind === 'id_card') {
      this.pendingIdPhotos = [];
    } else {
      this.pendingEvidencePhotos = [];
    }
  }

  async commitStagedPhotos(kind: 'id_card' | 'evidence'): Promise<void> {
    if (!this.intake || this.uploadingPhotos) return;
    const list = kind === 'id_card' ? this.pendingIdPhotos : this.pendingEvidencePhotos;
    if (!list.length) return;

    this.uploadingPhotos = true;
    this.cdr.markForCheck();
    try {
      const files = list.map(item => item.file);
      await this.api.uploadIntakePhotos(this.intake.id, files, kind);
      this.clearStagedPhotos(kind);
      const refreshed = await this.api.intake(this.intake.id);
      if (!this.destroyed) this.intake = refreshed;
      this.toast.show(
        files.length === 1 ? 'Fotografía guardada en el servidor.' : `${files.length} fotografías guardadas en el servidor.`,
        'success',
      );
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudieron subir las fotografías.', 'error');
    } finally {
      this.uploadingPhotos = false;
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }

  // --- Safe delete for already-saved photos ---

  requestDeletePhoto(photo: IntakePhoto): void {
    if (this.uploadingPhotos) return;
    this.photoDeleteTarget = photo;
    this.modalLock.lock();
  }

  closeDeletePhotoModal(): void {
    if (!this.photoDeleteTarget) return;
    this.photoDeleteTarget = null;
    this.modalLock.unlock();
  }

  async confirmDeletePhoto(): Promise<void> {
    if (!this.intake || !this.photoDeleteTarget || this.uploadingPhotos) return;
    const target = this.photoDeleteTarget;
    this.uploadingPhotos = true;
    this.cdr.markForCheck();
    try {
      await this.api.deleteIntakePhoto(this.intake.id, target.id);
      this.closeDeletePhotoModal();
      const refreshed = await this.api.intake(this.intake.id);
      if (!this.destroyed) this.intake = refreshed;
      this.toast.show('Fotografía eliminada.', 'info');
    } catch {
      this.toast.show('No se pudo eliminar la fotografía.', 'error');
    } finally {
      this.uploadingPhotos = false;
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }

  openLightbox(photo: IntakePhoto): void {
    this.lightboxPhoto = photo;
    this.modalLock.lock();
  }

  closeLightbox(): void {
    if (!this.lightboxPhoto) return;
    this.lightboxPhoto = null;
    this.modalLock.unlock();
  }

  onDelivered(updated: ServiceIntake): void {
    this.applyIntake(updated);
    this.cdr.markForCheck();
  }

  async print(format: ReceiptFormat): Promise<void> {
    if (!this.intake) return;
    await this.saveChain;
    let activeSettings = this.settings;
    if (!activeSettings) {
      try {
        activeSettings = await this.api.workshopSettings();
        this.settings = activeSettings;
      } catch {
        activeSettings = {
          shop_name: 'DawerTech',
          shop_ruc: '',
          shop_address: '',
          shop_phone: '',
          receipt_footer: '',
          default_review_fee_cents: 500,
          updated_at: new Date().toISOString(),
        };
      }
    }
    if (!printIntakeReceipt(this.intake, activeSettings, format)) {
      this.toast.show('No se pudo abrir la impresión.', 'error');
    }
  }
}
