import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search, Calculator as CalcIcon, Sun, Moon, MoonStar, Sunset, Wifi, WifiOff, X, ShoppingCart, Lock, Download, RefreshCw, Cloud, Volume2, VolumeX, Smartphone, Star, ChevronDown } from 'lucide-react';
import { NAV, BOTTOM_NAV, visibleNav, routeAllowed, LIVE_NAV } from './nav';
import { TradeIcon, ShopLogo } from '@/components/icons';
import { isCloudConnected } from '@/lib/cloud/status';
import { useUI } from '@/store/ui';
import { useSettings, useShop, applyTheme, THEME_ORDER, THEME_META, type ThemeId } from '@/store/settings';
import { beginThemeTransition } from '@/lib/themeAnim';
import { useCloud } from '@/store/cloud';
import { startAutoSync, stopAutoSync, heartbeat } from '@/lib/cloud/engine';
import { useCart } from '@/store/cart';
import { useCustomers } from '@/hooks/useData';
import { advanceOf } from '@/lib/khata';
import { expectedBalanceUse, amountDue } from '@/lib/payDue';
import { listenTabEvents } from '@/lib/broadcast';
import { canInstall, hasUpdate, applyUpdate, onPwaChange, isStandalone } from '@/lib/pwa';
import AlertsBell from '@/components/AlertsPanel';
import { idle } from '@/lib/perf';
import { cx, money } from '@/lib/format';
import { computeTotals } from '@/lib/calc';
import { useHotkeys } from '@/hooks/useKeys';
import { useSession } from '@/store/session';
import { roleCanRoute } from '@/lib/roles';
import { useT, tf } from '@/lib/i18n';
import { clickSound, buzz } from '@/lib/sound';
import Toasts from './Toasts';
import CommandPalette from './CommandPalette';
import Calculator from './Calculator';
import LockScreen from './LockScreen';
import QuickSystemModal from './QuickSystemModal';
import IntroAsk from '@/components/IntroAsk';
import PwaInstallModal from './PwaInstallModal';

