import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

export type UnlockMode = 'none' | 'pin' | 'pattern';

const PATTERN_PREFIX = 'PATRON:';
const NODE_COORDS: Record<number, { x: number; y: number }> = {
  1: { x: 20, y: 20 },
  2: { x: 50, y: 20 },
  3: { x: 80, y: 20 },
  4: { x: 20, y: 50 },
  5: { x: 50, y: 50 },
  6: { x: 80, y: 50 },
  7: { x: 20, y: 80 },
  8: { x: 50, y: 80 },
  9: { x: 80, y: 80 },
};

@Component({
  selector: 'dt-unlock-code-input',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="block text-xs font-black uppercase">Bloqueo de pantalla</span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="dt-quantity-preset nb-btn px-2.5 py-1 text-[11px] font-black rounded"
            [class.bg-[#FFE600]]="mode === 'none'"
            [class.text-black]="mode === 'none'"
            [class.bg-white]="mode !== 'none'"
            [disabled]="disabled"
            (click)="setMode('none')"
          >
            Sin clave
          </button>
          <button
            type="button"
            class="dt-quantity-preset nb-btn px-2.5 py-1 text-[11px] font-black rounded"
            [class.bg-[#FFE600]]="mode === 'pin'"
            [class.text-black]="mode === 'pin'"
            [class.bg-white]="mode !== 'pin'"
            [disabled]="disabled"
            (click)="setMode('pin')"
          >
            Clave / PIN
          </button>
          <button
            type="button"
            class="dt-quantity-preset nb-btn px-2.5 py-1 text-[11px] font-black rounded"
            [class.bg-[#FFE600]]="mode === 'pattern'"
            [class.text-black]="mode === 'pattern'"
            [class.bg-white]="mode !== 'pattern'"
            [disabled]="disabled"
            (click)="setMode('pattern')"
          >
            Patrón
          </button>
        </div>
      </div>

      @if (mode === 'pin') {
        <input
          type="text"
          name="unlockPinText"
          [(ngModel)]="pinText"
          (ngModelChange)="emitPin(false)"
          (blur)="emitPin(true)"
          [disabled]="disabled"
          placeholder="Escribe el PIN o contraseña de desbloqueo"
          class="nb-input w-full px-3 py-2 text-sm font-mono rounded-md"
        />
      }

      @if (mode === 'pattern') {
        <div class="p-3 bg-[#FFFDF0] dark:bg-[#21242C] border-2 border-black rounded-lg space-y-2.5">
          <p class="text-[11px] font-bold text-black/70 dark:text-gray-300">
            {{ disabled ? 'Patrón guardado (sigue el orden numerado).' : 'Toca o desliza los puntos en el orden del patrón.' }}
          </p>

          <!-- Interactive 3x3 Pattern Grid with SVG path lines -->
          <div
            class="relative w-52 h-52 mx-auto select-none bg-white dark:bg-[#181A20] border-2 border-black rounded-lg nb-shadow-sm"
            style="touch-action: none;"
            (pointermove)="onGridPointerMove($event)"
            (pointerup)="stopDrawing()"
            (pointercancel)="stopDrawing()"
            (pointerleave)="stopDrawing()"
          >
            <!-- Connecting lines -->
            <svg viewBox="0 0 100 100" class="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
              @for (seg of segments; track $index) {
                <line
                  [attr.x1]="seg.x1"
                  [attr.y1]="seg.y1"
                  [attr.x2]="seg.x2"
                  [attr.y2]="seg.y2"
                  stroke="#000000"
                  stroke-width="3.2"
                  stroke-linecap="round"
                />
                <line
                  [attr.x1]="seg.x1"
                  [attr.y1]="seg.y1"
                  [attr.x2]="seg.x2"
                  [attr.y2]="seg.y2"
                  stroke="#FFE600"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              }
            </svg>

            <!-- 9 Nodes -->
            <div class="relative z-10 grid grid-cols-3 grid-rows-3 w-full h-full place-items-center p-2">
              @for (dot of dots; track dot) {
                <button
                  type="button"
                  [attr.data-pattern-dot]="dot"
                  class="w-11 h-11 rounded-full border-[2.5px] border-black font-mono text-xs font-black flex items-center justify-center transition-transform cursor-pointer"
                  [class.bg-[#FFE600]]="stepOf(dot) > 0"
                  [class.text-black]="stepOf(dot) > 0"
                  [class.scale-105]="stepOf(dot) > 0"
                  [class.bg-white]="stepOf(dot) === 0"
                  [disabled]="disabled"
                  (pointerdown)="onDotPointerDown($event, dot)"
                  [attr.aria-label]="'Punto ' + dot + (stepOf(dot) ? ', paso ' + stepOf(dot) : '')"
                >
                  @if (stepOf(dot) > 0) {
                    <span>{{ stepOf(dot) }}</span>
                  } @else {
                    <span class="w-2.5 h-2.5 rounded-full bg-black block"></span>
                  }
                </button>
              }
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="font-mono font-black text-black dark:text-white">
              {{ patternNodes.length ? 'Orden: ' + patternNodes.join(' - ') : 'Sin trazo todavía' }}
            </span>
            @if (!disabled && patternNodes.length) {
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="dt-quantity-preset nb-btn bg-white hover:bg-neutral-100 text-black px-2 py-1 text-[11px] font-black rounded"
                  (click)="undoLastDot()"
                >
                  Deshacer
                </button>
                <button
                  type="button"
                  class="dt-quantity-preset nb-btn bg-white hover:bg-red-50 text-red-600 px-2 py-1 text-[11px] font-black rounded"
                  (click)="clearPattern()"
                >
                  Limpiar
                </button>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class UnlockCodeInputComponent implements OnChanges, OnDestroy {
  @Input() value = '';
  @Input() disabled = false;
  @Output() valueChange = new EventEmitter<string>();
  @Output() committed = new EventEmitter<string>();

  readonly dots = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  mode: UnlockMode = 'none';
  pinText = '';
  patternNodes: number[] = [];

  private drawing = false;
  private lastEmitted: string | null = null;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;

  get segments(): { x1: number; y1: number; x2: number; y2: number }[] {
    const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let i = 0; i < this.patternNodes.length - 1; i++) {
      const a = NODE_COORDS[this.patternNodes[i]];
      const b = NODE_COORDS[this.patternNodes[i + 1]];
      if (a && b) out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
    return out;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['value'] && this.value !== this.lastEmitted) {
      this.parseValue(this.value || '');
    }
  }

  ngOnDestroy(): void {
    if (this.commitTimer) clearTimeout(this.commitTimer);
  }

  stepOf(dot: number): number {
    const idx = this.patternNodes.indexOf(dot);
    return idx >= 0 ? idx + 1 : 0;
  }

  setMode(next: UnlockMode): void {
    if (this.disabled || this.mode === next) return;
    this.mode = next;
    if (next === 'none') {
      this.pinText = '';
      this.patternNodes = [];
      this.emit('', true);
    } else if (next === 'pin') {
      this.patternNodes = [];
      this.emit(this.pinText.trim(), false);
    } else {
      this.pinText = '';
      this.emitPattern(false);
    }
  }

  emitPin(commit = false): void {
    this.emit(this.pinText.trim(), commit);
  }

  onDotPointerDown(event: PointerEvent, dot: number): void {
    if (this.disabled) return;
    event.preventDefault();
    this.drawing = true;
    this.addDot(dot);
  }

  onGridPointerMove(event: PointerEvent): void {
    if (!this.drawing || this.disabled) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
    const btn = hit?.closest('[data-pattern-dot]') as HTMLElement | null;
    if (!btn) return;
    const dot = Number(btn.getAttribute('data-pattern-dot'));
    if (dot >= 1 && dot <= 9) {
      this.addDot(dot);
    }
  }

  stopDrawing(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.schedulePatternCommit();
  }

  undoLastDot(): void {
    if (!this.patternNodes.length) return;
    this.patternNodes = this.patternNodes.slice(0, -1);
    this.emitPattern(false);
    this.schedulePatternCommit();
  }

  clearPattern(): void {
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.patternNodes = [];
    this.emitPattern(true);
  }

  private addDot(dot: number): void {
    if (this.patternNodes.includes(dot)) return;
    this.patternNodes = [...this.patternNodes, dot];
    this.emitPattern(false);
  }

  private emitPattern(commitImmediately: boolean): void {
    const serialized = this.patternNodes.length ? `${PATTERN_PREFIX}${this.patternNodes.join('-')}` : '';
    this.emit(serialized, commitImmediately);
  }

  private schedulePatternCommit(): void {
    if (this.commitTimer) clearTimeout(this.commitTimer);
    // Breve espera para agrupar toques seguidos en la cuadrícula en un solo guardado.
    this.commitTimer = setTimeout(() => {
      const serialized = this.patternNodes.length ? `${PATTERN_PREFIX}${this.patternNodes.join('-')}` : '';
      this.committed.emit(serialized);
    }, 550);
  }

  private emit(raw: string, commit = false): void {
    this.lastEmitted = raw;
    this.valueChange.emit(raw);
    if (commit) {
      if (this.commitTimer) clearTimeout(this.commitTimer);
      this.committed.emit(raw);
    }
  }

  private parseValue(raw: string): void {
    const trimmed = raw.trim();
    if (!trimmed) {
      this.mode = 'none';
      this.pinText = '';
      this.patternNodes = [];
      return;
    }
    if (trimmed.toUpperCase().startsWith(PATTERN_PREFIX)) {
      const parsed = trimmed
        .slice(PATTERN_PREFIX.length)
        .split('-')
        .map(Number)
        .filter(n => Number.isInteger(n) && n >= 1 && n <= 9);
      this.mode = 'pattern';
      this.patternNodes = Array.from(new Set(parsed));
      this.pinText = '';
      return;
    }
    this.mode = 'pin';
    this.pinText = trimmed;
    this.patternNodes = [];
  }
}
