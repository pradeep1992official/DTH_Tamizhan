import { rechargeReport, type RechargeReport } from '../../../lib/rechargeReport';
import { AdminRefreshButton } from '../AdminRefreshButton';
import { BrokenLinksPanel } from '../BrokenLinksPanel';
import { AdminDateRange } from '../AdminDateRange';
import { downloadAdminCsv, inAdminDateRange, recordedPaymentTotals } from '../../../lib/adminTable';
import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  History,
  TrendingUp,
  Users,
  Radio,
  ShieldCheck,
  RefreshCw
} from '../../../lib/icons';
import { PlanAuditLog, CustomerRecord, RechargeOrder, Language } from '../../../types';
import { OperatorTheme } from '../../../lib/theme';
import { translations } from '../../../lib/translations';

type BookingTotals = { liveBookings: number; liveInstalled: number; testBookings: number; testInstalled: number };
type ReportSummary = Pick<RechargeReport, 'totalCustomers' | 'completedOrders' | 'settledVolume'> & Partial<RechargeReport> & {
  bookings?: BookingTotals | null;
  finance?: Record<'live' | 'test', ReturnType<typeof recordedPaymentTotals>>;
  directory?: { visibleSubscriberRows: number; accountsWithoutEligibleCapture: number; accountsWithOnlyRemovedRows: number; sharedSubscriberRows: number } | null;
};
interface ReportsTabProps {
  summary?: ReportSummary | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  auditLogs: PlanAuditLog[];
  customers: CustomerRecord[];
  orders: RechargeOrder[];
  reportsLoading: boolean;
  onRefresh: () => void;
  currentTheme: OperatorTheme;
  currentLang: Language;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({
  summary,
  auditLogs,
  customers,
  orders,
  reportsLoading,
  onRefresh,
  currentTheme,
  currentLang,
  getAuthHeaders,
}) => {
  const t = translations[currentLang];
  const isLight = currentTheme.isLightMode;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rangeReport, setRangeReport] = useState<{ key: string; summary: ReportSummary; orders: RechargeOrder[] } | null>(null);
  const [rangeError, setRangeError] = useState('');
  const rangeKey = `${from}/${to}`;
  const filteredRange = Boolean(from || to);
  useEffect(() => {
    setRangeError('');
    if (!filteredRange || !getAuthHeaders) return;
    if (from && to && from > to) { setRangeError('Choose an end date on or after the start date.'); return; }
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    void getAuthHeaders().then(headers => fetch('/api/admin/reports?' + params, { headers, signal: controller.signal })).then(async response => {
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error('Report could not be loaded.');
      if (!controller.signal.aborted) setRangeReport({ key: rangeKey, summary: data.summary, orders: data.orders });
    }).catch(() => { if (!controller.signal.aborted) setRangeError('Report could not be loaded. Change the date range to retry.'); });
    return () => controller.abort();
  }, [from, to, getAuthHeaders, filteredRange, rangeKey]);
  const report = filteredRange ? rangeReport?.key === rangeKey ? rangeReport.summary : null : summary;
  const reportOrders = filteredRange && rangeReport?.key === rangeKey ? rangeReport.orders : filteredRange ? [] : orders;
  const calculated = rechargeReport(reportOrders);
  const totalVolume = report?.settledVolume ?? calculated.settledVolume;
  const completedCount = report?.completedOrders ?? calculated.completedOrders;

