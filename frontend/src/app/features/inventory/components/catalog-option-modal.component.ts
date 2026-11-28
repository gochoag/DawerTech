import { ChangeDetectorRef, Component, inject, input, OnDestroy, OnInit, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ApiService, ModalLockService, ToastService } from '../../../core/services';
import { DialogSurfaceDirective, IconComponent } from '../../../shared/components';
import { CatalogModalKind, CatalogOption } from '../models/part-detail.models';

interface CatalogModalConfig {
  badgeText: string;
  badgeClass: string;
  title: string;
  inputId: string;
  inputName: string;
  label: string;
  ariaLabel: string;
  maxLength: number;
  placeholder: string;
  helperText: string;
  emptyError: string;
  maxLengthError: string;
  apiError: string;
  toastPrefix: string;
}

const MODAL_CONFIG: Record<CatalogModalKind, CatalogModalConfig> = {
  category: {
    badgeText: 'Catálogo',
    badgeClass: 'bg-[#FFE600]',
    title: 'Nueva Categoría de Repuesto',
    inputId: 'part-detail-newCategoryName',
    inputName: 'newCategoryName',
    label: 'Nombre de la Categoría',
    ariaLabel: 'Nombre de la categoría',
    maxLength: 80,
    placeholder: 'Ej. Placas de Carga, Micrófonos...',
    helperText: 'Quedará registrada en la base de datos para este y futuros repuestos.',
    emptyError: 'El nombre de la categoría no puede estar vacío.',
    maxLengthError: 'El nombre no puede superar los 80 caracteres.',
    apiError: 'No se pudo crear la categoría.',
    toastPrefix: 'Categoría',
  },
  variant: {
    badgeText: 'Especificación',
    badgeClass: 'bg-[#38BDF8]',
    title: 'Nueva Calidad / Variante',
    inputId: 'part-detail-newVariantName',
    inputName: 'newVariantName',
    label: 'Calidad o Variante',
    ariaLabel: 'Calidad o variante',
    maxLength: 160,
    placeholder: 'Ej. Incell FHD, Original Desarme...',
    helperText: 'Permite estandarizar la clasificación de repuestos en el taller.',
    emptyError: 'La calidad o variante no puede estar vacía.',
    maxLengthError: 'No puede superar los 160 caracteres.',
    apiError: 'No se pudo crear la variante.',
    toastPrefix: 'Calidad',
  },
};

@Component({
  selector: 'dt-catalog-option-modal',
  standalone: true,
  imports: [DialogSurfaceDirective, FormsModule, IconComponent],
  template: `
    <div
      class="dt-modal-overlay fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 animate-in fade-in"
      (click)="dismissed.emit()"
      (wheel)="$event.stopPropagation(); $event.preventDefault()"
      (touchmove)="$event.stopPropagation(); $event.preventDefault()"
    >
      <div
        dtDialogSurface
        (dtDismiss)="dismissed.emit()"
        class="bg-white dark:bg-[#1A1D24] border-[3.5px] border-black nb-shadow-xl p-6 rounded-lg max-w-md w-full relative"
        (click)="$event.stopPropagation()"
      >
        <div class="flex justify-between items-start pb-3 border-b-2 border-black dark:border-neutral-700 mb-4">
          <div>
            <div [class]="'inline-block nb-badge ' + config.badgeClass + ' text-black uppercase text-[9px] font-black mb-1'">
              {{ config.badgeText }}
            </div>
            <h3 class="font-black text-lg text-black leading-tight">{{ config.title }}</h3>
          </div>
          <button
            type="button"
            class="nb-btn bg-white hover:bg-neutral-100 text-black w-7 h-7 rounded p-0 flex items-center justify-center cursor-pointer"
            (click)="dismissed.emit()"
            aria-label="Cerrar diálogo"
          >
            <dt-icon name="close" sizeClass="w-3.5 h-3.5" />
          </button>
        </div>

        <form (ngSubmit)="save()" class="space-y-4">
          @if (error) {
            <div class="bg-red-100 border-2 border-red-500 text-red-900 text-xs font-bold p-2.5 rounded">
              {{ error }}
            </div>
          }

          <div>
            <label class="block text-xs font-black uppercase text-black mb-1" [attr.for]="config.inputId">{{ config.label }}</label>
            <input
              [id]="config.inputId"
              [attr.aria-label]="config.ariaLabel"
              type="text"
              [name]="config.inputName"
              [(ngModel)]="value"
              required
              [attr.maxlength]="config.maxLength"
              [placeholder]="config.placeholder"
              class="nb-input w-full p-2 text-xs font-bold rounded"
              autofocus
            />
            <p class="text-[11px] font-semibold text-black/60 dark:text-neutral-400 mt-1">
              {{ config.helperText }}
            </p>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-black/10 dark:border-neutral-700">
            <button
              type="button"
              (click)="dismissed.emit()"
              class="nb-btn bg-white hover:bg-neutral-100 text-black px-4 py-2 text-xs font-black rounded cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              [disabled]="loading || !value.trim()"
              class="nb-btn bg-[#FFE600] hover:bg-yellow-400 text-black px-4 py-2 text-xs font-black rounded disabled:opacity-50 cursor-pointer"
            >
              {{ loading ? 'Guardando…' : 'Crear y Seleccionar' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
})
export class CatalogOptionModalComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly modalLock = inject(ModalLockService);
  private readonly toast = inject(ToastService);

  readonly kind = input.required<CatalogModalKind>();
  readonly prefill = input('');
  readonly created = output<CatalogOption>();
  readonly dismissed = output<void>();

  value = '';
  loading = false;
  error = '';
  private locked = false;

  get config(): CatalogModalConfig {
    return MODAL_CONFIG[this.kind()];
  }

  ngOnInit(): void {
    this.value = this.prefill();
    this.modalLock.lock();
    this.locked = true;
  }

  ngOnDestroy(): void {
    if (this.locked) {
      this.locked = false;
      this.modalLock.unlock();
    }
  }

  async save(): Promise<void> {
    const name = this.value.trim();
    const cfg = this.config;
    if (!name) {
      this.error = cfg.emptyError;
      return;
    }
    if (name.length > cfg.maxLength) {
      this.error = cfg.maxLengthError;
      return;
    }
    this.loading = true;
    this.error = '';
    try {
      const option = this.kind() === 'category'
        ? await this.api.createCategory(name)
        : await this.api.createVariant(name);
      this.toast.show(`${cfg.toastPrefix} "${option.name}" creada con éxito`, 'success');
      this.created.emit(option);
    } catch {
      this.error = cfg.apiError;
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }
}
