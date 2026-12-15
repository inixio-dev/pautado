// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { InstanceInfo } from '../core/models';
import { LegalPage } from './legal-page';

const instance: InstanceInfo = {
  publicUrl: 'https://pautado.app',
  operator: 'Example Operator',
  contactEmail: 'privacy@example.com',
  legalNotice: 'Registered in Example.',
  dataLocation: null,
  registrationOpen: false,
  passwordReset: true,
  version: '0.1.0',
  sourceCodeUrl: 'https://github.com/inixio-dev/pautado/tree/v0.1.0',
};

async function render(info: Partial<InstanceInfo> | null) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(LegalPage);
  fixture.detectChanges();
  const request = TestBed.inject(HttpTestingController).expectOne('/api/instance');
  if (info) {
    request.flush({ ...instance, ...info });
  } else {
    request.flush(null, { status: 500, statusText: 'Server Error' });
  }
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
}

describe('LegalPage', () => {
  it('names the operator of the official instance', async () => {
    const text = await render({});
    expect(text).toContain('This is the official Pautado instance.');
    expect(text).toContain('Example Operator');
    expect(text).toContain('privacy@example.com');
    expect(text).toContain('Registered in Example.');
    expect(text).toMatch(/Data stored in ?Not given/);
    expect(text).toContain('pautado_session');
  });

  it('says when a server is not the official instance', async () => {
    const text = await render({ publicUrl: 'https://subs.example.org', operator: null });
    expect(text).toContain('it is not the official instance at https://pautado.app');
    expect(text).toMatch(/Operator ?Not given/);
  });

  it('still shows where the source code is when the details fail to load', async () => {
    const text = await render(null);
    expect(text).toContain('could not be loaded');
    expect(text).toContain('https://github.com/inixio-dev/pautado');
  });

  it('links to the source code of the running version', async () => {
    const text = await render({});
    expect(text).toContain('https://github.com/inixio-dev/pautado/tree/v0.1.0');
    expect(text).toContain('This server runs version 0.1.0.');
    expect(text).toContain('Terms of use');
  });
});
