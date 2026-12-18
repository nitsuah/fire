/* ==========================================================================
   app-ui.js — UI utilities: show, hide, toast notifications
   ========================================================================== */

const AppUI = (function () {
    'use strict';

    // Show element
    function show(el) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.hidden = false;
        el.style.display = '';
    }

    // Hide element
    function hide(el) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.hidden = true;
        el.style.display = 'none';
    }

    // Toggle element visibility
    function toggle(el) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        if (el.hidden) show(el);
        else hide(el);
    }

    // Toast notifications
    function showToast(message, type = 'success', duration = 3000) {
        const container = getToastContainer();
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        // Force reflow for animation
        toast.offsetHeight;
        toast.classList.add('toast-show');

        setTimeout(() => {
            toast.classList.remove('toast-show');
            toast.addEventListener('transitionend', () => toast.remove());
        }, duration);
    }

    function getToastContainer() {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            container.className = 'toast-container';
            document.body.appendChild(container);
        }
        return container;
    }

    // Hide all toasts
    function hideAllToasts() {
        const container = document.getElementById('toast-container');
        if (container) container.remove();
    }

    // Set element text content safely
    function setText(el, text) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.textContent = text;
    }

    // Set element HTML safely
    function setHtml(el, html) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.innerHTML = html;
    }

    // Add class
    function addClass(el, className) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.classList.add(className);
    }

    // Remove class
    function removeClass(el, className) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.classList.remove(className);
    }

    // Toggle class
    function toggleClass(el, className) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.classList.toggle(className);
    }

    // Has class
    function hasClass(el, className) {
        if (!el) return false;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return false;
        return el.classList.contains(className);
    }

    // Set attribute
    function setAttr(el, attr, value) {
        if (!el) return;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        el.setAttribute(attr, value);
    }

    // Get attribute
    function getAttr(el, attr) {
        if (!el) return null;
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return null;
        return el.getAttribute(attr);
    }

    // Public API
    return {
        show,
        hide,
        toggle,

        showToast,
        hideAllToasts,
        setText,
        setHtml,
        addClass,
        removeClass,
        toggleClass,
        hasClass,
        setAttr,
        getAttr,
    };
})();

// UMD export
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AppUI = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    return AppUI;
});
