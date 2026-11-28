import { Component, ElementRef, HostListener, inject, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IconComponent } from '../../../shared/components';
import { CatalogOption } from '../models/part-detail.models';

@Component({
  selector: 'div[dtCatalogCombobox]',
  standalone: true,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
      <label class="block text-xs font-black uppercase text-black" [attr.for]="inputId()">{{ label() }}</label>
      <button
        type="button"
        (click)="requestCreate()"
        class="text-[11px] font-black underline text-black/80 hover:text-black dark:text-neutral-300 dark:hover:text-white flex items-center gap-1 cursor-pointer"
        [title]="createButtonTitle()"
      >
        <dt-icon name="plus" sizeClass="w-3 h-3" />
        <span>Nueva</span>
      </button>
    </div>
    <div class="relative">
      <input
        [id]="inputId()"
        [attr.aria-label]="inputAriaLabel()"
        type="text"
        [name]="inputName()"
        [ngModel]="value()"
        (ngModelChange)="onValueChange($event)"
        (focus)="open = true"
        (input)="open = true"
        (keydown.enter)="$event.preventDefault()"
        [required]="required()"
        [attr.maxlength]="maxLength()"
        [placeholder]="placeholder()"
        class="nb-input w-full p-2 pr-8 text-xs font-bold rounded"
        autocomplete="off"
      />
      <button
        type="button"
        [attr.aria-label]="toggleAriaLabel()"
        (click)="open = !open"
        tabindex="-1"
        class="dt-combobox-toggle absolute right-0 top-1/2 -translate-y-1/2 text-black/60 dark:text-neutral-400 hover:text-black dark:hover:text-white p-0.5 cursor-pointer"
      >
        <dt-icon name="chevron-down" sizeClass="w-3.5 h-3.5 transition-transform" [class.rotate-180]="open" />
      </button>
    </div>

    @if (open) {
      <div class="absolute left-0 right-0 top-full mt-1 max-h-56 overflow-y-auto nb-card rounded-md shadow-xl z-40 p-1 divide-y divide-black/10 dark:divide-white/10 bg-white dark:bg-[#1A1D24]">
        @for (opt of filteredOptions; track opt.id) {
          <button
            type="button"
            (click)="selectOption(opt.name)"
            class="w-full text-left px-3 py-2 text-xs font-bold hover:bg-[#FFE600] hover:text-black rounded transition-colors flex items-center justify-between cursor-pointer"
            [class.bg-[#FFE600]]="value() === opt.name"
            [class.text-black]="value() === opt.name"
          >
            <span>{{ opt.name }}</span>
            @if (value() === opt.name) {
              <dt-icon name="check" sizeClass="w-3.5 h-3.5" />
            }
          </button>
        }
        @if (filteredOptions.length === 0) {
          <div class="p-2.5 text-center text-xs font-bold text-black/60 dark:text-white/60">
            {{ emptyPrefix() }} "{{ value() }}"
          </div>
        }
        <div class="p-1.5 pt-2">
          <button
            type="button"
            (click)="requestCreate()"
            class="nb-btn w-full bg-[#FFE600] hover:bg-yellow-400 text-black py-1.5 px-3 text-xs font-black rounded flex items-center justify-center gap-1.5"
          >
            <dt-icon name="plus" sizeClass="w-3.5 h-3.5" />
            <span>{{ value() && !exactMatch ? 'Añadir "' + value() + '"' : createLabel() }}</span>
          </button>
        </div>
      </div>
    }
  `,
})
export class CatalogComboboxComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly label = input.required<string>();
  readonly inputId = input.required<string>();
  readonly inputName = input.required<string>();
  readonly inputAriaLabel = input.required<string>();
  readonly toggleAriaLabel = input.required<string>();
  readonly createButtonTitle = input.required<string>();
  readonly placeholder = input('');
  readonly emptyPrefix = input.required<string>();
  readonly createLabel = input.required<string>();
  readonly maxLength = input(160);
  readonly required = input(false);
  readonly options = input<CatalogOption[]>([]);

  readonly value = model('');
  readonly optionSelected = output<string>();
  readonly createRequested = output<string>();

  open = false;

  get filteredOptions(): CatalogOption[] {
    const q = (this.value() || '').trim().toLowerCase();
    if (!q) return this.options();
    return this.options().filter(opt => opt.name.toLowerCase().includes(q));
  }

  get exactMatch(): boolean {
    const q = (this.value() || '').trim().toLowerCase();
    if (!q) return true;
    return this.options().some(opt => opt.name.toLowerCase() === q);
  }

  onValueChange(next: string): void {
    this.value.set(next);
  }

  selectOption(name: string): void {
    this.value.set(name);
    this.open = false;
    this.optionSelected.emit(name);
  }

  requestCreate(): void {
    this.open = false;
    this.createRequested.emit(this.value());
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.open && !this.host.nativeElement.contains(event.target as Node)) {
      this.open = false;
    }
  }
}
