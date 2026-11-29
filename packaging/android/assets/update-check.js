/**
 * SwiftPOS Pro — packaged-APK update check.
 * YE FILE SIRF PACKAGED COPY me jaati hai (scripts/prepare-web.sh isko
 * web/ copy me dalta hai aur wahi ki index.html me jodta hai).
 * Live website ki dist me ye kabhi nahi jaati.
 *
 * Kaam: local pack-version.json se apna version, GitHub Release ke
 * latest.json se sabse naya version — naya ho to neeche ek banner:
 * "Naya version uplabdh hai — Update karo" (APK link). Offline ho to
 * chup. Band karne par is session ke liye gayab.
 */
(function () {
  try {
    if (sessionStorage.getItem('sp-update-dismissed')) return;
    fetch('./pack-version.json', { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (local) {
        var mine = String(local.version || '0.0.0');
        return fetch('https://github.com/jackbhai/swiftpos-pro/releases/latest/download/latest.json?ts=' + Date.now(), { cache: 'no-cache' })
          .then(function (r) { return r.json(); })
          .then(function (latest) {
            if (!latest || !latest.version) return;
            var pa = latest.version.replace(/^v/, '').split('.').map(Number);
            var pb = mine.replace(/^v/, '').split('.').map(Number);
            var newer = false;
            for (var i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) { newer = (pa[i] || 0) > (pb[i] || 0); break; } }
            if (!newer) return;
            var apk = (latest.assets && latest.assets.apk) || 'https://github.com/jackbhai/swiftpos-pro/releases/latest';
            var bar = document.createElement('div');
            bar.setAttribute('style', 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;background:#141418;color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;font-family:system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5)');
            bar.innerHTML = '<div style="flex:1;font-size:14px">⬆ <b>Naya version v' + latest.version + '</b> uplabdh hai</div>';
            var a = document.createElement('a');
            a.href = apk; a.textContent = 'Update karo';
            a.setAttribute('style', 'background:#22c55e;color:#04150a;font-weight:700;padding:9px 14px;border-radius:10px;text-decoration:none;font-size:14px');
            var x = document.createElement('button');
            x.textContent = '✕'; x.setAttribute('style', 'background:transparent;border:0;color:#aaa;font-size:16px;padding:6px');
            x.onclick = function () { sessionStorage.setItem('sp-update-dismissed', '1'); bar.remove(); };
            bar.appendChild(a); bar.appendChild(x);
            document.body.appendChild(bar);
          });
      })
      .catch(function () { /* offline — chup */ });
  } catch (e) { /* kabhi app ko na roke */ }
})();