  const [search, setSearch] = useState('');
  const [operator, setOperator] = useState('all');
  const [action, setAction] = useState('all');
  const [visibleCount, setVisibleCount] = useState(10);
  const operators: Record<string, string> = { sun_direct: 'Sun Direct', tata_play: 'Tata Play', airtel_dth: 'Airtel DTH', dish_tv: 'Dish TV', d2h: 'D2H' };
  const actionNames = { create: 'Created', update: 'Updated', delete: 'Deleted' };
  const formatDate = (value: string, withTime = false) => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return 'Unavailable';
    const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    return withTime ? `${day}, ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST` : day;
  };
  const orderDates = reportOrders.map((order) => order.createdAt).filter((date) => Number.isFinite(Date.parse(date))).sort((a, b) => Date.parse(a) - Date.parse(b));
  const firstDate = orderDates.length ? formatDate(orderDates[0]) : '';
  const lastDate = orderDates.length ? formatDate(orderDates[orderDates.length - 1]) : '';
  const period = orderDates.length ? (firstDate === lastDate ? firstDate : `${firstDate} to ${lastDate}`) : 'No recharge records loaded';
  // Old client deletion logs hardcoded Sun Direct and used the ID as the name.
  // Keep their history, but do not present that metadata as verified.
  const auditOperator = (log: PlanAuditLog) => log.action === 'delete' && log.plan_name === log.plan_id &&
    /Permanently deleted plan/.test(log.details || '') ? undefined : log.operator;
  const filteredLogs = auditLogs.filter((log) =>
    inAdminDateRange(log.updated_at, from, to) && (operator === 'all' || auditOperator(log) === operator) &&
    (action === 'all' || log.action === action) &&
    `${log.plan_name} ${operators[log.operator] || log.operator} ${log.updated_by} ${log.details || ''}`.toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const auditDetails = (log: PlanAuditLog) => {
    const details = log.details || '';
    const match = details.match(/Saved\s+(HD|SD)\s+pack\s+for\s+(\d+)M\s+\([^\d]*(\d[\d,]*(?:\.\d+)?)\)/i);
    if (match) return `${match[1]} \u00b7 ${match[2]} ${Number(match[2]) === 1 ? 'month' : 'months'} \u00b7 Rs. ${Number(match[3].replace(/,/g, '')).toLocaleString('en-IN')}`;
    return details.replace(/\s+in Firestore\.?/gi, '');
  };

  return (
    <div className="admin-tab reports-tab space-y-4">
      <div className="admin-toolbar flex flex-wrap items-end gap-3">
        <AdminDateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
        <button type="button" className="admin-quiet" disabled={!report} onClick={() => downloadAdminCsv('admin-report', [
          ['Metric', 'Live', 'Test'],
          ['Currently paid recharge amount (INR)', totalVolume, report?.testSettledVolume],
          ['Gross captured (INR)', report?.finance?.live.gross, report?.finance?.test.gross],
          ['Recorded refunds (INR)', report?.finance?.live.refunds, report?.finance?.test.refunds],
          ['Net receipts (INR)', report?.finance?.live.net, report?.finance?.test.net],
          ['Paid recharges', report?.paidOrders, report?.testPaidOrders],
          ['Completed paid recharges', completedCount, report?.testCompletedOrders],
          ['New bookings', report?.bookings?.liveBookings, report?.bookings?.testBookings],
          ['Installed bookings', report?.bookings?.liveInstalled, report?.bookings?.testInstalled],
          ['Distinct signed-in recharge accounts', report?.totalCustomers, ''],
        ])}>Export summary CSV</button>
      </div>
      {rangeError && <p role="alert">{rangeError}</p>}
      {filteredRange && !report && !rangeError && <p role="status">Loading report…</p>}
      <p className="report-records-note text-sm text-muted" tabIndex={0} title="Live paid recharge totals exclude test transactions. Customer accounts count distinct signed-in customer IDs; connections are counted separately.">
        {reportOrders.length} recharge {reportOrders.length === 1 ? 'record' : 'records'} loaded{orderDates.length > 0 && <> · {period}</>}
      </p>
      {/* Overview Analytics Cards */}
      <div className="admin-summary admin-summary-four" hidden={filteredRange && !report}>
        <div className="admin-summary-item">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Paid recharge total (live)</span>
            <TrendingUp className="w-4 h-4 text-success" />
          </div>
          <div className="text-xl font-bold mt-1 text-success">Rs. {totalVolume.toLocaleString('en-IN')}</div>
          <div className="text-sm text-ink  mt-1">Live paid orders only</div>
        </div>

        <div className="admin-summary-item">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{currentLang === 'ta' ? 'வாடிக்கையாளர் கணக்குகள்' : 'Customer accounts'}</span>
            <Users className="w-4 h-4 text-accent" />
          </div>
          <div className="text-xl font-mono font-bold mt-1">{report?.totalCustomers ?? calculated.totalCustomers}</div>
          <div className="text-sm text-ink mt-1">Accounts with live paid orders</div>
        </div>

        <div className="admin-summary-item">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t.processedRecharges}</span>
            <BarChart3 className="w-4 h-4 text-accent" />
          </div>
          <div className="text-xl font-mono font-bold mt-1">{completedCount}</div>
          <div className="text-sm text-ink  mt-1">Completed live orders</div>
        </div>

        <div className="admin-summary-item">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t.auditLogEvents}</span>
            <ShieldCheck className="w-4 h-4 text-accent" />
          </div>
          <div className="text-xl font-mono font-bold mt-1">{auditLogs.length}</div>
          <div className="text-sm text-ink  mt-1">Catalog changes</div>
        </div>
      </div>

      <p className="text-sm text-muted">Live paid recharge records: {report?.paidOrders ?? calculated.paidOrders}. Distinct recharged subscriber IDs: {report?.totalConnections ?? calculated.totalConnections}.</p>
      <p className="text-sm text-muted">Test: {report?.testPaidOrders ?? calculated.testPaidOrders} paid recharge records, Rs. {(report?.testSettledVolume ?? calculated.testSettledVolume).toLocaleString('en-IN')}. Test amounts are excluded from live totals.</p>
      {report?.finance && <p className="text-sm text-muted">Live recorded payments: Rs. {report.finance.live.gross.toLocaleString('en-IN')} gross captured · Rs. {report.finance.live.refunds.toLocaleString('en-IN')} refunded · Rs. {report.finance.live.net.toLocaleString('en-IN')} net. Grouped by original payment date.</p>}
      {report?.bookings ? <p className="text-sm text-muted">New bookings: {report.bookings.liveBookings} live, {report.bookings.testBookings} test. Installations: {report.bookings.liveInstalled} live, {report.bookings.testInstalled} test.</p> : <p className="text-sm text-muted">New booking totals unavailable.</p>}
      <p className="text-sm text-muted">Accounts count distinct signed-in IDs on live paid recharge records. The customer directory groups payment-backed records by operator, subscriber and mode, and omits entries removed from the directory. Historical records can still contribute to reporting. One subscriber can also have orders from multiple accounts.</p>
      {report?.directory && <p className="text-sm text-muted">For this report period: {report.directory.visibleSubscriberRows} eligible live subscriber rows, {report.directory.accountsWithoutEligibleCapture} accounts without an eligible captured recharge, {report.directory.accountsWithOnlyRemovedRows} accounts with only removed directory rows, and {report.directory.sharedSubscriberRows} visible subscriber rows shared by multiple accounts.</p>}

      {/* Audit Log Trail */}
      <div className="admin-ledger space-y-4">
        <div className="flex items-center justify-between border-b pb-4 border-rule">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-accent" />
            <h3 className="font-bold text-base">{t.planCatalogAuditTrail}</h3>
          </div>
          <div className="flex flex-wrap gap-2"><button className="admin-quiet" type="button" disabled={!filteredLogs.length} onClick={() => downloadAdminCsv('catalog-audit-loaded', [['Date', 'Operator', 'Action', 'Plan', 'Editor'], ...filteredLogs.map(log => [log.updated_at, auditOperator(log), log.action, log.plan_name, log.updated_by])])}>Export loaded audit CSV</button><AdminRefreshButton onRefresh={onRefresh} loading={reportsLoading} label={t.refresh} /></div>
        </div>

        <div className="report-audit-filters flex flex-wrap gap-3">
          <input type="search" aria-label="Search audit entries" placeholder="Search plan, operator or editor" value={search} onChange={(e) => { setSearch(e.target.value); setVisibleCount(10); }} className="flex-1 min-w-0 rounded-xl border border-rule bg-paper px-3 py-2 text-sm" />
          <select aria-label="Filter audit operator" value={operator} onChange={(e) => { setOperator(e.target.value); setVisibleCount(10); }} className="rounded-xl border border-rule bg-paper px-3 py-2 text-sm">
            <option value="all">All operators</option>
            {Object.entries(operators).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <select aria-label="Filter audit action" value={action} onChange={(e) => { setAction(e.target.value); setVisibleCount(10); }} className="rounded-xl border border-rule bg-paper px-3 py-2 text-sm">
            <option value="all">All actions</option>
            {Object.entries(actionNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        <p className="text-xs text-muted" aria-live="polite">{Math.min(visibleCount, filteredLogs.length)} of {filteredLogs.length} matching loaded events</p>
        <div className="space-y-3">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted">{t.noAuditEvents}</div>
          ) : (
            filteredLogs.slice(0, visibleCount).map((log) => (
              <div
                key={log.id}
                className="admin-audit-event"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-md font-bold  text-sm ${
                      log.action === 'create'
                        ? 'bg-success/10 text-success'
                        : log.action === 'delete'
                        ? 'bg-error/10 text-error'
                        : 'bg-warning/10 text-warning'
                    }`}>
                      {actionNames[log.action]}
                    </span>
                    <span className="font-bold">{log.plan_name}</span>
                    <span className="compact-plan-pill compact-plan-operator" data-operator={auditOperator(log)}>{auditOperator(log) ? operators[log.operator] || log.operator : 'Legacy operator unverified'}</span>
                  </div>
                  {log.details && <p className="text-muted  text-sm">{auditDetails(log)}</p>}
                </div>

                <div className="text-right text-sm text-muted">
                  <div>{formatDate(log.updated_at, true)}</div>
                  <div className="text-sm">by {log.updated_by}</div>
                </div>
              </div>
            ))
          )}
        </div>
        {visibleCount < filteredLogs.length && <button type="button" className="rounded-xl border border-rule px-4 py-2 text-sm font-medium" onClick={() => setVisibleCount((count) => count + 10)}>Load more</button>}
      </div>
      {getAuthHeaders && <BrokenLinksPanel getAuthHeaders={getAuthHeaders} currentLang={currentLang} />}
    </div>
  );
};
