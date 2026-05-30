import { Channel, ConsumeMessage } from 'amqplib';
import { IPurchaseRepository } from '../../domain/repositories/IPurchaseRepository';
import { IStockService } from '../../application/services/StockService';
import { PurchaseStatus } from '../../domain/value-objects/PurchaseStatus';
import { PurchaseMessage } from '../../shared/types';
import { PURCHASE_QUEUE } from '../../config/rabbitmq';
import { getRedisClient, RedisClient } from '../../config/redis';
import { logger } from '../../shared/utils/logger';

const MAX_RETRIES = 3;
const RESULT_TTL_SECONDS = 3600; // 1h

export interface PurchaseWorkerDeps {
  channel: Channel;
  purchaseRepo: IPurchaseRepository;
  stockService: IStockService;
  prefetch?: number;
  redis?: RedisClient;
}

/**
 * Consumes purchase messages with manual ack. Only acks after a successful
 * MongoDB write. On failure it retries (republish with incremented count) up
 * to MAX_RETRIES, then rolls back Redis, records a failure result, and nacks
 * to the dead-letter queue.
 */
export class PurchaseWorker {
  private readonly channel: Channel;
  private readonly purchaseRepo: IPurchaseRepository;
  private readonly stockService: IStockService;
  private readonly prefetch: number;
  private readonly redis: RedisClient;

  constructor(deps: PurchaseWorkerDeps) {
    this.channel = deps.channel;
    this.purchaseRepo = deps.purchaseRepo;
    this.stockService = deps.stockService;
    this.prefetch = deps.prefetch ?? 10;
    this.redis = deps.redis ?? getRedisClient();
  }

  async start(): Promise<void> {
    await this.channel.prefetch(this.prefetch);
    await this.channel.consume(
      PURCHASE_QUEUE,
      (msg) => {
        if (msg) void this.handleMessage(msg);
      },
      { noAck: false },
    );
    logger.info({ prefetch: this.prefetch }, 'PurchaseWorker consuming queue');
  }

  private resultKey(userId: string, saleId: string): string {
    return `purchase:result:${userId}:${saleId}`;
  }

  private async handleMessage(msg: ConsumeMessage): Promise<void> {
    let data: PurchaseMessage;
    try {
      data = JSON.parse(msg.content.toString()) as PurchaseMessage;
    } catch (err) {
      logger.error({ err }, 'Malformed purchase message — discarding to DLQ');
      this.channel.nack(msg, false, false);
      return;
    }

    try {
      await this.purchaseRepo.upsertConfirmed({
        saleId: data.saleId,
        userId: data.userId,
        status: PurchaseStatus.CONFIRMED,
        confirmedAt: new Date(),
      });

      await this.redis.set(
        this.resultKey(data.userId, data.saleId),
        'confirmed',
        'EX',
        RESULT_TTL_SECONDS,
      );

      this.channel.ack(msg);
      logger.info(
        { userId: data.userId, saleId: data.saleId, purchaseId: data.purchaseId },
        'Worker persisted purchase (confirmed)',
      );
    } catch (err) {
      await this.handleFailure(msg, data, err);
    }
  }

  private async handleFailure(
    msg: ConsumeMessage,
    data: PurchaseMessage,
    err: unknown,
  ): Promise<void> {
    const retryCount = data.retryCount ?? 0;
    logger.warn(
      { err, userId: data.userId, saleId: data.saleId, retryCount },
      'Worker failed to persist purchase',
    );

    if (retryCount < MAX_RETRIES) {
      // Exponential backoff: 1s, 2s, 4s — then requeue with incremented count.
      const delayMs = 2 ** retryCount * 1000;
      const next: PurchaseMessage = { ...data, retryCount: retryCount + 1 };
      setTimeout(() => {
        try {
          this.channel.sendToQueue(
            PURCHASE_QUEUE,
            Buffer.from(JSON.stringify(next)),
            { persistent: true },
          );
          this.channel.ack(msg);
        } catch (e) {
          logger.error({ e }, 'Failed to requeue purchase message');
          this.channel.nack(msg, false, false);
        }
      }, delayMs);
      return;
    }

    // Max retries exhausted — roll back Redis and record failure.
    try {
      await this.stockService.rollback(data.saleId, data.userId);
      await this.redis.set(
        this.resultKey(data.userId, data.saleId),
        'failed:DB_ERROR',
        'EX',
        RESULT_TTL_SECONDS,
      );
    } catch (rollbackErr) {
      logger.error({ rollbackErr }, 'Redis rollback failed in worker');
    }

    this.channel.nack(msg, false, false); // send to DLQ
    logger.error(
      { userId: data.userId, saleId: data.saleId },
      'Purchase permanently failed — rolled back + sent to DLQ',
    );
  }
}
