import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { money, ServiceIntake, WorkshopSettings } from '../../../core/models';
import { ApiService, ModalLockService, ToastService } from '../../../core/services';
import { DialogSurfaceDirective, IconComponent, IntakePhotoComponent } from '../../../shared/components';
import { printIntakeReceipt, ReceiptFormat } from '../utils/receipt-print';

@Component({
  selector: 'dt-deliver-intake-modal',
  standalone: true,
  imports: [FormsModule, DialogSurfaceDirective, IconComponent, IntakePhotoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open && intake) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-3 sm:p-4"
        (click)="requestClose()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="requestClose()"
          class="bg-white dark:bg-[#181A20] border-[3.5px] border-black nb-shadow-xl rounded-xl max-w-lg w-full p-4 sm:p-5 relative"
          (click)="$event.stopPropagation()"
        >
          <!-- Header -->
          <div class="flex items-start justify-between gap-3 pb-3 border-b-2 border-black mb-4">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-10 h-10 bg-[#4ADE80] border-2 border-black rounded-lg flex items-center justify-center nb-shadow-sm shrink-0">
                <dt-icon name="check" sizeClass="w-5 h-5 text-black" />
              </div>
              <div class="min-w-0">
                <span class="font-mono text-xs font-black text-black/60 dark:text-gray-300 block">{{ intake.code }}</span>
                <h3 class="font-black text-lg text-black dark:text-white leading-tight truncate">
                  {{ deliveredResult ? 'Equipo entregado' : 'Confirmar entrega' }}
                </h3>
              </div>
            </div>
            <button
              type="button"
              class="nb-btn bg-white hover:bg-neutral-100 text-black w-8 h-8 rounded p-0"
              (click)="requestClose()"
              aria-label="Cerrar"
            >
              <dt-icon name="close" sizeClass="w-4 h-4" />
            </button>
          </div>

          @if (deliveredResult) {
            <!-- Post-delivery instant print view -->
            <div class="space-y-4">
              <div class="p-4 bg-[#4ADE80] border-2 border-black rounded-lg nb-shadow-sm text-black">
                <strong class="text-sm font-black block text-black">Entrega registrada correctamente</strong>
                <p class="text-xs font-bold text-black mt-1">
                  {{ deliveredResult.device_label }} · Total {{ money(deliveredResult.total_cents) }}
                  @if (deliveredResult.refund_due_cents > 0) {
                    · Devolver {{ money(deliveredResult.refund_due_cents) }}
                  } @else if (deliveredResult.advance_cents > 0) {
                    · Saldo cobrado {{ money(deliveredResult.balance_due_cents) }}
                  }
                </p>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black py-3 px-3 rounded-lg text-xs sm:text-sm font-black gap-2"
                  (click)="print('80mm')"
                >
                  <dt-icon name="printer" sizeClass="w-4 h-4" />
                  <span>Imprimir 80mm</span>
                </button>
                <button
                  type="button"
                  class="nb-btn bg-[#38BDF8] hover:bg-sky-300 text-black py-3 px-3 rounded-lg text-xs sm:text-sm font-black gap-2"
                  (click)="print('a4')"
                >
                  <dt-icon name="receipt" sizeClass="w-4 h-4" />
                  <span>Imprimir A4</span>
                </button>
              </div>

              <button
                type="button"
                class="nb-btn bg-white hover:bg-neutral-100 text-black w-full py-2.5 rounded-lg text-xs font-black"
                (click)="requestClose()"
              >
                Listo, cerrar
              </button>
            </div>
          } @else {
            <!-- Fast verification & delivery form -->
            <div class="space-y-4">
              <!-- ID Card Photo Preview for instant identity verification -->
              @if (intake.id_photo_id) {
                <div class="p-3 bg-[#FFFDF0] dark:bg-[#21242C] border-2 border-black rounded-lg">
                  <div class="flex items-center justify-between gap-2 mb-2">
                    <span class="text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 text-black dark:text-white">
                      <dt-icon name="id-card" sizeClass="w-4 h-4" />
                      <span>Cédula registrada al ingreso</span>
                    </span>
                    <span class="nb-badge bg-[#FFE600] text-black text-[10px] font-black">Verificar</span>
                  </div>
                  <div class="w-full max-h-40 border-2 border-black rounded overflow-hidden bg-black flex items-center justify-center">
                    <dt-intake-photo
                      [intakeId]="intake.id"
                      [photoId]="intake.id_photo_id"
                      alt="Foto de cédula del titular"
                      imgClass="w-full max-h-40 object-contain"
                    />
                  </div>
                </div>
              } @else {
                <div class="p-3 bg-[#FFE600] border-2 border-black rounded-lg text-xs font-black text-black flex items-center gap-2">
                  <dt-icon name="alert" sizeClass="w-4 h-4 shrink-0" />
                  <span>Este ingreso no tiene foto de cédula registrada.</span>
                </div>
              }

              <!-- Who picks up: Owner vs Third Party with ID -->
              <div>
                <span class="block text-xs font-black uppercase mb-1.5">¿Quién retira el celular?</span>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="nb-btn py-2.5 px-3 rounded-lg text-xs font-black gap-1.5"
                    [class.bg-[#4ADE80]]="!pickupByThirdParty"
                    [class.text-black]="!pickupByThirdParty"
                    [class.bg-white]="pickupByThirdParty"
                    (click)="pickupByThirdParty = false"
                  >
                    <dt-icon name="user-check" sizeClass="w-4 h-4" />
                    <span>El titular</span>
                  </button>
                  <button
                    type="button"
                    class="nb-btn py-2.5 px-3 rounded-lg text-xs font-black gap-1.5"
                    [class.bg-[#FFE600]]="pickupByThirdParty"
                    [class.text-black]="pickupByThirdParty"
                    [class.bg-white]="!pickupByThirdParty"
                    (click)="pickupByThirdParty = true"
                  >
                    <dt-icon name="id-card" sizeClass="w-4 h-4" />
                    <span>Tercero con cédula</span>
                  </button>
                </div>

                @if (pickupByThirdParty) {
                  <div class="mt-2.5 p-3 bg-[#FFFDF0] dark:bg-[#21242C] border-2 border-black rounded-lg space-y-2">
                    <p class="text-[11px] font-black text-black dark:text-white">
                      Confirma que presenta físicamente la cédula del titular antes de entregar.
                    </p>
                    <input
                      type="text"
                      name="pickupPersonName"
                      [(ngModel)]="pickupPersonName"
                      placeholder="Nombre de quien retira (opcional)"
                      class="nb-input w-full px-3 py-2 text-xs rounded"
                    />
                  </div>
                }
              </div>

              <!-- Optional customer details for receipt -->
              <div>
                <button
                  type="button"
                  class="text-xs font-black underline text-black dark:text-white cursor-pointer bg-transparent border-0 p-0"
                  style="min-height: auto; min-width: auto;"
                  (click)="showCustomerFields = !showCustomerFields"
                >
                  {{ showCustomerFields ? 'Ocultar datos para comprobante' : '+ Agregar / editar nombre y cédula para comprobante' }}
                </button>
                @if (showCustomerFields) {
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2">
                    <input
                      type="text"
                      name="customerName"
                      [(ngModel)]="customerName"
                      placeholder="Nombre del cliente (opcional)"
                      class="nb-input w-full px-3 py-2 text-xs rounded"
                    />
                    <input
                      type="text"
                      name="customerIdNumber"
                      [(ngModel)]="customerIdNumber"
                      placeholder="Número de cédula (opcional)"
                      class="nb-input w-full px-3 py-2 text-xs rounded font-mono"
                    />
                  </div>
                }
              </div>

              <!-- Amount Summary -->
              <div class="p-3.5 bg-[#FFE600] border-2 border-black rounded-lg nb-shadow-sm text-black">
                <div class="flex items-center justify-between text-xs font-black">
                  <span>{{ intake.billing_mode === 'review_only' ? 'Cobro solo revisión' : 'Total reparación' }}</span>
                  <span class="font-mono text-base">{{ money(intake.total_cents) }}</span>
                </div>
                @if (intake.advance_cents > 0) {
                  <div class="flex items-center justify-between text-xs font-bold mt-1">
                    <span>Abono / adelanto recibido</span>
                    <span class="font-mono">- {{ money(intake.advance_cents) }}</span>
                  </div>
                  <div class="flex items-center justify-between text-sm font-black mt-1.5 pt-1.5 border-t-2 border-black">
                    <span>{{ intake.refund_due_cents > 0 ? 'Devolver al cliente' : 'Saldo a cobrar ahora' }}</span>
                    <span class="font-mono text-lg">
                      {{ money(intake.refund_due_cents > 0 ? intake.refund_due_cents : intake.balance_due_cents) }}
                    </span>
                  </div>
                }
              </div>

              <!-- Confirm button -->
              <div class="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  class="nb-btn bg-white hover:bg-neutral-100 text-black px-4 py-2.5 rounded-lg text-xs font-black"
                  [disabled]="submitting"
                  (click)="requestClose()"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-5 py-2.5 rounded-lg text-xs sm:text-sm font-black gap-2 flex-1 sm:flex-initial"
                  [disabled]="submitting"
                  (click)="confirmDeliver()"
                >
                  <dt-icon name="check" sizeClass="w-4 h-4" />
                  <span>{{ submitting ? 'Entregando…' : 'Confirmar entrega' }}</span>
                </button>
              </div>
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class DeliverIntakeModalComponent implements OnChanges, OnDestroy {
  @Input() open = false;
  @Input() intake: ServiceIntake | null = null;
  @Input() settings: WorkshopSettings | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() delivered = new EventEmitter<ServiceIntake>();

  readonly api = inject(ApiService);
  readonly modalLock = inject(ModalLockService);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly money = money;

  pickupByThirdParty = false;
  pickupPersonName = '';
  customerName = '';
  customerIdNumber = '';
  showCustomerFields = false;
  submitting = false;
  deliveredResult: ServiceIntake | null = null;

  private locked = false;
  private activeIntakeId: number | null = null;
  private cachedSettings: WorkshopSettings | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    const openedNow = Boolean(changes['open'] && this.open && !changes['open'].previousValue);
    if (changes['open']) {
      if (this.open && !this.locked) {
        this.modalLock.lock();
        this.locked = true;
      } else if (!this.open && this.locked) {
        this.modalLock.unlock();
        this.locked = false;
        this.activeIntakeId = null;
        this.deliveredResult = null;
      }
    }
    const switchedIntake = Boolean(this.open && this.intake && this.intake.id !== this.activeIntakeId);
    // Solo reinicializar al abrir el modal o al cambiar de orden; no borrar deliveredResult cuando el padre refresca el mismo ingreso.
    if ((openedNow || switchedIntake) && this.open && this.intake) {
      this.activeIntakeId = this.intake.id;
      this.pickupByThirdParty = this.intake.pickup_by_third_party;
      this.pickupPersonName = this.intake.pickup_person_name;
      this.customerName = this.intake.customer_name;
      this.customerIdNumber = this.intake.customer_id_number;
      this.showCustomerFields = false;
      this.submitting = false;
      this.deliveredResult = null;
      if (!this.settings && !this.cachedSettings) {
        void this.api.workshopSettings().then(s => {
          this.cachedSettings = s;
        }).catch(() => undefined);
      }
    }
  }

  ngOnDestroy(): void {
    if (this.locked) {
      this.modalLock.unlock();
      this.locked = false;
    }
  }

  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.open && !this.submitting) {
      this.requestClose();
    }
  }

  requestClose(): void {
    if (this.submitting) return;
    this.closed.emit();
  }

  async confirmDeliver(): Promise<void> {
    if (!this.intake || this.submitting || this.deliveredResult) return;
    this.submitting = true;
    try {
      const updated = await this.api.deliverIntake(this.intake.id, {
        pickup_by_third_party: this.pickupByThirdParty,
        pickup_person_name: this.pickupByThirdParty ? this.pickupPersonName.trim() : '',
        customer_name: this.customerName.trim(),
        customer_id_number: this.customerIdNumber.trim(),
      });
      this.deliveredResult = updated;
      this.toast.show(`${updated.code} marcado como entregado.`, 'success');
      this.delivered.emit(updated);
    } catch (err: any) {
      this.toast.show(err?.error?.error?.message || 'No se pudo registrar la entrega.', 'error');
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  async print(format: ReceiptFormat): Promise<void> {
    const target = this.deliveredResult || this.intake;
    if (!target) return;
    let activeSettings = this.settings || this.cachedSettings;
    if (!activeSettings) {
      try {
        activeSettings = await this.api.workshopSettings();
        this.cachedSettings = activeSettings;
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
    const ok = printIntakeReceipt(target, activeSettings, format);
    if (!ok) {
      this.toast.show('No se pudo abrir el diálogo de impresión.', 'error');
    }
  }
}
