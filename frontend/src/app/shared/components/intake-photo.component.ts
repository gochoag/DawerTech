import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  inject,
} from '@angular/core';

import { ApiService } from '../../core/services';

@Component({
  selector: 'dt-intake-photo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full h-full' },
  template: `
    @if (objectUrl) {
      <img [src]="objectUrl" [alt]="alt" [class]="imgClass" />
    } @else if (failed) {
      <div class="w-full h-full min-h-[64px] flex items-center justify-center bg-black text-white text-[11px] font-bold p-2 text-center">
        No se pudo cargar
      </div>
    } @else {
      <div class="w-full h-full min-h-[64px] flex items-center justify-center bg-black/80">
        <div class="w-5 h-5 border-2 border-white/30 border-t-[#FFE600] rounded-full animate-spin"></div>
      </div>
    }
  `,
})
export class IntakePhotoComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) intakeId!: number;
  @Input({ required: true }) photoId!: number;
  @Input() alt = 'Fotografía';
  @Input() imgClass = 'w-full h-full object-cover';

  private readonly api = inject(ApiService);
  private readonly cdr = inject(ChangeDetectorRef);

  objectUrl: string | null = null;
  failed = false;

  private loadVersion = 0;
  private destroyed = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['intakeId'] || changes['photoId']) {
      void this.load();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.loadVersion++;
    this.revokeCurrent();
  }

  private async load(): Promise<void> {
    const version = ++this.loadVersion;
    this.revokeCurrent();
    this.failed = false;
    this.cdr.markForCheck();

    if (!this.intakeId || !this.photoId) {
      this.failed = true;
      this.cdr.markForCheck();
      return;
    }

    try {
      const blob = await this.api.intakePhoto(this.intakeId, this.photoId);
      if (this.destroyed || version !== this.loadVersion) return;
      this.objectUrl = URL.createObjectURL(blob);
    } catch {
      if (this.destroyed || version !== this.loadVersion) return;
      this.failed = true;
    } finally {
      if (!this.destroyed && version === this.loadVersion) {
        this.cdr.markForCheck();
      }
    }
  }

  private revokeCurrent(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }
}
