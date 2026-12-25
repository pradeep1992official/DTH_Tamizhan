import { z } from 'zod';
import type { TechnicianServiceArea } from './technicianServiceAreas';
export const technicianSkills = ['New installation', 'Dish alignment', 'Set-top box setup', 'Repairs & service'] as const;
export const technicianIdTypes = ['Driving licence', 'Voter ID', 'Passport', 'Aadhaar (last 4 digits)'] as const;
export const technicianStatuses = ['pending', 'approved', 'rejected', 'suspended'] as const;
const text = (max: number) => z.string().trim().max(max);
export const technicianApplicationSchema = z.object({
  name: text(100).min(2), phone: text(10).regex(/^[6-9]\d{9}$/),
  pincodes: z.array(z.string().regex(/^[1-9]\d{5}$/)).min(3, 'Choose at least 3 service PIN codes.').max(10, 'Choose no more than 10 service PIN codes.').refine(values => new Set(values).size === values.length, 'Use unique PIN codes.'),
  city: text(100).min(2), experienceYears: z.number().int().min(0).max(60),
  bio: text(600).default(''), skills: z.array(z.enum(technicianSkills)).max(4).refine(values => new Set(values).size === values.length).default([]),
  idType: z.enum(technicianIdTypes), idName: text(100).min(2), idNumber: text(30).min(4),
  idFrontAssetId: z.string().regex(/^[a-f0-9]{64}$/, 'Upload the front of your identity document.'),
  idBackAssetId: z.string().regex(/^[a-f0-9]{64}$/, 'Upload the back of your identity document.'),
  photoAssetId: z.string().regex(/^[a-f0-9]{64}$/, 'Upload your profile photo.'),
  toolkitAssetId: z.string().regex(/^[a-f0-9]{64}$/, 'Upload your toolkit photo.'),
  consent: z.literal(true),
}).strict().superRefine((value, ctx) => {
  if (value.idType === 'Aadhaar (last 4 digits)' && !/^\d{4}$/.test(value.idNumber)) ctx.addIssue({ code: 'custom', path: ['idNumber'], message: 'Enter only the last 4 Aadhaar digits.' });
  if (value.idType !== 'Aadhaar (last 4 digits)' && !/^[A-Z0-9 /-]{4,30}$/i.test(value.idNumber)) ctx.addIssue({ code: 'custom', path: ['idNumber'], message: 'Enter the ID number shown on your document.' });
});
export type TechnicianInput = z.infer<typeof technicianApplicationSchema>;
const technicianDraftFields = technicianApplicationSchema.shape;
const draftAssetId = z.union([z.literal(''), z.string().regex(/^[a-f0-9]{64}$/)]);
export const technicianDraftSchema = z.object({
  revision: z.number().int().nonnegative(),
  step: z.number().int().min(0).max(3),
  pinInput: z.string().max(80),
  fields: z.object({
    name: text(100), phone: z.string().regex(/^\d{0,10}$/), city: text(100),
    experienceYears: technicianDraftFields.experienceYears.nullable(), bio: technicianDraftFields.bio, skills: technicianDraftFields.skills,
    pincodes: z.array(z.string().regex(/^[1-9]\d{5}$/)).max(10),
    idType: z.union([z.literal(''), technicianDraftFields.idType]), idName: text(100), idNumber: text(30),
    idFrontAssetId: draftAssetId, idBackAssetId: draftAssetId, photoAssetId: draftAssetId, toolkitAssetId: draftAssetId,
  }).strict(),
}).strict().refine(({ fields }) => fields.idType !== 'Aadhaar (last 4 digits)' || /^\d{0,4}$/.test(fields.idNumber), {
  path: ['fields', 'idNumber'], message: 'Enter only the last four Aadhaar digits.',
});
export type TechnicianDraft = z.infer<typeof technicianDraftSchema>;
export interface TechnicianApplication extends TechnicianInput {
  serviceAreas?: TechnicianServiceArea[];
  idAssetId?: string; // Older applications retain their original private document for review.
  uid: string; status: typeof technicianStatuses[number]; revision: number;
  createdAt: string; updatedAt: string; submittedAt: string; phoneVerified: boolean;
  verification: { phone: boolean; identity: boolean; profile: boolean };
  reviewNote: string; reviewedAt: string; reviewedBy: string;
}
export const technicianReviewSchema = z.object({
  action: z.enum(['approve', 'reject', 'suspend']), revision: z.number().int().positive(),
  verification: z.object({ phone: z.boolean(), identity: z.boolean(), profile: z.boolean() }).strict(),
  note: text(500).default(''),
}).strict().superRefine((value, ctx) => {
  if (value.action !== 'approve' && value.note.length < 5) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Give a reason of at least 5 characters.' });
  if (value.action === 'approve' && !Object.values(value.verification).every(Boolean)) ctx.addIssue({ code: 'custom', path: ['verification'], message: 'Complete all verification checks before approval.' });
});
export function technicianPhoneVerified(phone: string, verifiedPhone?: string) { return verifiedPhone === `+91${phone}`; }
