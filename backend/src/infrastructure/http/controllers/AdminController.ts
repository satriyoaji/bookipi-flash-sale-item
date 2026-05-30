import { FastifyReply, FastifyRequest } from 'fastify';
import { SeedFlashSale } from '../../../application/use-cases/SeedFlashSale';
import { IPurchaseModeService } from '../../../application/services/PurchaseModeService';
import { PurchaseMode } from '../../../shared/types';

interface CreateSaleBody {
  productName: string;
  totalStock: number;
  startTime: string;
  endTime: string;
}

interface PurchaseModeBody {
  mode: PurchaseMode;
}

export class AdminController {
  constructor(
    private readonly seedFlashSale: SeedFlashSale,
    private readonly modeService: IPurchaseModeService,
  ) {}

  createSale = async (
    req: FastifyRequest<{ Body: CreateSaleBody }>,
    reply: FastifyReply,
  ): Promise<void> => {
    const { productName, totalStock, startTime, endTime } = req.body;
    const sale = await this.seedFlashSale.execute({
      productName,
      totalStock,
      startTime: new Date(startTime),
      endTime: new Date(endTime),
    });
    await reply.code(201).send({
      saleId: sale.id,
      message: 'Flash sale created and stock initialized in Redis',
    });
  };

  getPurchaseMode = async (
    _req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    const { mode, source } = await this.modeService.getModeWithSource();
    await reply.code(200).send({
      mode,
      source,
      note: "source can be: 'redis' (set by admin API) | 'env' (from PURCHASE_MODE var) | 'default' (hardcoded fallback)",
    });
  };

  setPurchaseMode = async (
    req: FastifyRequest<{ Body: PurchaseModeBody }>,
    reply: FastifyReply,
  ): Promise<void> => {
    const previous = await this.modeService.getMode();
    const next = req.body.mode;
    await this.modeService.setMode(next);
    await reply.code(200).send({
      previousMode: previous,
      currentMode: next,
      message: `Purchase mode switched. All new purchase requests will use ${next} strategy.`,
      note: 'In-flight sync purchases will complete normally. RabbitMQ worker must be running for async mode.',
    });
  };
}
