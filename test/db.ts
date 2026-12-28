import type { PrismaService } from '../src/prisma/prisma.service.js';

/** Empties the test tables between tests. Add new tables here as they appear. */
export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Profile", "ProfileDraft", "HiddenTerm"',
  );
}
