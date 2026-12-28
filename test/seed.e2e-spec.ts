import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Runs `npm run seed` against the test database, or the one given. */
function seed(args: string[], databaseUrl = process.env.DATABASE_URL) {
  return spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/seed.ts', ...args],
    { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: 'utf8' },
  );
}

describe('seed (e2e)', { timeout: 60_000 }, () => {
  it('arquivo que não abre → só a mensagem', () => {
    const { status, stderr } = seed(['nao-existe.yaml']);

    expect(stderr.trim()).toBe(
      `Não consegui ler o arquivo: ${resolve('nao-existe.yaml')}`,
    );
    expect(status).toBe(1);
  });

  it('banco que não responde → só a mensagem', () => {
    // Nothing listens on port 1.
    const closed =
      'postgresql://copilot:copilot@127.0.0.1:1/career_copilot_test';

    const { status, stderr } = seed(['examples/profile.example.yaml'], closed);

    expect(stderr.trim()).toBe(
      'Não consegui acessar o banco. Ele está rodando? Suba com: npm run db:up',
    );
    expect(status).toBe(1);
  });
});
