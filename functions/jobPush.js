// Data-only pushes keep names, phone numbers, addresses and free-text issues private.
function eligibleJob(job, ticket, registry, application, notice, now) {
  if (!job || job.status !== 'requested' || !job.dispatchReady || job.queueRound !== notice.round || !job.acceptBy || Date.parse(job.acceptBy) <= now ||
      registry?.active !== true || application?.status !== 'approved' || !registry.pincodes?.includes(job.pinCode) || !application.pincodes?.includes(job.pinCode) || job.excludedTechnicianUids?.includes(notice.technicianUid)) return false;
  if (ticket?.cancelledAt) return false;
  const paid = ticket?.type === 'service_request' && ticket.payment?.amount === 50 && ticket.payment?.status === 'paid' && !!ticket.payment?.paidAt && ['paid', 'placed_with_company'].includes(ticket.status);
  const waived = !!job.feeWaiver?.by && job.raisedBy?.role === 'admin' && job.raisedBy.uid === job.feeWaiver.by && ticket?.type === 'dth_service' && ticket.payment?.required === false && ticket.payment?.amount === 0 && ticket.payment?.status === 'not_required' && ['open', 'in_progress'].includes(ticket.status);
  return paid || waived;
}
async function deliverJobPush(db, messaging, ref, now = Date.now()) {
  const claim = await db.runTransaction(async tx => {
    const notice = (await tx.get(ref)).data();
    if (!notice || notice.push?.status === 'sent') return null;
    if (notice.push?.leaseUntil > now) throw new Error('Push delivery already in progress');
    const job = (await tx.get(db.doc(`server_service_requests/${notice.requestId}`))).data();
    const [ticket, registry, application, subscription] = await Promise.all([
      job ? tx.get(db.doc(`tickets/${job.ticketId}`)) : Promise.resolve(null),
      tx.get(db.doc(`server_technicians/${notice.technicianUid}`)),
      tx.get(db.doc(`server_technician_applications/${notice.technicianUid}`)),
      tx.get(db.doc(`server_technician_push/${notice.technicianUid}`)),
    ]);
    if (!eligibleJob(job, ticket?.data(), registry.data(), application.data(), notice, now)) {
      tx.set(ref, { push: { status: 'sent', reason: 'no_longer_eligible' } }, { merge: true }); return null;
    }
    const devices = Object.entries(subscription.data()?.devices || {}).filter(([, device]) => device.updatedAt > now - 30 * 86400000).slice(0, 10);
    tx.set(ref, { push: { status: 'sending', leaseUntil: now + 150000 } }, { merge: true });
    return { notice, job, devices };
  });
  if (!claim) return;
  const { notice, job, devices } = claim;
  try {
    for (const [id, device] of devices) {
      if (notice.push?.delivered?.[id]) continue;
      const owner = db.doc(`server_push_token_owners/${id}`);
      if ((await owner.get()).data()?.uid !== notice.technicianUid) continue;
      const ttl = Math.min(1200, Math.floor((Date.parse(job.acceptBy) - Date.now()) / 1000));
      if (ttl <= 0) break;
      try {
        await messaging.send({ token: device.token, data: {
          kind: 'technician_job', notificationId: ref.id, requestId: notice.requestId,
          pinCode: String(job.pinCode), issueType: String(notice.issueType).replace(/_/g, ' '), expiresAt: String(Date.parse(job.acceptBy)),
        }, webpush: { headers: { TTL: String(ttl), Urgency: 'high', Topic: ref.id.slice(0, 32) } } });
      } catch (error) {
        if (!['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(error.code)) throw error;
        await db.runTransaction(async tx => {
          const subscription = db.doc(`server_technician_push/${notice.technicianUid}`);
          const [current, tokenOwner] = await Promise.all([tx.get(subscription), tx.get(owner)]);
          const remaining = { ...(current.data()?.devices || {}) };
          if (remaining[id]?.token === device.token) { delete remaining[id]; tx.set(subscription, { devices: remaining }); }
          if (tokenOwner.data()?.uid === notice.technicianUid) tx.delete(owner);
        });
      }
      await ref.set({ push: { delivered: { [id]: true } } }, { merge: true });
    }
    await ref.set({ push: { status: 'sent', leaseUntil: 0, sentAt: new Date().toISOString() } }, { merge: true });
  } catch (error) {
    await ref.set({ push: { status: 'pending', leaseUntil: 0 } }, { merge: true });
    throw error;
  }
}
module.exports = { deliverJobPush, eligibleJob };
