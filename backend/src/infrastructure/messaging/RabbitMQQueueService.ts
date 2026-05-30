import { Channel } from 'amqplib';
import { IQueueService } from '../../application/services/QueueService';
import { PurchaseMessage } from '../../shared/types';
import {
  PURCHASE_EXCHANGE,
  PURCHASE_ROUTING_KEY,
  getChannel,
} from '../../config/rabbitmq';

export class RabbitMQQueueService implements IQueueService {
  constructor(private channelProvider: () => Channel | null = getChannel) {}

  isAvailable(): boolean {
    return this.channelProvider() !== null;
  }

  async publishPurchase(message: PurchaseMessage): Promise<void> {
    const channel = this.channelProvider();
    if (!channel) {
      throw new Error('RabbitMQ channel unavailable');
    }

    const payload = Buffer.from(JSON.stringify(message));
    const ok = channel.publish(
      PURCHASE_EXCHANGE,
      PURCHASE_ROUTING_KEY,
      payload,
      {
        persistent: true, // deliveryMode 2 — survives broker restart
        contentType: 'application/json',
        messageId: message.purchaseId,
        timestamp: Date.now(),
      },
    );

    if (!ok) {
      // Buffer full — treat as a publish failure so the caller rolls back.
      throw new Error('RabbitMQ publish buffer full');
    }
  }
}
