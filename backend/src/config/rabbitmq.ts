import amqp, { ChannelModel, Channel } from 'amqplib';
import { env } from './env';
import { logger } from '../shared/utils/logger';

export const PURCHASE_EXCHANGE = 'purchase.direct';
export const PURCHASE_ROUTING_KEY = 'purchase.create';
export const PURCHASE_QUEUE = 'purchase_queue';

export const DLX_EXCHANGE = 'purchase.dlx';
export const DLQ_ROUTING_KEY = 'purchase.dead_letter';
export const PURCHASE_DLQ = 'purchase_dlq';

let connection: ChannelModel | null = null;
let channel: Channel | null = null;

/**
 * Declares all exchanges, queues, and bindings. Idempotent.
 */
export async function assertTopology(ch: Channel): Promise<void> {
  await ch.assertExchange(DLX_EXCHANGE, 'direct', { durable: true });
  await ch.assertQueue(PURCHASE_DLQ, { durable: true });
  await ch.bindQueue(PURCHASE_DLQ, DLX_EXCHANGE, DLQ_ROUTING_KEY);

  await ch.assertExchange(PURCHASE_EXCHANGE, 'direct', { durable: true });
  await ch.assertQueue(PURCHASE_QUEUE, {
    durable: true,
    deadLetterExchange: DLX_EXCHANGE,
    deadLetterRoutingKey: DLQ_ROUTING_KEY,
  });
  await ch.bindQueue(PURCHASE_QUEUE, PURCHASE_EXCHANGE, PURCHASE_ROUTING_KEY);
}

export async function connectRabbitMQ(): Promise<Channel> {
  if (channel) return channel;

  connection = await amqp.connect(env.RABBITMQ_URL);
  connection.on('error', (err) => logger.error({ err }, 'RabbitMQ connection error'));
  connection.on('close', () => {
    logger.warn('RabbitMQ connection closed');
    connection = null;
    channel = null;
  });

  const ch = await connection.createChannel();
  await assertTopology(ch);
  channel = ch;

  logger.info('RabbitMQ connected and topology asserted');
  return ch;
}

export function getChannel(): Channel | null {
  return channel;
}

export async function pingRabbitMQ(): Promise<boolean> {
  try {
    if (!connection) return false;
    // Creating + closing a lightweight channel verifies the broker responds.
    const ch = await connection.createChannel();
    await ch.close();
    return true;
  } catch {
    return false;
  }
}

export async function disconnectRabbitMQ(): Promise<void> {
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
  } catch (err) {
    logger.warn({ err }, 'Error during RabbitMQ disconnect');
  } finally {
    channel = null;
    connection = null;
  }
}
