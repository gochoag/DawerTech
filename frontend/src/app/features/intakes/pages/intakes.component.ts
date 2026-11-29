import { ChangeDetectorRef, Component, HostListener, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  INTAKE_STATUS_BADGE_CLASS,
  INTAKE_STATUS_LABEL,
  IntakeListResult,
  IntakeStatus,
  localDate,
  money,
  ServiceIntake,
  WorkshopSettings,
} from '../../../core/models';
import { ApiService, AuthService, ModalLockService, ToastService } from '../../../core/services';
import { DialogSurfaceDirective, IconComponent, IntakePhotoComponent, UnlockCodeInputComponent } from '../../../shared/components';
import { DeliverIntakeModalComponent } from '../components/deliver-intake-modal.component';
import { buildWhatsAppUrl, formatPickupEta, isPatternPasscode } from '../utils/intake-helpers';
import { printIntakeReceipt, ReceiptFormat } from '../utils/receipt-print';

type FilterTab = 'active' | IntakeStatus | 'all';

interface QuickPhotoModalState {
  intakeId: number;
  code: string;
  title: string;
  photoIds: number[];
  index: number;
}

@Component({
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    DialogSurfaceDirective,
    IconComponent,
    IntakePhotoComponent,
    UnlockCodeInputComponent,
    DeliverIntakeModalComponent,
  ],
  template: `
    <!-- Header -->
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-5">
      <div>
        <div class="inline-block nb-badge bg-[#FFE600] text-black uppercase text-[10px] tracking-wider mb-1 font-black">
          Taller de Servicio
        </div>
        <h1 class="text-3xl sm:text-4xl font-black text-black tracking-tight leading-none">
          Ingresos de Equipos
        </h1>
        <p class="text-xs sm:text-sm font-bold text-black/70 mt-1">
          Recepción, evidencias, repuestos usados y entrega rápida con verificación de cédula.
        </p>
      </div>
      <div class="flex items-center gap-2 w-full sm:w-auto">
        @if (auth.user()?.role === 'owner') {
          <a
            routerLink="/intakes/settings"
            class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-2 rounded-md text-xs font-black gap-1.5"
            title="Configurar comprobante, tarifa de revisión y accesos rápidos"
          >
            <dt-icon name="settings" sizeClass="w-4 h-4" />
            <span class="hidden sm:inline">Ajustes y accesos</span>
          </a>
        }
        <a
          routerLink="/intakes/new"
          class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-4 py-2 rounded-md text-xs sm:text-sm font-black gap-1.5 flex-1 sm:flex-initial"
        >
          <dt-icon name="plus" sizeClass="w-4 h-4" />
          <span>Nuevo ingreso</span>
        </a>
      </div>
    </div>

    <!-- Filter Tabs + Search -->
    <div class="nb-card p-3 sm:p-4 rounded-lg mb-5 space-y-3">
      <div class="flex items-center gap-2 overflow-x-auto pb-1">
        @for (tab of tabs; track tab.key) {
          <button
            type="button"
            class="nb-btn px-3 py-1.5 rounded-md text-xs font-black shrink-0 gap-1.5"
            [class.bg-[#FFE600]]="statusFilter === tab.key"
            [class.text-black]="statusFilter === tab.key"
            [class.bg-white]="statusFilter !== tab.key"
            (click)="setFilter(tab.key)"
          >
            <span>{{ tab.label }}</span>
            <span class="font-mono text-[11px] px-1.5 py-0.5 rounded border border-black bg-white text-black">
              {{ counts[tab.key] ?? 0 }}
            </span>
          </button>
        }
      </div>

      <div class="relative">
        <input
          type="search"
          name="intakeSearch"
          [(ngModel)]="query"
          (ngModelChange)="searchLater()"
          placeholder="Buscar por código (ING-), celular, cliente, cédula o falla…"
          class="nb-input w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-md"
        />
        <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-black/60">
          <dt-icon name="search" sizeClass="w-4 h-4" />
        </span>
      </div>
    </div>

    <!-- Content -->
    @if (loading) {
      <div class="nb-card p-10 text-center flex flex-col items-center justify-center rounded-lg">
        <div class="w-9 h-9 border-4 border-black border-t-[#FFE600] rounded-full animate-spin mb-3"></div>
        <p class="text-xs font-black">Cargando equipos del taller…</p>
      </div>
    } @else if (error) {
      <div class="p-4 bg-[#DC2626] text-white border-[2.5px] border-black nb-shadow rounded-lg text-xs font-bold flex items-center justify-between gap-3">
        <span>{{ error }}</span>
        <button type="button" class="nb-btn bg-white text-black px-3 py-1.5 rounded text-xs font-black" (click)="load()">
          Reintentar
        </button>
      </div>
    } @else if (!items.length) {
      <div class="nb-card p-10 text-center rounded-lg">
        <div class="w-12 h-12 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center mx-auto mb-3 nb-shadow-sm text-black">
          <dt-icon name="wrench" sizeClass="w-6 h-6" />
        </div>
        <strong class="text-base font-black block">No hay equipos en esta vista</strong>
        <p class="text-xs font-bold text-black/60 mt-1 mb-4">
          {{ query ? 'Prueba con otro término de búsqueda.' : 'Registra un nuevo ingreso cuando llegue un celular al local.' }}
        </p>
        <a routerLink="/intakes/new" class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-4 py-2 rounded-md text-xs font-black gap-1.5">
          <dt-icon name="plus" sizeClass="w-4 h-4" />
          <span>Registrar ingreso</span>
        </a>
      </div>
    } @else {
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        @for (item of items; track item.id) {
          <article class="nb-card rounded-lg p-4 flex flex-col justify-between gap-3">
            <!-- Card Top -->
            <div class="space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span class="font-mono text-xs font-black px-2 py-0.5 bg-black text-[#FFE600] rounded">
                    {{ item.code }}
                  </span>
                  <span class="nb-badge text-[11px] font-black" [class]="statusBadgeClass[item.status]">
                    {{ statusLabel[item.status] }}
                  </span>
                  @if (item.billing_mode === 'review_only') {
                    <span class="nb-badge bg-[#F87171] text-black text-[10px] font-black">Solo revisión</span>
                  }
                </div>
                <span class="text-[11px] font-bold text-black/60 shrink-0">{{ localDate(item.created_at) }}</span>
              </div>

              <!-- Model + Color + Issue -->
              <a [routerLink]="['/intakes', item.id]" class="block text-black no-underline group">
                <h2 class="text-base font-black leading-snug group-hover:underline">
                  <span>{{ item.device_label }}</span>
                  @if (item.device_color) {
                    <span class="text-xs font-bold text-black/60 ml-1.5">· {{ item.device_color }}</span>
                  }
                </h2>
                @if (item.customer_issue) {
                  <p class="text-xs font-bold text-black/70 mt-0.5 line-clamp-2">{{ item.customer_issue }}</p>
                }
              </a>

              <!-- Customer & Real ETA -->
              <div class="flex flex-wrap items-center gap-2 text-[11px] font-bold text-black/70">
                @if (item.customer_name) {
                  <span>Cliente: <strong class="text-black">{{ item.customer_name }}</strong></span>
                }
                @if (pickupEta(item); as eta) {
                  <span
                    class="nb-badge text-[10px] font-black"
                    [class.bg-[#F87171]]="eta.overdue"
                    [class.bg-[#FFFDF0]]="!eta.overdue"
                    [class.text-black]="true"
                  >
                    {{ eta.label }}
                  </span>
                }
                @if (item.active_parts_count > 0) {
                  <span class="inline-flex items-center gap-1 text-black font-black">
                    <dt-icon name="box" sizeClass="w-3.5 h-3.5" />
                    {{ item.active_parts_count }} {{ item.active_parts_count === 1 ? 'repuesto' : 'repuestos' }}
                  </span>
                }
              </div>

              <!-- Quick 1-tap Peek Chips (only rendered when data exists) -->
              @if (item.id_photo_count > 0 || item.evidence_count > 0 || item.device_passcode || item.customer_phone) {
                <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                  @if (item.id_photo_count > 0) {
                    <button
                      type="button"
                      class="dt-quantity-preset nb-btn bg-white hover:bg-[#FFE600] text-black px-2 py-1 rounded text-[11px] font-black gap-1"
                      (click)="openQuickPhotos(item, 'id_card')"
                      title="Ver foto de cédula"
                    >
                      <dt-icon name="id-card" sizeClass="w-3.5 h-3.5" />
                      <span>Cédula</span>
                    </button>
                  }

                  @if (item.evidence_count > 0) {
                    <button
                      type="button"
                      class="dt-quantity-preset nb-btn bg-white hover:bg-[#FFE600] text-black px-2 py-1 rounded text-[11px] font-black gap-1"
                      (click)="openQuickPhotos(item, 'evidence')"
                      title="Ver fotos de evidencia"
                    >
                      <dt-icon name="camera" sizeClass="w-3.5 h-3.5" />
                      <span>{{ item.evidence_count }} {{ item.evidence_count === 1 ? 'foto' : 'fotos' }}</span>
                    </button>
                  }

                  @if (item.device_passcode) {
                    <button
                      type="button"
                      class="dt-quantity-preset nb-btn bg-white hover:bg-[#FFE600] text-black px-2 py-1 rounded text-[11px] font-black gap-1"
                      (click)="openPasscodeModal(item)"
                      title="Ver clave o patrón de desbloqueo"
                    >
                      <dt-icon name="key" sizeClass="w-3.5 h-3.5" />
                      <span>{{ isPatternPasscode(item.device_passcode) ? 'Patrón' : 'Clave' }}</span>
                    </button>
                  }

                  @if (whatsAppUrl(item); as waUrl) {
                    <a
                      [href]="waUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="dt-quantity-preset nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-2 py-1 rounded text-[11px] font-black gap-1"
                      title="Enviar aviso por WhatsApp"
                    >
                      <dt-icon name="external" sizeClass="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                    @if (isMobile()) {
                      <a
                        [href]="'tel:' + item.customer_phone"
                        class="dt-quantity-preset nb-btn bg-white hover:bg-[#FFE600] text-black px-2 py-1 rounded text-[11px] font-black gap-1"
                        [title]="'Llamar al ' + item.customer_phone"
                      >
                        <dt-icon name="phone" sizeClass="w-3.5 h-3.5" />
                        <span>{{ item.customer_phone }}</span>
                      </a>
                    }
                  }
                </div>
              }
            </div>

            <!-- Card Footer: Totals + Direct Actions -->
            <div class="pt-3 border-t-2 border-black/15 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span class="text-[10px] font-black uppercase text-black/60 block leading-none">
                  {{ item.advance_cents > 0 ? (item.refund_due_cents > 0 ? 'Devolver' : 'Saldo') : 'Total' }}
                </span>
                <strong class="font-mono text-base font-black text-black">
                  {{ money(item.advance_cents > 0 ? (item.refund_due_cents > 0 ? item.refund_due_cents : item.balance_due_cents) : item.total_cents) }}
                </strong>
                @if (item.advance_cents > 0) {
                  <span class="text-[10px] font-bold text-black/60 ml-1">(abono {{ money(item.advance_cents) }})</span>
                }
              </div>

              <div class="flex items-center gap-2">
                @if (item.status === 'ready') {
                  <button
                    type="button"
                    class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-3.5 py-2 rounded-md text-xs font-black gap-1.5"
                    (click)="openQuickDeliver(item)"
                  >
                    <dt-icon name="check" sizeClass="w-4 h-4" />
                    <span>Entregar</span>
                  </button>
                } @else if (item.status === 'in_repair') {
                  <button
                    type="button"
                    class="nb-btn bg-[#38BDF8] hover:bg-sky-300 text-black px-3 py-2 rounded-md text-xs font-black gap-1"
                    [disabled]="busyId === item.id"
                    (click)="markReadyQuick(item)"
                  >
                    <dt-icon name="check" sizeClass="w-4 h-4" />
                    <span>Marcar listo</span>
                  </button>
                } @else if (item.status === 'delivered') {
                  <button
                    type="button"
                    class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-2.5 py-2 rounded-md text-xs font-black gap-1"
                    (click)="quickPrint(item, '80mm')"
                    title="Imprimir ticket 80mm"
                  >
                    <dt-icon name="printer" sizeClass="w-3.5 h-3.5" />
                    <span>80mm</span>
                  </button>
                  <button
                    type="button"
                    class="nb-btn bg-white hover:bg-neutral-100 text-black px-2.5 py-2 rounded-md text-xs font-black gap-1"
                    (click)="quickPrint(item, 'a4')"
                    title="Imprimir comprobante A4"
                  >
                    <span>A4</span>
                  </button>
                }

                <a
                  [routerLink]="['/intakes', item.id]"
                  class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-2 rounded-md text-xs font-black"
                >
                  Abrir
                </a>
              </div>
            </div>
          </article>
        }
      </div>

      <!-- Simple Pagination -->
      @if (total > 30) {
        <div class="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            class="nb-btn bg-white text-black px-3 py-2 rounded-md text-xs font-black"
            [disabled]="page <= 1"
            (click)="changePage(page - 1)"
          >
            Anterior
          </button>
          <span class="text-xs font-black">Página {{ page }}</span>
          <button
            type="button"
            class="nb-btn bg-white text-black px-3 py-2 rounded-md text-xs font-black"
            [disabled]="page * 30 >= total"
            (click)="changePage(page + 1)"
          >
            Siguiente
          </button>
        </div>
      }
    }

    <!-- Quick Photo Gallery Modal (ID Card / Evidence without opening detail page) -->
    @if (photoModal; as pm) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-3 sm:p-6"
        (click)="closePhotoModal()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="closePhotoModal()"
          class="relative max-w-3xl w-full flex flex-col items-center gap-3"
          (click)="$event.stopPropagation()"
        >
          <div class="w-full flex items-center justify-between text-white gap-2">
            <div class="min-w-0">
              <strong class="text-sm font-black text-[#FFE600] block truncate">{{ pm.code }} · {{ pm.title }}</strong>
              @if (pm.photoIds.length > 1) {
                <span class="text-xs font-bold text-gray-300">Foto {{ pm.index + 1 }} de {{ pm.photoIds.length }}</span>
              }
            </div>
            <button
              type="button"
              class="nb-btn bg-white text-black w-9 h-9 rounded-md p-0 shrink-0"
              (click)="closePhotoModal()"
              aria-label="Cerrar fotos"
            >
              <dt-icon name="close" sizeClass="w-4 h-4" />
            </button>
          </div>

          <div class="relative w-full flex items-center justify-center">
            <dt-intake-photo
              [intakeId]="pm.intakeId"
              [photoId]="pm.photoIds[pm.index]"
              [alt]="pm.title"
              imgClass="max-h-[72dvh] max-w-full mx-auto object-contain border-2 border-white rounded-lg bg-black"
            />
          </div>

          @if (pm.photoIds.length > 1) {
            <div class="flex items-center gap-3">
              <button
                type="button"
                class="nb-btn bg-white text-black px-3 py-1.5 rounded-md text-xs font-black gap-1"
                (click)="stepPhotoModal(-1)"
              >
                <dt-icon name="chevron-left" sizeClass="w-4 h-4" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                class="nb-btn bg-[#FFE600] text-black px-3 py-1.5 rounded-md text-xs font-black gap-1"
                (click)="stepPhotoModal(1)"
              >
                <span>Siguiente</span>
                <dt-icon name="chevron-right" sizeClass="w-4 h-4" />
              </button>
            </div>
          }
        </div>
      </div>
    }

    <!-- Quick Unlock Code / 3x3 Pattern Peek Modal -->
    @if (passcodeModalItem; as pc) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
        (click)="closePasscodeModal()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="closePasscodeModal()"
          class="bg-white dark:bg-[#181A20] border-[3.5px] border-black nb-shadow-xl rounded-xl max-w-sm w-full p-5 space-y-4"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between gap-2 pb-3 border-b-2 border-black">
            <div class="min-w-0">
              <span class="font-mono text-xs font-black text-black/60 dark:text-gray-300 block">{{ pc.code }}</span>
              <h3 class="text-base font-black text-black dark:text-white truncate">{{ pc.device_label }}</h3>
            </div>
            <button
              type="button"
              class="nb-btn bg-white text-black w-8 h-8 rounded p-0 shrink-0"
              (click)="closePasscodeModal()"
              aria-label="Cerrar"
            >
              <dt-icon name="close" sizeClass="w-4 h-4" />
            </button>
          </div>

          @if (isPatternPasscode(pc.device_passcode)) {
            <dt-unlock-code-input [value]="pc.device_passcode" [disabled]="true" />
          } @else {
            <div class="p-4 bg-[#FFE600] border-2 border-black rounded-lg text-center space-y-2">
              <span class="text-[11px] font-black uppercase text-black block">Clave / PIN de pantalla</span>
              <strong class="font-mono text-2xl font-black text-black tracking-widest block select-all">
                {{ pc.device_passcode }}
              </strong>
            </div>
            <button
              type="button"
              class="nb-btn bg-white hover:bg-neutral-100 text-black w-full py-2 rounded-md text-xs font-black gap-1.5"
              (click)="copyPasscode(pc.device_passcode)"
            >
              <dt-icon name="copy" sizeClass="w-4 h-4" />
              <span>Copiar clave</span>
            </button>
          }
        </div>
      </div>
    }

    <dt-deliver-intake-modal
      [open]="!!deliverTarget"
      [intake]="deliverTarget"
      [settings]="settings"
      (closed)="deliverTarget = null"
      (delivered)="onDelivered($event)"
    />
  `,
})
export class IntakesComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  readonly api = inject(ApiService);
  readonly modalLock = inject(ModalLockService);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly localDate = localDate;
  readonly money = money;
  readonly statusLabel = INTAKE_STATUS_LABEL;
  readonly statusBadgeClass = INTAKE_STATUS_BADGE_CLASS;
  readonly isPatternPasscode = isPatternPasscode;
  readonly whatsAppUrl = buildWhatsAppUrl;

  readonly tabs: { key: FilterTab; label: string }[] = [
    { key: 'active', label: 'En taller' },
    { key: 'in_review', label: 'En revisión' },
    { key: 'in_repair', label: 'En reparación' },
    { key: 'ready', label: 'Listos' },
    { key: 'delivered', label: 'Entregados' },
  ];

  statusFilter: FilterTab = 'active';
  query = '';
  page = 1;
  total = 0;
  items: ServiceIntake[] = [];
  counts: Record<string, number> = {};
  loading = true;
  error = '';
  busyId: number | null = null;

  deliverTarget: ServiceIntake | null = null;
  photoModal: QuickPhotoModalState | null = null;
  passcodeModalItem: ServiceIntake | null = null;
  settings: WorkshopSettings | null = null;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    void this.load();
    void this.api.workshopSettings().then(s => {
      this.settings = s;
    }).catch(() => undefined);
  }

  ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.photoModal) {
      this.photoModal = null;
      this.modalLock.unlock();
    }
    if (this.passcodeModalItem) {
      this.passcodeModalItem = null;
      this.modalLock.unlock();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.photoModal) {
      this.closePhotoModal();
    } else if (this.passcodeModalItem) {
      this.closePasscodeModal();
    }
  }

  pickupEta(item: ServiceIntake) {
    return formatPickupEta(item.created_at, item.estimated_pickup_note, item.status);
  }

  isMobile(): boolean {
    if (typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isCoarse = window.matchMedia('(pointer: coarse)').matches;
    const isSmall = window.innerWidth <= 1024;
    return isMobileUA || (isCoarse && isSmall);
  }

  setFilter(next: FilterTab): void {
    if (this.statusFilter === next) return;
    this.statusFilter = next;
    this.page = 1;
    void this.load();
  }

  searchLater(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page = 1;
      void this.load();
    }, 250);
  }

  changePage(next: number): void {
    this.page = next;
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const result: IntakeListResult = await this.api.intakes(this.statusFilter, this.query, this.page);
      this.items = result.items;
      this.total = result.total;
      this.counts = result.counts;
    } catch {
      this.error = 'No se pudieron cargar los ingresos del taller.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  openQuickPhotos(item: ServiceIntake, kind: 'id_card' | 'evidence'): void {
    const ids = kind === 'id_card' ? item.id_photo_ids : item.evidence_photo_ids;
    if (!ids?.length) return;
    this.photoModal = {
      intakeId: item.id,
      code: item.code,
      title: kind === 'id_card' ? 'Foto de cédula' : 'Evidencias de llegada',
      photoIds: ids,
      index: 0,
    };
    this.modalLock.lock();
  }

  stepPhotoModal(delta: number): void {
    if (!this.photoModal) return;
    const total = this.photoModal.photoIds.length;
    this.photoModal = {
      ...this.photoModal,
      index: (this.photoModal.index + delta + total) % total,
    };
  }

  closePhotoModal(): void {
    if (!this.photoModal) return;
    this.photoModal = null;
    this.modalLock.unlock();
  }

  openPasscodeModal(item: ServiceIntake): void {
    if (!item.device_passcode) return;
    this.passcodeModalItem = item;
    this.modalLock.lock();
  }

  closePasscodeModal(): void {
    if (!this.passcodeModalItem) return;
    this.passcodeModalItem = null;
    this.modalLock.unlock();
  }

  async copyPasscode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.toast.show('Clave copiada al portapapeles.', 'success');
    } catch {
      this.toast.show('Selecciona el texto para copiarlo.', 'info');
    }
  }

  async markReadyQuick(item: ServiceIntake): Promise<void> {
    this.busyId = item.id;
    try {
      await this.api.updateIntake(item.id, { status: 'ready' });
      this.toast.show(`${item.code} marcado como listo para retirar.`, 'success');
      await this.load();
    } catch {
      this.toast.show('No se pudo actualizar el estado.', 'error');
    } finally {
      this.busyId = null;
      this.cdr.markForCheck();
    }
  }

  openQuickDeliver(item: ServiceIntake): void {
    this.deliverTarget = item;
  }

  onDelivered(_updated: ServiceIntake): void {
    void this.load();
  }

  async quickPrint(item: ServiceIntake, format: ReceiptFormat): Promise<void> {
    try {
      const [fullIntake, activeSettings] = await Promise.all([
        this.api.intake(item.id),
        this.settings ? Promise.resolve(this.settings) : this.api.workshopSettings(),
      ]);
      this.settings = activeSettings;
      if (!printIntakeReceipt(fullIntake, activeSettings, format)) {
        this.toast.show('No se pudo abrir la impresión.', 'error');
      }
    } catch {
      this.toast.show('No se pudo preparar el comprobante.', 'error');
    }
  }
}
