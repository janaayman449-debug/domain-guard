import { TestBed } from '@angular/core/testing';
import { CsrfService } from './csrf.service';

describe('CsrfService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
    document.cookie = 'csrfToken=; Max-Age=0; Path=/';
    localStorage.clear();
  });

  it('recovers the token from the readable cookie after a page reload', () => {
    document.cookie = 'csrfToken=recovered-csrf-value; Path=/';
    const service = TestBed.inject(CsrfService);

    expect(service.get()).toBe('recovered-csrf-value');
    expect(service.hasHint()).toBe(true);
  });

  it('prefers the in-memory token and clears it on demand', () => {
    document.cookie = 'csrfToken=cookie-value; Path=/';
    const service = TestBed.inject(CsrfService);

    service.set('memory-value');
    expect(service.get()).toBe('memory-value');

    service.clear();
    expect(service.get()).toBe('cookie-value');
  });

  it('reports no hint when the cookie is absent', () => {
    const service = TestBed.inject(CsrfService);
    expect(service.hasHint()).toBe(false);
  });
});
