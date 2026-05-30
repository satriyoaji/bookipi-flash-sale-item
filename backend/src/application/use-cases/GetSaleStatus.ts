import { IFlashSaleRepository } from '../../domain/repositories/IFlashSaleRepository';
import { IStockService } from '../services/StockService';
import { NoActiveSaleError } from '../../shared/errors/DomainError';
import { SaleStatusDTO } from '../../shared/types';
import { logger } from '../../shared/utils/logger';

const STATUS_CACHE_TTL_SECONDS = 60;

/**
 * Returns the current sale status + live stock. Stock is always read from
 * Redis (source of truth). The computed status string is cached for 60s.
 */
export class GetSaleStatus {
  constructor(
    private readonly flashSaleRepo: IFlashSaleRepository,
    private readonly stockService: IStockService,
  ) {}

  async execute(): Promise<SaleStatusDTO> {
    const sale = await this.flashSaleRepo.findLatest();
    if (!sale) throw new NoActiveSaleError();

    const now = new Date();
    let stockRemaining = 0;
    try {
      stockRemaining = await this.stockService.getStock(sale.id);
    } catch (err) {
      // Redis failure fallback — report total stock and log (NFR 7.2).
      logger.error({ err, saleId: sale.id }, 'Redis unavailable for stock read');
      stockRemaining = sale.totalStock;
    }

    const status = sale.getStatus(now, stockRemaining).toString();

    // Best-effort status cache (non-blocking on failure).
    try {
      await this.stockService.cacheStatus(sale.id, status, STATUS_CACHE_TTL_SECONDS);
    } catch {
      /* ignore cache write failures */
    }

    return {
      saleId: sale.id,
      productName: sale.productName,
      status,
      startTime: sale.startTime.toISOString(),
      endTime: sale.endTime.toISOString(),
      stockRemaining,
      totalStock: sale.totalStock,
      serverTime: now.toISOString(),
    };
  }
}
