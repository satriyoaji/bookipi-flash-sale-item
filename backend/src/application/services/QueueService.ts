import { PurchaseMessage } from '../../shared/types';

/**
 * Abstraction over the message broker publish operation.
 * Implemented by RabbitMQQueueService in the infrastructure layer.
 */
export interface IQueueService {
  /** Publishes a durable, persistent purchase message. Throws on failure. */
  publishPurchase(message: PurchaseMessage): Promise<void>;

  /** Whether the broker connection is currently available. */
  isAvailable(): boolean;
}
