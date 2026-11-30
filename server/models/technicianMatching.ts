import { field } from '@google-cloud/firestore/pipelines';
import { getAdminFirestore } from '../middleware/auth';
import { pinCodeSchema } from '../../src/lib/tickets';

export async function matchingTechnicians(requestId: string, after?: string) {
  const db = getAdminFirestore();
  const request = (await db.collection('server_service_requests').doc(requestId).get()).data();
  if (!request) return null;
  const pinCode = pinCodeSchema.parse(request.pinCode);
  let query = db.pipeline().collection('server_technicians').where(field('active').equal(true)).where(field('pincodes').arrayContains(pinCode));
  if (after) query = query.where(field('uid').greaterThan(after));
  const results = (await query.sort(field('uid').ascending()).limit(51).execute()).results;
  const candidates = results.slice(0, 50).map(row => row.data());
  const matches = await Promise.all(candidates.map(async technician => {
    const application = (await db.collection('server_technician_applications').doc(technician.uid).get()).data();
    if (technician.active !== true || !technician.pincodes?.includes(pinCode) || application?.status !== 'approved' || !application.pincodes?.includes(pinCode)) return null;
    return { uid: technician.uid as string, name: application.name as string, phone: application.phone as string, city: application.city as string, experienceYears: application.experienceYears as number };
  }));
  return { pinCode, technicians: matches.filter(value => value !== null), nextCursor: results.length > 50 ? candidates.at(-1)!.uid : null };
}
