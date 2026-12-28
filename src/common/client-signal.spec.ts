import { once } from 'node:events';
import { createServer, request, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Response } from 'express';
import { clientSignal } from './client-signal.js';

const server = createServer();

beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});

afterAll(() => {
  server.close();
});

/** A request the server has received and not answered yet. */
async function open() {
  const arrived = once(server, 'request');
  const { port } = server.address() as AddressInfo;
  const client = request({ host: '127.0.0.1', port });
  client.on('error', () => undefined);
  client.on('response', (answer) => answer.resume());
  client.end();
  const [, response] = (await arrived) as [unknown, ServerResponse];
  return { client, response: response as unknown as Response };
}

describe('clientSignal', () => {
  it('aborta quando o cliente desliga antes da resposta', async () => {
    const { client, response } = await open();
    const signal = clientSignal(response);
    expect(signal.aborted).toBe(false);

    const closed = once(response, 'close');
    client.destroy();
    await closed;

    expect(signal.aborted).toBe(true);
  });

  it('já nasce abortado se o cliente saiu antes', async () => {
    const { client, response } = await open();
    const closed = once(response, 'close');
    client.destroy();
    await closed;

    expect(clientSignal(response).aborted).toBe(true);
  });

  it('não aborta depois de uma resposta entregue', async () => {
    const { response } = await open();
    const signal = clientSignal(response);
    const closed = once(response, 'close');
    response.end('ok');
    await closed;

    expect(signal.aborted).toBe(false);
    expect(clientSignal(response).aborted).toBe(false);
  });
});
