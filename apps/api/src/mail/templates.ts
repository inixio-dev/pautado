// SPDX-License-Identifier: AGPL-3.0-only
export const MAIL_LANGUAGES = ['en', 'es'] as const;
export type MailLanguage = (typeof MAIL_LANGUAGES)[number];

export function passwordResetMail(
  language: MailLanguage,
  name: string,
  link: string,
  minutes: number,
) {
  if (language === 'es') {
    return {
      subject: 'Restablece tu contraseña de Pautado',
      text: [
        `Hola, ${name}:`,
        '',
        'Alguien (esperamos que tú) ha pedido restablecer la contraseña de tu cuenta de Pautado. Para elegir una nueva, abre este enlace:',
        '',
        link,
        '',
        `El enlace caduca en ${minutes} minutos y solo sirve una vez. Al cambiar la contraseña se cerrará la sesión en todos tus dispositivos.`,
        '',
        'Si no lo has pedido tú, ignora este mensaje: tu contraseña no cambiará.',
      ].join('\n'),
    };
  }
  return {
    subject: 'Reset your Pautado password',
    text: [
      `Hello ${name},`,
      '',
      'Someone, hopefully you, asked to reset the password of your Pautado account. To choose a new one, open this link:',
      '',
      link,
      '',
      `The link expires in ${minutes} minutes and works once. Changing the password signs you out on every device.`,
      '',
      'If it was not you, ignore this message: your password will not change.',
    ].join('\n'),
  };
}

export function contentReportMail(report: {
  id: string;
  reason: string;
  location: string;
  details: string;
  reporterName: string;
  reporterEmail: string;
}) {
  return {
    subject: `[Pautado] Content report ${report.id} (${report.reason})`,
    text: [
      `Report: ${report.id}`,
      `Reason: ${report.reason}`,
      `Content: ${report.location}`,
      `From: ${report.reporterName} <${report.reporterEmail}>`,
      '',
      report.details,
      '',
      'Review it with: node dist/apps/api/main.js admin reports list',
    ].join('\n'),
  };
}
