import { v4 as uuidv4 } from 'uuid';
import { IPurchaseStrategy } from './IPurchaseStrategy';
import { IQueueService } from '../services/QueueService';
import { IStockService } from '../services/StockService';
import { PurchaseCommand, PurchaseResult } from '../../shared/types';
import { PurchaseFailedError } from '../../shared/errors/DomainError';
import { logger } from '../../shared/utils/logger';

/**
 * ASYNC strategy (opt-in): publishes a durable message to RabbitMQ and returns
 * 202 immediately. The worker persists to MongoDB. If publish fails after the
 * Redis reservation, the reservation is rolled back so no stock is leaked.
 */
export class AsyncPurchaseStrategy implements IPurchaseStrategy {
  constructor(
    private readonly queueService: IQueueService,
    private readonly stockService: IStockService,
  ) {}

  async execute(cmd: PurchaseCommand): Promise<PurchaseResult> {
    const purchaseId = uuidv4();
    try {
      await this.queueService.publishPurchase({
        purchaseId,
        saleId: cmd.saleId,
        userId: cmd.userId,
        timestamp: new Date().toISOString(),
        retryCount: 0,
      });

      logger.info(
        { userId: cmd.userId, saleId: cmd.saleId, purchaseId, purchaseMode: 'async' },
        'Purchase queued (async)',
      );

      return {
        purchaseId,
        status: 'queued',
        httpStatus: 202,
        mode: 'async',
        message:
          'Your purchase is being processed. Poll /purchase/status for confirmation.',
      };
    } catch (err) {
      logger.error(
        { err, userId: cmd.userId, saleId: cmd.saleId, purchaseMode: 'async' },
        'Async publish failed — rolling back Redis',
      );
      await this.stockService.rollback(cmd.saleId, cmd.userId);
      throw new PurchaseFailedError(503, 'QUEUE_UNAVAILABLE');
    }
  }
}
