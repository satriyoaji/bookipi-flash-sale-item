export const createSaleBodySchema = {
  type: 'object',
  required: ['productName', 'totalStock', 'startTime', 'endTime'],
  additionalProperties: false,
  properties: {
    productName: { type: 'string', minLength: 1, maxLength: 200 },
    totalStock: { type: 'integer', minimum: 1 },
    startTime: { type: 'string', format: 'date-time' },
    endTime: { type: 'string', format: 'date-time' },
  },
} as const;

export const purchaseModeBodySchema = {
  type: 'object',
  required: ['mode'],
  additionalProperties: false,
  properties: {
    mode: { type: 'string', enum: ['sync', 'async'] },
  },
} as const;
