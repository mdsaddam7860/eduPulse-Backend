import { Prisma } from '@prisma/client';

export async function nextReceiptNumber(tx: Prisma.TransactionClient): Promise<string> {
  const row = await tx.sequenceCounter.upsert({
    where: { key: 'receipt' },
    create: { key: 'receipt', value: 1 },
    update: { value: { increment: 1 } },
  });
  return `EPA-${String(row.value).padStart(4, '0')}`;
}

export async function nextRollNumber(tx: Prisma.TransactionClient, academicYear: number): Promise<string> {
  const key = `roll_${academicYear}`;
  const row = await tx.sequenceCounter.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `EP-${academicYear}-${String(row.value).padStart(3, '0')}`;
}
