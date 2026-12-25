import { validateTechnicianPins } from '../technicianPostal';
import { createHash } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getAdminFirestore } from '../middleware/auth';
import { technicianApplicationSchema, technicianDraftSchema, technicianReviewSchema, technicianPhoneVerified, type TechnicianApplication, type TechnicianDraft } from '../../src/lib/technicians';

export class TechnicianError extends Error { constructor(message: string, public status = 409) { super(message); } }
export async function technicianApplication(uid: string) {
  const result = await getAdminFirestore().doc(`server_technician_applications/${uid}`).get();
  if (!result.exists) return null;
  const application = result.data() as TechnicianApplication;
  const account = await getAuth().getUser(uid);
  return { ...application, phoneVerified: technicianPhoneVerified(application.phone, account.phoneNumber) };
}

export async function technicianApplicationDraft(uid: string) {
  const db = getAdminFirestore();
  const [application, saved] = await Promise.all([
    db.doc(`server_technician_applications/${uid}`).get(),
    db.doc(`server_technician_application_drafts/${uid}`).get(),
  ]);
  const current = application.data();
  const draft = saved.data() as TechnicianDraft | undefined;
  return current?.status !== 'approved' && draft?.revision === (current?.revision ?? 0) ? draft : null;
}

export async function saveTechnicianApplicationDraft(uid: string, input: unknown) {
  const draft = technicianDraftSchema.parse(input);
  const db = getAdminFirestore();
  await db.runTransaction(async tx => {
    const current = (await tx.get(db.doc(`server_technician_applications/${uid}`))).data();
    if (current?.status === 'approved' || draft.revision !== (current?.revision ?? 0)) {
      throw new TechnicianError('The application changed. Refresh before saving a draft.');
    }
    const assets = [
      [draft.fields.idFrontAssetId, 'identity-front'],
      [draft.fields.idBackAssetId, 'identity-back'],
      [draft.fields.photoAssetId, 'profile'],
      [draft.fields.toolkitAssetId, 'toolkit'],
    ] as const;
    for (const [id, kind] of assets) {
      if (!id) continue;
      const upload = (await tx.get(db.doc(`server_technician_assets/${id}`))).data();
      if (upload?.uid !== uid || upload.kind !== kind) throw new TechnicianError('Choose files uploaded from your account.', 400);
    }
    tx.set(db.doc(`server_technician_application_drafts/${uid}`), draft);
  });
}

export async function updateTechnicianProfilePhoto(uid: string, photoAssetId: string) {
  const db = getAdminFirestore();
  return db.runTransaction(async tx => {
    const ref = db.doc(`server_technician_applications/${uid}`);
    const [application, registry, upload] = await Promise.all([
      tx.get(ref),
      tx.get(db.doc(`server_technicians/${uid}`)),
      tx.get(db.doc(`server_technician_assets/${photoAssetId}`)),
    ]);
    const current = application.data() as TechnicianApplication | undefined;
    if (current?.status !== 'approved' || registry.data()?.active !== true) {
      throw new TechnicianError('Only approved, active technicians can change their profile photo.', 403);
    }
    const asset = upload.data();
    if (asset?.uid !== uid || asset.kind !== 'profile' || !['image/jpeg', 'image/png'].includes(asset.mime)) {
      throw new TechnicianError('Choose a profile photo uploaded from your account.', 400);
    }
    if (current.photoAssetId === photoAssetId) return photoAssetId;
    const at = new Date().toISOString();
    const revision = current.revision + 1;
    tx.set(ref, { photoAssetId, revision, updatedAt: at }, { merge: true });
    tx.create(db.collection('server_technician_audit').doc(), { uid, actor: uid, action: 'profile_photo_updated', revision, at });
    return photoAssetId;
  });
}

