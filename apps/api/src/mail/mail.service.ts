// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { Env } from '../config/env.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly mode: Env['MAIL_TRANSPORT'];
  private readonly from: string;
  private readonly transporter: Transporter | null;
  readonly publicUrl: string;

  constructor(config: ConfigService<Env, true>) {
    this.mode = config.get('MAIL_TRANSPORT', { infer: true });
    this.from =
      config.get('MAIL_FROM', { infer: true }) ?? 'Pautado <pautado@localhost>';
    this.publicUrl =
      config.get('PUBLIC_URL', { infer: true }) ?? 'http://localhost:4200';
    const url = config.get('SMTP_URL', { infer: true });
    this.transporter =
      this.mode === 'smtp' && url ? createTransport(url) : null;
  }

  get enabled(): boolean {
    return this.mode !== 'none';
  }

  get transport(): Env['MAIL_TRANSPORT'] {
    return this.mode;
  }

  /** Connects and signs in to the SMTP server without sending anything. */
  async verify(): Promise<void> {
    await this.transporter?.verify();
  }

  async send(mail: Mail): Promise<void> {
    if (this.mode === 'none') {
      throw new Error('Email is not configured on this server');
    }
    if (this.mode === 'log' || !this.transporter) {
      this.logger.warn(
        { to: mail.to, subject: mail.subject, text: mail.text },
        'Email not sent (MAIL_TRANSPORT=log)',
      );
      return;
    }
    await this.transporter.sendMail({ from: this.from, ...mail });
    this.logger.log({ subject: mail.subject }, 'Email sent');
  }
}
