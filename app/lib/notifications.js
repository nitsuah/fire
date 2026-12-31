/* ==========================================================================
   lib/notifications.js — Local browser notification alerts
   Lives behind the bell icon in the top nav (next to the FIRE Progress /
   projection bar) instead of a dashboard card.
   ========================================================================== */

const NOTIF_DISMISSED_KEY = 'fire_dismissed_alerts';

function _getDismissedAlerts() {
    try {
        const stored = localStorage.getItem(NOTIF_DISMISSED_KEY);
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

window.dismissNotifAlert = function (tag) {
    const dismissed = _getDismissedAlerts();
    if (!dismissed.includes(tag)) {
        dismissed.push(tag);
        try {
            localStorage.setItem(
                NOTIF_DISMISSED_KEY,
                JSON.stringify(dismissed),
            );
        } catch {
            /* localStorage unavailable — dismissal just won't persist */
        }
    }
    checkAndNotify(state, false);
};

window.toggleNotifDropdown = function (forceOpen) {
    const dd = document.getElementById('notif-dropdown');
    const btn = document.getElementById('notif-bell-btn');
    if (!dd || !btn) return;
    const shouldOpen =
        typeof forceOpen === 'boolean'
            ? forceOpen
            : dd.style.display === 'none';
    dd.style.display = shouldOpen ? 'block' : 'none';
    btn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
};

// Close the dropdown when clicking anywhere outside it.
document.addEventListener('click', (e) => {
    const dd = document.getElementById('notif-dropdown');
    const wrap = document.querySelector('.notif-bell-wrap');
    if (!dd || !wrap || dd.style.display === 'none') return;
    if (!wrap.contains(e.target)) window.toggleNotifDropdown(false);
});

// Delegated dismiss-button handler (rather than an inline onclick rebuilt
// on every render). Some alert tags are derived from imported/restored
// data (e.g. a CD's id, `cd-${cd.id}`) that isn't validated on import — an
// inline `onclick="dismissNotifAlert('${tag}')"` string is an XSS vector
// for a crafted tag even when HTML-entity-escaped, since the browser
// HTML-decodes the attribute before evaluating it as JS.
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.notif-dismiss-btn');
    if (btn) window.dismissNotifAlert(btn.dataset.tag);
});

// "Show me" on an alert: open its tab, then scroll to and focus its card.
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.notif-link-btn');
    if (!btn) return;
    document.getElementById(`btn-tab-${btn.dataset.tab}`)?.click();
    window.toggleNotifDropdown(false);
    const card = document.getElementById(btn.dataset.target);
    if (!card) return;
    card.setAttribute('tabindex', '-1');
    card.scrollIntoView({ block: 'start' });
    card.focus({ preventScroll: true });
});

function _updateNotifUI() {
    const btn = document.getElementById('notif-enable-btn');
    const statusEl = document.getElementById('notif-status-text');
    if (!btn || !statusEl) return;

    if (!('Notification' in window)) {
        statusEl.textContent = 'Your browser does not support notifications.';
        btn.disabled = true;
        return;
    }

    const perm = Notification.permission;
    if (perm === 'granted') {
        btn.textContent = 'Check Now';
        btn.dataset.cspClickAction = 'checkNotifications';
        statusEl.textContent =
            'Notifications enabled. Active alerts are shown below.';
        checkAndNotify(state, false);
    } else if (perm === 'denied') {
        btn.dataset.cspClickAction = 'requestNotificationPermission';
        btn.textContent = 'Blocked';
        btn.disabled = true;
        statusEl.textContent =
            'Notifications blocked. Allow them in your browser settings to re-enable.';
        checkAndNotify(state, false);
    } else {
        btn.dataset.cspClickAction = 'requestNotificationPermission';
        btn.textContent = 'Enable';
        statusEl.textContent =
            'Enable browser notifications to receive FIRE milestone and CD maturity alerts.';
        checkAndNotify(state, false);
    }
}

window.checkNotifications = function () {
    checkAndNotify(state, true);
};

window.requestNotificationPermission = async function () {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') {
        await Notification.requestPermission();
    }
    _updateNotifUI();
    if (Notification.permission === 'granted') {
        checkAndNotify(state, true);
    }
};

