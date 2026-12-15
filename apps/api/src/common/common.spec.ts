// SPDX-License-Identifier: AGPL-3.0-only
import { BadRequestException } from '@nestjs/common';
import { DEFAULT_QC_RULES } from '@pautado/subtitles';
import { Types } from 'mongoose';
import { ObjectIdPipe } from './object-id.js';
import { effectiveQcRules, qcOverrides } from './qc-rules.js';
import { withoutUndefined } from './without-undefined.js';

describe('ObjectIdPipe', () => {
  const pipe = new ObjectIdPipe();

  it('turns a valid id into an ObjectId', () => {
    const id = new Types.ObjectId().toString();
    const result = pipe.transform(id);
    expect(result).toBeInstanceOf(Types.ObjectId);
    expect(result.toString()).toBe(id);
  });

  it.each([
    ['too short', 'abc'],
    ['12 characters, which Mongoose would accept', 'aaaaaaaaaaaa'],
    ['not hex', 'z'.repeat(24)],
    ['an operator injection', '{"$ne":null}'],
    ['empty', ''],
  ])('rejects %s with a 400', (_, value) => {
    expect(() => pipe.transform(value)).toThrow(BadRequestException);
  });
});

describe('QC rule overrides', () => {
  it('keeps only known numeric rules', () => {
    expect(
      qcOverrides({
        maxCps: 15,
        maxCpl: undefined,
        maxLines: null,
        minGapMs: '80',
        other: 1,
      }),
    ).toEqual({ maxCps: 15 });
  });

  it('fills the rest with the defaults', () => {
    expect(effectiveQcRules({ maxCpl: 37 })).toEqual({
      ...DEFAULT_QC_RULES,
      maxCpl: 37,
    });
    expect(effectiveQcRules(null)).toEqual(DEFAULT_QC_RULES);
    expect(effectiveQcRules(undefined)).toEqual(DEFAULT_QC_RULES);
  });

  it('is not fooled by DTO instances whose unsent fields are undefined', () => {
    class Dto {
      maxCps?: number = undefined;
      maxCpl?: number = 40;
    }
    expect(effectiveQcRules(new Dto())).toEqual({
      ...DEFAULT_QC_RULES,
      maxCpl: 40,
    });
  });
});

describe('withoutUndefined', () => {
  it('drops undefined values but keeps null, false, 0 and empty strings', () => {
    expect(
      withoutUndefined({ a: undefined, b: null, c: false, d: 0, e: '' }),
    ).toEqual({
      b: null,
      c: false,
      d: 0,
      e: '',
    });
  });
});
