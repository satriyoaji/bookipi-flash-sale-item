import { FastifyReply, FastifyRequest } from 'fastify';
import { GetSaleStatus } from '../../../application/use-cases/GetSaleStatus';

export class SaleController {
  constructor(private readonly getSaleStatus: GetSaleStatus) {}

  status = async (_req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const dto = await this.getSaleStatus.execute();
    await reply.code(200).send(dto);
  };
}