export async function submitTechnicianApplication(uid: string, input: unknown) {
  const value = technicianApplicationSchema.parse(input); const account = await getAuth().getUser(uid); const db = getAdminFirestore();
  const serviceAreas = await validateTechnicianPins(value.pincodes);
  return db.runTransaction(async tx => {
    const ref = db.doc(`server_technician_applications/${uid}`); const previous = await tx.get(ref); const saved = previous.data() as TechnicianApplication | undefined;
    if (saved?.status === 'approved') throw new TechnicianError('Your profile is active. Contact support to request changes.');
    const id = (await tx.get(db.doc(`server_technician_assets/${value.idFrontAssetId}`))).data();
    const back = (await tx.get(db.doc(`server_technician_assets/${value.idBackAssetId}`))).data();
    const photo = (await tx.get(db.doc(`server_technician_assets/${value.photoAssetId}`))).data();
    const toolkit = (await tx.get(db.doc(`server_technician_assets/${value.toolkitAssetId}`))).data();
    if (!id || id.uid !== uid || id.kind !== 'identity-front' || !back || back.uid !== uid || back.kind !== 'identity-back' || !photo || photo.uid !== uid || photo.kind !== 'profile' || !toolkit || toolkit.uid !== uid || toolkit.kind !== 'toolkit') throw new TechnicianError('Upload your own ID front, ID back, profile photo and toolkit photo.', 400);
    const at = new Date().toISOString();
    const application: TechnicianApplication = { ...value, serviceAreas, uid, status: 'pending', revision: (saved?.revision ?? 0) + 1, createdAt: saved?.createdAt ?? at, submittedAt: at, updatedAt: at,
      phoneVerified: technicianPhoneVerified(value.phone, account.phoneNumber), verification: { phone: false, identity: false, profile: false }, reviewNote: '', reviewedAt: '', reviewedBy: '' };
    tx.set(ref, application);
    tx.delete(db.doc(`server_technician_application_drafts/${uid}`));
    tx.set(db.doc(`server_technicians/${uid}`), { uid, active: false, updatedAt: at }, { merge: true });
    tx.create(db.collection('server_technician_audit').doc(), { uid, action: 'submitted', revision: application.revision, actor: uid, at });
    return application;
  });
}
export async function reviewTechnicianApplication(uid: string, actor: string, input: unknown) {
  const value = technicianReviewSchema.parse(input); const db = getAdminFirestore();
  const account = await getAuth().getUser(uid);
  const before = value.action === 'approve' ? await db.doc(`server_technician_applications/${uid}`).get() : null;
  const checked = before?.data() as TechnicianApplication | undefined;
  if (value.action === 'approve' && !checked) throw new TechnicianError('Application not found.', 404);
  const serviceAreas = checked ? await validateTechnicianPins(checked.pincodes) : undefined;
  return db.runTransaction(async tx => {
    const ref = db.doc(`server_technician_applications/${uid}`); const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new TechnicianError('Application not found.', 404);
    const current = snapshot.data() as TechnicianApplication;
    if (current.revision !== value.revision || (checked && (checked.revision !== current.revision || JSON.stringify(checked.pincodes) !== JSON.stringify(current.pincodes)))) throw new TechnicianError('The application changed. Refresh before reviewing it.');
    if (value.action === 'suspend' ? current.status !== 'approved' : current.status !== 'pending') throw new TechnicianError('This application has already been reviewed. Refresh to see its status.');
    if (value.action === 'approve') {
      if (!current.idFrontAssetId || !current.idBackAssetId) throw new TechnicianError('Ask the technician to upload the front and back of their ID before approval.');
      const front = (await tx.get(db.doc(`server_technician_assets/${current.idFrontAssetId}`))).data();
      const back = (await tx.get(db.doc(`server_technician_assets/${current.idBackAssetId}`))).data();
      if (!front || front.uid !== uid || front.kind !== 'identity-front' || !back || back.uid !== uid || back.kind !== 'identity-back') throw new TechnicianError('Both ID uploads must belong to this technician.');
      if (!current.photoAssetId || !current.toolkitAssetId) throw new TechnicianError('Ask the technician to upload a profile photo and toolkit photo before approval.');
      const photo = (await tx.get(db.doc(`server_technician_assets/${current.photoAssetId}`))).data();
      const toolkit = (await tx.get(db.doc(`server_technician_assets/${current.toolkitAssetId}`))).data();
      if (!photo || photo.uid !== uid || photo.kind !== 'profile' || !toolkit || toolkit.uid !== uid || toolkit.kind !== 'toolkit') throw new TechnicianError('The profile photo and toolkit photo must belong to this technician.');
    }
    const phoneVerified = technicianPhoneVerified(current.phone, account.phoneNumber);
    const claimRef = db.doc(`server_technician_phones/${createHash('sha256').update(`+91${current.phone}`).digest('hex')}`);
    const claim = value.action === 'approve' ? await tx.get(claimRef) : null;
    if (value.action === 'approve' && !phoneVerified) throw new TechnicianError('The technician must verify this phone number through their account before approval.');
    if (claim?.exists && claim.data()?.uid !== uid) throw new TechnicianError('This verified phone is already linked to another technician.');
    const at = new Date().toISOString(); const status = value.action === 'approve' ? 'approved' : value.action === 'reject' ? 'rejected' : 'suspended';
    const updated: TechnicianApplication = { ...current, ...(serviceAreas ? { serviceAreas } : {}), status, phoneVerified, verification: value.verification, reviewNote: value.note, reviewedBy: actor, reviewedAt: at, updatedAt: at, revision: current.revision + 1 };
    if (status === 'approved') tx.set(claimRef, { uid, verifiedAt: at });
    tx.set(ref, updated);
    // Operational registry deliberately excludes identity details and documents.
    tx.set(db.doc(`server_technicians/${uid}`), { uid, active: status === 'approved', name: current.name, phone: current.phone, pincodes: current.pincodes, serviceAreas: serviceAreas ?? current.serviceAreas ?? [], city: current.city, skills: current.skills, experienceYears: current.experienceYears, bio: current.bio, updatedAt: at });
    tx.create(db.collection('server_technician_audit').doc(), { uid, actor, action: value.action, revision: updated.revision, verification: value.verification, note: value.note, at });
    return updated;
  });
}
