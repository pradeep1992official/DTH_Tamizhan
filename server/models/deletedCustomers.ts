import fs from 'node:fs';
import path from 'node:path';
import { getAdminFirestore } from '../middleware/auth';
import { documentKey, usesFirestore } from '../persistence';
import { DATA_DIR } from './store';

const collection = 'server_deleted_customers';
const localFile = () => path.join(DATA_DIR, 'deleted_customers.json');
export const customerIdParts = (id: string) => id.match(/^(sun_direct|airtel_dth|tata_play|dish_tv|d2h)_(\d{8,11})(_test)?$/);
interface DeletedCustomer { id: string; deletedAt: string; deletedBy: string }
function localRecords(): DeletedCustomer[] {
  return fs.existsSync(localFile()) ? JSON.parse(fs.readFileSync(localFile(), 'utf8')) : [];
}

export async function visibleCustomers<T extends { id: string }>(customers: T[]): Promise<T[]> {
  if (!customers.length) return customers;
  const deleted = usesFirestore()
    ? (await getAdminFirestore().getAll(...customers.map(customer => getAdminFirestore().collection(collection).doc(documentKey(customer.id)))))
      .filter(doc => doc.exists).map(doc => doc.data()!.id as string)
    : localRecords().map(customer => customer.id);
  const ids = new Set(deleted);
  return customers.filter(customer => !ids.has(customer.id));
}

// Preserve real payment history and the customer's login when removing a directory entry.
export async function removeCustomerFromDirectory(id: string, deletedBy: string) {
  const record: DeletedCustomer = { id, deletedBy, deletedAt: new Date().toISOString() };
  if (usesFirestore()) {
    await getAdminFirestore().collection(collection).doc(documentKey(id)).set(record);
    return;
  }
  const records = localRecords().filter(customer => customer.id !== id);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(`${localFile()}.tmp`, JSON.stringify([...records, record]));
  fs.renameSync(`${localFile()}.tmp`, localFile());
}
