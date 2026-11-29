import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { ModalLockService } from '../../core/services';
import { IconComponent } from './icon.component';
import { DialogSurfaceDirective } from './dialog-surface.directive';

interface CapturedShot {
  id: number;
  file: File;
  previewUrl: string;
}

@Component({
  selector: 'dt-quick-camera',
  standalone: true,
  imports: [DialogSurfaceDirective, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #pasteArea
      role="group"
      [attr.aria-label]="label"
      [attr.tabindex]="disabled ? -1 : 0"
      class="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black dark:focus-visible:outline-white"
      (paste)="onPaste($event)"
    >
      <!-- Same Neobrutalist dropzone card as part-detail ImagePickerComponent, tailored per device -->
      <div class="border-2 border-dashed border-black/40 dark:border-gray-500 p-4 rounded-md bg-white/70 dark:bg-[#1E2028] text-center">
        <div class="w-10 h-10 bg-[#FFE600] border-2 border-black rounded-md flex items-center justify-center mx-auto mb-2 nb-shadow-sm text-black">
          <dt-icon name="camera" sizeClass="w-5 h-5" />
        </div>

        <div class="text-xs font-black text-black dark:text-white">
          {{ emptyTitle }}
        </div>

        <div class="text-[11px] font-bold text-black/60 dark:text-gray-300 mt-0.5">
          {{ activeHint }}
        </div>

        <div class="mt-3 flex flex-wrap justify-center gap-2">
          @if (isMobile()) {
            <!-- Mobile: direct 1-tap camera (live burst camera with gallery right inside) -->
            <button
              type="button"
              class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-4 py-1.5 rounded text-xs font-black gap-1.5 inline-flex"
              [disabled]="disabled"
              (click)="openLiveCamera()"
            >
              <dt-icon name="camera" sizeClass="w-4 h-4" />
              <span>{{ cameraButtonLabel }}</span>
            </button>
          } @else {
            <!-- PC: identical workflow to part-detail (file explorer + clipboard paste, no camera button) -->
            <button
              type="button"
              class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1 rounded text-xs font-black gap-1.5 inline-flex"
              [disabled]="disabled"
              (click)="galleryInput.click()"
            >
              <dt-icon name="plus" sizeClass="w-3.5 h-3.5" />
              <span>{{ multiple ? 'Seleccionar imágenes' : 'Seleccionar imagen' }}</span>
            </button>

            <button
              type="button"
              class="nb-btn bg-white hover:bg-neutral-100 text-black px-3 py-1 rounded text-xs font-black gap-1.5 inline-flex"
              [class.dt-clipboard-shortcut]="!directPasteAvailable"
              [disabled]="disabled || readingClipboard"
              (click)="pasteFromClipboard()"
            >
              <dt-icon name="copy" sizeClass="w-3.5 h-3.5" />
              <span>{{ readingClipboard ? 'Pegando…' : directPasteAvailable ? 'Pegar imagen' : 'Pegar con Ctrl+V' }}</span>
            </button>
          }
        </div>
      </div>

      @if (!isMobile()) {
        <p class="dt-desktop-paste-hint mt-2 text-[11px] font-bold text-black/60 dark:text-gray-300">
          Copia una imagen y pégala en esta área con Ctrl+V (⌘+V en Mac).
        </p>
      }

      @if (feedback) {
        <p role="status" class="mt-2 text-xs font-bold text-red-700 dark:text-red-300">{{ feedback }}</p>
      }

      <!-- Hidden inputs: gallery/file explorer + native mobile camera fallback -->
      <input
        #galleryInput
        type="file"
        accept="image/png,image/jpeg,image/webp"
        [attr.multiple]="multiple ? '' : null"
        class="hidden"
        [disabled]="disabled"
        (change)="onFileInputChange($event)"
      />
      <input
        #nativeCameraInput
        type="file"
        accept="image/*"
        capture="environment"
        class="hidden"
        [disabled]="disabled"
        (change)="onFileInputChange($event)"
      />

      <!-- Mobile Embedded Live Camera Overlay (Burst / Fast Single Shot + Gallery inside) -->
      @if (cameraOpen) {
        <div
          class="dt-modal-overlay fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center p-2 sm:p-4"
          (wheel)="$event.stopPropagation(); $event.preventDefault()"
          (touchmove)="$event.stopPropagation(); $event.preventDefault()"
        >
          <div
            dtDialogSurface
            (dtDismiss)="closeCamera(false)"
            class="w-full max-w-2xl bg-[#101114] text-white border-[3px] border-black rounded-xl overflow-hidden flex flex-col max-h-full"
          >
            <!-- Top bar -->
            <div class="flex items-center justify-between gap-2 px-4 py-3 bg-black border-b-2 border-white/15 shrink-0">
              <div class="min-w-0">
                <strong class="text-sm font-black block text-[#FFE600] truncate">{{ label }}</strong>
                <span class="text-[11px] font-bold text-gray-300 block">
                  {{ multiple ? 'Toma varias fotos seguidas y pulsa «Usar» al terminar' : 'Encuadra y pulsa el botón amarillo para capturar' }}
                </span>
              </div>
              <button
                type="button"
                class="nb-btn bg-white text-black w-9 h-9 rounded-md p-0 shrink-0"
                (click)="closeCamera(false)"
                aria-label="Cerrar cámara"
              >
                <dt-icon name="close" sizeClass="w-4 h-4" />
              </button>
            </div>

            <!-- Video Viewport -->
            <div class="relative bg-black flex-1 min-h-[260px] flex items-center justify-center overflow-hidden">
              <video
                #videoEl
                autoplay
                playsinline
                muted
                class="w-full h-full max-h-[58dvh] object-contain"
              ></video>

              @if (startingCamera) {
                <div class="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-2">
                  <div class="w-9 h-9 border-4 border-white/30 border-t-[#FFE600] rounded-full animate-spin"></div>
                  <span class="text-xs font-black text-white">Iniciando cámara…</span>
                </div>
              }

              @if (guide === 'id-card' && !startingCamera) {
                <div class="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div class="w-full max-w-sm aspect-[1.58/1] border-[3px] border-[#FFE600] rounded-lg shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"></div>
                </div>
              }

              @if (flashActive) {
                <div class="pointer-events-none absolute inset-0 bg-white/80"></div>
              }
            </div>

            <!-- Burst Strip (multiple mode) -->
            @if (multiple && capturedShots.length) {
              <div class="px-3 py-2 bg-[#181A20] border-t-2 border-white/15 flex items-center gap-2 overflow-x-auto shrink-0">
                @for (shot of capturedShots; track shot.id) {
                  <div class="relative w-14 h-14 rounded border-2 border-[#FFE600] overflow-hidden shrink-0">
                    <img [src]="shot.previewUrl" alt="Captura" class="w-full h-full object-cover" />
                    <button
                      type="button"
                      class="absolute top-0 right-0 bg-black text-white w-5 h-5 flex items-center justify-center border-0"
                      style="min-width: 1.25rem; min-height: 1.25rem"
                      (click)="removeShot(shot.id)"
                      aria-label="Quitar captura"
                    >
                      <dt-icon name="close" sizeClass="w-3 h-3" />
                    </button>
                  </div>
                }
              </div>
            }

            <!-- Shutter Bar with Gallery right inside (like Android native camera) -->
            <div class="px-4 py-3 bg-black border-t-2 border-white/15 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                class="nb-btn bg-white text-black px-3 py-2 rounded-md text-xs font-black gap-1.5"
                (click)="openGalleryFromCamera()"
              >
                <dt-icon name="image" sizeClass="w-4 h-4" />
                <span>Galería</span>
              </button>

              <button
                type="button"
                class="nb-btn bg-[#FFE600] hover:bg-[#FFD700] text-black px-5 py-2.5 rounded-full text-sm font-black gap-2"
                [disabled]="startingCamera"
                (click)="captureFrame()"
              >
                <dt-icon name="camera" sizeClass="w-5 h-5" />
                <span>{{ multiple ? 'Tomar foto' : 'Capturar' }}</span>
              </button>

              @if (multiple) {
                <button
                  type="button"
                  class="nb-btn bg-[#4ADE80] text-black px-3.5 py-2 rounded-md text-xs font-black"
                  [disabled]="!capturedShots.length"
                  (click)="closeCamera(true)"
                >
                  Usar ({{ capturedShots.length }})
                </button>
              } @else {
                <button
                  type="button"
                  class="nb-btn bg-white text-black px-3 py-2 rounded-md text-xs font-black"
                  (click)="closeCamera(false)"
                >
                  Cancelar
                </button>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class QuickCameraComponent implements OnInit, OnDestroy {
  @Input() label = 'Fotografías';
  @Input() emptyTitle = 'Añade una fotografía';
  @Input() cameraButtonLabel = 'Abrir cámara';
  @Input() mobileHint = '';
  @Input() desktopHint = 'PNG, JPEG o WebP hasta 15 MB';
  @Input() multiple = true;
  @Input() guide: 'none' | 'id-card' = 'none';
  @Input() disabled = false;

  @Output() filesSelected = new EventEmitter<File[]>();

  @ViewChild('galleryInput') galleryInput!: ElementRef<HTMLInputElement>;
  @ViewChild('nativeCameraInput') nativeCameraInput!: ElementRef<HTMLInputElement>;
  @ViewChild('pasteArea') pasteArea!: ElementRef<HTMLElement>;
  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;

  readonly modalLock = inject(ModalLockService);
  private readonly cdr = inject(ChangeDetectorRef);

  cameraOpen = false;
  startingCamera = false;
  flashActive = false;
  readingClipboard = false;
  directPasteAvailable = false;
  feedback = '';
  capturedShots: CapturedShot[] = [];

  private stream: MediaStream | null = null;
  private shotSeq = 0;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  get activeHint(): string {
    if (this.isMobile()) {
      return this.mobileHint || (this.multiple ? 'Toma varias fotos seguidas o elige desde galería.' : 'Toca para abrir la cámara o galería.');
    }
    return this.desktopHint;
  }

  isMobile(): boolean {
    if (typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isCoarse = window.matchMedia('(pointer: coarse)').matches;
    const isSmall = window.innerWidth <= 1024;
    return isMobileUA || (isCoarse && isSmall);
  }

  async ngOnInit(): Promise<void> {
    if (!this.isMobile()) {
      try {
        if (typeof navigator.clipboard?.read === 'function' && typeof navigator.permissions?.query === 'function') {
          const permission = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
          if (!this.destroyed) this.directPasteAvailable = permission.state !== 'denied';
        }
      } catch {
        this.directPasteAvailable = false;
      }
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.cameraOpen) {
      this.closeCamera(false);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopStream();
    this.clearCapturedShots();
    if (this.flashTimer) clearTimeout(this.flashTimer);
    if (this.cameraOpen) {
      this.cameraOpen = false;
      this.modalLock.unlock();
    }
  }

  async openLiveCamera(): Promise<void> {
    if (this.disabled) return;
    this.feedback = '';

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.nativeCameraInput.nativeElement.click();
      return;
    }

    this.clearCapturedShots();
    this.cameraOpen = true;
    this.startingCamera = true;
    this.modalLock.lock();
    this.cdr.markForCheck();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      if (this.destroyed || !this.cameraOpen) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      this.startingCamera = false;
      this.cdr.markForCheck();

      await new Promise<void>(resolve => setTimeout(resolve, 0));
      const video = this.videoEl?.nativeElement;
      if (video && this.stream) {
        video.srcObject = this.stream;
        await video.play().catch(() => undefined);
      }
    } catch {
      // Sin permiso o contexto sin HTTPS: abrir cámara nativa silenciosamente sin bloquear ni asustar.
      this.closeCamera(false);
      setTimeout(() => this.nativeCameraInput.nativeElement.click(), 40);
    }
  }

  openGalleryFromCamera(): void {
    this.closeCamera(false);
    setTimeout(() => this.galleryInput.nativeElement.click(), 40);
  }

  captureFrame(): void {
    const video = this.videoEl?.nativeElement;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    const maxSide = 1400;
    const ratio = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
    canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    this.flashActive = true;
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      this.flashActive = false;
      if (!this.destroyed) this.cdr.markForCheck();
    }, 110);

    canvas.toBlob(
      blob => {
        if (!blob || this.destroyed) return;
        const mime = blob.type || 'image/jpeg';
        const ext = mime === 'image/webp' ? 'webp' : 'jpg';
        const file = new File([blob], `captura-${Date.now()}-${++this.shotSeq}.${ext}`, { type: mime });
        if (!this.multiple) {
          this.stopStream();
          this.cameraOpen = false;
          this.modalLock.unlock();
          this.filesSelected.emit([file]);
          this.cdr.markForCheck();
          return;
        }
        const previewUrl = URL.createObjectURL(file);
        this.capturedShots = [...this.capturedShots, { id: this.shotSeq, file, previewUrl }];
        this.cdr.markForCheck();
      },
      'image/jpeg',
      0.84,
    );
  }

  removeShot(id: number): void {
    const target = this.capturedShots.find(shot => shot.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    this.capturedShots = this.capturedShots.filter(shot => shot.id !== id);
  }

  closeCamera(commit: boolean): void {
    const files = commit ? this.capturedShots.map(shot => shot.file) : [];
    this.stopStream();
    if (this.cameraOpen) {
      this.cameraOpen = false;
      this.modalLock.unlock();
    }
    this.startingCamera = false;
    this.clearCapturedShots();
    if (files.length) {
      this.filesSelected.emit(files);
    }
    this.cdr.markForCheck();
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const raw = Array.from(input.files ?? []);
    input.value = '';
    if (!raw.length) return;
    this.emitValidFiles(this.multiple ? raw : [raw[0]]);
  }

  onPaste(event: ClipboardEvent): void {
    if (this.disabled) return;
    const data = event.clipboardData;
    const files: File[] = [];
    for (const item of Array.from(data?.items ?? [])) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (!files.length) {
      for (const file of Array.from(data?.files ?? [])) {
        if (file.type.startsWith('image/')) files.push(file);
      }
    }
    if (files.length) {
      event.preventDefault();
      this.emitValidFiles(this.multiple ? files : [files[0]]);
    } else {
      this.feedback = 'El portapapeles no contiene una imagen.';
    }
  }

  async pasteFromClipboard(): Promise<void> {
    if (this.disabled || this.readingClipboard) return;
    this.pasteArea.nativeElement.focus();
    this.feedback = '';
    if (!this.directPasteAvailable || !navigator.clipboard?.read) {
      this.feedback = 'Pulsa Ctrl+V (⌘+V en Mac) en esta área para pegar la imagen copiada.';
      return;
    }
    this.readingClipboard = true;
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find(t => ['image/png', 'image/jpeg', 'image/webp'].includes(t))
          ?? item.types.find(t => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1] || 'png';
        files.push(new File([blob], `portapapeles-${Date.now()}.${ext}`, { type }));
      }
      if (!files.length) {
        this.feedback = 'El portapapeles no contiene una imagen.';
      } else {
        this.emitValidFiles(this.multiple ? files : [files[0]]);
      }
    } catch {
      this.feedback = 'No se pudo leer el portapapeles. Pulsa Ctrl+V en esta área.';
    } finally {
      this.readingClipboard = false;
      if (!this.destroyed) this.cdr.markForCheck();
    }
  }

  private emitValidFiles(files: File[]): void {
    this.feedback = '';
    const valid: File[] = [];
    for (const file of files) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        this.feedback = 'Solo se admiten imágenes PNG, JPEG o WebP.';
        continue;
      }
      if (!file.size || file.size > 15 * 1024 * 1024) {
        this.feedback = 'Cada imagen debe pesar como máximo 15 MB.';
        continue;
      }
      valid.push(file);
    }
    if (valid.length) {
      this.filesSelected.emit(valid);
    }
  }

  private stopStream(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  private clearCapturedShots(): void {
    for (const shot of this.capturedShots) {
      URL.revokeObjectURL(shot.previewUrl);
    }
    this.capturedShots = [];
  }
}
