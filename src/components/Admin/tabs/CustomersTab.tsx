import { customerRenewalDate, customerRenewalStatus } from '../../../lib/customerRenewal';
import { AdminRefreshButton } from '../AdminRefreshButton';
import React, { useRef, useState } from 'react';
import { Search, Phone, RefreshCw, Eye } from '../../../lib/icons';
import { useSearchParams } from 'react-router-dom';
import { CustomerDetailsPage } from '../CustomerDetailsPage';
import { CustomerRecord, DthOperatorId, Language, isSameDthOperatorGroup } from '../../../types';
import { OperatorTheme } from '../../../lib/theme';
import { translations } from '../../../lib/translations';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../ui/dialog';

interface CustomersTabProps {
  customers: CustomerRecord[];
  custLoading: boolean;
  customersError: string | null;
  onRefresh: () => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
  currentTheme: OperatorTheme;
  currentLang: Language;
  showToast: (msg: string) => void;
}

export const CustomersTab: React.FC<CustomersTabProps> = ({
  customers,
  custLoading,
  customersError,
  onRefresh,
  currentTheme,
  currentLang,
  getAuthHeaders,
  showToast,
}) => {
  const t = translations[currentLang];
  const isLight = currentTheme.isLightMode;
  const [custSearch, setCustSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CustomerRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const deleteInFlight = useRef(false);
  const [renewalTarget, setRenewalTarget] = useState<CustomerRecord | null>(null);
  const [renewalConsent, setRenewalConsent] = useState(false);
  const [renewalBusy, setRenewalBusy] = useState(false);
  const [renewalError, setRenewalError] = useState('');
  const renewalInFlight = useRef(false);
  const refreshRenewal = async () => {
    if (!renewalTarget || renewalTarget.testMode || !renewalConsent || renewalInFlight.current) return;
    renewalInFlight.current = true;
    setRenewalBusy(true); setRenewalError('');
    try {
      const response = await fetch('/api/admin/dth-lookup/refresh-renewal', {
        method: 'POST', headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: renewalTarget.id, consent: true }),
      });
      const result = await response.json().catch(() => { throw new Error('Could not confirm the date. Check the provider history before retrying.'); });
      if (!response.ok || !result.success) throw new Error(result.error || 'Date unchanged. Check the provider history before retrying.');
      setRenewalTarget(null); showToast('Recharge date updated from operator.'); onRefresh();
    } catch (error) { setRenewalError(error instanceof Error ? error.message : 'Date unchanged. Check the provider history before retrying.'); }
    finally { renewalInFlight.current = false; setRenewalBusy(false); }
  };
  const deleteCustomer = async () => {
    if (!deleteTarget || deleteInFlight.current) return;
    deleteInFlight.current = true;
    setDeleting(true); setDeleteError('');
    try {
      const response = await fetch('/api/admin/customers/delete', {
        method: 'POST', headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: deleteTarget.id }),
      });
      const result = await response.json().catch(() => { throw new Error(`Could not delete customer (HTTP ${response.status}). Please retry.`); });
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not delete customer.');
      setRemovedIds(previous => new Set([...previous, deleteTarget.id]));
      setDeleteTarget(null); showToast('Customer deleted from directory.'); onRefresh();
    } catch (error) { setDeleteError(error instanceof Error ? error.message : 'Could not delete customer. Please retry.'); }
    finally { deleteInFlight.current = false; setDeleting(false); }
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const customerId = searchParams.get('customer');
  const renewalFilter = searchParams.get('renewal') || 'all';
  const [custOpFilter, setCustOpFilter] = useState<string>('all');
  type CustomerSortKey = 'customerName' | 'operator' | 'smartCardNumber' | 'activePackName' | 'nextRechargeDate';
  const [sort, setSort] = useState<{ key: CustomerSortKey; direction: 'asc' | 'desc' }>({ key: 'customerName', direction: 'asc' });
  const operatorNames: Record<string, string> = { sun_direct: 'Sun Direct', tata_play: 'Tata Play', airtel_dth: 'Airtel DTH', dish_tv: 'Dish TV', d2h: 'D2H' };
  const heading = (key: CustomerSortKey, label: string, hidden = '') => <th scope="col" className={`p-3.5 font-medium ${hidden}`} aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}><button type="button" className="catalog-sort-heading" onClick={() => setSort((prev) => ({ key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc' }))}>{label}<span aria-hidden="true">{sort.key === key ? (sort.direction === 'asc' ? '\u2191' : '\u2193') : '\u2195'}</span></button></th>;
  const filteredCustomers = customers.filter((c) => {
    const matchSearch =
      c.customerName.toLowerCase().includes(custSearch.toLowerCase()) ||
      c.smartCardNumber.includes(custSearch) ||
      c.registeredMobile.includes(custSearch);
    const matchOp = custOpFilter === 'all' || isSameDthOperatorGroup(c.operator, custOpFilter as DthOperatorId);
    return matchSearch && matchOp && !removedIds.has(c.id) && (renewalFilter === 'all' || customerRenewalStatus(c) === renewalFilter);
  }).sort((a, b) => {
    const key = sort.key;
    const value = (c: CustomerRecord) => key === 'operator' ? operatorNames[c.operator] || c.operator : key === 'nextRechargeDate' ? customerRenewalDate(c) : String(c[key] ?? '');
    const comparison = value(a).localeCompare(value(b), undefined, { numeric: true, sensitivity: 'base' });
    return sort.direction === 'asc' ? comparison : -comparison;
  });

  function renewalLabel(customer: CustomerRecord) {
    const date = customerRenewalDate(customer);
    if (!date) return 'Not available';
    const formatted = new Date(`${date}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    const source = customer.nextRechargeDateSource;
    return `${formatted}${source === 'estimated' ? ' · Estimated' : source === 'operator' ? ' · Operator confirmed' : ''}`;
  }

  function verifiedLabel(customer: CustomerRecord) {
    const value = customer.nextRechargeDateCheckedAt;
    return value && Number.isFinite(Date.parse(value))
      ? 'Verified: ' + new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
      : null;
  }

  if (customerId) return <CustomerDetailsPage customerId={customerId} getAuthHeaders={getAuthHeaders} currentLang={currentLang} onBack={() => { const next = new URLSearchParams(searchParams); next.delete('customer'); setSearchParams(next); }} />;

  return (
    <div className="admin-tab customers-tab space-y-4">
      {/* Top Filter Bar */}
      <div className="admin-toolbar flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative w-full sm:flex-1 sm:max-w-md min-w-0">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search by name, subscriber ID, or phone" aria-label="Search customers"
              value={custSearch}
              onChange={(e) => setCustSearch(e.target.value)}
              className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-medium focus:outline-none transition-colors ${
                isLight ? 'bg-paper-2 border-rule text-ink focus:bg-paper' : 'bg-paper border-rule text-accent-ink'
              }`}
            />
          </div>

          <select
            value={custOpFilter}
            onChange={(e) => setCustOpFilter(e.target.value)}
            className={`py-2.5 px-3 rounded-xl border text-sm font-medium focus:outline-none cursor-pointer ${
              isLight ? 'bg-paper-2 border-rule text-ink' : 'bg-paper border-rule text-accent-ink'
            }`}
          >
            <option value="all">All Operators</option>
            <option value="sun_direct">Sun Direct</option>
            <option value="tata_play">Tata Play</option>
            <option value="airtel_dth">Airtel DTH</option>
            <option value="dish_tv">Dish TV</option><option value="d2h">D2H</option>
          </select>
          <label className="text-sm">Renewal <select className="min-h-11 rounded-xl border border-rule px-2" value={renewalFilter} onChange={event => {
            const next = new URLSearchParams(searchParams);
            if (event.target.value === 'all') next.delete('renewal'); else next.set('renewal', event.target.value);
            setSearchParams(next);
          }}><option value="all">All dates</option><option value="upcoming">Upcoming (30 days)</option><option value="overdue">Overdue</option></select></label>
        </div>

        <div className="flex items-center gap-2">
          <AdminRefreshButton onRefresh={onRefresh} loading={custLoading} label={t.refresh} />


        </div>
      </div>

      {/* Customers Table */}
      <div className={`border rounded-lg overflow-hidden shadow-none ${
        isLight ? 'bg-paper border-rule' : 'bg-paper-2 border-rule'
      }`}>
        <div className="overflow-x-auto">
          <table className="admin-responsive-table w-full text-left text-sm">
            <thead className={`border-b ${isLight ? 'bg-paper-2 text-ink border-rule' : 'bg-paper-2 text-muted border-rule'}`}>
              <tr>
                {heading('customerName', 'Customer')}
                {heading('operator', 'Operator', 'hidden md:table-cell')}
                {heading('smartCardNumber', 'Subscriber ID')}
                {heading('activePackName', 'Latest recharge pack', 'hidden md:table-cell')}
                {heading('nextRechargeDate', 'Next recharge date', 'hidden md:table-cell')}
                <th scope="col" className="customer-actions-heading p-3.5 font-medium">Actions</th>
                
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {custLoading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted ">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-warning" />
                      <span>Loading subscribers from database…</span>
                    </div>
                  </td>
                </tr>
              ) : customersError ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center">
                    <p role="alert" className="text-sm font-medium text-error ">{customersError}</p>
                    <button type="button" onClick={onRefresh} className="mt-3 rounded-lg border px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                      Retry loading customers
                    </button>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-ink ">
                    {customers.length === 0 ? 'Customers will appear after their first captured recharge payment' : 'No matching customers'}
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((cust) => (
                  <tr key={cust.id} className="hover:bg-paper-2 transition-colors">
                    <td data-label="Customer" className="p-3.5 font-medium">
                      <div className="font-bold text-sm text-ink flex flex-wrap items-center gap-2">{cust.customerName}{(cust.boxCount || 1) > 1 && <span className="customer-box-count">{cust.boxCount} {currentLang === 'ta' ? 'பாக்ஸ்கள்' : 'boxes'}</span>}</div>
                      <div className="text-sm text-muted  flex items-center gap-1 mt-0.5">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{cust.registeredMobile || 'Phone not provided'}</span>
                      </div>
                      <div className="md:hidden text-sm text-ink  mt-1">
                        {cust.operatorName} · {cust.smartCardNumber}
                      </div>
                      <div className="md:hidden text-xs text-muted mt-1">{cust.activePackName}{cust.latestRechargeStatus !== 'completed' && ` · ${cust.latestRechargeStatus === 'failed' ? 'Failed' : 'Pending'}`}</div>
                      <div className="md:hidden text-xs text-muted mt-1">Next recharge: {renewalLabel(cust)}{verifiedLabel(cust) && <div>{verifiedLabel(cust)}</div>}</div>
                    </td>
                    <td data-label="Operator" className="hidden md:table-cell p-3.5"><span className="compact-plan-pill compact-plan-operator" data-operator={cust.operator}>{operatorNames[cust.operator] || cust.operatorName}</span></td>
                    <td data-label="Subscriber ID" className="p-3.5 font-mono font-bold text-xs">{cust.smartCardNumber}</td>
                    <td data-label="Latest recharge pack" className="hidden md:table-cell p-3.5">
                      <div className="font-medium text-ink ">{cust.activePackName}</div>
                      {cust.latestRechargeStatus !== 'completed' && <span className="text-xs text-muted">{cust.latestRechargeStatus === 'failed' ? 'Recharge failed' : 'Paid · Recharge pending'}</span>}

                    </td>
                    <td data-label="Next recharge date" className="hidden md:table-cell p-3.5">
                      <div className="font-medium text-ink">{renewalLabel(cust)}</div>{verifiedLabel(cust) && <div className="text-xs text-muted">{verifiedLabel(cust)}</div>}
                    </td>
                    <td data-label="Actions" className="customer-actions-cell p-3.5"><div className="flex flex-wrap gap-2"><button type="button" className="history-view-action inline-flex items-center gap-2 rounded-lg px-3 py-2 border border-rule" aria-label={`View details for ${cust.customerName}, ${cust.smartCardNumber}`} onClick={() => { const next = new URLSearchParams(searchParams); next.set('customer', cust.id); setSearchParams(next); }}><Eye size={16} />View</button>{!cust.testMode && <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-rule px-3 py-2" aria-label={`Refresh recharge date for ${cust.customerName}, ${cust.smartCardNumber}`} onClick={() => { setRenewalConsent(false); setRenewalError(''); setRenewalTarget(cust); }}><RefreshCw size={16} />Refresh date</button>}<button type="button" className="rounded-lg border border-red-300 px-3 py-2 text-red-700 hover:bg-red-50" aria-label={`Delete customer ${cust.customerName}, ${cust.smartCardNumber}`} onClick={() => { setDeleteError(''); setDeleteTarget(cust); }}>Delete</button></div></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={open => { if (!open && !deleting) setDeleteTarget(null); }}>
        <DialogContent className="max-w-sm bg-white text-ink" closeDisabled={deleting}>
          <DialogTitle className="text-lg font-semibold">Delete customer?</DialogTitle>
          <DialogDescription>This removes {deleteTarget?.customerName} ({deleteTarget?.smartCardNumber}) from the customer directory. Their login and transaction history are retained.</DialogDescription>
          {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" className="rounded-lg border border-rule px-4 py-2" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-white hover:bg-red-700 disabled:opacity-60" disabled={deleting} onClick={deleteCustomer}>{deleting ? 'Deleting...' : 'Delete customer'}</button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renewalTarget)} onOpenChange={open => { if (!open && !renewalBusy) setRenewalTarget(null); }}>
        <DialogContent className="max-w-sm bg-white text-ink" closeDisabled={renewalBusy}>
          <DialogTitle className="text-lg font-semibold">Refresh recharge date?</DialogTitle>
          <DialogDescription>Check {renewalTarget?.operatorName} for {renewalTarget?.customerName} ({renewalTarget?.smartCardNumber}). Only the confirmed date and verification time are saved to the admin directory. This lookup may consume API credits.</DialogDescription>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={renewalConsent} disabled={renewalBusy} onChange={event => setRenewalConsent(event.target.checked)} />I have the customer's permission to send their subscriber ID to the lookup provider and accept the lookup charges.</label>
          {renewalError && <p role="alert" className="text-sm text-red-700">{renewalError}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className="min-h-11 rounded-lg border border-rule px-4 py-2" disabled={renewalBusy} onClick={() => setRenewalTarget(null)}>Cancel</button>
            <button type="button" className="admin-primary min-h-11 rounded-lg px-4 py-2 disabled:opacity-60" disabled={!renewalConsent || renewalBusy} onClick={refreshRenewal}>{renewalBusy ? 'Checking…' : 'Refresh recharge date'}</button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};
