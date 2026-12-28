/**
 * Loads a profile YAML into the database.
 * `npm run seed` loads the fictitious example, only if there is no profile yet.
 * `npm run seed -- path/to/profile.yaml` replaces the current profile.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ApiError } from '../src/common/api-error.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ProfileService } from '../src/profile/profile.service.js';

const examplePath = resolve(
  import.meta.dirname,
  '../examples/profile.example.yaml',
);

// Same .env loading as src/main.ts.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function seed(path: string | undefined): Promise<void> {
  // No Nest DI here: tsx does not emit decorator metadata.
  const prisma = new PrismaService();
  try {
    if (!path && (await prisma.profile.count()) > 0) {
      console.error(
        'Já existe um perfil cadastrado; nada foi alterado. ' +
          'Para substituir: npm run seed -- caminho/do/perfil.yaml',
      );
      process.exitCode = 1;
      return;
    }
    const file = path ? resolve(path) : examplePath;
    const profile = await new ProfileService(prisma).importYaml(
      readFileSync(file, 'utf8'),
    );
    console.log(`Perfil de ${profile.identity.name} salvo.`);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    console.error(error.message);
    for (const issue of error.issues ?? []) {
      console.error(`${issue.path} — ${issue.message}`);
    }
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await seed(process.argv[2]);
