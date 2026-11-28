import { ChangeDetectorRef, Component, inject, input, model, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Device } from '../../../core/models';
import { ApiService } from '../../../core/services';
import { IconComponent } from '../../../shared/components';

@Component({
  selector: 'dt-device-compatibility-picker',
  standalone: true,
  imports: [FormsModule, IconComponent],
  host: { class: 'block' },
  template: `
    <div [class]="isNew() ? 'space-y-5' : 'space-y-4'">
      <!-- Universal Affinity Toggle -->
      <div class="p-3.5 bg-[#FFFDF0] border-2 border-black rounded-lg flex items-center justify-between gap-4">
        <div>
          <strong class="text-xs font-black block text-black">
            {{ isNew() ? 'Afinidad Universal / Insumo General' : 'Afinidad Universal' }}
          </strong>
          <p class="text-[11px] font-bold text-black/60 mt-0.5">
            {{ isNew()
              ? 'Marca si es consumible del taller (cintas, alcohol) o compatible con cualquier modelo.'
              : 'Compatible con cualquier celular o consumible general de taller.' }}
          </p>
        </div>
        <label class="relative inline-flex items-center justify-center min-h-11 shrink-0 cursor-pointer" for="part-detail-is_universal">
          <input
            id="part-detail-is_universal"
            aria-label="Compatible con todos los celulares"
            type="checkbox"
            role="switch"
            name="is_universal"
            [ngModel]="isUniversal()"
            (ngModelChange)="isUniversal.set($event)"
            class="sr-only peer"
          />
          <div class="dt-switch-track" aria-hidden="true"></div>
        </label>
      </div>

      <!-- Specific Phone Models (if not universal) -->
      @if (!isUniversal()) {
        <div class="p-3.5 bg-white border-2 border-black rounded-lg">
          <label for="part-detail-deviceQuery" class="block text-xs font-black uppercase text-black mb-1">Modelos vinculados</label>
          <p class="text-[11px] font-bold text-black/60 mb-2">
            {{ isNew() ? 'Busca y asocia los celulares compatibles.' : 'Busca y asocia celulares compatibles.' }}
          </p>

          <div class="relative mb-2">
            <input
              id="part-detail-deviceQuery"
              aria-label="Buscar celulares compatibles"
              name="deviceQuery"
              [(ngModel)]="deviceQuery"
              (ngModelChange)="searchDevicesLater()"
              placeholder="Escribe marca o modelo de celular..."
              class="nb-input w-full p-2 text-xs rounded"
              autocomplete="off"
            />
          </div>

          @if (deviceResults.length) {
            <div class="max-h-36 overflow-y-auto divide-y-2 divide-black/10 border-2 border-black rounded text-xs bg-[#F8F6EE] mb-2">
              @for (device of deviceResults; track device.id) {
                <button
                  type="button"
                  class="w-full text-left px-3 py-2 flex justify-between items-center hover:bg-[#FFE600] transition-colors"
                  (click)="toggleDevice(device)"
                >
                  <span class="font-black">{{ device.brand }} · {{ device.name }}</span>
                  <span class="nb-badge bg-white text-[10px] font-black">
                    {{ selectedIds().includes(device.id) ? 'Asociado' : '+ Agregar' }}
                  </span>
                </button>
              }
            </div>
          }

          <div class="flex flex-wrap gap-2 mt-2">
            @for (device of selectedDevices(); track device.id) {
              <div class="nb-badge bg-[#FFE600] gap-1.5 py-1 px-2.5 text-xs font-black">
                <span>{{ device.brand }} · {{ device.name }}</span>
                <button
                  type="button"
                  class="hover:text-red-600 font-black cursor-pointer leading-none flex items-center"
                  (click)="toggleDevice(device)"
                  [attr.aria-label]="'Quitar ' + device.brand + ' ' + device.name"
                >
                  <dt-icon name="close" sizeClass="w-3 h-3" />
                </button>
              </div>
            }
            @if (!selectedDevices().length) {
              <span class="text-xs font-bold text-black/50 italic">
                {{ isNew() ? 'Sin celulares asociados. Aparecerá en búsquedas generales.' : 'Sin celulares asociados.' }}
              </span>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class DeviceCompatibilityPickerComponent implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly isNew = input(false);
  readonly isUniversal = model(false);
  readonly selectedIds = model<number[]>([]);
  readonly selectedDevices = model<Device[]>([]);

  deviceQuery = '';
  deviceResults: Device[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private searchVersion = 0;
  private destroyed = false;

  ngOnDestroy(): void {
    this.destroyed = true;
    this.searchVersion++;
    if (this.timer) clearTimeout(this.timer);
  }

  searchDevicesLater(): void {
    this.searchVersion++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.searchDevices(), 250);
  }

  async searchDevices(): Promise<void> {
    const query = this.deviceQuery.trim();
    const version = ++this.searchVersion;
    if (query.length < 2) {
      this.deviceResults = [];
      this.cdr.markForCheck();
      return;
    }
    try {
      const items = (await this.api.devices(query)).items;
      if (version !== this.searchVersion || this.destroyed) return;
      this.deviceResults = items;
    } catch {
      if (version !== this.searchVersion || this.destroyed) return;
      this.deviceResults = [];
    } finally {
      if (version === this.searchVersion && !this.destroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  toggleDevice(device: Device): void {
    const ids = this.selectedIds();
    const devices = this.selectedDevices();
    if (ids.includes(device.id)) {
      this.selectedIds.set(ids.filter(id => id !== device.id));
      this.selectedDevices.set(devices.filter(item => item.id !== device.id));
    } else {
      this.selectedIds.set([...ids, device.id]);
      this.selectedDevices.set([...devices, device]);
    }
  }
}
