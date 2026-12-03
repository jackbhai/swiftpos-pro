import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import QrOrder from './pages/QrOrder';
import './index.css';

/* ── Standalone GUEST MENU page (menu.html) ──────────────────
 * Ye entry JANO-BOOJH kar sirf QrOrder ko load karti hai — POS ka
 * koi page, AppShell, store ya route is bundle me hai hi nahi.
 * Customer QR scan karke yahi page khulta hai; URL ko ghuma-phira
 * kar bhi yahan POS mil hi nahi sakta, kyunki wo code is pate par
 * bheja hi nahi jata. Kaam pehle jaisa hi hai: page wahi published
 * snapshot usi dukaan ke DB (cfg/slug) se padhta hai.
 *
 * Naye link search-params me aate hain (menu.html?s=..&cfg=..);
 * QrOrder app ke andar HashRouter ke search params padhta hai,
 * isliye yahan unhe hash roop me badal dete hain — component ko
 * chhedna hi nahi padta. Purane #/order wale QR app ke andar wale
 * raste se chalte rehte hain. */
if (location.search && !location.hash) {
  history.replaceState(null, '', `${location.pathname}#/order${location.search}`);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <QrOrder />
    </HashRouter>
  </React.StrictMode>,
);
