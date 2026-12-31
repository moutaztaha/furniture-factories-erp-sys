import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Backfill ConfiguredItem.bomTemplateId from bomTemplateVersionId
  const configuredItems = await prisma.configuredItem.findMany({
    where: { bomTemplateVersionId: { not: null }, bomTemplateId: null },
    select: { id: true, bomTemplateVersionId: true },
  });
  let ciCount = 0;
  for (const ci of configuredItems) {
    if (!ci.bomTemplateVersionId) continue;
    const template = await prisma.bomTemplate.findFirst({ where: { id: ci.bomTemplateVersionId } });
    if (template) {
      await prisma.configuredItem.update({
        where: { id: ci.id },
        data: { bomTemplateId: template.id },
      });
      ciCount++;
    }
  }
  console.log(`Backfilled ${ciCount} configured items with bomTemplateId`);

  // Backfill BomPart.constructionMethodId from constructionNote
  const parts = await prisma.bomPart.findMany({
    where: { constructionNote: { not: null }, constructionMethodId: null },
    select: { id: true, constructionNote: true },
  });
  let partCount = 0;
  for (const part of parts) {
    if (!part.constructionNote) continue;
    const method = await prisma.constructionMethod.findFirst({ where: { code: part.constructionNote } });
    if (method) {
      await prisma.bomPart.update({
        where: { id: part.id },
        data: { constructionMethodId: method.id },
      });
      partCount++;
    }
  }
  console.log(`Backfilled ${partCount} BOM parts with constructionMethodId`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
