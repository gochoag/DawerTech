import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ApiService, Dashboard, ModalLockService, ToastService } from '../../../core/services';
import { localDate, Part } from '../../../core/models';
import { DialogSurfaceDirective, IconComponent } from '../../../shared/components';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, IconComponent, DialogSurfaceDirective],
  template: `
    <!-- Header Section -->
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
      <div>
        <div class="inline-block nb-badge bg-[#FFE600] uppercase text-[10px] tracking-wider mb-1">
          Taller de Reparación
        </div>
        <h1 class="text-3xl sm:text-4xl font-black text-black tracking-tight leading-none">
          Panel de Control
        </h1>
        <p class="text-xs sm:text-sm font-bold text-black/70 mt-1">
          Inventario físico, piezas en stock y movimientos de mostrador.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a routerLink="/intakes/new" class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-4 py-2 rounded-md text-xs sm:text-sm font-black gap-2">
          <dt-icon name="wrench" sizeClass="w-4 h-4" />
          <span>Nuevo ingreso</span>
        </a>
        <a routerLink="/parts/new" class="nb-btn bg-white hover:bg-[#FFE600] text-black px-4 py-2 rounded-md text-xs sm:text-sm font-black gap-2">
          <dt-icon name="plus" sizeClass="w-4 h-4" />
          <span>Añadir repuesto</span>
        </a>
      </div>
    </div>

    @if (loading) {
      <div class="nb-card p-12 text-center flex flex-col items-center justify-center rounded-lg">
        <div class="w-10 h-10 border-4 border-black border-t-[#FFE600] rounded-full animate-spin mb-3"></div>
        <p class="text-sm font-black">Cargando inventario del taller…</p>
      </div>
    }
    @else if (error) {
      <div class="p-4 bg-[#FF5A5F] text-white border-[2.5px] border-black nb-shadow rounded-lg text-xs font-bold flex items-center justify-between gap-3 mb-6">
        <div class="flex items-center gap-2">
          <dt-icon name="alert" sizeClass="w-5 h-5" />
          <span>{{ error }}</span>
        </div>
        <button class="nb-btn bg-white text-black px-3 py-1 text-xs font-black rounded" (click)="load()">
          Reintentar
        </button>
      </div>
    }
    @else if (data) {
      <!-- Neobrutalist Stat Cards Grid -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <!-- Stat 0: Equipos en taller -->
        <a routerLink="/intakes" class="bg-[#4ADE80] border-[2.5px] border-black nb-shadow p-5 rounded-lg flex items-center justify-between text-black no-underline hover:-translate-y-0.5 transition-transform">
          <div>
            <span class="text-xs font-black uppercase tracking-wider block text-black">Equipos en Taller</span>
            <span class="text-4xl font-black text-black tracking-tight block mt-1 font-mono">{{ data.active_intakes_count }}</span>
            <span class="text-xs font-black uppercase tracking-wide block mt-1 text-black">
              {{ data.ready_intakes_count }} listos para retirar
            </span>
          </div>
          <div class="w-14 h-14 bg-white border-2 border-black rounded-lg flex items-center justify-center nb-shadow-sm shrink-0">
            <dt-icon name="wrench" sizeClass="w-7 h-7 text-black" />
          </div>
        </a>

        <!-- Stat 1: Referencias Activas -->
        <div class="bg-[#FFE600] border-[2.5px] border-black nb-shadow p-5 rounded-lg flex items-center justify-between">
          <div>
            <span class="text-xs font-black uppercase tracking-wider block text-black">Referencias Activas</span>
            <span class="text-4xl font-black text-black tracking-tight block mt-1 font-mono">{{ data.part_count }}</span>
            <span class="text-xs font-black uppercase tracking-wide block mt-1 text-black">modelos catalogados</span>
          </div>
          <div class="w-14 h-14 bg-white border-2 border-black rounded-lg flex items-center justify-center nb-shadow-sm shrink-0">
            <dt-icon name="box" sizeClass="w-7 h-7 text-black" />
          </div>
        </div>

        <!-- Stat 2: Unidades Disponibles -->
        <div class="bg-[#38BDF8] border-[2.5px] border-black nb-shadow p-5 rounded-lg flex items-center justify-between">
          <div>
            <span class="text-xs font-black uppercase tracking-wider block text-black">Existencias Totales</span>
            <span class="text-4xl font-black text-black tracking-tight block mt-1 font-mono">{{ data.unit_count }}</span>
            <span class="text-xs font-black uppercase tracking-wide block mt-1 text-black">unidades en estantes</span>
          </div>
          <div class="w-14 h-14 bg-white border-2 border-black rounded-lg flex items-center justify-center nb-shadow-sm shrink-0">
            <dt-icon name="kardex" sizeClass="w-7 h-7 text-black" />
          </div>
        </div>

        <!-- Stat 3: Stock Crítico -->
        <div class="bg-[#F87171] border-[2.5px] border-black nb-shadow p-5 rounded-lg flex items-center justify-between">
          <div>
            <span class="text-xs font-black uppercase tracking-wider block text-black">Stock Crítico</span>
            <span class="text-4xl font-black text-black tracking-tight block mt-1 font-mono">{{ data.low_stock_count }}</span>
            <span class="text-xs font-black uppercase tracking-wide block mt-1 text-black">por reponer con urgencia</span>
          </div>
          <div class="w-14 h-14 bg-white border-2 border-black rounded-lg flex items-center justify-center nb-shadow-sm shrink-0">
            <dt-icon name="alert" sizeClass="w-7 h-7 text-black" />
          </div>
        </div>
      </div>

      <!-- Detail Columns: Low Stock & Recent Activity -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <!-- Low Stock Alerts -->
        <div class="nb-card rounded-lg overflow-hidden">
          <div class="p-4 bg-black text-white flex justify-between items-center border-b-[2.5px] border-black">
            <div class="flex items-center gap-2">
              <span class="w-3 h-3 bg-[#FF5A5F] border border-white rounded-full"></span>
              <h2 class="text-sm font-black uppercase tracking-wider">Bajo stock mínimo</h2>
            </div>
            <a routerLink="/parts" class="nb-btn bg-[#FFE600] text-black text-xs font-black px-2.5 py-1 rounded">
              Ver catálogo
            </a>
          </div>

          <div class="p-4">
            @if (!data.low_stock.length) {
              <div class="py-10 text-center">
                <div class="w-12 h-12 bg-[#4ADE80] border-2 border-black rounded-full flex items-center justify-center mx-auto mb-2 nb-shadow-sm">
                  <dt-icon name="check" sizeClass="w-6 h-6 text-black" />
                </div>
                <strong class="text-sm font-black block">Todo en orden</strong>
                <p class="text-xs font-semibold text-black/60 mt-1">Ninguna pieza está por debajo del stock mínimo configurado.</p>
              </div>
            }
            @else {
              <div class="divide-y-2 divide-black/10">
                @for (part of data.low_stock; track part.id) {
                  <div class="flex items-center justify-between gap-2 py-3 px-2 hover:bg-[#FFFDF0] rounded transition-colors">
                    <a [routerLink]="['/parts', part.id]" class="flex items-center gap-3 min-w-0 flex-1 group text-black no-underline">
                      <div class="w-9 h-9 bg-white border-2 border-black rounded flex items-center justify-center font-mono font-black text-xs group-hover:bg-[#FFE600] transition-colors nb-shadow-sm shrink-0">
                        {{ part.sku.slice(0, 2) }}
                      </div>
                      <div class="min-w-0">
                        <strong class="text-xs font-black block group-hover:underline truncate">{{ part.name }}</strong>
                        <span class="text-[11px] font-mono font-bold text-black/60 block truncate">
                          {{ part.sku }} · mín. {{ part.min_stock }}
                        </span>
                      </div>
                    </a>
                    <div class="flex items-center gap-2 shrink-0">
                      <span class="nb-badge bg-[#FF5A5F] text-white font-mono text-xs">
                        {{ part.stock }} uds
                      </span>
                      <button
                        type="button"
                        class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-2.5 py-1 text-xs font-black rounded gap-1"
                        (click)="openRestock(part)"
                        [attr.aria-label]="'Reponer stock de ' + part.name"
                        title="Reponer stock"
                      >
                        <dt-icon name="plus" sizeClass="w-3.5 h-3.5" />
                        <span class="hidden sm:inline">Reponer</span>
                      </button>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        </div>

        <!-- Recent Kardex Activity -->
        <div class="nb-card rounded-lg overflow-hidden">
          <div class="p-4 bg-black text-white flex justify-between items-center border-b-[2.5px] border-black">
            <div class="flex items-center gap-2">
              <span class="w-3 h-3 bg-[#38BDF8] border border-white rounded-full"></span>
              <h2 class="text-sm font-black uppercase tracking-wider">Últimos movimientos</h2>
            </div>
            <a routerLink="/movements" class="nb-btn bg-[#38BDF8] text-black text-xs font-black px-2.5 py-1 rounded">
              Historial
            </a>
          </div>

          <div class="p-4">
            @if (!data.recent_movements.length) {
              <div class="py-10 text-center">
                <dt-icon name="movements" sizeClass="w-10 h-10 text-black/30 mx-auto mb-2" />
                <strong class="text-sm font-black block">Sin actividad registrada</strong>
                <p class="text-xs font-semibold text-black/60 mt-1">Los movimientos de compra y uso aparecerán aquí.</p>
              </div>
            }
            @else {
              <div class="divide-y-2 divide-black/10">
                @for (movement of data.recent_movements; track movement.id) {
                  <div class="flex items-center justify-between py-3 px-2">
                    <div class="flex items-center gap-3">
                      <div
                        class="w-8 h-8 border-2 border-black rounded flex items-center justify-center text-xs font-black nb-shadow-sm shrink-0"
                        [class.bg-[#4ADE80]]="movement.quantity_delta > 0"
                        [class.bg-[#FF5A5F]]="movement.quantity_delta < 0"
                      >
                        <dt-icon [name]="movement.quantity_delta > 0 ? 'arrow-down-left' : 'arrow-up-right'" sizeClass="w-4 h-4 text-black" />
                      </div>
                      <div>
                        <strong class="text-xs font-black block">{{ movement.part_name }}</strong>
                        <span class="text-[11px] font-bold text-black/60">{{ localDate(movement.created_at) }} · {{ movement.user_name }}</span>
                      </div>
                    </div>
                    <span
                      class="nb-badge font-mono text-xs font-black"
                      [class.bg-[#4ADE80]]="movement.quantity_delta > 0"
                      [class.bg-[#FF5A5F]]="movement.quantity_delta < 0"
                      [class.text-white]="movement.quantity_delta < 0"
                    >
                      {{ movement.quantity_delta > 0 ? '+' : '' }}{{ movement.quantity_delta }}
                    </span>
                  </div>
                }
              </div>
            }
          </div>
        </div>
      </div>
    }

    @if (restockPart) {
      <div
        class="dt-modal-overlay fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
        (click)="closeRestock()"
        (wheel)="$event.stopPropagation(); $event.preventDefault()"
        (touchmove)="$event.stopPropagation(); $event.preventDefault()"
      >
        <div
          dtDialogSurface
          (dtDismiss)="closeRestock()"
          class="bg-white border-[3.5px] border-black nb-shadow-xl p-6 rounded-lg max-w-md w-full relative"
          (click)="$event.stopPropagation()"
        >
          <div class="flex justify-between items-start gap-2 pb-3 border-b-2 border-black mb-4">
            <div class="min-w-0">
              <div class="inline-block nb-badge bg-[#4ADE80] text-black uppercase text-[9px] font-black mb-1">
                Reposición rápida
              </div>
              <h3 class="font-black text-lg text-black leading-tight">{{ restockPart.name }}</h3>
              <p class="text-xs font-mono font-bold text-black/60 mt-0.5">
                {{ restockPart.sku }} · Actual: {{ restockPart.stock }} uds · Aviso: {{ restockPart.min_stock }} uds
              </p>
            </div>
            <button
              type="button"
              class="nb-btn bg-white hover:bg-neutral-100 text-black w-7 h-7 rounded p-0 shrink-0"
              (click)="closeRestock()"
              aria-label="Cerrar diálogo"
            >
              <dt-icon name="close" sizeClass="w-3.5 h-3.5" />
            </button>
          </div>

          <form (ngSubmit)="submitRestock()" class="space-y-4">
            <div>
              <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label for="dashboard-restock-qty" class="block text-xs font-black uppercase text-black">
                  Unidades a agregar
                </label>
                <div class="flex flex-wrap items-center gap-1">
                  @for (q of [1, 2, 5, 10]; track q) {
                    <button
                      type="button"
                      class="dt-quantity-preset nb-btn px-2 py-0.5 text-[10px] font-mono font-black rounded text-black"
                      [class.bg-[#FFE600]]="restockQuantity === q"
                      [class.bg-white]="restockQuantity !== q"
                      (click)="restockQuantity = q"
                    >
                      +{{ q }}
                    </button>
                  }
                </div>
              </div>
              <input
                id="dashboard-restock-qty"
                type="number"
                name="restockQuantity"
                [(ngModel)]="restockQuantity"
                min="1"
                step="1"
                required
                class="nb-input w-full p-2 text-sm font-mono font-bold rounded"
              />
              <p class="text-[11px] font-bold text-black/70 mt-1">
                Nuevo stock: <strong class="font-mono text-black">{{ restockPreviewStock() }} uds</strong>
              </p>
            </div>

            <div>
              <label for="dashboard-restock-reason" class="block text-xs font-black uppercase text-black mb-1">
                Motivo
              </label>
              <input
                id="dashboard-restock-reason"
                type="text"
                name="restockReason"
                [(ngModel)]="restockReason"
                required
                maxlength="255"
                placeholder="Ej. Compra a proveedor"
                class="nb-input w-full p-2 text-xs rounded"
              />
              <div class="flex flex-wrap gap-1 mt-1.5">
                @for (r of ['Compra a proveedor', 'Devolución de cliente', 'Ajuste de inventario']; track r) {
                  <button
                    type="button"
                    class="nb-btn px-2.5 py-1 text-[11px] font-bold rounded text-black hover:bg-[#FFE600]"
                    [class.bg-[#FFE600]]="restockReason === r"
                    [class.bg-white]="restockReason !== r"
                    (click)="restockReason = r"
                  >
                    {{ r }}
                  </button>
                }
              </div>
            </div>

            @if (restockError) {
              <div class="p-3 bg-[#FF5A5F] text-white border-2 border-black rounded text-xs font-bold">
                {{ restockError }}
              </div>
            }

            <div class="flex items-center justify-end gap-3 pt-3 border-t-2 border-black/15">
              <button
                type="button"
                class="nb-btn bg-white hover:bg-neutral-100 text-black px-4 py-2 text-xs font-black rounded"
                (click)="closeRestock()"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="nb-btn bg-[#4ADE80] hover:bg-green-400 text-black px-4 py-2 text-xs font-black rounded gap-1.5"
                [disabled]="restockSaving"
              >
                <dt-icon name="plus" sizeClass="w-3.5 h-3.5" />
                <span>{{ restockSaving ? 'Guardando…' : 'Agregar al stock' }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class DashboardComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly modalLock = inject(ModalLockService);
  private readonly toast = inject(ToastService);
  readonly localDate = localDate;
  data: Dashboard | null = null;
  loading = true;
  error = '';

  restockPart: Part | null = null;
  restockQuantity = 1;
  restockReason = 'Compra a proveedor';
  restockError = '';
  restockSaving = false;

  ngOnInit(): void {
    void this.load();
  }

  ngOnDestroy(): void {
    if (this.restockPart) {
      this.restockPart = null;
      this.modalLock.unlock();
    }
  }

  async load(silent = false): Promise<void> {
    if (!silent) this.loading = true;
    this.error = '';
    try {
      this.data = await this.api.dashboard();
    } catch {
      if (!silent) this.error = 'No se pudo conectar con el servidor de inventario.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  restockPreviewStock(): number {
    if (!this.restockPart) return 0;
    const qty = Number(this.restockQuantity);
    return this.restockPart.stock + (Number.isInteger(qty) && qty > 0 ? qty : 0);
  }

  openRestock(part: Part): void {
    if (!this.restockPart) this.modalLock.lock();
    this.restockPart = part;
    this.restockQuantity = 1;
    this.restockReason = 'Compra a proveedor';
    this.restockError = '';
  }

  closeRestock(force = false): void {
    if (!this.restockPart || (this.restockSaving && !force)) return;
    this.restockPart = null;
    this.restockError = '';
    this.modalLock.unlock();
  }

  async submitRestock(): Promise<void> {
    if (!this.restockPart || this.restockSaving) return;
    this.restockError = '';
    const quantity = Number(this.restockQuantity);
    const reason = this.restockReason.trim();
    if (!Number.isInteger(quantity) || quantity < 1) {
      this.restockError = 'La cantidad debe ser un número entero mayor a 0.';
      return;
    }
    if (!reason) {
      this.restockError = 'Indica el motivo del ingreso.';
      return;
    }

    this.restockSaving = true;
    const part = this.restockPart;
    try {
      const result = await this.api.createMovement({
        part_id: part.id,
        kind: 'entry',
        quantity,
        reason,
      });
      this.closeRestock(true);
      await this.load(true);
      this.toast.show(`Se agregaron ${quantity} ud(s) a «${part.name}». Stock actual: ${result.stock} uds.`, 'success');
    } catch (err: any) {
      this.restockError = err?.error?.error?.message || 'No se pudo registrar la reposición.';
    } finally {
      this.restockSaving = false;
      this.cdr.markForCheck();
    }
  }
}
