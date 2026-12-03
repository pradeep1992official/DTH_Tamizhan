import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getAdminFirestore } from '../middleware/auth';
import { technicianEligibility } from './technicianJobs';
export const pushTokenSchema = z.object({ token: z.string().min(20).max(4096).regex(/^[A-Za-z0-9_:\-]+$/) }).strict();
export async function saveTechnicianPush(uid: string, input: unknown, remove = false) {
  const { token } = pushTokenSchema.parse(input); const db = getAdminFirestore();
  const id = createHash('sha256').update(token).digest('hex');
  const ownerRef = db.collection('server_push_token_owners').doc(id);
  const ref = db.collection('server_technician_push').doc(uid);
  await db.runTransaction(async tx => {
    if (!remove) await technicianEligibility(uid, tx);
    const [snapshot, owner] = await Promise.all([tx.get(ref), tx.get(ownerRef)]);
    const devices = { ...(snapshot.data()?.devices || {}) };
    if (remove) {
      delete devices[id];
      if (owner.data()?.uid === uid) tx.delete(ownerRef);
    } else {
      if (!devices[id] && Object.keys(devices).length >= 10) {
        const oldest = Object.keys(devices).sort((a, b) => devices[a].updatedAt - devices[b].updatedAt)[0]; delete devices[oldest];
      }
      devices[id] = { token, updatedAt: Date.now() };
      tx.set(ownerRef, { uid, updatedAt: Date.now() });
    }
    tx.set(ref, { devices });
  });
}
