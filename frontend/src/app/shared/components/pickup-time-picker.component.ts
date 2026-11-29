import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IconComponent } from './icon.component';

@Component({
  selector: 'dt-pickup-time-picker',
  standalone: true,
  imports: [FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      @if (!enabled) {
        <button
          type="button"
          class="nb-btn bg-white hover:bg-[#FFE600] text-black px-3 py-2 rounded-md text-xs font-black gap-1.5"
          [disabled]="disabled"
          (click)="activate()"
        >
          <dt-icon name="plus" sizeClass="w-3.5 h-3.5" />
          <span>Indicar cuándo vuelve (opcional)</span>
        </button>
      } @else {
        <div class="p-3 bg-[#FFFDF0] dark:bg-[#21242C] border-2 border-black rounded-lg space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-black uppercase">Cuándo vuelve el cliente</span>
            @if (!disabled) {
              <button
                type="button"
                class="text-xs font-black text-red-600 underline bg-transparent border-0 p-0 cursor-pointer"
                style="min-height: auto; min-width: auto;"
                (click)="deactivate()"
              >
                Quitar
              </button>
            }
          </div>

          <!-- Quick preset chips matching the rest of the forms -->
          <div class="flex flex-wrap items-center gap-1.5">
            @for (preset of presets; track preset) {
              <button
                type="button"
                class="dt-quantity-preset nb-btn px-2.5 py-1 text-xs font-black rounded"
                [class.bg-[#FFE600]]="value === preset"
                [class.text-black]="value === preset"
                [class.bg-white]="value !== preset"
                [disabled]="disabled"
                (click)="pickPreset(preset)"
              >
                {{ preset }}
              </button>
            }
          </div>

          <!-- Custom number + unit -->
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] font-black uppercase text-black/70 dark:text-gray-300">O ingresa:</span>
            <input
              type="number"
              min="1"
              step="1"
              name="pickupAmount"
              [(ngModel)]="customAmount"
              (ngModelChange)="applyCustomAmount(false)"
              (blur)="applyCustomAmount(true)"
              [disabled]="disabled"
              placeholder="Ej. 3"
              aria-label="Cantidad de tiempo"
              class="nb-input w-20 px-2.5 py-1.5 text-xs font-mono font-bold rounded"
            />
            <select
              name="pickupUnit"
              [(ngModel)]="customUnit"
              (ngModelChange)="applyCustomAmount(true)"
              [disabled]="disabled"
              aria-label="Unidad de tiempo"
              class="nb-input px-2.5 py-1.5 text-xs font-bold rounded"
            >
              <option value="horas">horas</option>
              <option value="días">días</option>
            </select>
            @if (value) {
              <span class="nb-badge bg-[#FFE600] text-black text-xs font-black">{{ value }}</span>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class PickupTimePickerComponent implements OnChanges {
  @Input() value = '';
  @Input() disabled = false;
  @Output() valueChange = new EventEmitter<string>();
  @Output() committed = new EventEmitter<string>();

  readonly presets = ['En 1 hora', 'En 2 horas', 'En 4 horas', 'Hoy tarde', 'Mañana'];
  enabled = false;
  customAmount: number | string = '';
  customUnit: 'horas' | 'días' = 'horas';

  private lastEmitted: string | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['value'] && this.value !== this.lastEmitted) {
      this.enabled = Boolean(this.value?.trim());
      this.syncCustomFromValue(this.value || '');
    }
  }

  activate(): void {
    if (this.disabled) return;
    this.enabled = true;
    if (!this.value) {
      this.pickPreset('En 1 hora');
    }
  }

  deactivate(): void {
    if (this.disabled) return;
    this.enabled = false;
    this.customAmount = '';
    this.emit('', true);
  }

  pickPreset(label: string): void {
    if (this.disabled) return;
    this.syncCustomFromValue(label);
    this.emit(label, true);
  }

  applyCustomAmount(commit = false): void {
    if (this.disabled) return;
    const n = Math.floor(Number(this.customAmount));
    if (!Number.isFinite(n) || n <= 0) return;
    const unit = n === 1 ? (this.customUnit === 'horas' ? 'hora' : 'día') : this.customUnit;
    this.emit(`En ${n} ${unit}`, commit);
  }

  private syncCustomFromValue(val: string): void {
    const match = val.trim().match(/^En\s+(\d+)\s+(hora|horas|día|días)$/i);
    if (match) {
      this.customAmount = Number(match[1]);
      this.customUnit = match[2].toLowerCase().startsWith('d') ? 'días' : 'horas';
    } else {
      this.customAmount = '';
    }
  }

  private emit(next: string, commit = false): void {
    this.lastEmitted = next;
    this.valueChange.emit(next);
    if (commit) this.committed.emit(next);
  }
}
