import { z } from 'zod';
import { pinCodeSchema, phoneSchema, serviceVisitFields } from './tickets';

export const serviceRequestRecordSchema = z.object({
  id: z.string(), ticketId: z.string(), ticketNo: z.string(), status: z.enum(['requested', 'accepted', 'completed', 'cancelled', 'operator_pending', 'operator_registered']),
  operatorRegisteredAt: z.string().datetime().optional(), companyRefNo: z.string().optional(),
  feeWaiver: z.object({ by: z.string().min(1), reason: z.string().min(5).max(200), at: z.string().datetime() }).optional(),
  dispatchReady: z.boolean().optional(), queueRound: z.number().int().optional(), queuedAt: z.string().datetime().optional(), acceptBy: z.string().datetime().optional(),
  operatorAlertAt: z.string().datetime().optional(), excludedTechnicianUids: z.array(z.string()).optional(),
  operatorAlertReason: z.string().max(300).optional(), cancellationCount: z.number().int().nonnegative().optional(),
  cancellationHistory: z.array(z.object({ technicianUid: z.string(), name: z.string(), reason: z.string(), at: z.string().datetime() })).optional(),
  lastCancellation: z.object({ technicianUid: z.string(), name: z.string(), reason: z.string(), at: z.string().datetime() }).optional(),
  completedAt: z.string().datetime().optional(), cancelledAt: z.string().datetime().optional(), outcomeNote: z.string().max(500).optional(), updatedBy: z.string().optional(),
  acceptedBy: z.string().optional(), acceptedAt: z.string().datetime().optional(),
  onTheWayAt: z.string().datetime().optional(), scheduledVisitAt: z.string().datetime().optional(),
  acceptedTechnician: z.object({ uid: z.string(), name: z.string(), phone: z.string() }).optional(),
  pinCode: pinCodeSchema, issue: z.object({ category: z.string(), description: z.string() }),
  customer: z.object({ uid: z.string().min(1), name: z.string(), phone: phoneSchema, type: z.literal('walk_in').optional() }),
  type: z.enum(['dth_service', 'service_request']), brand: z.string(), subscriberId: z.string(), fullAddress: z.string(),
  ...serviceVisitFields,
  raisedBy: z.object({ uid: z.string().min(1), role: z.enum(['customer', 'admin']) }),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
export type ServiceRequestRecord = z.infer<typeof serviceRequestRecordSchema>;
