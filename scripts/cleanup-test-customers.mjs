// Run without --apply to inspect counts. Requires an authenticated gcloud CLI.
// Only explicit test-mode transactions and legacy demo customer fixtures qualify.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

const config = JSON.parse(fs.readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const database = `projects/${config.projectId}/databases/${config.firestoreDatabaseId}`;
const base = `https://firestore.googleapis.com/v1/${database}/documents`;
const token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const collections = ['server_payments', 'server_recharges', 'server_customers', 'customers', 'newConnectionOrders', 'server_service_payments', 'recharge_orders', 'pending_recharges'];
const linkedCollections = ['server_new_connection_notifications', 'server_new_connection_operations', 'server_new_connection_private', 'server_new_connection_payment_refs', 'server_new_connection_refund_refs'];
const testBookingIds = new Set();
const backupArgument = process.argv.find(argument => argument.startsWith('--linked-backup='));
if (backupArgument) {
  const previous = JSON.parse(fs.readFileSync(backupArgument.slice('--linked-backup='.length), 'utf8'));
  if (previous.database !== database) throw new Error('Backup database does not match.');
  for (const document of previous.documents) {
    if (document.name.startsWith(`${database}/documents/newConnectionOrders/`) && document.fields?.testMode?.booleanValue === true) testBookingIds.add(document.name.split('/').at(-1));
  }
  // Never use an old backup to delete references for a booking that now exists.
  for (const id of testBookingIds) {
    const response = await fetch(`${base}/newConnectionOrders/${id}`, { headers });
    if (response.status !== 404) throw new Error('A linked booking still exists; stop for review.');
  }
}
collections.push(...linkedCollections);
async function read(collection) {
  const documents = []; let cursor;
  do {
    const url = new URL(`${base}/${collection}`);
    url.searchParams.set('pageSize', '1000');
    if (cursor) url.searchParams.set('pageToken', cursor);
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`Read failed: ${response.status}`);
    const result = await response.json();
    documents.push(...(result.documents || [])); cursor = result.nextPageToken;
  } while (cursor);
  return documents;
}
function isTest(collection, document) {
  if (linkedCollections.includes(collection)) return testBookingIds.has(document.fields?.orderId?.stringValue)
    || (collection === 'server_new_connection_private' && testBookingIds.has(document.name.split('/').at(-1)));
  if (document.fields?.testMode?.booleanValue === true) return true;
  return ['customers', 'server_customers'].includes(collection)
    && /^demo-customer-\d+$/.test(document.fields?.id?.stringValue || '')
    && /^demo-customer-\d+$/.test(document.name.split('/').at(-1));
}
const inventory = await Promise.all(collections.map(async collection => ({ collection, documents: await read(collection) })));
for (const document of inventory.find(item => item.collection === 'newConnectionOrders').documents) {
  if (document.fields?.testMode?.booleanValue === true) testBookingIds.add(document.name.split('/').at(-1));
}
const selected = inventory.flatMap(({ collection, documents }) => documents.filter(document => isTest(collection, document)));
console.log(JSON.stringify(inventory.map(({ collection, documents }) => ({ collection, total: documents.length, test: documents.filter(document => isTest(collection, document)).length }))));
if (!process.argv.includes('--apply')) process.exit(0);
if (selected.length > 450) throw new Error('Too many records for one reviewed atomic cleanup.');
const directory = new URL('../.local-fixtures/', import.meta.url);
fs.mkdirSync(directory, { recursive: true });
const backup = new URL(`test-customer-backup-${Date.now()}.json`, directory);
if (selected.length) fs.writeFileSync(backup, JSON.stringify({ database, createdAt: new Date().toISOString(), documents: selected }, null, 2), { flag: 'wx', mode: 0o600 });
// Every deletion checks the exact version inspected above. Any concurrent edit
// cancels the entire commit instead of deleting a changed record.
if (selected.length) {
  const response = await fetch(`${base}:commit`, { method: 'POST', headers, body: JSON.stringify({ writes: selected.map(document => ({ delete: document.name, currentDocument: { updateTime: document.updateTime } })) }) });
  if (!response.ok) throw new Error(`Cleanup failed: ${response.status} ${await response.text()}`);
}
for (const { collection, documents } of inventory) {
  const after = await read(collection);
  if (after.some(document => isTest(collection, document))) throw new Error(`Test records remain in ${collection}.`);
  for (const before of documents.filter(document => !isTest(collection, document))) {
    const current = after.find(document => document.name === before.name);
    if (!current || current.updateTime !== before.updateTime || !isDeepStrictEqual(current.fields, before.fields)) {
      throw new Error(`Non-test data changed during cleanup in ${collection}; investigate concurrent activity.`);
    }
  }
}
console.log(`Deleted ${selected.length} test records. All non-test records verified unchanged.${selected.length ? ` Backup: ${backup.pathname}` : ''}`);
