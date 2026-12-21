import { createApp } from './app.factory.js';

async function bootstrap() {
  const app = await createApp();
  await app.listen(process.env.PORT ?? 3001, '127.0.0.1');
}
await bootstrap();
