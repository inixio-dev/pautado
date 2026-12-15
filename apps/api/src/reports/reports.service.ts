// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import type { Env } from '../config/env.js';
import { ContentReport } from '../database/schemas.js';
import { MailService } from '../mail/mail.service.js';
import { contentReportMail } from '../mail/templates.js';
import type { CreateReportDto } from './reports.dto.js';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @InjectModel(ContentReport.name)
    private readonly reports: Model<ContentReport>,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async create(dto: CreateReportDto) {
    const fields = {
      reason: dto.reason,
      location: dto.location,
      details: dto.details,
      reporterName: dto.reporterName,
      reporterEmail: dto.reporterEmail,
    };
    const report = await this.reports.create(fields);
    const id = report.id as string;
    this.logger.warn({ reportId: id, reason: dto.reason }, 'Content reported');
    const contact = this.config.get('INSTANCE_CONTACT_EMAIL', { infer: true });
    if (contact && this.mail.enabled) {
      try {
        await this.mail.send({
          to: contact,
          replyTo: dto.reporterEmail,
          ...contentReportMail({ id, ...fields }),
        });
      } catch (error) {
        this.logger.error(
          { reportId: id, err: error },
          'Could not email the content report; it is stored anyway',
        );
      }
    }
    return { id };
  }

  list(includeResolved = false) {
    return this.reports
      .find(includeResolved ? {} : { resolvedAt: null })
      .sort({ createdAt: -1 })
      .lean();
  }

  async find(id: string) {
    const report = isValidObjectId(id)
      ? await this.reports.findById(id).lean()
      : null;
    if (!report) {
      throw new NotFoundException('Report not found');
    }
    return report;
  }

  async resolve(id: string, resolution: string) {
    const report = isValidObjectId(id)
      ? await this.reports
          .findByIdAndUpdate(
            id,
            { $set: { resolvedAt: new Date(), resolution } },
            { new: true },
          )
          .lean()
      : null;
    if (!report) {
      throw new NotFoundException('Report not found');
    }
    this.logger.log({ reportId: id }, 'Content report resolved');
    return report;
  }
}
