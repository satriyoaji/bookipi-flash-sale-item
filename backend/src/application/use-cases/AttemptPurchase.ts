import { IFlashSaleRepository } from '../../domain/repositories/IFlashSaleRepository';
import { IStockService } from '../services/StockService';
import { IPurchaseModeService } from '../services/PurchaseModeService';
import { PurchaseStrategyFactory, StrategyDeps } from '../factories/PurchaseStrategyFactory';
import { PurchaseCommand, PurchaseResult } from '../../shared/types';
import {
  SoldOutError,
  AlreadyPurchasedError,
  SaleNotActiveError,
  NoActiveSaleError,
  ServiceUnavailableError,
} from '../../shared/errors/DomainError';
import { SaleStatus } from '../../domain/value-objects/SaleStatus';
import { logger } from '../../shared/utils/logger';

export interface AttemptPurchaseDeps {
  flashSaleRepo: IFlashSaleRepository;
  stockService: IStockService;
  modeService: IPurchaseModeService;
  strategyDeps: StrategyDeps;
}

/**
 * Core use case. Shared pre-flight (sale active + atomic Redis reservation)
 * is identical for both modes; only the post-reservation strategy differs.
 */
export class AttemptPurchase {
  constructor(private readonly deps: AttemptPurchaseDeps) {}

  async execute(cmd: PurchaseCommand): Promise<PurchaseResult> {
    const { flashSaleRepo, stockService, modeService, strategyDeps } = this.deps;

    // 1. Resolve the sale.
    const sale = await flashSaleRepo.findById(cmd.saleId);
    if (!sale) throw new NoActiveSaleError();

    // 2. Validate the sale window (status from time only; sold_out handled by Lua).
    const now = new Date();
    const timeStatus = sale.getStatus(now);
    if (timeStatus === SaleStatus.UPCOMING) {
      throw new SaleNotActiveError('upcoming', {
        startTime: sale.startTime.toISOString(),
      });
    }
    if (timeStatus === SaleStatus.ENDED) {
      throw new SaleNotActiveError('ended', {
        endTime: sale.endTime.toISOString(),
      });
    }

    // 3. Atomic Redis reservation — the single source of correctness.
    const outcome = await stockService.reserve(cmd.saleId, cmd.userId);
    switch (outcome) {
      case 'sold_out':
        throw new SoldOutError();
      case 'already_purchased':
        throw new AlreadyPurchasedError();
      case 'no_stock_key':
        // Stock was never initialized — treat as sale not properly active.
        logger.error({ saleId: cmd.saleId }, 'Stock key missing in Redis');
        throw new ServiceUnavailableError(
          'Stock not initialized. Re-seed the sale.',
        );
      case 'reserved':
        break;
      default:
        throw new ServiceUnavailableError('Unexpected reservation outcome');
    }

    // 4. Resolve mode and delegate to the chosen strategy.
    const mode = await modeService.getMode();
    const strategy = PurchaseStrategyFactory.create(mode, strategyDeps);

    try {
      return await strategy.execute(cmd);
    } catch (err) {
      // Strategies already roll back Redis on their own failures; rethrow.
      throw err;
    }
  }
}
