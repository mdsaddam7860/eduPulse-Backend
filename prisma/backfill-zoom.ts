import { PrismaClient } from '@prisma/client';
import { parseZoomUrl } from '../src/providers/zoom.provider.js';
import { encryptSecret } from '../src/utils/crypto.js';

const prisma = new PrismaClient();

async function main() {
  const sessions = await prisma.classSession.findMany({
    where: { meetingUrl: { not: null } },
  });

  let updated = 0;
  for (const s of sessions) {
    if (!s.meetingUrl) continue;
    const parsed = parseZoomUrl(s.meetingUrl);
    if (!parsed) {
      await prisma.classSession.update({
        where: { id: s.id },
        data: { meetingNumber: null },
      });
      continue;
    }

    await prisma.classSession.update({
      where: { id: s.id },
      data: {
        meetingProvider: 'ZOOM',
        meetingNumber: parsed.meetingNumber,
        meetingPasscode: parsed.passcode ? encryptSecret(parsed.passcode) : s.meetingPasscode,
        externalMeetingId: parsed.meetingNumber,
      },
    });
    updated += 1;
  }

  console.log(`Zoom backfill complete. Updated ${updated} of ${sessions.length} sessions.`);
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
