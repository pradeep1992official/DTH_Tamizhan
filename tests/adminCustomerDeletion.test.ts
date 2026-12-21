import { beforeEach, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({ authorized: true, remove: vi.fn(), ledger: vi.fn(), details: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({
  isCallerAdminAuthorized: async () => ({ authorized: f.authorized, email: 'admin@example.com' }),
  getAdminFirestore: vi.fn(), getSuperAdminEmail: () => 'root@example.com', isSuperAdmin: () => false, verifyAuthToken: vi.fn(),
}));
vi.mock('../server/persistence', () => ({ usesFirestore: () => false }));
vi.mock('../server/models/paymentLedger', () => ({ readPaymentLedger: f.ledger, recordProviderPayment: vi.fn() }));
vi.mock('../server/models/paymentPages', () => ({ ordersForPayments: async () => [], parsePage: vi.fn(), paymentPage: vi.fn() }));
vi.mock('../server/models/customerDetails', () => ({ customerDetails: f.details }));
vi.mock('../server/models/deletedCustomers', async importOriginal => ({
  ...await importOriginal<typeof import('../server/models/deletedCustomers')>(), removeCustomerFromDirectory: f.remove,
}));
import { adminController } from '../server/controllers/adminController';

function response() { const res = { status: vi.fn(), json: vi.fn() }; res.status.mockReturnValue(res); return res; }
const request = (customerId: unknown) => ({ body: { customerId }, headers: {} } as any);
beforeEach(() => { vi.clearAllMocks(); f.authorized = true; f.ledger.mockResolvedValue([]); f.details.mockReturnValue({ customer: {} }); f.remove.mockResolvedValue(undefined); });

it('rejects non-admin deletion without reading or modifying customer data', async () => {
  f.authorized = false; const res = response();
  await adminController.deleteCustomer(request('airtel_dth_3015222222'), res as any);
  expect(res.status).toHaveBeenCalledWith(403); expect(f.ledger).not.toHaveBeenCalled(); expect(f.remove).not.toHaveBeenCalled();
});
it.each([undefined, {}, '../users/admin', 'airtel_dth_123', ''])('rejects invalid customer identifiers: %s', async id => {
  const res = response(); await adminController.deleteCustomer(request(id), res as any);
  expect(res.status).toHaveBeenCalledWith(400); expect(f.remove).not.toHaveBeenCalled();
});
it('returns not found without creating a removal record for an unknown customer', async () => {
  f.details.mockReturnValue(null); const res = response();
  await adminController.deleteCustomer(request('airtel_dth_3015222222'), res as any);
  expect(res.status).toHaveBeenCalledWith(404); expect(f.remove).not.toHaveBeenCalled();
});
it.each(['airtel_dth_3015222222', 'airtel_dth_3015222222_test'])('removes only the selected directory entry and records the admin: %s', async id => {
  const res = response(); await adminController.deleteCustomer(request(id), res as any);
  expect(f.remove).toHaveBeenCalledWith(id, 'admin@example.com'); expect(res.json).toHaveBeenCalledWith({ success: true, deletedId: id });
});
it('reports a failed deletion without claiming success', async () => {
  f.remove.mockRejectedValue(new Error('offline')); const res = response();
  await adminController.deleteCustomer(request('airtel_dth_3015222222'), res as any);
  expect(res.status).toHaveBeenCalledWith(503);
});
