import { existsSync } from 'node:fs';
import { createApp } from './app.factory.js';

// Carrega o .env local (se existir). Variáveis já definidas no ambiente têm prioridade.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function bootstrap() {
  const app = await createApp();
  await app.listen(process.env.PORT ?? 3001, '127.0.0.1');
}
await bootstrap();
