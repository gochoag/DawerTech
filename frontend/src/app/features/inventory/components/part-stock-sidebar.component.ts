import { ChangeDetectorRef, Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { localDate, money, Movement, Part } from '../../../core/models';
import { ApiService, ToastService } from '../../../core/services';
import { IconComponent, ImagePickerComponent } from '../../../shared/components';
import {
  buildMovementPayload,
  createEmptyMovementForm,
  MovementFormState,
  movementKindLabel,
  validateMovementForm,
} from '../models/part-detail.models';

@Component({
  selector: 'dt-part-stock-sidebar',
  standalone: true,
  imports: [FormsModule, IconComponent, ImagePickerComponent, RouterLink],
  host: { class: 'block space-y-6' },
  template: `
    <!-- Current Stock Card -->
    <div class="nb-card p-5 rounded-lg bg-[#FFE600] text-black">
      <span class="text-xs font-black uppercase tracking-wider block text-black">Existencia Actual</span>
      <div class="flex items-baseline gap-2 my-1">
        <span class="text-5xl font-black text-black font-mono">{{ part().stock }}</span>
        <span class="text-xs font-black text-black">{{ part().stock === 1 ? 'unidad' : 'unidades' }}</span>
      </div>
      <div class="flex justify-between items-center text-xs font-bold text-black pt-2 border-t-2 border-black mt-1">
        <span>Mínimo: {{ part().min_stock }} uds</span>
        <span class="font-mono font-black text-sm">{{ money(part().sale_cents) }}</span>
      </div>
    </div>

    <!-- Photo Upload Card in Edit View -->
    <div class="nb-card p-5 rounded-lg">
      <dt-image-picker
        label="Fotografía del repuesto"
        hint="PNG, JPEG o WebP hasta 15 MB"
        [previewUrl]="imageUrl()"
        (fileSelected)="photoSelected.emit($event)"
        (cleared)="photoCleared.emit()"
      />
    </div>

    <!-- Movement Register Card -->
    <div class="nb-card p-5 rounded-lg">
      <div class="pb-2 border-b-2 border-black mb-3">
        <h3 class="text-xs font-black uppercase text-black flex items-center gap-2">
          <dt-icon name="movements" sizeClass="w-4 h-4" />
          <span>Registrar Movimiento</span>
        </h3>
      </div>

      <form (ngSubmit)="saveMovement()" class="space-y-3">
        <div>
          <label class="block text-[11px] font-black uppercase text-black mb-1" for="part-detail-kind">Acción</label>
          <select id="part-detail-kind" aria-label="Tipo de movimiento" name="kind" [(ngModel)]="movement.kind" class="nb-input w-full p-2 text-xs rounded font-bold">
            <option value="entry">Entrada (+) Compra</option>
            <option value="exit">Salida (-) Uso en reparación</option>
            <option value="adjustment">Ajuste de inventario físico</option>
          </select>
        </div>

        @if (movement.kind === 'adjustment') {
          <div>
            <label class="block text-[11px] font-black uppercase text-black mb-1" for="part-detail-target">Existencia real verificada</label>
            <input id="part-detail-target" aria-label="Stock final contado" name="target" type="number" min="0" step="1" [(ngModel)]="movement.target" required class="nb-input w-full p-2 text-xs font-mono font-bold rounded" />
          </div>
        } @else {
          <div>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label class="block text-[11px] font-black uppercase text-black" for="part-detail-quantity">Cantidad</label>
              <div class="flex flex-wrap items-center gap-1">
                @for (q of quantityPresets; track q) {
                  <button
                    type="button"
                    class="nb-btn px-1.5 py-0.5 text-[9px] font-mono font-black rounded"
                    [class.bg-[#FFE600]]="movement.quantity === q"
                    [class.bg-white]="movement.quantity !== q"
                    (click)="movement.quantity = q"
                  >
                    {{ q }}
                  </button>
                }
              </div>
            </div>
            <input id="part-detail-quantity" aria-label="Cantidad" name="quantity" type="number" min="1" step="1" [(ngModel)]="movement.quantity" required class="nb-input w-full p-2 text-xs font-mono font-bold rounded" />
          </div>
        }

        <div>
          <label class="block text-[11px] font-black uppercase text-black mb-1" for="part-detail-reason">Motivo / Justificación</label>
          <input id="part-detail-reason" aria-label="Motivo del movimiento" name="reason" [(ngModel)]="movement.reason" required maxlength="255" placeholder="Reparación #1042..." class="nb-input w-full p-2 text-xs rounded" />
          <div class="flex flex-wrap gap-1 mt-1">
            @for (r of reasonPresets; track r) {
              <button
                type="button"
                class="nb-btn bg-white hover:bg-[#FFE600] px-1.5 py-0.5 text-[9px] font-bold rounded"
                (click)="movement.reason = r"
              >
                {{ r }}
              </button>
            }
          </div>
        </div>

        @if (movementError) {
          <div class="p-2.5 bg-[#FF5A5F] text-white border-2 border-black rounded text-xs font-bold">
            {{ movementError }}
          </div>
        }

        <button class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] w-full py-2 text-xs font-black rounded mt-1" type="submit" [disabled]="moving">
          {{ moving ? 'Registrando…' : 'Aplicar movimiento' }}
        </button>
      </form>
    </div>

    <!-- Recent Kardex Card -->
    <div class="nb-card p-5 rounded-lg">
      <div class="flex justify-between items-center pb-2 border-b-2 border-black mb-2">
        <h3 class="text-xs font-black uppercase text-black">Historial reciente</h3>
        <a routerLink="/movements" class="text-xs font-black hover:underline text-black">Ver todos</a>
      </div>

      <div class="divide-y-2 divide-black/10">
        @for (item of history(); track item.id) {
          <div class="py-2.5 flex justify-between items-center text-xs">
            <div>
              <strong class="font-black block">{{ movementKindLabel(item.kind) }} · {{ item.reason }}</strong>
              <span class="text-[11px] font-bold text-black/60">{{ localDate(item.created_at) }}</span>
            </div>
            <span
              class="nb-badge font-mono text-xs font-black"
              [class.bg-[#4ADE80]]="item.quantity_delta > 0"
              [class.bg-[#FF5A5F]]="item.quantity_delta < 0"
              [class.text-white]="item.quantity_delta < 0"
            >
              {{ item.quantity_delta > 0 ? '+' : '' }}{{ item.quantity_delta }}
            </span>
          </div>
        }
        @if (!history().length) {
          <p class="text-xs font-bold text-black/50 py-3 text-center">Sin movimientos aún.</p>
        }
      </div>
    </div>
  `,
})
export class PartStockSidebarComponent {
  private readonly api = inject(ApiService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly toast = inject(ToastService);

  readonly money = money;
  readonly localDate = localDate;
  readonly movementKindLabel = movementKindLabel;
  readonly quantityPresets = [1, 2, 5, 10];

  readonly part = input.required<Part>();
  readonly imageUrl = input('');
  readonly history = input<Movement[]>([]);

  readonly photoSelected = output<File>();
  readonly photoCleared = output<void>();
  readonly movementRegistered = output<number>();

  movement: MovementFormState = createEmptyMovementForm();
  moving = false;
  movementError = '';

  get reasonPresets(): string[] {
    if (this.movement.kind === 'exit') return ['Reparación', 'Garantía', 'Venta directa'];
    if (this.movement.kind === 'entry') return ['Compra distribuidor', 'Devolución'];
    return ['Recuento físico', 'Ajuste inicial'];
  }

  async saveMovement(): Promise<void> {
    this.movementError = '';
    const m = this.movement;
    const validationError = validateMovementForm(m);
    if (validationError) {
      this.movementError = validationError;
      return;
    }

    const currentPart = this.part();
    this.moving = true;
    const kindLabel = movementKindLabel(m.kind);
    try {
      await this.api.createMovement(buildMovementPayload(currentPart.id, m));
      this.movement.reason = '';
      this.toast.show(`${kindLabel} registrada correctamente`, 'success');
      this.movementRegistered.emit(currentPart.id);
    } catch {
      this.movementError = 'No se pudo registrar el movimiento.';
      this.toast.show('No se pudo registrar el movimiento', 'error');
    } finally {
      this.moving = false;
      this.cdr.markForCheck();
    }
  }
}
