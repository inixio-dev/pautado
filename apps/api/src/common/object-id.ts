// SPDX-License-Identifier: AGPL-3.0-only
import { BadRequestException, PipeTransform } from '@nestjs/common';
import { isValidObjectId, Types } from 'mongoose';

export class ObjectIdPipe implements PipeTransform<string, Types.ObjectId> {
  transform(value: string): Types.ObjectId {
    if (
      typeof value !== 'string' ||
      !/^[a-f\d]{24}$/i.test(value) ||
      !isValidObjectId(value)
    ) {
      throw new BadRequestException(`Invalid id: ${value}`);
    }
    return new Types.ObjectId(value);
  }
}
