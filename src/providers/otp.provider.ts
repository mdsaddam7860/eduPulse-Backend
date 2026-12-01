import axios from 'axios';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface OtpProvider {
  sendOtp(mobile: string, otp: string): Promise<void>;
}

class ConsoleOtpProvider implements OtpProvider {
  async sendOtp(mobile: string, otp: string): Promise<void> {
    if (env.NODE_ENV === 'development') {
      logger.info(`[DEV OTP] Target=${mobile} Code=${otp}`);
    } else {
      logger.info(`OTP dispatched via console provider to ${mobile.slice(-4)}`);
    }
  }
}

class Msg91OtpProvider implements OtpProvider {
  async sendOtp(mobile: string, otp: string): Promise<void> {
    const authKey = env.MSG91_AUTH_KEY;
    const templateId = env.MSG91_TEMPLATE_ID;
    const senderId = env.MSG91_SENDER_ID;

    if (!authKey || !templateId) {
      logger.warn('MSG91 credentials missing; falling back to console OTP log');
      await new ConsoleOtpProvider().sendOtp(mobile, otp);
      return;
    }

    await axios.post(
      'https://control.msg91.com/api/v5/otp',
      {
        template_id: templateId,
        mobile: mobile.replace(/^\+/, ''),
        sender: senderId || undefined,
        otp,
      },
      {
        headers: { authkey: authKey, 'Content-Type': 'application/json' },
        timeout: 30000,
      },
    );
  }
}

export function getOtpProvider(): OtpProvider {
  return env.OTP_PROVIDER === 'msg91' ? new Msg91OtpProvider() : new ConsoleOtpProvider();
}
