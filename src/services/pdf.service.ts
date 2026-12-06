import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { Lang, receiptLabels } from '../utils/i18n.js';

export interface ReceiptPdfInput {
  number: string;
  paidAt: Date;
  studentName: string;
  rollNo: string;
  batchName: string;
  installmentTitle: string;
  amountPaise: number;
  method: string;
  paymentId: string;
}

function formatReadableIst(date: Date): string {
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' IST'
  );
}

export async function generateReceiptPdfBuffer(input: ReceiptPdfInput, _lang: Lang = 'en'): Promise<Buffer> {
  const settings = await prisma.systemSettings.findUnique({ where: { id: 'default' } });
  const instituteName = settings?.instituteName || env.INSTITUTE_NAME;
  const instituteAddress = settings?.instituteAddress || env.INSTITUTE_ADDRESS;
  const institutePhone = settings?.institutePhone || env.INSTITUTE_PHONE;
  const instituteEmail = settings?.instituteEmail || env.INSTITUTE_EMAIL;
  const instituteGstin = settings?.instituteGstin || env.INSTITUTE_GSTIN;
  const primaryColor = settings?.primaryBrandColor || '#2563EB';
  const labels = receiptLabels.en;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header banner
    doc.rect(0, 0, doc.page.width, 96).fill(primaryColor);
    doc.fillColor('#FFFFFF').fontSize(20).font('Helvetica-Bold').text(instituteName, 50, 26);
    doc
      .fontSize(9.5)
      .font('Helvetica')
      .text(`${instituteAddress}  |  ${institutePhone}  |  ${instituteEmail}`, 50, 54);
    if (instituteGstin) {
      doc.text(`${labels.gstin}: ${instituteGstin}`, 50, 70);
    }

    // Receipt title
    doc.fillColor('#111827').fontSize(15).font('Helvetica-Bold').text(labels.title, 50, 120);
    doc
      .fillColor('#059669')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(labels.paid, 450, 122, { align: 'right', width: 95 });

    doc.moveTo(50, 148).lineTo(545, 148).strokeColor('#E5E7EB').stroke();

    const rows: [string, string][] = [
      [labels.receiptNo, input.number],
      [labels.date, formatReadableIst(input.paidAt)],
      [labels.studentName, input.studentName],
      [labels.rollNo, input.rollNo],
      [labels.batch, input.batchName],
      [labels.installment, input.installmentTitle],
      [labels.method, input.method],
      [labels.transactionId, input.paymentId],
    ];

    let y = 170;
    for (const [k, v] of rows) {
      doc.fillColor('#6B7280').fontSize(10.5).font('Helvetica').text(k, 50, y, { width: 180 });
      doc.fillColor('#111827').fontSize(10.5).font('Helvetica-Bold').text(v, 240, y, { width: 305 });
      y += 26;
    }

    // Amount Box
    y += 12;
    doc.rect(50, y, 495, 52).fill('#F3F4F6');
    const inrFormatted = `INR ${(input.amountPaise / 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    doc.fillColor('#374151').fontSize(11).font('Helvetica-Bold').text(labels.amountPaid, 66, y + 18);
    doc
      .fillColor(primaryColor)
      .fontSize(15)
      .font('Helvetica-Bold')
      .text(inrFormatted, 280, y + 16, { width: 245, align: 'right' });

    // Footer
    doc
      .fillColor('#9CA3AF')
      .fontSize(9)
      .font('Helvetica')
      .text(labels.footer, 50, 740, { align: 'center', width: 495 });

    doc.end();
  });
}