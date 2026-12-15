// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { filenameFrom, saveFile } from './download';
import { apiErrorMessage, conflictCue } from './errors';
import { languageName } from './languages';
import type { Project } from './models';
import { allowedTransitions, canEditCues, hasRole, roleIn } from './roles';

describe('roles', () => {
  it('ranks translator < reviewer < owner', () => {
    expect(hasRole('owner', 'reviewer')).toBe(true);
    expect(hasRole('reviewer', 'reviewer')).toBe(true);
    expect(hasRole('translator', 'reviewer')).toBe(false);
    expect(hasRole(null, 'translator')).toBe(false);
  });

  it('finds the role of a user in a project', () => {
    const project = {
      members: [{ userId: 'a', role: 'reviewer' }],
    } as Project;
    expect(roleIn(project, 'a')).toBe('reviewer');
    expect(roleIn(project, 'b')).toBeNull();
    expect(roleIn(undefined, 'a')).toBeNull();
  });

  it.each([
    ['in_progress', 'translator', ['in_review']],
    ['in_review', 'translator', []],
    ['in_review', 'reviewer', ['in_progress', 'approved']],
    ['approved', 'reviewer', []],
    ['approved', 'owner', ['in_review']],
  ] as const)('from %s a %s can move to %j', (status, role, expected) => {
    expect(allowedTransitions(status, role)).toEqual(expected);
  });

  it.each([
    ['in_progress', 'translator', true],
    ['in_review', 'translator', false],
    ['in_review', 'reviewer', true],
    ['approved', 'owner', false],
  ] as const)('while %s a %s can edit: %s', (status, role, expected) => {
    expect(canEditCues(status, role)).toBe(expected);
  });
});

describe('apiErrorMessage', () => {
  const http = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

  it('uses the message the API sends', () => {
    expect(apiErrorMessage(http(409, { message: 'Already a member' }))).toBe('Already a member');
  });

  it('joins validation messages', () => {
    expect(apiErrorMessage(http(400, { message: ['name is empty', 'bad email'] }))).toBe(
      'name is empty. bad email',
    );
  });

  it('explains when the server cannot be reached', () => {
    expect(apiErrorMessage(http(0))).toContain("Can't reach the server");
    expect(apiErrorMessage(http(502))).toContain("Can't reach the server");
  });

  it('falls back when there is no usable message', () => {
    expect(apiErrorMessage(http(404, { message: [] }), 'Not here')).toBe('Not here');
    expect(apiErrorMessage(new Error('boom'))).toBe('Something went wrong. Try again.');
  });

  it('extracts the current cue from a conflict', () => {
    expect(conflictCue(http(409, { message: 'x', cue: { id: 'c1' } }))).toEqual({ id: 'c1' });
    expect(conflictCue(http(409, { message: 'x' }))).toBeNull();
    expect(conflictCue(http(403, { cue: { id: 'c1' } }))).toBeNull();
  });
});

describe('downloads', () => {
  it.each([
    ['attachment; filename="Episode 1 (es).srt"', 'Episode 1 (es).srt'],
    [`attachment; filename*=UTF-8''Cap%C3%ADtulo%201.srt`, 'Capítulo 1.srt'],
    [`attachment; filename*=UTF-8''%E0%A4%A.srt`, 'fallback.srt'],
    ['attachment', 'fallback.srt'],
    [null, 'fallback.srt'],
  ])('reads the file name from %s', (header, expected) => {
    expect(filenameFrom(header, 'fallback.srt')).toBe(expected);
  });

  it('saves a blob through a temporary link', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    saveFile(document, new Blob(['1']), 'a.srt');
    expect(click).toHaveBeenCalled();
    expect(create).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:x');
    vi.restoreAllMocks();
  });
});

describe('languageName', () => {
  it('names languages in English and keeps unknown tags', () => {
    expect(languageName('es')).toBe('Spanish');
    expect(languageName('es-419')).toBe('Latin American Spanish');
    expect(languageName('not a tag')).toBe('not a tag');
  });
});
