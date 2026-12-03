import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AppShell from '@/components/layout/AppShell';
import { Spinner } from '@/components/ui';
import { readPairing, clearPairing, screenRoute, fetchOwnScreenRow, heartbeatScreen } from '@/lib/pairing';
import { liveGate } from '@/lib/live/engine';
import { useCloud } from '@/store/cloud';

const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Overview = lazy(() => import('@/pages/Overview'));
const POS = lazy(() => import('@/pages/POS'));
const Inventory = lazy(() => import('@/pages/Inventory'));
const Sales = lazy(() => import('@/pages/Sales'));
const Customers = lazy(() => import('@/pages/Customers'));
const Vendors = lazy(() => import('@/pages/Vendors'));
const Purchases = lazy(() => import('@/pages/Purchases'));
const Expenses = lazy(() => import('@/pages/Expenses'));
const Reports = lazy(() => import('@/pages/Reports'));
const Offers = lazy(() => import('@/pages/Offers'));
const Tables = lazy(() => import('@/pages/Tables'));
const Labels = lazy(() => import('@/pages/Labels'));
const Returns = lazy(() => import('@/pages/Returns'));
const Quotes = lazy(() => import('@/pages/Quotes'));
const DayClose = lazy(() => import('@/pages/DayClose'));
const StockTake = lazy(() => import('@/pages/StockTake'));
const Reminders = lazy(() => import('@/pages/Reminders'));
const Ledger = lazy(() => import('@/pages/Ledger'));
const Orders = lazy(() => import('@/pages/Orders'));
const Attendance = lazy(() => import('@/pages/Attendance'));
const Recipes = lazy(() => import('@/pages/Recipes'));
const Subscriptions = lazy(() => import('@/pages/Subscriptions'));
const Insights = lazy(() => import('@/pages/Insights'));
const Branches = lazy(() => import('@/pages/Branches'));
const Service = lazy(() => import('@/pages/Service'));
const Appointments = lazy(() => import('@/pages/Appointments'));
const TaxCenter = lazy(() => import('@/pages/TaxCenter'));
const Cleanup = lazy(() => import('@/pages/Cleanup'));
const Staff = lazy(() => import('@/pages/Staff'));
const Activity = lazy(() => import('@/pages/Activity'));
const Loyalty = lazy(() => import('@/pages/Loyalty'));
const Pricing = lazy(() => import('@/pages/Pricing'));
const WriteOff = lazy(() => import('@/pages/WriteOff'));
const Targets = lazy(() => import('@/pages/Targets'));
const Tasks = lazy(() => import('@/pages/Tasks'));
const Display = lazy(() => import('@/pages/Display'));
const Menu = lazy(() => import('@/pages/Menu'));
const AutoPO = lazy(() => import('@/pages/AutoPO'));
const FeedbackPage = lazy(() => import('@/pages/Feedback'));
const Simulator = lazy(() => import('@/pages/Simulator'));
const Campaigns = lazy(() => import('@/pages/Campaigns'));
const SettingsPage = lazy(() => import('@/pages/Settings'));
const Welcome = lazy(() => import('@/pages/Welcome'));
const Diagnostics = lazy(() => import('@/pages/Diagnostics'));
const Legal = lazy(() => import('@/pages/Legal'));
const Systems = lazy(() => import('@/pages/Systems'));
const CloudPage = lazy(() => import('@/pages/Cloud'));
const Features = lazy(() => import('@/pages/Features'));
const Help = lazy(() => import('@/pages/Help'));
const LiveKitchen = lazy(() => import('@/pages/Live').then((m) => ({ default: m.KitchenScreen })));
const LiveCounter = lazy(() => import('@/pages/Live').then((m) => ({ default: m.CounterScreen })));
const LiveBoard = lazy(() => import('@/pages/Live').then((m) => ({ default: m.BoardScreen })));
const LiveWorker = lazy(() => import('@/pages/Live').then((m) => ({ default: m.WorkerScreen })));
const LiveQueue = lazy(() => import('@/pages/Live').then((m) => ({ default: m.QueueBoard })));
const QrOrder = lazy(() => import('@/pages/QrOrder'));
const JoinScreen = lazy(() => import('@/pages/JoinScreen'));