function _sendNotification(title, body, tag) {
    if (Notification.permission !== 'granted') return;
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready
            .then((reg) => {
                reg.showNotification(title, {
                    body,
                    tag,
                    icon: '/icon.svg',
                    badge: '/icon.svg',
                });
            })
            .catch(() => {});
    } else {
        new Notification(title, { body, tag });
    }
}

window.checkAndNotify = function (s, sendPush) {
    const alerts = [];
    const prefs = s.notificationSettings || {};
    const globalEnabled = prefs.enabled !== false;
    const now = new Date();
    const daysLeft = Math.ceil(
        (new Date(now.getFullYear(), 11, 31) - now) / 86400000,
    );

    // CD maturity within 30 days
    if (globalEnabled && prefs.cdAlerts !== false) {
        (s.cds || []).forEach((cd) => {
            if (!cd.maturity) return;
            const matDate = new Date(cd.maturity);
            const daysToMat = Math.ceil((matDate - now) / 86400000);
            if (daysToMat >= 0 && daysToMat <= 30) {
                const msg = `${cd.bank} CD ($${(cd.principal || 0).toLocaleString()}) matures in ${daysToMat} day${daysToMat !== 1 ? 's' : ''}.`;
                alerts.push({
                    type: 'cd',
                    label: 'CD Maturity',
                    msg,
                    urgent: daysToMat <= 7,
                    tag: `cd-${cd.id}`,
                });
                if (sendPush)
                    _sendNotification('CD Maturing Soon', msg, `cd-${cd.id}`);
            }
        });
    }

    // FIRE milestone check
    if (globalEnabled && prefs.fireMilestones !== false) {
        if (typeof buildProjectionData === 'function' && s.projectionSettings) {
            try {
                const data = buildProjectionData(s, 0);
                if (data && data.fireNumber > 0) {
                    const nw = data.nwData?.[0] || 0;
                    const pct = (nw / data.fireNumber) * 100;
                    const milestones = [25, 50, 75, 90, 100];
                    milestones.forEach((m) => {
                        if (pct >= m) {
                            const key = `fire-milestone-${m}`;
                            const msg = `You've reached ${m}% of your FIRE number ($${Math.round(data.fireNumber).toLocaleString()})!`;
                            alerts.push({
                                type: 'fire',
                                label: `FIRE ${m}%`,
                                msg,
                                urgent: m >= 100,
                                tag: key,
                            });
                            if (sendPush && !sessionStorage.getItem(key)) {
                                _sendNotification(
                                    `FIRE Milestone: ${m}%`,
                                    msg,
                                    key,
                                );
                                sessionStorage.setItem(key, '1');
                            }
                        }
                    });
                }
            } catch (_) {
                /* projection not ready */
            }
        }
    }

    // Tax-loss harvesting urgency
    if (globalEnabled && prefs.taxHarvestAlerts !== false) {
        const hasLosses = (s.importedPositions || []).some(
            (p) => p.costBasis > 0 && p.value < p.costBasis,
        );
        if (hasLosses && daysLeft <= 45) {
            const msg = `${daysLeft} days left in the year — review Tax-Loss Harvesting opportunities on the Insights tab.`;
            alerts.push({
                type: 'taxloss',
                label: 'Tax-Loss Harvest',
                msg,
                link: { tab: 'insights', target: 'tax-harvest-card' },
                urgent: daysLeft <= 14,
                // Scoped to the current tax year so dismissing this year's
                // alert doesn't also suppress it once the same condition
                // recurs next year (the un-scoped tag was generated
                // identically every December).
                tag: `taxloss-yearend-${now.getFullYear()}`,
            });
            if (sendPush && daysLeft <= 14)
                _sendNotification(
                    'Tax-Loss Harvesting Deadline',
                    msg,
                    'taxloss-yearend',
                );
        }
    }

    // Big daily price moves on holdings (quoted today). One alert per symbol
    // per day, so dismissing today's doesn't hide a big move tomorrow.
    if (globalEnabled && prefs.priceMoveAlerts !== false) {
        const threshold =
            Number(prefs.priceMoveThreshold) > 0
                ? Number(prefs.priceMoveThreshold)
                : 5;
        const day = now.toISOString().slice(0, 10);
        const seen = new Set();
        // Unlike the other alerts these push as they happen (each price
        // refresh re-runs this), not only on "Check Now" — deduped per
        // symbol per day, so a move notifies once.
        const pushMoves =
            sendPush ||
            (typeof Notification !== 'undefined' &&
                Notification.permission === 'granted');
        // Which moves already notified today (one key, reset daily).
        let pushed = { day, tags: [] };
        try {
            const saved = JSON.parse(
                localStorage.getItem('fire_move_alerts_pushed') || 'null',
            );
            if (saved && saved.day === day && Array.isArray(saved.tags))
                pushed = saved;
        } catch {
            /* storage unavailable — may re-notify, never crashes */
        }
        (s.importedPositions || []).forEach((p) => {
            const pct = p.dayChangePercent;
            const sym = (p.symbol || '').replace(/\*+$/, '');
            if (
                !sym ||
                seen.has(sym) ||
                !Number.isFinite(pct) ||
                Math.abs(pct) < threshold ||
                (typeof isQuotedToday === 'function' && !isQuotedToday(p))
            )
                return;
            seen.add(sym);
            const tag = `move-${sym}-${day}`;
            const msg = `${sym} is ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct).toFixed(1)}% today (now ${formatCurrency(Number(p.lastPrice) || 0)}).`;
            alerts.push({
                type: 'move',
                label: `Price move ${pct > 0 ? '▲' : '▼'}`,
                msg,
                urgent: Math.abs(pct) >= threshold * 2,
                tag,
            });
            if (pushMoves && !pushed.tags.includes(tag)) {
                _sendNotification(
                    `${sym} ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% today`,
                    msg,
                    tag,
                );
                pushed.tags.push(tag);
                try {
                    localStorage.setItem(
                        'fire_move_alerts_pushed',
                        JSON.stringify(pushed),
                    );
                } catch {
                    /* ignore */
                }
            }
        });
    }

    // Individually dismissible — dismissed alerts stay hidden (and excluded
    // from the badge count) until the underlying condition changes and
    // regenerates a different tag (e.g. a new FIRE milestone %).
    const dismissed = _getDismissedAlerts();
    const visibleAlerts = alerts.filter(
        (a) => !a.tag || !dismissed.includes(a.tag),
    );

    // Render dismissible alert list in the bell dropdown
    const listEl = document.getElementById('notif-alerts-list');
    if (listEl) {
        if (visibleAlerts.length === 0) {
            listEl.innerHTML =
                '<div class="notif-dropdown-empty">No active alerts 🎉</div>';
        } else {
            listEl.innerHTML = visibleAlerts
                .map(
                    (a) => `
                <div class="notif-alert-row ${a.urgent ? 'notif-urgent' : ''}">
                    ${a.tag ? `<button class="notif-dismiss-btn" data-tag="${escHtml(a.tag)}" aria-label="Dismiss">✕</button>` : ''}
                    <span class="font-bold font-bold csp-notif-label ${a.urgent ? 'notif-label-urgent' : 'notif-label-warning'}">${escHtml(a.label)}</span>
                    <span class="csp-block csp-text-13 csp-mt-2">${escHtml(a.msg)}</span>
                    ${a.link ? `<button type="button" class="notif-link-btn" data-tab="${escHtml(a.link.tab)}" data-target="${escHtml(a.link.target)}">Show me</button>` : ''}
                </div>
            `,
                )
                .join('');
        }
    }

    // Bell badge — count of visible (non-dismissed) alerts, red for urgent
    const badge = document.getElementById('notif-bell-badge');
    if (badge) {
        if (visibleAlerts.length === 0) {
            badge.style.display = 'none';
        } else {
            badge.style.display = '';
            badge.textContent = String(visibleAlerts.length);
            badge.style.background = visibleAlerts.some((a) => a.urgent)
                ? 'var(--color-danger)'
                : 'var(--color-warning)';
        }
    }

    return visibleAlerts;
};

// Exposed so refreshAllUI() can call it after state is loaded
window.updateNotifUI = _updateNotifUI;

export { _updateNotifUI };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { _updateNotifUI });
