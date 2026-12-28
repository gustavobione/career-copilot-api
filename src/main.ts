import { existsSync } from 'node:fs';
import { createApp } from './app.factory.js';

// Carrega o .env local (se existir). Variáveis já definidas no ambiente têm prioridade.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function bootstrap() {
  const app = await createApp();
  // So Ctrl+C stops a running Claude call and removes its temporary folder.
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3001, '127.0.0.1');
}
await bootstrap();
