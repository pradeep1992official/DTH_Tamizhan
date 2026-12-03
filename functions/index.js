const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { deliverJobPush } = require('./jobPush');
initializeApp();
const database = 'ai-studio-dthtamizhan-ab9bf4ab-c166-4e84-a763-9f8a48360247';
exports.technicianJobPush = onDocumentCreated({
  document: 'server_technician_job_notifications/{notificationId}', database,
  region: 'asia-south1', retry: true, maxInstances: 10, timeoutSeconds: 120, memory: '256MiB',
}, event => event.data ? deliverJobPush(getFirestore(database), getMessaging(), event.data.ref) : undefined);