export default function AppShell() {
  const tt = useT();
  const { sidebarOpen, setSidebar, setPalette, setCalc, online, setOnline, setLocked } = useUI();
  const settings = useSettings();
  const onboarded = useSettings((x) => x.onboarded);
  const locPath = useLocation().pathname;
  const navigate = useNavigate();

  const [systemModalOpen, setSystemModalOpen] = useState(false);
  const [pwaModalOpen, setPwaModalOpen] = useState(false);

  useEffect(() => {
    if (!onboarded && locPath !== '/welcome') navigate('/welcome', { replace: true });
  }, [onboarded, locPath]);

  const cloudOn = useCloud((c) => c.enabled);
  const cloudAuto = useCloud((c) => c.autoSync);
  const cloudRunning = useCloud((c) => c.running);

  useEffect(() => {
    heartbeat();
    if (cloudOn && cloudAuto) startAutoSync();
    else stopAutoSync();
    return () => stopAutoSync();
  }, [cloudOn, cloudAuto]);

  // Phase G5 — Auto backup: app khulne par, samay ho gaya ho to ek backup
  // download (aur Drive juda + toggle on ho to Drive par bhi). Ek baar
  // per khulne par hi — background me chup-chaap.
  const autoBackupFreq = useSettings((x) => x.autoBackupFreq);
  const lastAutoBackup = useSettings((x) => x.lastAutoBackup);
  useEffect(() => {
    if (autoBackupFreq === 'off') return;
    const due = autoBackupFreq === 'daily' ? 86400000 : 7 * 86400000;
    if (Date.now() - (lastAutoBackup || 0) < due) return;
    const t = setTimeout(async () => {
      try {
        const { exportBackup } = await import('@/lib/backup');
        await exportBackup();
        useSettings.getState().set({ lastAutoBackup: Date.now() });
        const { toggleOn } = await import('@/lib/integrations');
        if (toggleOn('gdrive', 'autoDrive')) {
          const { driveUploadBackup } = await import('@/lib/drive');
          await driveUploadBackup();
        }
      } catch { /* auto backup fail ho to chup — manual hamesha hai */ }
    }, 8000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cart = useCart();
  const customers = useCustomers() || [];
  const cloudConnectedFlag = useCloud((c) => c.connected);
  const cloudProvider = useCloud((c) => c.cfg.provider);

  // Phase F — DB juda ho to live feed har device par chalu rakho
  // (POS status chips + screens), aur billing cart ka mirror customer
  // display ke liye bhejte raho. DB na ho to kuch bhi nahi badalta.
  const liveConnected = isCloudConnected({ provider: cloudProvider, enabled: cloudOn, connected: cloudConnectedFlag });
  useEffect(() => {
    if (!liveConnected) return;
    let stop: (() => void) | undefined;
    import('@/lib/live/engine').then((m) => { m.startLiveFeed(); stop = m.stopLiveFeed; });
    return () => stop?.();
  }, [liveConnected]);

  useEffect(() => {
    if (!liveConnected || !cart.lines.length) return;
    import('@/lib/live/engine').then((m) => {
      import('@/lib/live/stations').then((st) => {
        const t = computeTotals(cart.lines, {
          billDiscount: cart.billDiscount, billDiscountType: cart.billDiscountType, coupon: cart.coupon,
          taxInclusive: settings.taxInclusive, roundOff: settings.roundOff,
          pointsRedeemed: cart.pointsRedeemed, pointValue: settings.pointValue,
          serviceChargePct: cart.serviceChargePct, deliveryCharge: cart.deliveryCharge,
          packagingCharge: cart.packagingCharge, tip: cart.tip,
        });
        // Customer payable bhi mirror me — jama wale graahak par
        // display ka Total payable/QR kul total nahi, adjustment ke
        // baad wala asal due dikhayega (wahi payDue helper).
        const cust = customers.find((c: any) => c.id === cart.customerId);
        const adj = cust ? expectedBalanceUse(advanceOf(cust.credit), t.total) : 0;
        m.publishCartMirror(st.buildCartMirror(cart.lines, t.total, undefined, settings.shopName, Date.now(),
          adj > 0 ? { payable: amountDue(t.total, adj), balanceAdjust: adj } : undefined));
      });
    });
  }, [liveConnected, cart.lines, cart.billDiscount, cart.coupon, cart.customerId, customers]); // eslint-disable-line react-hooks/exhaustive-deps
  const { system } = useShop();
  const sessionStaff = useSession((x) => x.staff);
  const enforceRoles = useSettings((x) => x.enforceRoles);
  // Freedom First: role pabandi default OFF — malik Settings/Staff se ON kare tabhi lagu.
  const roleAllowed = !enforceRoles || !sessionStaff || roleCanRoute(sessionStaff.role, locPath === '/welcome' ? '/' : locPath);
  const [pwa, setPwa] = useState({ install: false, update: false, standalone: false });
  const [updateBannerOff, setUpdateBannerOff] = useState(false);
  // Naya update aaye to band ki hui patti phir dikhe.
  useEffect(() => { if (pwa.update) setUpdateBannerOff(false); }, [pwa.update]);

  // Warm the most-used routes while the browser is idle — navigation feels instant.
  useEffect(() => {
    idle(() => {
      import('@/pages/POS');
      import('@/pages/Inventory');
      import('@/pages/Sales');
      idle(() => {
        import('@/pages/Customers');
        import('@/pages/Insights');
        import('@/pages/Ledger');
        import('@/pages/DayClose');
      }, 3000);
    }, 2000);
  }, []);

  useEffect(() => {
    setPwa({ install: canInstall(), update: hasUpdate(), standalone: isStandalone() });
    const off = onPwaChange(() =>
      setPwa({ install: canInstall(), update: hasUpdate(), standalone: isStandalone() }),
    );
    return () => {
      off();
    };
  }, []);

  const loc = useLocation();
  const nav = useNavigate();

  const themeMounted = useRef(false);
  useEffect(() => {
    applyTheme(settings);
    // Theme badle to naram crossfade (lib/themeAnim) — pehle mount par
    // nahi, warna har khulne par bina wajah chamak ayegi. Ripple wali
    // sweep switch dabane wali jagah se aati hai (wahan se point ke
    // saath pehle hi chali hoti hai; ye sirf crossfade ka pakka bandobast hai).
    if (themeMounted.current) beginThemeTransition();
    themeMounted.current = true;
  }, [settings.theme, settings.accent, settings.density, settings.fontScale, settings.animations]);

  useEffect(() => {
    setSidebar(false);
  }, [loc.pathname]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const unsubTab = listenTabEvents((ev) => {
      if (ev.type === 'sale-done' || ev.type === 'settings-sync') {
        void (useSettings as any).persist?.rehydrate?.();
      }
      if (ev.type === 'cart-sync') {
        void (useCart as any).persist?.rehydrate?.();
      }
    });
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      unsubTab();
    };
  }, []);

  useHotkeys({
    'mod+k': (e) => {
      e.preventDefault();
      setPalette(true);
    },
    f1: (e) => {
      e.preventDefault();
      nav('/pos');
    },
    f2: (e) => {
      e.preventDefault();
      nav('/inventory');
    },
    f3: (e) => {
      e.preventDefault();
      nav('/customers');
    },
    f4: (e) => {
      e.preventDefault();
      nav('/reports');
    },
    'mod+/': (e) => {
      e.preventDefault();
      nav('/help');
    },
    'mod+b': (e) => {
      e.preventDefault();
      setCalc(true);
    },
  });

  const current = NAV.find((n) => n.path === loc.pathname);

  const cartTotals = computeTotals(cart.lines, {
    billDiscount: cart.billDiscount,
    billDiscountType: cart.billDiscountType,
    coupon: cart.coupon,
    taxInclusive: settings.taxInclusive,
    roundOff: settings.roundOff,
    roundMode: settings.roundMode,
    pointsRedeemed: cart.pointsRedeemed,
    pointValue: settings.pointValue,
  });

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-canvas text-ink select-none">
      {/* Sidebar (desktop) */}
      <aside className="no-scrollbar hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-line bg-surface/75 backdrop-blur-xl lg:flex">
        <Brand onOpenSystemModal={() => setSystemModalOpen(true)} />
        <NavList />
        <SidebarFooter onOpenPwaModal={() => setPwaModalOpen(true)} />
      </aside>

      {/* Drawer (mobile) */}
      {sidebarOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tt('Navigation')}
          className="fixed inset-0 z-[90] lg:hidden"
          onKeyDown={(e) => { if (e.key === 'Escape') setSidebar(false); }}
          onMouseDown={(e) => e.target === e.currentTarget && setSidebar(false)}
        >
          <div className="absolute inset-0 bg-scrim/80 backdrop-blur-md transition-opacity" />
          <aside className="no-scrollbar absolute inset-y-0 left-0 flex w-72 animate-slideright flex-col overflow-y-auto border-r border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pr-3">
              <Brand onOpenSystemModal={() => { setSidebar(false); setSystemModalOpen(true); }} />
              <button
                className="rounded-xl p-2 text-ink3 hover:bg-surface2 hover:text-ink"
                onClick={() => setSidebar(false)}
              >
                <X size={18} />
              </button>
            </div>
            <NavList />
            <SidebarFooter onOpenPwaModal={() => { setSidebar(false); setPwaModalOpen(true); }} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface/80 px-3 backdrop-blur-md safe-t">
          <div className="flex items-center gap-2 min-w-0">
            <button
              className="rounded-xl p-2 text-ink2 hover:bg-surface2 hover:text-ink active:scale-95 lg:hidden"
              onClick={() => { clickSound(); buzz('light'); setSidebar(true); }}
            >
              <Menu size={20} />
            </button>

            {/* Quick System Switcher Badge */}
            <button
              onClick={() => { clickSound(); buzz('light'); setSystemModalOpen(true); }}
              className="flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand/10 px-2.5 py-1.5 text-xs font-bold text-brand hover:border-brand hover:bg-brand/20 transition active:scale-95 shadow-sm"
              title={tt('Click to switch business system')}
            >
              <TradeIcon id={system.icon} size={15} />
              <span className="hidden sm:inline font-extrabold">{system.short}</span>
              <span className="text-[10px] text-brand/80 font-mono hidden md:inline">▼</span>
            </button>

            <div className="min-w-0 max-w-[140px] sm:max-w-xs">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-ink">
                {current ? tt(current.label) : 'SwiftPOS Pro'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Quick Command Palette */}
            <button
              onClick={() => { clickSound(); setPalette(true); }}
              className="hidden items-center gap-2 rounded-xl border border-line bg-surface2/60 px-3 py-1.5 text-xs font-semibold text-ink3 hover:border-brand/60 hover:text-ink md:flex transition"
            >
              <Search size={14} /> {tt('Search…')} <kbd className="rounded bg-surface border border-line px-1.5 py-0.5 text-[10px] font-mono text-ink2">⌘K</kbd>
            </button>

            <button
              onClick={() => { clickSound(); setPalette(true); }}
              className="rounded-xl p-2 text-ink2 hover:bg-surface2 md:hidden"
            >
              <Search size={18} />
            </button>

            {/* Calculator */}
            <button
              onClick={() => { clickSound(); setCalc(true); }}
              className="rounded-xl p-2 text-ink2 hover:bg-surface2 transition active:scale-95"
              title={tt('Calculator (⌘B)')}
            >
              <CalcIcon size={18} />
            </button>

            {/* Cloud Sync Status Pill */}
            <NavLink
              to="/cloud"
              className={cx(
                'hidden sm:flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold transition',
                cloudRunning
                  ? 'border-brand/50 bg-brand/15 text-brand animate-pulse'
                  : cloudOn
                  ? 'border-ok/40 bg-ok/10 text-ok'
                  : 'border-line bg-surface2/40 text-ink3',
              )}
              title={cloudOn ? tt('Cloud Database Connected') : tt('Local Offline Mode (Tap to connect DB)')}
            >
              <Cloud size={14} className={cloudRunning ? 'animate-spin' : ''} />
              <span className="hidden lg:inline text-[11px]">
                {cloudRunning ? tt('Syncing…') : cloudOn ? tt('Cloud Synced') : tt('Offline Mode')}
              </span>
            </NavLink>

            {/* Alerts Centre — asal alerts (stock, khata, expiry,
                backup, update) asal data se; pehle ye bell sirf
                inventory par bhejta tha aur wo filter padhta hi
                nahi tha. */}
            <AlertsBell updateReadyFlag={pwa.update} />

            {/* PWA Update Banner button */}
            {pwa.update && (
              <button
                onClick={applyUpdate}
                className="flex items-center gap-1 rounded-xl border border-ok/50 bg-ok/20 px-2.5 py-1 text-xs font-extrabold text-ok hover:bg-ok/30 animate-bounce"
                title={tt('Update available — tap to reload')}
              >
                <RefreshCw size={14} className="animate-spin" /> {tt('Update Ready')}
              </button>
            )}

            {/* PWA Install Button */}
            {!pwa.standalone && (
              <button
                onClick={() => { clickSound(); setPwaModalOpen(true); }}
                className="rounded-xl border border-brand/40 bg-brand/10 p-2 text-brand hover:bg-brand/20 transition active:scale-95"
                title={tt('Install PWA App')}
              >
                <Download size={17} />
              </button>
            )}

            {/* Sound Mute Toggle */}
            <button
              onClick={() => {
                const next = !settings.soundEnabled;
                settings.set({ soundEnabled: next });
                buzz('light');
              }}
              className="rounded-xl p-2 text-ink2 hover:bg-surface2 transition"
              title={settings.soundEnabled ? tt('Sound FX Enabled') : tt('Sound FX Muted')}
            >
              {settings.soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} className="text-ink3" />}
            </button>

            {/* App Lock PIN */}
            {settings.appLockPin && (
              <button
                onClick={() => setLocked(true)}
                className="rounded-xl p-2 text-ink2 hover:bg-surface2 transition"
                title={tt('Lock Terminal')}
              >
                <Lock size={17} />
              </button>
            )}

            {/* Theme Toggle — 4 themes ka cycle: AMOLED → Midnight →
                Day Light → Warm → wapas. Click ki jagah se ripple sweep. */}
            <button
              onClick={(e) => {
                const cur = THEME_ORDER.indexOf(settings.theme as ThemeId);
                const next = THEME_ORDER[(cur + 1) % THEME_ORDER.length];
                beginThemeTransition({ x: e.clientX, y: e.clientY }, THEME_META[next].bg);
                settings.set({ theme: next });
              }}
              title={tf('Theme: {label} — badalne ke liye dabayein', { label: THEME_META[settings.theme as ThemeId]?.label ?? settings.theme })}
              className="rounded-xl p-2 text-ink2 hover:bg-surface2 transition"
            >
              {settings.theme === 'amoled' ? <Moon size={18} />
                : settings.theme === 'midnight' ? <MoonStar size={18} />
                : settings.theme === 'light' ? <Sun size={18} />
                : <Sunset size={18} />}
            </button>

            {/* Offline / Online icon */}
            <span
              className={cx('rounded-xl p-2 transition', online ? 'text-ok' : 'text-warn animate-pulse')}
              title={online ? tt('Online') : tt('Offline — Operating from Local IndexedDB')}
            >
              {online ? <Wifi size={16} /> : <WifiOff size={16} />}
            </span>
          </div>
        </header>

        {/* Update suchna patti — naya version deploy ho aur app
            khula ho to khud aati hai. Band ho sakti hai; billing ke
            beech zabardasti reload KABHI nahi — laagu sirf "Update
            karo" dabane par hota hai. */}
        {pwa.update && !updateBannerOff && (
          <div className="no-print flex shrink-0 items-center gap-2 border-b border-ok/40 bg-ok/15 px-3 py-1.5 text-xs">
            <RefreshCw size={13} className="shrink-0 text-ok" />
            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{tt('A new update is available')}</span>
            <button className="btn-primary shrink-0 px-2.5 py-1 text-[11px]" onClick={applyUpdate}>{tt('Update now')}</button>
            <button className="shrink-0 rounded-lg p-1 text-ink3 hover:text-ink" title={tt('Dismiss')} onClick={() => setUpdateBannerOff(true)}>
              <X size={14} />
            </button>
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="no-scrollbar flex-1 overflow-y-auto bg-canvas">
          <div key={loc.pathname} className="page-in mx-auto w-full max-w-[1680px] p-2.5 pb-28 sm:p-4 lg:pb-24">
            {routeAllowed(loc.pathname, system.screens, settings.showAllScreens) && roleAllowed ? (
              <Outlet />
            ) : !roleAllowed ? (
              <RoleBlocked path={loc.pathname} />
            ) : (
              <NotInSystem path={loc.pathname} systemShort={system.short} systemIcon={system.icon} />
            )}
          </div>
        </main>

        {/* Bottom nav (mobile) */}
        <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t border-line bg-surface/90 backdrop-blur-xl lg:hidden shadow-floating">
          {BOTTOM_NAV.filter((path) => !enforceRoles || !sessionStaff || roleCanRoute(sessionStaff.role, path)).map((path) => {
            const item = NAV.find((n) => n.path === path)!;
            const Icon = item.icon;
            return (
              <NavLink
                key={path}
                to={path}
                onClick={() => { clickSound(); buzz('light'); }}
                className={({ isActive }) =>
                  cx(
                    'relative flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[10px] font-bold transition-all',
                    isActive
                      ? 'text-brand'
                      : 'text-ink3 hover:text-ink2',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={20} className={isActive ? 'drop-shadow-[0_0_8px_rgba(var(--brand),0.6)]' : ''} />
                    <span>{tt(item.label)}</span>
                    {isActive && (
                      <span className="absolute top-0 h-0.5 w-8 rounded-full bg-brand shadow-glow" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Cart shortcut on non-POS routes: docked full-width bar above the
            bottom nav on mobile (never floats over content), pill on desktop. */}
        {cart.lines.length > 0 && loc.pathname !== '/pos' && (
          <button
            onClick={() => { clickSound(); buzz('medium'); nav('/pos'); }}
            className="no-print fixed inset-x-3 bottom-[68px] z-40 flex items-center justify-center gap-2.5 rounded-2xl bg-brand px-4 py-3 text-sm font-extrabold text-black shadow-glow-lg transition active:scale-95 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:rounded-full"
          >
            <ShoppingCart size={18} />
            <span>{tf('{n} items', { n: cart.lines.length })}</span>
            <span className="rounded-full bg-black/20 px-2 py-0.5 font-mono text-xs">
              {money(cartTotals.total, settings.currency)}
            </span>
          </button>
        )}
      </div>

      <LockScreen />
      <IntroAsk />
      <Toasts />
      <CommandPalette />
      <Calculator />
      <QuickSystemModal open={systemModalOpen} onClose={() => setSystemModalOpen(false)} />
      <PwaInstallModal open={pwaModalOpen} onClose={() => setPwaModalOpen(false)} />
    </div>
  );
}

function Brand({ onOpenSystemModal }: { onOpenSystemModal: () => void }) {
  const s = useSettings();
  const { system } = useShop();

  return (
    <div className="flex items-center justify-between border-b border-line p-3.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand/15 text-xl border border-brand/30 shadow-glow">
          <ShopLogo value={s.logoEmoji} size={20} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold tracking-tight text-ink">{s.shopName}</p>
          <button
            onClick={onOpenSystemModal}
            className="flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
          >
            <span className="inline-flex items-center gap-1"><TradeIcon id={system.icon} size={13} /> {system.short}</span>
            <span className="text-[9px] text-ink3">⇄</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Friendly block shown when a URL belongs to a module the active business
 * system does not use (e.g. /tables opened while in Salon mode). */
/** Phase G5 — role ke hisaab se band page. */
function RoleBlocked({ path }: { path: string }) {
  const tt = useT();
  const staff = useSession((x) => x.staff);
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="flex justify-center text-ink3"><Lock size={40} /></div>
      <h2 className="mt-3 text-lg font-bold">{tt('Ye page aapke role ke liye band hai')}</h2>
      <p className="mt-1 text-sm text-ink2">
        {staff ? `${staff.name} (${staff.role})` : ''} — <span className="font-mono text-xs">{path}</span> {tt('dekhne ki ijazat is role ko nahi hai. Malik (Owner) se login kijiye ya unse ijazat lijiye.')}
      </p>
    </div>
  );
}

function NotInSystem({ path, systemShort, systemIcon }: { path: string; systemShort: string; systemIcon: string }) {
  const tt = useT();
  const nav = useNavigate();
  const item = NAV.find((n) => n.path === path);
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-6 text-center shadow-card">
        <p className="flex justify-center text-brand"><TradeIcon id={systemIcon} size={40} /></p>
        <h2 className="mt-3 text-lg font-extrabold text-ink">
          {tf('{label} {system} system me nahi hai', { label: item ? tt(item.label) : tt('Ye module'), system: systemShort })}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink2">
          {tt('Har business system sirf wahi modules rakhta hai jo us trade ke roz ke kaam ke hain. Ye screen is system ke liye band hai — data kahin gaya nahi hai.')}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button className="btn-primary px-4 py-2 text-sm" onClick={() => nav('/')}>{tt('Dashboard')}</button>
          <button className="btn-soft px-4 py-2 text-sm" onClick={() => nav('/systems')}>{tt('Business System badlein')}</button>
        </div>
        <p className="mt-3 text-[11px] text-ink3">
          {tt('Sab screens dekhni hain to Business System page par “Show every screen” on kar dein.')}
        </p>
      </div>
    </div>
  );
}

function NavList() {
  const tt = useT();
  const { system } = useShop();
  const showAll = useSettings((x) => x.showAllScreens);
  const staff = useSession((x) => x.staff);
  const enforceRolesNav = useSettings((x) => x.enforceRoles);
  const baseNav = visibleNav(system.screens, showAll).filter((n) => !enforceRolesNav || !staff || roleCanRoute(staff.role, n.path));
  const cEnabled = useCloud((c) => c.enabled);
  const cConnected = useCloud((c) => c.connected);
  const cProvider = useCloud((c) => c.cfg.provider);
  const liveOn = isCloudConnected({ provider: cProvider, enabled: cEnabled, connected: cConnected });
  const nav = liveOn ? [...baseNav, ...LIVE_NAV.filter((n) => !enforceRolesNav || !staff || roleCanRoute(staff.role, n.path))] : baseNav;
  const groups = Array.from(new Set(nav.map((n) => n.group)));

  const [pinned, setPinned] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('swiftpos-pinned-nav') || '[]'); } catch { return []; }
  });
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const togglePin = (path: string) => {
    setPinned((prev) => {
      const next = prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path].slice(-8);
      try { localStorage.setItem('swiftpos-pinned-nav', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const pinnedItems = nav.filter((n) => pinned.includes(n.path));

  return (
    <div className="flex-1 space-y-3 px-2.5 py-3">
      {pinnedItems.length > 0 && (
        <div>
          <p className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-widest text-brand">{tt('Favorites')}</p>
          <div className="space-y-0.5">
            {pinnedItems.map((n) => {
              const Icon = n.icon;
              return (
                <div key={'pin-' + n.path} className="group flex items-center gap-1">
                  <NavLink
                    to={n.path}
                    end={n.path === '/'}
                    onClick={() => { clickSound(); buzz('light'); }}
                    className={({ isActive }) =>
                      cx(
                        'flex flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-all duration-150',
                        isActive ? 'bg-brand/15 text-brand border border-brand/40 shadow-sm' : 'text-ink2 hover:bg-surface2 hover:text-ink',
                      )
                    }
                  >
                    <Icon size={16} />
                    <span className="truncate">{tt(n.label)}</span>
                  </NavLink>
                  <button type="button" onClick={() => togglePin(n.path)} className="rounded-lg p-1 text-warn opacity-70 hover:opacity-100" title={tt('Remove')}>
                    <Star size={12} className="fill-warn" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {groups.map((g) => {
        const isClosed = !!collapsed[g];
        return (
          <div key={g}>
            <button
              type="button"
              onClick={() => setCollapsed((c) => ({ ...c, [g]: !c[g] }))}
              className="flex w-full items-center justify-between px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-widest text-ink3 hover:text-ink2"
            >
              <span>{tt(g)}</span>
              <ChevronDown size={12} className={cx('transition-transform duration-150', isClosed && '-rotate-90')} />
            </button>
            {!isClosed && (
              <div className="space-y-0.5">
                {nav
                  .filter((n) => n.group === g)
                  .map((n) => {
                    const Icon = n.icon;
                    const isPinned = pinned.includes(n.path);
                    return (
                      <div key={n.path} className="group flex items-center gap-1">
                        <NavLink
                          to={n.path}
                          end={n.path === '/'}
                          onClick={() => { clickSound(); buzz('light'); }}
                          className={({ isActive }) =>
                            cx(
                              'flex flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-all duration-150',
                              isActive
                                ? 'bg-brand/15 text-brand border border-brand/40 shadow-sm'
                                : 'text-ink2 hover:bg-surface2 hover:text-ink',
                            )
                          }
                        >
                          <Icon size={16} />
                          <span className="truncate">{tt(n.label)}</span>
                        </NavLink>
                        <button
                          type="button"
                          onClick={() => togglePin(n.path)}
                          className={cx('rounded-lg p-1 transition', isPinned ? 'text-warn opacity-90' : 'text-ink3 opacity-0 group-hover:opacity-60 hover:!opacity-100')}
                        >
                          <Star size={12} className={isPinned ? 'fill-warn' : ''} />
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SidebarFooter({ onOpenPwaModal }: { onOpenPwaModal: () => void }) {
  const tt = useT();
  return (
    <div className="border-t border-line p-3 space-y-2 bg-surface2/30">
      <button
        onClick={onOpenPwaModal}
        className="flex w-full items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs font-bold text-ink2 hover:border-brand/40 hover:text-ink transition"
      >
        <span className="flex items-center gap-2">
          <Smartphone size={14} className="text-brand" /> {tt('Install Mobile App')}
        </span>
        <span className="text-[10px] text-brand">PWA</span>
      </button>

      <div className="flex items-center justify-between px-1 text-[10px] text-ink3 font-mono">
        <span>SwiftPOS Pro v15.0</span>
        <span className="text-ok font-bold">● {tt('Production')}</span>
      </div>
    </div>
  );
}
