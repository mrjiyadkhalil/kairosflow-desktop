// kairosflow-extension-bridge.js
const EXTENSION_MESSAGE_TYPE = 'KAIROSFLOW_EXTENSION';
const EXTENSION_STATE_TYPE = 'KAIROSFLOW_EXTENSION_STATE';
const EXTENSION_INSTALLED_TYPE = 'KAIROSFLOW_EXTENSION_INSTALLED';
const EXTENSION_ACTIVE_TAB_TYPE = 'KAIROSFLOW_EXTENSION_ACTIVE_TAB';
const EXTENSION_RESPONSE_TYPE = 'KAIROSFLOW_EXTENSION_RESPONSE';

let _currentSessionId = '';
let _isInstalled = false;
let _lastState = null;
let _lastActiveTab = null;
const _listeners = new Set();
const _pendingRequests = new Map();
let _requestSeq = 0;

/**
 * Notify KairosFlow Focus Lock extension of timer actions.
 * @param {'FOCUS_START' | 'FOCUS_PAUSE' | 'FOCUS_RESUME' | 'FOCUS_END'} action
 * @param {Object} data
 */
export function notifyExtension(action, data = {}) {
  if (typeof window === 'undefined') return; // Next.js SSR guard

  if (action === 'FOCUS_START') {
    _currentSessionId = data.sessionId || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  }

  const sessionId = data.sessionId || _currentSessionId;
  const targetOrigin = (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null')
    ? window.location.origin
    : '*';

  window.postMessage({
    type: EXTENSION_MESSAGE_TYPE,
    payload: {
      action,
      sessionId,
      ...data,
    },
  }, targetOrigin);

  if (action === 'FOCUS_END' || action === 'FOCUS_STOP' || action === 'FOCUS_RESET') {
    _currentSessionId = '';
  }
}

export function getCurrentSessionId() {
  return _currentSessionId;
}

/**
 * Subscribe to extension messages (state changes, installation announcements).
 * @param {(event: { type: string, action?: string, payload: any }) => void} callback
 * @returns {() => void} Unsubscribe function
 */
export function addExtensionListener(callback) {
  if (typeof callback !== 'function') return () => {};
  _listeners.add(callback);

  // If we already know the extension state, deliver immediately
  if (_lastState) {
    try {
      callback({
        type: EXTENSION_STATE_TYPE,
        payload: _lastState,
      });
    } catch (e) {
      console.error('[KairosFlow Bridge] Initial callback error:', e);
    }
  }

  return () => {
    _listeners.delete(callback);
  };
}

export function removeExtensionListener(callback) {
  _listeners.delete(callback);
}

export function isExtensionInstalled() {
  return _isInstalled;
}

export function getLastExtensionState() {
  return _lastState;
}

export function getLastActiveTab() {
  return _lastActiveTab;
}

/**
 * Send a request to the KairosFlow extension and await its response.
 * Resolves to null on timeout or when called outside a browser.
 * @param {string} action
 * @param {Object} [data={}]
 * @param {number} [timeoutMs=1000]
 * @returns {Promise<Object|null>}
 */
export function requestExtension(action, data = {}, timeoutMs = 1000) {
  if (typeof window === 'undefined') return Promise.resolve(null);

  const requestId = `kf-req-${Date.now().toString(36)}-${++_requestSeq}`;
  const targetOrigin = (window.location && window.location.origin && window.location.origin !== 'null')
    ? window.location.origin
    : '*';

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      _pendingRequests.delete(requestId);
      resolve(null);
    }, timeoutMs);

    _pendingRequests.set(requestId, (payload) => {
      clearTimeout(timer);
      _pendingRequests.delete(requestId);
      resolve(payload || null);
    });

    window.postMessage({
      type: EXTENSION_MESSAGE_TYPE,
      requestId,
      payload: {
        action,
        requestId,
        ...data,
      },
    }, targetOrigin);
  });
}

/**
 * Probe whether the extension content script is loaded (useful when React
 * hydrates after the initial document_start announcement).
 * @param {number} [timeoutMs=800]
 * @returns {Promise<Object|null>}
 */
export async function pingExtension(timeoutMs = 800) {
  const response = await requestExtension('PING', {}, timeoutMs);
  if (response && response.installed !== false) {
    _isInstalled = true;
    if (response.state) _lastState = response.state;
  }
  return response;
}

// Global window message listener setup (runs once in client environment)
if (typeof window !== 'undefined') {
  window.addEventListener('message', (event) => {
    // Only accept same-window messages from content script
    if (event.source !== window) return;

    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === EXTENSION_INSTALLED_TYPE) {
      _isInstalled = true;
      _listeners.forEach((cb) => {
        try {
          cb(data);
        } catch (e) {
          console.error('[KairosFlow Bridge] Listener error:', e);
        }
      });
    } else if (data.type === EXTENSION_STATE_TYPE) {
      _isInstalled = true;
      _lastState = data.payload || null;
      _listeners.forEach((cb) => {
        try {
          cb(data);
        } catch (e) {
          console.error('[KairosFlow Bridge] Listener error:', e);
        }
      });
    } else if (data.type === EXTENSION_ACTIVE_TAB_TYPE) {
      _isInstalled = true;
      _lastActiveTab = data.payload || null;
      _listeners.forEach((cb) => {
        try {
          cb(data);
        } catch (e) {
          console.error('[KairosFlow Bridge] Listener error:', e);
        }
      });
    } else if (data.type === EXTENSION_RESPONSE_TYPE) {
      _isInstalled = true;
      const reqId = data.requestId || data.payload?.requestId;
      if (reqId && _pendingRequests.has(reqId)) {
        const resolver = _pendingRequests.get(reqId);
        resolver(data.payload);
      }
    }
  });
}

export {
  EXTENSION_MESSAGE_TYPE,
  EXTENSION_STATE_TYPE,
  EXTENSION_INSTALLED_TYPE,
  EXTENSION_ACTIVE_TAB_TYPE,
  EXTENSION_RESPONSE_TYPE,
};

