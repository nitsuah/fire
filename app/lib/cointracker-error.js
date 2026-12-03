'use strict';

// Error shape shared by the CoinTracker connector modules.
function connectorError(message, code, status) {
    return Object.assign(new Error(message), { code, status });
}

module.exports = { connectorError };
