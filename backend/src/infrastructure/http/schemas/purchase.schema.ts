export const purchaseBodySchema = {
  type: 'object',
  required: ['userId', 'saleId'],
  additionalProperties: false,
  properties: {
    userId: { type: 'string', minLength: 3, maxLength: 100 },
    saleId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
  },
} as const;

export const purchaseStatusQuerySchema = {
  type: 'object',
  required: ['userId', 'saleId'],
  additionalProperties: false,
  properties: {
    userId: { type: 'string', minLength: 1, maxLength: 100 },
    saleId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
  },
} as const;
