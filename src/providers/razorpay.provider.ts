import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { decryptSecret } from '../utils/crypto.js';

export interface RazorpayRuntimeConfig {
  mode: 'TEST' | 'LIVE';
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  isMock: boolean;
}

export async function getRazorpayConfig(): Promise<RazorpayRuntimeConfig> {
  const settings = await prisma.systemSettings.findUnique({ where: { id: 'default' } });
  const keyId = decryptSecret(settings?.razorpayKeyIdEnc) || env.RAZORPAY_KEY_ID || '';
  const keySecret = decryptSecret(settings?.razorpayKeySecretEnc) || env.RAZORPAY_KEY_SECRET || '';
  const webhookSecret =
    decryptSecret(settings?.razorpayWebhookSecretEnc) || env.RAZORPAY_WEBHOOK_SECRET || 'dev_webhook_secret';
  const mode = settings?.razorpayMode ?? 'TEST';
  const isMock = env.RAZORPAY_MOCK_MODE || !keyId || !keySecret;

  return {
    mode,
    keyId: keyId || 'rzp_test_mock_edupulse',
    keySecret: keySecret || 'rzp_test_mock_secret',
    webhookSecret,
    isMock,
  };
}

export function createRazorpayClient(cfg: RazorpayRuntimeConfig): Razorpay {
  return new Razorpay({
    key_id: cfg.keyId,
    key_secret: cfg.keySecret,
  });
}
