// SPDX-License-Identifier: AGPL-3.0-only
import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiService } from './api';

describe('ApiService', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const cases: [string, (api: ApiService) => Promise<unknown>, string, string, unknown][] = [
    ['projects', (a) => a.projects(), 'GET', '/api/projects', null],
    ['project', (a) => a.project('p1'), 'GET', '/api/projects/p1', null],
    [
      'createProject',
      (a) => a.createProject({ name: 'X' }),
      'POST',
      '/api/projects',
      { name: 'X' },
    ],
    [
      'updateProject',
      (a) => a.updateProject('p1', { name: 'Y' }),
      'PATCH',
      '/api/projects/p1',
      { name: 'Y' },
    ],
    ['deleteProject', (a) => a.deleteProject('p1'), 'DELETE', '/api/projects/p1', null],
    [
      'addMember',
      (a) => a.addMember('p1', 'a@b.co', 'reviewer'),
      'POST',
      '/api/projects/p1/members',
      { email: 'a@b.co', role: 'reviewer' },
    ],
    [
      'updateMember',
      (a) => a.updateMember('p1', 'u1', 'owner'),
      'PATCH',
      '/api/projects/p1/members/u1',
      { role: 'owner' },
    ],
    [
      'removeMember',
      (a) => a.removeMember('p1', 'u1'),
      'DELETE',
      '/api/projects/p1/members/u1',
      null,
    ],
    ['mediaList', (a) => a.mediaList('p1'), 'GET', '/api/projects/p1/media', null],
    ['media', (a) => a.media('m1'), 'GET', '/api/media/m1', null],
    [
      'createMedia',
      (a) => a.createMedia('p1', { title: 'E1' }),
      'POST',
      '/api/projects/p1/media',
      { title: 'E1' },
    ],
    [
      'updateMedia',
      (a) => a.updateMedia('m1', { title: 'E2' }),
      'PATCH',
      '/api/media/m1',
      { title: 'E2' },
    ],
    ['deleteMedia', (a) => a.deleteMedia('m1'), 'DELETE', '/api/media/m1', null],
    ['translations', (a) => a.translations('m1'), 'GET', '/api/media/m1/translations', null],
    ['translation', (a) => a.translation('t1'), 'GET', '/api/translations/t1', null],
    [
      'createTranslation',
      (a) => a.createTranslation('m1', { sourceLang: 'en', targetLang: 'es' }),
      'POST',
      '/api/media/m1/translations',
      { sourceLang: 'en', targetLang: 'es' },
    ],
    ['deleteTranslation', (a) => a.deleteTranslation('t1'), 'DELETE', '/api/translations/t1', null],
    [
      'setStatus',
      (a) => a.setStatus('t1', 'in_review'),
      'POST',
      '/api/translations/t1/status',
      { status: 'in_review' },
    ],
    ['cues', (a) => a.cues('t1'), 'GET', '/api/translations/t1/cues', null],
    ['lockCue', (a) => a.lockCue('c1'), 'POST', '/api/cues/c1/lock', {}],
    ['unlockCue', (a) => a.unlockCue('c1'), 'DELETE', '/api/cues/c1/lock', null],
    [
      'updateCue',
      (a) => a.updateCue('c1', { version: 2, text: 'Hola', release: true }),
      'PATCH',
      '/api/cues/c1',
      { version: 2, text: 'Hola', release: true },
    ],
    [
      'register',
      (a) => a.register({ email: 'a@b.co', displayName: 'A', password: 'x'.repeat(10) }),
      'POST',
      '/api/auth/register',
      { email: 'a@b.co', displayName: 'A', password: 'x'.repeat(10) },
    ],
  ];

  it.each(cases)('%s', async (_name, call, method, url, body) => {
    const result = call(api);
    const request = http.expectOne(url);
    expect(request.request.method).toBe(method);
    if (body !== null) {
      expect(request.request.body).toEqual(body);
    }
    request.flush({ ok: true });
    await expect(result).resolves.toBeDefined();
  });

  it('uploads the subtitle file as multipart form data', async () => {
    const file = new File(['1'], 'episode.srt');
    const result = api.importCues('t1', file);
    const request = http.expectOne('/api/translations/t1/import');
    expect(request.request.method).toBe('POST');
    expect((request.request.body as FormData).get('file')).toBeInstanceOf(File);
    request.flush({ imported: 1, format: 'srt', encoding: 'utf-8', warnings: [] });
    expect((await result).imported).toBe(1);
  });

  it('downloads an export with the name the server suggests', async () => {
    const result = api.exportFile('t1', 'vtt', 'source');
    const request = http.expectOne(
      (r) => r.url === '/api/translations/t1/export' && r.params.get('format') === 'vtt',
    );
    expect(request.request.params.get('content')).toBe('source');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['WEBVTT']), {
      headers: new HttpHeaders({ 'Content-Disposition': 'attachment; filename="E1 (en).vtt"' }),
    });
    expect((await result).filename).toBe('E1 (en).vtt');
  });

  it('names the export after the format when the server gives no name', async () => {
    const result = api.exportFile('t1', 'srt', 'text');
    http.expectOne((r) => r.url === '/api/translations/t1/export').flush(new Blob(['1']));
    expect((await result).filename).toBe('subtitles.srt');
  });
});
