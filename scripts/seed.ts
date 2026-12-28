/**
 * Loads a profile YAML into the database.
 * `npm run seed` loads the fictitious example, only if there is no profile yet.
 * `npm run seed -- path/to/profile.yaml` replaces the current profile.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ApiError } from '../src/common/api-error.js';
import { Prisma } from '../src/generated/prisma/client.js';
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

/** A mistake of whoever runs the script: the message alone is enough. */
function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

function readYaml(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    fail(`Não consegui ler o arquivo: ${file}`);
  }
}

async function seed(path: string | undefined): Promise<void> {
  // No Nest DI here: tsx does not emit decorator metadata.
  const prisma = new PrismaService();
  try {
    // Asked even when replacing: a stopped database has to fail here, with its
    // own error, which the save would turn into a generic one.
    const profiles = await prisma.profile.count();
    if (!path && profiles > 0) {
      console.error(
        'Já existe um perfil cadastrado; nada foi alterado. ' +
          'Para substituir: npm run seed -- caminho/do/perfil.yaml',
      );
      process.exitCode = 1;
      return;
    }
    const file = path ? resolve(path) : examplePath;
    const yaml = readYaml(file);
    if (yaml === undefined) return;
    const profile = await new ProfileService(prisma).importYaml(yaml);
    console.log(`Perfil de ${profile.identity.name} salvo.`);
  } catch (error) {
    // P1001: nothing answers at the address in DATABASE_URL.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P1001'
    ) {
      fail(
        'Não consegui acessar o banco. Ele está rodando? Suba com: npm run db:up',
      );
      return;
    }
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
