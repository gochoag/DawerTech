import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PartNameMatch } from '../../../core/models';
import { isSamePartQuality } from '../models/part-detail.models';

@Component({
  selector: 'dt-part-name-matches-list',
  standalone: true,
  imports: [RouterLink],
  template: `
    <ul class="space-y-2">
      @for (match of matches(); track match.id) {
        <li class="nb-card bg-white rounded-md p-3 flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <strong class="block text-xs font-black">{{ match.name }}</strong>
            <p class="text-xs font-bold">{{ match.variant || 'Sin calidad indicada' }} · {{ match.category }}</p>
            <p class="text-xs font-mono font-bold">{{ match.sku }}{{ match.archived ? ' · Archivado' : '' }}</p>
            @if (sameQuality(match)) { <span class="nb-badge bg-[#FFE600] text-xs mt-1">Misma calidad</span> }
          </div>
          <a
            [routerLink]="['/parts', match.id]"
            (click)="partOpened.emit()"
            class="nb-btn bg-white px-3 py-1 text-xs rounded no-underline"
            [attr.aria-label]="'Ver registro ' + match.sku"
          >Ver registro</a>
        </li>
      }
    </ul>
    @if (matches().length < total()) {
      <button
        type="button"
        class="nb-btn bg-white px-3 py-1 text-xs rounded mt-2"
        [disabled]="loading()"
        (click)="loadMore.emit()"
      >Ver más coincidencias ({{ matches().length }} de {{ total() }})</button>
    }
  `,
})
export class PartNameMatchesListComponent {
  readonly matches = input<PartNameMatch[]>([]);
  readonly total = input(0);
  readonly currentVariant = input('');
  readonly loading = input(false);
  readonly partOpened = output<void>();
  readonly loadMore = output<void>();

  sameQuality(match: PartNameMatch): boolean {
    return isSamePartQuality(this.currentVariant(), match.variant);
  }
}
