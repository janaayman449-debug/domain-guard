import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CsrfService } from './csrf.service';
import { TokenService } from './token.service';

const REFRESH_URL = '/api/auth/refresh';
const BOOTSTRAP_URL = '/api/auth/csrf-bootstrap';

function envelope<T>(data: T): { success: boolean; data: T } {
  return { success: true, data };
}

async function nextRequest(
  httpMock: HttpTestingController,
  url: string,
  timeoutMs = 5000,
): Promise<import('@angular/common/http/testing').TestRequest> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const match = httpMock.match(url)[0];
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Expected a request to ${url}`);
}

describe('TokenService', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = 'csrfToken=; Max-Age=0; Path=/';
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('adopts a legacy localStorage token once and purges it from storage', () => {
    localStorage.setItem('domainguard_token', 'legacy-jwt-token');

    const service = TestBed.inject(TokenService);

    expect(service.get()).toBe('legacy-jwt-token');
    expect(localStorage.getItem('domainguard_token')).toBeNull();
    expect(sessionStorage.getItem('domainguard_token')).toBeNull();
  });

  it('refreshes via the cookie endpoint and stores the new access token', async () => {
    document.cookie = 'csrfToken=csrf-one; Path=/';
    const service = TestBed.inject(TokenService);

    const pending = service.refresh();
    const req = await nextRequest(httpMock, REFRESH_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    req.flush(envelope({ accessToken: 'access-two', csrfToken: 'csrf-two' }));

    await expect(pending).resolves.toBe('access-two');
    expect(service.get()).toBe('access-two');
    expect(TestBed.inject(CsrfService).get()).toBe('csrf-two');
  });

  it('bootstraps a CSRF token before refreshing when the cookie is missing', async () => {
    const service = TestBed.inject(TokenService);
    const csrf = TestBed.inject(CsrfService);
    csrf.clear();

    const pending = service.refresh();
    const bootstrap = await nextRequest(httpMock, BOOTSTRAP_URL);
    bootstrap.flush(envelope({ csrfToken: 'bootstrapped-csrf' }));

    const req = await nextRequest(httpMock, REFRESH_URL);
    req.flush(envelope({ accessToken: 'access-three', csrfToken: 'csrf-three' }));

    await expect(pending).resolves.toBe('access-three');
  });

  it('retries once after a 409 rotation-in-progress response', async () => {
    document.cookie = 'csrfToken=csrf-one; Path=/';
    const service = TestBed.inject(TokenService);

    const pending = service.refresh();
    const first = await nextRequest(httpMock, REFRESH_URL);
    first.flush(
      { success: false, error: { code: 'REFRESH_IN_PROGRESS', message: 'Conflict' } },
      { status: 409, statusText: 'Conflict' },
    );

    const second = await nextRequest(httpMock, REFRESH_URL);
    second.flush(envelope({ accessToken: 'access-four', csrfToken: 'csrf-four' }));

    await expect(pending).resolves.toBe('access-four');
  });
});