/** Paired screen device: app khulte hi seedha apni screen par —
 * setup dobara kabhi nahi mangta. Saath me halki background jaanch:
 * owner ne is screen ko hata diya ho to pairing khud saaf ho jati
 * hai, aur lastSeen heartbeat se taaza rehta hai. */
function PairedGate() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    const p = readPairing();
    if (!p) return;
    if (location.pathname === '/') {
      navigate(screenRoute(p.role, p.station), { replace: true });
    }
    if (liveGate()) {
      const cfg = useCloud.getState().cfg;
      const deviceId = cfg.deviceId || '';
      fetchOwnScreenRow(cfg, deviceId)
        .then((row) => {
          if (row?.removed) {
            clearPairing();
            navigate('/join', { replace: true });
            return;
          }
          heartbeatScreen(cfg, {
            id: deviceId, name: p.name, role: p.role, station: p.station,
            shop: p.shop, joinedAt: row?.joinedAt ?? p.pairedAt, lastSeen: Date.now(),
          }).catch(() => {});
        })
        .catch(() => { /* network gadbad par pairing bani rehti hai */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export default function App() {
  return (
    <Suspense fallback={<div className="grid h-[100dvh] place-items-center bg-amoled"><Spinner /></div>}>
      <PairedGate />
      <Routes>
        {/* Customer QR ordering — AppShell ke bahar, bina login ke. */}
        <Route path="/order" element={<QrOrder />} />
        {/* Screen pairing — dusra device judne ka rasta, AppShell ke bahar. */}
        <Route path="/join" element={<JoinScreen />} />
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="/overview" element={<Overview />} />
          <Route path="/pos" element={<POS />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/vendors" element={<Vendors />} />
          <Route path="/purchases" element={<Purchases />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/offers" element={<Offers />} />
          <Route path="/tables" element={<Tables />} />
          <Route path="/labels" element={<Labels />} />
          <Route path="/returns" element={<Returns />} />
          <Route path="/quotes" element={<Quotes />} />
          <Route path="/dayclose" element={<DayClose />} />
          <Route path="/stocktake" element={<StockTake />} />
          <Route path="/reminders" element={<Reminders />} />
          <Route path="/ledger" element={<Ledger />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/recipes" element={<Recipes />} />
          <Route path="/subscriptions" element={<Subscriptions />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/branches" element={<Branches />} />
          <Route path="/service" element={<Service />} />
          <Route path="/appointments" element={<Appointments />} />
          <Route path="/tax" element={<TaxCenter />} />
          <Route path="/cleanup" element={<Cleanup />} />
          <Route path="/staff" element={<Staff />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/loyalty" element={<Loyalty />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/writeoff" element={<WriteOff />} />
          <Route path="/targets" element={<Targets />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/display" element={<Display />} />
          <Route path="/menu" element={<Menu />} />
          <Route path="/autopo" element={<AutoPO />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/simulator" element={<Simulator />} />
          <Route path="/campaigns" element={<Campaigns />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/diagnostics" element={<Diagnostics />} />
          <Route path="/legal" element={<Legal />} />
          <Route path="/systems" element={<Systems />} />
          <Route path="/cloud" element={<CloudPage />} />
          <Route path="/features" element={<Features />} />
          <Route path="/help" element={<Help />} />
          <Route path="/live/kitchen" element={<LiveKitchen />} />
          <Route path="/live/counter" element={<LiveCounter />} />
          <Route path="/live/board" element={<LiveBoard />} />
          <Route path="/live/worker" element={<LiveWorker />} />
          <Route path="/live/queue" element={<LiveQueue />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
