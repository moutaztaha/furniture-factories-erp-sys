import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const departments = await prisma.department.findMany();
  console.log('--- Departments in Database ---');
  departments.forEach((dept) => {
    console.log(`ID: ${dept.id}, Name: ${dept.name}, Type: ${dept.type}`);
  });
  console.log('--------------------------------');
}

main()
  .catch((e) => console.error(e))
  .finally(() => prisma.$disconnect());
