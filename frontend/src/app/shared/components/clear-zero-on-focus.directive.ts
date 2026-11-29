import { Directive, ElementRef, HostListener, inject } from '@angular/core';

@Directive({
  selector: 'input[dtClearZero]',
  standalone: true,
})
export class ClearZeroOnFocusDirective {
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef);

  @HostListener('focus')
  onFocus(): void {
    const input = this.element.nativeElement;
    const raw = input.value.trim();
    if (raw !== '' && Number(raw) === 0) {
      input.value = '';
    }
  }

  @HostListener('blur')
  onBlur(): void {
    const input = this.element.nativeElement;
    if (input.value.trim() === '') {
      input.value = '0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}
