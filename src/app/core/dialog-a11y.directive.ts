import { Directive, ElementRef, OnDestroy, OnInit, Renderer2 } from '@angular/core';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessibility behavior for `.dg-modal` dialogs: moves focus into the dialog
 * on open, traps Tab/Shift+Tab inside it, announces Escape via a `dg-escape`
 * event (pages bind their existing close expression), and restores focus to
 * the previously focused element on destroy.
 */
@Directive({ selector: '[dgDialog]', standalone: true })
export class DialogA11yDirective implements OnInit, OnDestroy {
  private previouslyFocused: HTMLElement | null = null;
  private removeKeydown: (() => void) | null = null;

  constructor(
    private readonly element: ElementRef<HTMLElement>,
    private readonly renderer: Renderer2,
  ) {}

  ngOnInit(): void {
    const host = this.element.nativeElement;
    this.previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!host.hasAttribute('tabindex')) {
      this.renderer.setAttribute(host, 'tabindex', '-1');
    }
    const focusables = this.focusableElements();
    (focusables[0] ?? host).focus();
    this.removeKeydown = this.renderer.listen(host, 'keydown', (event: KeyboardEvent) =>
      this.onKeydown(event),
    );
  }

  ngOnDestroy(): void {
    this.removeKeydown?.();
    if (this.previouslyFocused?.isConnected) {
      this.previouslyFocused.focus();
    }
  }

  private onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.element.nativeElement.dispatchEvent(
        new CustomEvent('dg-escape', { bubbles: true, cancelable: true }),
      );
      return;
    }
    if (event.key !== 'Tab') return;
    const items = this.focusableElements();
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private focusableElements(): HTMLElement[] {
    return Array.from(
      this.element.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
  }
}
