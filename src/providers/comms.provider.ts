import axios from 'axios';
import nodemailer from 'nodemailer';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import { decryptSecret } from '../utils/crypto.js';

export async function dispatchEmailAndWhatsapp(params: {
  students: Array<{ email: string | null; mobile: string; name: string }>;
  subject: string;
  bodyText: string;
  whatsappTemplateText?: string;
}): Promise<void> {
  const settings = await prisma.systemSettings.findUnique({ where: { id: 'default' } });
  if (!settings || params.students.length === 0) return;

  // 1. SMTP Email dispatch
  if (settings.smtpHost && settings.smtpUser && settings.smtpFromEmail) {
    const pass = decryptSecret(settings.smtpPassEnc) ?? '';
    const transporter = nodemailer.createTransport({
      host: settings.smtpHost,
      port: settings.smtpPort ?? 587,
      secure: settings.smtpSecure,
      auth: { user: settings.smtpUser, pass },
      connectionTimeout: 10000,
    });

    for (const st of params.students) {
      if (!st.email) continue;
      try {
        await transporter.sendMail({
          from: settings.smtpFromEmail,
          to: st.email,
          subject: params.subject,
          text: `Hi ${st.name},\n\n${params.bodyText}\n\n— ${settings.instituteName}`,
        });
      } catch (err) {
        logger.warn('SMTP email send failed', { to: st.email, err: err instanceof Error ? err.message : err });
      }
    }
  }

  // 2. WhatsApp Meta Cloud API dispatch
  if (settings.whatsappEnabled && settings.whatsappRemindersEnabled && settings.whatsappPhoneNumberId) {
    const token = decryptSecret(settings.whatsappAccessTokenEnc);
    if (token) {
      const msgText = params.whatsappTemplateText ?? `${params.subject}: ${params.bodyText}`;
      for (const st of params.students) {
        const to = st.mobile.replace(/^\+/, '').replace(/\s+/g, '');
        try {
          await axios.post(
            `https://graph.facebook.com/v20.0/${settings.whatsappPhoneNumberId}/messages`,
            {
              messaging_product: 'whatsapp',
              to,
              type: 'text',
              text: { body: msgText },
            },
            {
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              timeout: 30000,
            },
          );
        } catch (err) {
          logger.warn('WhatsApp dispatch failed', { to: to.slice(-4), err: err instanceof Error ? err.message : err });
        }
      }
    }
  }
}
