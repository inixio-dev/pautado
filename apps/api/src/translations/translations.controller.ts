// SPDX-License-Identifier: AGPL-3.0-only
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Types } from 'mongoose';
import { CurrentUser } from '../common/auth-user.js';
import type { AuthUser } from '../common/auth-user.js';
import { ObjectIdPipe } from '../common/object-id.js';
import {
  CreateTranslationDto,
  ExportQueryDto,
  ImportQueryDto,
  QcQueryDto,
  SetStatusDto,
} from './translations.dto.js';
import { TranslationsService } from './translations.service.js';
import type { UploadedSubtitle } from './translations.service.js';

const MAX_SUBTITLE_FILE_BYTES = 5 * 1024 * 1024;

@Controller()
export class TranslationsController {
  constructor(private readonly translations: TranslationsService) {}

  @Post('media/:mediaId/translations')
  create(
    @CurrentUser() user: AuthUser,
    @Param('mediaId', ObjectIdPipe) mediaId: Types.ObjectId,
    @Body() dto: CreateTranslationDto,
  ) {
    return this.translations.create(user, mediaId, dto);
  }

  @Get('media/:mediaId/translations')
  list(
    @CurrentUser() user: AuthUser,
    @Param('mediaId', ObjectIdPipe) mediaId: Types.ObjectId,
  ) {
    return this.translations.listForMedia(user, mediaId);
  }

  @Get('translations/:id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.translations.get(user, id);
  }

  @Delete('translations/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.translations.remove(user, id);
  }

  @Post('translations/:id/status')
  @HttpCode(200)
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Body() dto: SetStatusDto,
  ) {
    return this.translations.setStatus(user, id, dto.status);
  }

  @Post('translations/:id/import')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SUBTITLE_FILE_BYTES, files: 1 },
    }),
  )
  import(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Query() query: ImportQueryDto,
    @UploadedFile() file: UploadedSubtitle | undefined,
  ) {
    return this.translations.import(user, id, file, query.format);
  }

  @Get('translations/:id/export')
  async export(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Query() query: ExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { body, filename, contentType } = await this.translations.export(
      user,
      id,
      query,
    );
    res.attachment(filename);
    res.type(`${contentType}; charset=utf-8`);
    return body;
  }

  @Get('translations/:id/qc')
  qc(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Query() query: QcQueryDto,
  ) {
    return this.translations.qc(user, id, query.content);
  }
}
