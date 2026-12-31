// ============================================================
// One-time database healing for order attachment file names
// ============================================================

const { PrismaClient } = require('@prisma/client');
const { sanitizeUploadedFileName } = require('../backend/dist/backend/src/common/filename-utils.js');

const prisma = new PrismaClient();

async function heal() {
  console.log('Scanning order attachments for corrupted filenames...');
  const attachments = await prisma.orderAttachment.findMany({
    select: { id: true, fileName: true },
  });

  let healedCount = 0;
  for (const att of attachments) {
    const clean = sanitizeUploadedFileName(att.fileName);
    if (clean && clean !== att.fileName) {
      console.log(`Healing [${att.id}]:`);
      console.log(`  Old: ${att.fileName}`);
      console.log(`  New: ${clean}`);
      await prisma.orderAttachment.update({
        where: { id: att.id },
        data: { fileName: clean },
      });
      healedCount++;
    }
  }

  console.log(`Completed. Successfully healed ${healedCount} attachment filenames out of ${attachments.length} total.`);
  await prisma.$disconnect();
}

heal().catch((err) => {
  console.error('Healing failed:', err);
  process.exit(1);
});
