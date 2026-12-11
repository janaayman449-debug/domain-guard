import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DialogA11yDirective } from './dialog-a11y.directive';

@Component({
  standalone: true,
  imports: [DialogA11yDirective],
  template: `
    <button id="opener" type="button">Open</button>
    @if (open()) {
      <div id="dialog" dgDialog role="dialog" aria-modal="true" (dg-escape)="open.set(false)">
        <button id="first" type="button">First</button>
        <button id="last" type="button">Last</button>
      </div>
    }
  `,
})
class DialogHostComponent {
  open = signal(false);
}

describe('DialogA11yDirective', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DialogHostComponent] });
    // jsdom reports offsetParent as null; treat stubbed elements as visible.
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return document.body;
      },
    });
  });

  function renderOpen() {
    const fixture = TestBed.createComponent(DialogHostComponent);
    fixture.detectChanges();
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
    opener.focus();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('#dialog') as HTMLElement;
    return { fixture, opener, dialog };
  }

  function keydown(el: HTMLElement, key: string, shiftKey = false) {
    const event = new KeyboardEvent('keydown', {
      key,
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    el.dispatchEvent(event);
    return event;
  }

  it('moves focus to the first focusable element on open', () => {
    const { fixture } = renderOpen();
    expect(document.activeElement?.id).toBe('first');
    fixture.destroy();
  });

  it('traps Tab on the last element back to the first', () => {
    const { fixture } = renderOpen();
    const last = fixture.nativeElement.querySelector('#last') as HTMLElement;
    last.focus();
    const event = keydown(last, 'Tab');
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('first');
    fixture.destroy();
  });

  it('traps Shift+Tab on the first element back to the last', () => {
    const { fixture } = renderOpen();
    const first = fixture.nativeElement.querySelector('#first') as HTMLElement;
    first.focus();
    const event = keydown(first, 'Tab', true);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('last');
    fixture.destroy();
  });

  it('dispatches dg-escape and restores focus to the opener on close', () => {
    const { fixture, opener, dialog } = renderOpen();
    keydown(dialog, 'Escape');
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(document.activeElement).toBe(opener);
    fixture.destroy();
  });
});
