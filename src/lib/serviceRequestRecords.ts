import { z } from 'zod';
import { pinCodeSchema, phoneSchema } from './tickets';

export const serviceRequestRecordSchema = z.object({
  id: z.string(), ticketId: z.string(), ticketNo: z.string(), status: z.enum(['requested', 'accepted']),
  acceptedBy: z.string().optional(), acceptedAt: z.string().datetime().optional(),
  pinCode: pinCodeSchema, issue: z.object({ category: z.string(), description: z.string() }),
  customer: z.object({ uid: z.string().min(1), name: z.string(), phone: phoneSchema }),
  type: z.enum(['dth_service', 'service_request']), brand: z.string(), subscriberId: z.string(), fullAddress: z.string(),
  raisedBy: z.object({ uid: z.string().min(1), role: z.enum(['customer', 'admin']) }),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
export type ServiceRequestRecord = z.infer<typeof serviceRequestRecordSchema>;
