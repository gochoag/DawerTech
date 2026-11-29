import { ChangeDetectorRef, Component, HostListener, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ApiService, ModalLockService, ToastService } from '../../../core/services';
import { Device, Movement, Part, PartNameMatch } from '../../../core/models';
import { ClearZeroOnFocusDirective, DialogSurfaceDirective, IconComponent, ImagePickerComponent } from '../../../shared/components';
import { CatalogComboboxComponent } from '../components/catalog-combobox.component';
import { CatalogOptionModalComponent } from '../components/catalog-option-modal.component';
import { DeviceCompatibilityPickerComponent } from '../components/device-compatibility-picker.component';
import { PartNameMatchesListComponent } from '../components/part-name-matches-list.component';
import { PartStockSidebarComponent } from '../components/part-stock-sidebar.component';
import {
  buildPartPayload,
  CatalogModalRequest,
  CatalogOption,
  createEmptyPartForm,
  extractApiErrorMessage,
  isSamePartQuality,
  PartFormState,
  partToFormState,
  validatePartForm,
} from '../models/part-detail.models';

@Component({
  standalone: true,
  imports: [
    CatalogComboboxComponent,
    CatalogOptionModalComponent,
    ClearZeroOnFocusDirective,
    DeviceCompatibilityPickerComponent,
    DialogSurfaceDirective,
    FormsModule,
    IconComponent,
    ImagePickerComponent,
    PartNameMatchesListComponent,
    PartStockSidebarComponent,
    RouterLink,
  ],
  template: `
    <!-- Top Back and Header (Centered Container) -->
    <div [class]="isNew ? 'dt-new-part-page max-w-3xl mx-auto space-y-6' : 'max-w-5xl mx-auto space-y-6'">
      <div>
        <a routerLink="/parts" class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1.5 rounded-md text-xs font-black gap-1.5 mb-3 inline-flex no-underline">
          <dt-icon name="arrow-down-left" sizeClass="w-4 h-4 rotate-45" />
          <span>Volver a repuestos</span>
        </a>
        <div>
          <div class="inline-block nb-badge bg-[#FFE600] uppercase text-[10px] tracking-wider mb-1">
            {{ isNew ? 'Alta de Catálogo' : 'Ficha Técnica' }}
          </div>
          <h1 class="text-3xl sm:text-4xl font-black text-black tracking-tight leading-none">
            {{ isNew ? 'Nuevo Repuesto' : (part?.name || 'Repuesto') }}
          </h1>
          <p class="text-xs sm:text-sm font-bold text-black/70 mt-1">
            Especificaciones, precio y compatibilidad física con celulares.
          </p>
        </div>
      </div>

      @if (loading) {
        <div class="nb-card p-12 text-center flex flex-col items-center justify-center rounded-lg">
          <div class="w-10 h-10 border-4 border-black border-t-[#FFE600] rounded-full animate-spin mb-3"></div>
          <p class="text-sm font-black">Cargando información técnica…</p>
        </div>
      }
      @else {
        <div [class]="isNew ? '' : 'grid grid-cols-1 lg:grid-cols-3 gap-6 items-start'">
          <!-- Part Form Card (Create / Edit unified) -->
          <div [class]="isNew ? 'dt-form-panel nb-card p-6 sm:p-8 rounded-lg' : 'dt-form-panel lg:col-span-2 nb-card p-5 sm:p-6 rounded-lg'">
            <div [class]="isNew ? 'pb-3 border-b-2 border-black mb-5' : 'pb-3 border-b-2 border-black mb-4'">
              <h2 class="text-base font-black uppercase text-black">
                {{ isNew ? 'Datos del nuevo repuesto' : 'Datos del repuesto' }}
              </h2>
            </div>

            <form (ngSubmit)="save()" [class]="isNew ? 'space-y-5' : 'space-y-4'">
              <div [class]="isNew ? 'dt-part-fields grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4' : 'dt-part-fields grid grid-cols-1 sm:grid-cols-2 gap-4'">
                <!-- SKU -->
                <div [class]="isNew ? 'xl:col-span-2' : ''">
                  <div class="flex items-center justify-between mb-1 gap-2">
                    <label class="block text-xs font-black uppercase text-black" for="part-detail-sku">
                      Código SKU
                      @if (isNew) {
                        <span class="text-[10px] font-bold text-black/50 lowercase ml-1">(opcional)</span>
                      }
                    </label>
                    @if (isNew) {
                      <button
                        type="button"
                        class="dt-action-secondary nb-btn bg-[#FFE600] hover:bg-[#FFD700] px-2 py-0.5 text-[10px] font-black rounded gap-1"
                        (click)="generateSku()"
                        [disabled]="generatingSku"
                        title="Sugerir SKU según categoría y nombre"
                      >
                        <dt-icon name="sparkles" sizeClass="w-3 h-3" />
                        <span>{{ generatingSku ? 'Generando…' : 'Autogenerar' }}</span>
                      </button>
                    } @else if (form.sku) {
                      <button
                        type="button"
                        class="dt-action-secondary nb-btn bg-white hover:bg-[#FFE600] px-1.5 py-0.5 text-[10px] font-mono font-black rounded gap-1"
                        (click)="copySku(form.sku)"
                        title="Copiar SKU"
                      >
                        <dt-icon name="copy" sizeClass="w-3 h-3" />
                        <span>Copiar</span>
                      </button>
                    }
                  </div>
                  <input
                    id="part-detail-sku"
                    aria-label="Código SKU"
                    name="sku"
                    [(ngModel)]="form.sku"
                    maxlength="64"
                    [attr.placeholder]="isNew ? 'Dejar vacío para autogenerar' : null"
                    class="nb-input w-full p-2 text-xs font-mono font-bold rounded"
                  />
                  @if (isNew) {
                    <p class="text-[10px] font-bold text-black/50 mt-1">
                      Se generará automáticamente si lo dejas en blanco.
                    </p>
                  }
                </div>

                <!-- Category Combobox -->
                <div
                  dtCatalogCombobox
                  [class]="isNew ? 'category-combobox-wrapper relative xl:col-span-2' : 'category-combobox-wrapper relative'"
                  label="Categoría"
                  inputId="part-detail-category"
                  inputName="category"
                  inputAriaLabel="Categoría"
                  toggleAriaLabel="Mostrar categorías"
                  createButtonTitle="Crear nueva categoría"
                  placeholder="Selecciona o escribe categoría..."
                  emptyPrefix="No existe la categoría"
                  createLabel="Crear nueva categoría"
                  [maxLength]="80"
                  [required]="true"
                  [options]="availableCategories"
                  [(value)]="form.category"
                  (optionSelected)="onCategorySelected()"
                  (createRequested)="openNewCategoryModal($event)"
                ></div>

                <!-- Name -->
                <div [class]="isNew ? 'sm:col-span-2 xl:col-span-4' : 'sm:col-span-2'">
                  <label class="block text-xs font-black uppercase text-black mb-1" for="part-detail-name">Nombre comercial</label>
                  <input
                    id="part-detail-name"
                    aria-label="Nombre comercial"
                    name="name"
                    [(ngModel)]="form.name"
                    (ngModelChange)="isNew && nameChanged()"
                    [attr.aria-describedby]="isNew ? 'part-name-feedback' : null"
                    required
                    maxlength="160"
                    [attr.placeholder]="isNew ? 'Ej. Pantalla OLED Incell' : null"
                    class="nb-input w-full p-2 text-xs font-bold rounded"
                  />
                  @if (isNew) {
                    <div id="part-name-feedback" class="mt-2" aria-live="polite">
                      @if (checkingName) { <p class="text-xs font-bold">Revisando nombres existentes…</p> }
                      @if (nameMatchesTotal) {
                        <section class="border-2 border-black bg-[#FFFDF0] rounded-md p-3 space-y-2" aria-label="Repuestos con el mismo nombre">
                          <strong class="block text-sm font-black">Ya hay {{ nameMatchesTotal }} {{ nameMatchesTotal === 1 ? 'repuesto' : 'repuestos' }} con este nombre</strong>
                          <p class="text-xs font-bold">Revisa la calidad y el registro existente. Puedes crear otro si corresponde a una referencia distinta.</p>
                          <dt-part-name-matches-list
                            [matches]="nameMatches"
                            [total]="nameMatchesTotal"
                            [currentVariant]="form.variant"
                            [loading]="checkingName"
                            (partOpened)="closeDuplicateConfirm()"
                            (loadMore)="refreshNameMatches(nameMatchesPage + 1)"
                          />
                        </section>
                      }
                      @if (nameCheckError) {
                        <p class="text-xs font-bold">{{ nameCheckError }}</p>
                        <button type="button" class="nb-btn bg-white px-3 py-1 text-xs rounded mt-2" (click)="refreshNameMatches()">Reintentar revisión</button>
                      }
                    </div>
                  }
                </div>

                <!-- Variant Combobox -->
                <div
                  dtCatalogCombobox
                  [class]="isNew ? 'variant-combobox-wrapper relative xl:col-span-2' : 'variant-combobox-wrapper relative'"
                  label="Variante / Calidad"
                  inputId="part-detail-variant"
                  inputName="variant"
                  inputAriaLabel="Variante o calidad"
                  toggleAriaLabel="Mostrar variantes"
                  createButtonTitle="Crear nueva calidad o variante"
                  placeholder="Selecciona o escribe calidad (Original, OLED, etc)..."
                  emptyPrefix="No existe la calidad"
                  createLabel="Crear nueva calidad / variante"
                  [maxLength]="160"
                  [required]="false"
                  [options]="availableVariants"
                  [(value)]="form.variant"
                  (createRequested)="openNewVariantModal($event)"
                ></div>

                <!-- Purchase Price -->
                <div>
                  <label class="block text-xs font-black uppercase text-black mb-1" for="part-detail-purchase">Precio Compra (USD)</label>
                  <input
                    id="part-detail-purchase"
                    aria-label="Precio de compra (USD)"
                    name="purchase"
                    type="number"
                    min="0"
                    step="0.01"
                    dtClearZero
                    [(ngModel)]="form.purchase"
                    required
                    class="nb-input w-full p-2 text-xs font-mono font-bold rounded"
                  />
                </div>

                <!-- Sale Price -->
                <div>
                  <label class="block text-xs font-black uppercase text-black mb-1" for="part-detail-sale">Precio Venta (USD)</label>
                  <input
                    id="part-detail-sale"
                    aria-label="Precio de venta (USD)"
                    name="sale"
                    type="number"
                    min="0"
                    step="0.01"
                    dtClearZero
                    [(ngModel)]="form.sale"
                    required
                    class="nb-input w-full p-2 text-xs font-mono font-bold rounded"
                  />
                </div>

                <!-- Initial Stock (creation only, shown first on the left) -->
                @if (isNew) {
                  <div class="xl:col-span-2">
                    <label class="block text-xs font-black uppercase text-black mb-1" for="part-detail-initial">¿Cuántos tienes?</label>
                    <input
                      id="part-detail-initial"
                      aria-label="¿Cuántos tienes?"
                      name="initial"
                      type="number"
                      min="0"
                      step="1"
                      dtClearZero
                      [(ngModel)]="form.initial"
                      required
                      class="nb-input w-full p-2 text-xs font-mono font-bold rounded"
                    />
                  </div>
                }

                <!-- Minimum Stock Alert (shown on the right) -->
                <div [class]="isNew ? 'xl:col-span-2' : ''">
                  <label class="block text-xs font-black uppercase text-black mb-1" for="part-detail-minimum">Avisar cuando queden</label>
                  <input
                    id="part-detail-minimum"
                    aria-label="Avisar cuando queden"
                    name="minimum"
                    type="number"
                    min="0"
                    step="1"
                    dtClearZero
                    [(ngModel)]="form.minimum"
                    required
                    class="nb-input w-full p-2 text-xs font-mono font-bold rounded"
                  />
                </div>
              </div>

              <!-- Photo Upload Block on Creation -->
              @if (isNew) {
                <div class="p-4 bg-[#FFFDF0] dark:bg-[#1E2028] border-2 border-black rounded-lg">
                  <dt-image-picker
                    label="Fotografía del repuesto (opcional)"
                    hint="PNG, JPEG o WebP hasta 15 MB. Se subirá al crear el repuesto."
                    [previewUrl]="selectedPhotoPreview"
                    (fileSelected)="onPhotoFileSelected($event)"
                    (cleared)="clearSelectedPhoto()"
                  />
                </div>
              }

              <!-- Compatibility Picker -->
              <dt-device-compatibility-picker
                [isNew]="isNew"
                [(isUniversal)]="form.is_universal"
                [(selectedIds)]="selectedIds"
                [(selectedDevices)]="selectedDevices"
              />

              @if (error) {
                <div class="p-3 bg-[#FF5A5F] text-white border-2 border-black rounded text-xs font-bold">
                  {{ error }}
                </div>
              }
              @if (!isNew && success) {
                <div class="p-3 bg-[#4ADE80] text-black border-2 border-black rounded text-xs font-black">
                  {{ success }}
                </div>
              }

              <!-- Actions -->
              <div class="flex justify-end gap-3 pt-3 border-t-2 border-black/15">
                <a routerLink="/parts" class="nb-btn bg-white hover:bg-neutral-100 px-4 py-2 text-xs font-black rounded text-black no-underline">
                  Cancelar
                </a>
                <button
                  [class]="isNew ? 'nb-btn bg-[#FFE600] hover:bg-[#FFD700] px-6 py-2 text-xs font-black rounded' : 'nb-btn bg-[#FFE600] hover:bg-[#FFD700] px-5 py-2 text-xs font-black rounded'"
                  type="submit"
                  [disabled]="saving"
                >
                  {{ saving ? 'Guardando…' : (isNew ? 'Crear repuesto' : 'Guardar modificaciones') }}
                </button>
              </div>
            </form>
          </div>

          <!-- Right Column: Stock Card, Movement Card, Photo Card & Kardex (edit only) -->
          @if (!isNew) {
            <div class="space-y-6">
              @if (part) {
                <dt-part-stock-sidebar
                  [part]="part"
                  [imageUrl]="imageUrl"
                  [history]="history"
                  (photoSelected)="uploadDirectPhoto($event)"
                  (photoCleared)="removeCurrentPhoto()"
                  (movementRegistered)="onMovementRegistered($event)"
                />
              }
            </div>
          }
        </div>
      }
    </div>

    @if (showDuplicateConfirm) {
      <div class="dt-modal-overlay fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
        (click)="closeDuplicateConfirm()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()">
        <div dtDialogSurface (dtDismiss)="closeDuplicateConfirm()"
          class="nb-card bg-white rounded-lg p-5 max-w-xl w-full" (click)="$event.stopPropagation()">
          <div class="flex items-start justify-between gap-3 mb-3">
            <h2 class="text-xl font-black">{{ nameMatchesTotal ? 'Este nombre ya está registrado' : 'No se pudo revisar el nombre' }}</h2>
            <button type="button" class="nb-btn bg-white rounded px-2" aria-label="Cerrar revisión" (click)="closeDuplicateConfirm()"><dt-icon name="close" sizeClass="w-4 h-4" /></button>
          </div>
          <p class="text-sm font-bold mb-3">{{ nameMatchesTotal ? 'Puedes abrir un registro existente o crear otro repuesto, por ejemplo de otra calidad.' : 'La revisión no está disponible. Puedes volver al formulario o continuar creando el repuesto.' }}</p>
          <p class="text-sm font-bold mb-3">Nuevo: {{ form.name }} · {{ form.variant || 'Sin calidad indicada' }}</p>
          <dt-part-name-matches-list
            [matches]="nameMatches"
            [total]="nameMatchesTotal"
            [currentVariant]="form.variant"
            [loading]="checkingName"
            (partOpened)="closeDuplicateConfirm()"
            (loadMore)="refreshNameMatches(nameMatchesPage + 1)"
          />
          <div class="flex flex-wrap justify-end gap-3 mt-4">
            <button type="button" class="nb-btn bg-white px-3 py-2 text-xs rounded" (click)="closeDuplicateConfirm()">Volver al formulario</button>
            <button type="button" class="nb-btn bg-[#FFE600] px-3 py-2 text-xs rounded" (click)="confirmDuplicateCreation()">{{ nameMatchesTotal ? 'Crear otro repuesto' : 'Crear de todos modos' }}</button>
          </div>
        </div>
      </div>
    }

    @if (catalogModal; as modal) {
      <dt-catalog-option-modal
        [kind]="modal.kind"
        [prefill]="modal.prefill"
        (created)="onCatalogOptionCreated($event)"
        (dismissed)="closeCatalogModal()"
      />
    }
  `,
})
export class PartDetailComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly modalLock = inject(ModalLockService);

  isNew = true;
  loading = false;
  saving = false;
  generatingSku = false;
  error = '';
  success = '';
  part: Part | null = null;
  form: PartFormState = createEmptyPartForm();
  selectedIds: number[] = [];
  selectedDevices: Device[] = [];
  history: Movement[] = [];
  imageUrl = '';

  selectedPhotoFile: File | null = null;
  selectedPhotoPreview: string | null = null;

  nameMatches: PartNameMatch[] = [];
  nameMatchesTotal = 0;
  nameMatchesPage = 1;
  checkingName = false;
  nameCheckError = '';
  showDuplicateConfirm = false;
  private nameTimer: ReturnType<typeof setTimeout> | null = null;
  private nameCheckVersion = 0;
  private destroyed = false;

  availableCategories: CatalogOption[] = [];
  availableVariants: CatalogOption[] = [];
  catalogModal: CatalogModalRequest | null = null;

  onCategorySelected(): void {
    if (this.isNew && !this.form.sku && this.form.name.trim()) {
      void this.generateSkuSilently();
    }
  }

  openNewCategoryModal(prefill = ''): void {
    this.catalogModal = { kind: 'category', prefill: prefill || this.form.category || '' };
  }

  openNewVariantModal(prefill = ''): void {
    this.catalogModal = { kind: 'variant', prefill: prefill || this.form.variant || '' };
  }

  closeCatalogModal(): void {
    this.catalogModal = null;
  }

  onCatalogOptionCreated(created: CatalogOption): void {
    const kind = this.catalogModal?.kind;
    this.catalogModal = null;
    if (kind === 'category') {
      if (!this.availableCategories.some(c => c.id === created.id)) {
        this.availableCategories = [...this.availableCategories, created].sort((a, b) => a.name.localeCompare(b.name));
      }
      this.form.category = created.name;
      if (this.isNew && !this.form.sku && this.form.name.trim()) {
        void this.generateSkuSilently();
      }
    } else if (kind === 'variant') {
      if (!this.availableVariants.some(v => v.id === created.id)) {
        this.availableVariants = [...this.availableVariants, created].sort((a, b) => a.name.localeCompare(b.name));
      }
      this.form.variant = created.name;
    }
    this.cdr.markForCheck();
  }

  private async generateSkuSilently(): Promise<void> {
    try {
      this.form.sku = await this.api.suggestSku(this.form.category.trim(), this.form.name.trim());
      this.cdr.markForCheck();
    } catch {
      // Ignore
    }
  }

  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.showDuplicateConfirm) {
      this.closeDuplicateConfirm();
    } else if (this.catalogModal) {
      this.closeCatalogModal();
    }
  }

  private routeSub: { unsubscribe(): void } | null = null;
  private activePartId: number | null = null;
  private initializedRoute = false;

  async ngOnInit(): Promise<void> {
    void this.loadCatalogMeta();
    if (this.route.paramMap) {
      this.routeSub = this.route.paramMap.subscribe(params => {
        this.applyRouteId(Number(params.get('id')));
      });
    } else {
      this.applyRouteId(Number(this.route.snapshot.paramMap.get('id')));
    }
  }

  private applyRouteId(id: number): void {
    const nextId = Number.isFinite(id) && id > 0 ? id : null;
    if (this.initializedRoute && nextId === this.activePartId) return;
    this.initializedRoute = true;
    this.activePartId = nextId;
    this.isNew = nextId === null;
    this.error = '';
    this.success = '';
    this.closeDuplicateConfirm();
    this.catalogModal = null;
    this.nameCheckVersion++;
    if (this.nameTimer) clearTimeout(this.nameTimer);
    this.nameMatches = [];
    this.nameMatchesTotal = 0;
    this.nameMatchesPage = 1;
    this.nameCheckError = '';
    this.checkingName = false;
    this.clearSelectedPhoto();

    if (nextId !== null) {
      void this.load(nextId);
    } else {
      this.part = null;
      this.form = createEmptyPartForm();
      this.selectedIds = [];
      this.selectedDevices = [];
      this.history = [];
      if (this.imageUrl) {
        URL.revokeObjectURL(this.imageUrl);
        this.imageUrl = '';
      }
      this.cdr.markForCheck();
    }
  }

  async loadCatalogMeta(): Promise<void> {
    try {
      const [cats, vars] = await Promise.all([
        this.api.categories(),
        this.api.variants(),
      ]);
      this.availableCategories = cats;
      this.availableVariants = vars;
      this.cdr.markForCheck();
    } catch {
      // Fallback
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.routeSub?.unsubscribe();
    this.nameCheckVersion++;
    if (this.nameTimer) clearTimeout(this.nameTimer);
    this.closeDuplicateConfirm();
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    if (this.selectedPhotoPreview) URL.revokeObjectURL(this.selectedPhotoPreview);
  }

  onPhotoFileSelected(file: File): void {
    this.selectedPhotoFile = file;
    if (this.selectedPhotoPreview) URL.revokeObjectURL(this.selectedPhotoPreview);
    this.selectedPhotoPreview = URL.createObjectURL(file);
    this.cdr.markForCheck();
  }

  clearSelectedPhoto(): void {
    if (this.selectedPhotoPreview) URL.revokeObjectURL(this.selectedPhotoPreview);
    this.selectedPhotoPreview = null;
    this.selectedPhotoFile = null;
    this.cdr.markForCheck();
  }

  async load(id: number): Promise<void> {
    this.loading = true;
    try {
      this.part = await this.api.part(id);
      const p = this.part;
      this.form = partToFormState(p);
      this.selectedIds = [...p.device_ids];
      await Promise.all([this.loadSelected(), this.loadHistory(), this.loadImage()]);
    } catch {
      this.error = 'No se pudo cargar la ficha del repuesto.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  private async loadSelected(): Promise<void> {
    if (!this.selectedIds.length) {
      this.selectedDevices = [];
      return;
    }
    this.selectedDevices = (await this.api.devicesByIds(this.selectedIds)).items;
  }

  async generateSku(): Promise<void> {
    if (!this.form.category.trim() && !this.form.name.trim()) {
      this.toast.show('Escribe al menos la categoría o nombre para sugerir el código', 'info');
      return;
    }
    this.generatingSku = true;
    try {
      this.form.sku = await this.api.suggestSku(this.form.category.trim(), this.form.name.trim());
      this.toast.show(`Código SKU sugerido: ${this.form.sku}`, 'info');
    } catch {
      this.toast.show('No se pudo generar el SKU en el servidor', 'error');
    } finally {
      this.generatingSku = false;
      this.cdr.markForCheck();
    }
  }

  nameChanged(): void {
    this.nameCheckVersion++;
    if (this.nameTimer) clearTimeout(this.nameTimer);
    this.nameMatches = [];
    this.nameMatchesTotal = 0;
    this.nameCheckError = '';
    this.checkingName = false;
    if (this.form.name.trim()) this.nameTimer = setTimeout(() => void this.refreshNameMatches(), 350);
  }

  async refreshNameMatches(page = 1): Promise<boolean> {
    if (this.nameTimer) clearTimeout(this.nameTimer);
    const name = this.form.name.trim();
    const version = ++this.nameCheckVersion;
    if (!name || this.destroyed) return false;
    this.checkingName = true;
    this.nameCheckError = '';
    this.cdr.markForCheck();
    try {
      const result = await this.api.partNameMatches(name, page, this.part?.id);
      if (version !== this.nameCheckVersion || this.destroyed) return false;
      this.nameMatches = page === 1 ? result.items : [...this.nameMatches, ...result.items];
      this.nameMatchesTotal = result.total;
      this.nameMatchesPage = page;
      return true;
    } catch {
      if (version === this.nameCheckVersion && !this.destroyed) this.nameCheckError = 'No se pudo revisar si hay repuestos con este nombre.';
      return false;
    } finally {
      if (version === this.nameCheckVersion && !this.destroyed) {
        this.checkingName = false;
        this.cdr.markForCheck();
      }
    }
  }

  sameQuality(match: PartNameMatch): boolean {
    return isSamePartQuality(this.form.variant, match.variant);
  }

  closeDuplicateConfirm(): void {
    if (!this.showDuplicateConfirm) return;
    this.showDuplicateConfirm = false;
    this.modalLock.unlock();
  }

  async confirmDuplicateCreation(): Promise<void> {
    this.closeDuplicateConfirm();
    await this.save(true);
  }

  async save(duplicateReviewed = false): Promise<void> {
    if (this.saving) return;
    this.error = '';
    this.success = '';
    const f = { ...this.form };
    const validationError = validatePartForm(f);
    if (validationError) {
      this.error = validationError;
      return;
    }

    this.saving = true;
    try {
      if (!this.part && !duplicateReviewed) {
        const checked = await this.refreshNameMatches();
        if (this.destroyed) return;
        if (JSON.stringify(f) !== JSON.stringify(this.form)) {
          this.toast.show('El formulario cambió durante la revisión. Comprueba los datos y vuelve a guardar.', 'info');
          return;
        }
        if (this.nameMatchesTotal || !checked) {
          this.showDuplicateConfirm = true;
          this.modalLock.lock();
          return;
        }
      }
      let skuToSave = f.sku.trim();
      if (!skuToSave && this.isNew) {
        try {
          skuToSave = await this.api.suggestSku(f.category.trim(), f.name.trim());
          this.form.sku = skuToSave;
        } catch {
          skuToSave = '';
        }
      }

      const data = buildPartPayload(f, skuToSave, this.selectedIds);

      if (this.part) {
        this.part = await this.api.updatePart(this.part.id, data);
        this.success = 'Cambios guardados con éxito.';
        this.toast.show('Cambios guardados con éxito', 'success');
      } else {
        const created = await this.api.createPart({ ...data, initial_stock: f.initial });
        if (this.selectedPhotoFile) {
          try {
            await this.api.uploadImage(created.id, this.selectedPhotoFile);
          } catch {
            this.toast.show('Repuesto creado, pero falló la subida de fotografía', 'info');
          }
        }
        await this.router.navigate(['/parts', created.id]);
        this.isNew = false;
        await this.load(created.id);
        this.success = 'Repuesto creado correctamente.';
        this.toast.show(`Repuesto creado con SKU ${created.sku}`, 'success');
      }
    } catch (error) {
      this.error = extractApiErrorMessage(error, 'No se pudo guardar el repuesto. Revisa los datos e intenta nuevamente.');
      this.toast.show('Error al guardar el repuesto', 'error');
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  async copySku(sku: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(sku);
      this.toast.show(`SKU "${sku}" copiado al portapapeles`, 'success');
    } catch {
      this.toast.show('No se pudo copiar el SKU', 'error');
    }
  }

  onMovementRegistered(partId: number): void {
    void this.load(partId);
  }

  private async loadHistory(): Promise<void> {
    if (this.part) {
      this.history = (await this.api.movements(this.part.id)).items.slice(0, 5);
    }
  }

  private async loadImage(): Promise<void> {
    if (!this.part?.has_image) {
      if (this.imageUrl) {
        URL.revokeObjectURL(this.imageUrl);
        this.imageUrl = '';
      }
      return;
    }
    try {
      const blob = await this.api.image(this.part.id);
      if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
      this.imageUrl = URL.createObjectURL(blob);
    } catch {
      if (this.imageUrl) {
        URL.revokeObjectURL(this.imageUrl);
        this.imageUrl = '';
      }
    }
  }

  async uploadDirectPhoto(file: File): Promise<void> {
    if (!this.part) return;
    this.error = '';
    try {
      await this.api.uploadImage(this.part.id, file);
      this.part.has_image = true;
      await this.loadImage();
      this.success = 'Fotografía guardada.';
      this.toast.show('Fotografía actualizada', 'success');
    } catch {
      this.error = 'No se pudo subir la fotografía.';
      this.toast.show('Error al subir la fotografía', 'error');
    } finally {
      this.cdr.markForCheck();
    }
  }

  async removeCurrentPhoto(): Promise<void> {
    if (!this.part) {
      if (this.imageUrl) {
        URL.revokeObjectURL(this.imageUrl);
        this.imageUrl = '';
      }
      this.cdr.markForCheck();
      return;
    }
    this.error = '';
    try {
      await this.api.deleteImage(this.part.id);
      this.part.has_image = false;
      if (this.imageUrl) {
        URL.revokeObjectURL(this.imageUrl);
        this.imageUrl = '';
      }
      this.success = 'Fotografía eliminada.';
      this.toast.show('Fotografía eliminada', 'success');
    } catch {
      this.error = 'No se pudo eliminar la fotografía.';
      this.toast.show('Error al eliminar la fotografía', 'error');
    } finally {
      this.cdr.markForCheck();
    }
  }
}
