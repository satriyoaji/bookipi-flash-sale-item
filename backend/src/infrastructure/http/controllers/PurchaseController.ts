import { FastifyReply, FastifyRequest } from 'fastify';
import { AttemptPurchase } from '../../../application/use-cases/AttemptPurchase';
import { CheckUserPurchase } from '../../../application/use-cases/CheckUserPurchase';
import { PurchaseCommand } from '../../../shared/types';

interface PurchaseStatusQuery {
  userId: string;
  saleId: string;
}

export class PurchaseController {
  constructor(
    private readonly attemptPurchase: AttemptPurchase,
    private readonly checkUserPurchase: CheckUserPurchase,
  ) {}

  create = async (
    req: FastifyRequest<{ Body: PurchaseCommand }>,
    reply: FastifyReply,
  ): Promise<void> => {
    const userId = req.body.userId.trim();
    const { saleId } = req.body;

    const result = await this.attemptPurchase.execute({ userId, saleId });

    const responseBody =
      result.status === 'confirmed'
        ? {
            purchaseId: result.purchaseId,
            status: result.status,
            confirmedAt: result.confirmedAt,
            mode: result.mode,
          }
        : {
            purchaseId: result.purchaseId,
            status: result.status,
            message: result.message,
            mode: result.mode,
          };

    await reply.code(result.httpStatus).send(responseBody);
  };

  status = async (
    req: FastifyRequest<{ Querystring: PurchaseStatusQuery }>,
    reply: FastifyReply,
  ): Promise<void> => {
    const { userId, saleId } = req.query;
    const result = await this.checkUserPurchase.execute(userId.trim(), saleId);
    await reply.code(200).send(result);
  };
}
