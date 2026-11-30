// Background Service Worker for LingoLive AI
// Handles: tab capture, WebSocket connection, state management

import {
  ExtensionState,
  DEFAULT_STATE,
  SubtitleSettings,
  BackendMessage,
  SubtitleMessage,
  ContentMessage,
  PopupToBackgroundMessage,
  LANGUAGE_NAMES,
} from '../types/index.js';

// ─── State ────────────────────────────────────────────────────────────────────
let state: ExtensionState = { ...DEFAULT_STATE };
let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 5;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function broadcastState() {
  chrome.runtime.sendMessage({ action: 'STATE_UPDATE', payload: state }).catch(() => {});
}

function updateState(partial: Partial<ExtensionState>) {
  state = { ...state, ...partial };
  broadcastState();
}

async function ensureContentScript(tabId: number) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
  } catch (e) {
    console.warn('[LingoLive] Could not inject content script:', e);
  }
}

function sendToContentScript(tabId: number, msg: ContentMessage) {
  chrome.tabs.sendMessage(tabId, msg).catch(async () => {
    // Tab may have been open before extension was loaded/reloaded; inject and retry once
    await ensureContentScript(tabId);
    chrome.tabs.sendMessage(tabId, msg).catch(() => {});
  });
}

function broadcastToContent(msg: ContentMessage) {
  if (state.currentTabId) {
    sendToContentScript(state.currentTabId, msg);
  }
}

// ─── Load saved state ─────────────────────────────────────────────────────────
async function loadState() {
  const saved = await chrome.storage.local.get(['subtitleSettings', 'backendUrl', 'targetLanguage']);
  if (saved.subtitleSettings) {
    state.subtitleSettings = saved.subtitleSettings as SubtitleSettings;
  }
  if (saved.backendUrl) {
    state.backendUrl = saved.backendUrl as string;
  }
  if (saved.targetLanguage) {
    state.targetLanguage = saved.targetLanguage as string;
  }
}

// ─── WebSocket ────────────────────────────────────────────────────────────────
function connectWebSocket() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  const wsUrl = `${state.backendUrl}/ws/transcribe`;
  console.log('[LingoLive] Connecting to', wsUrl);

  try {
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log('[LingoLive] WebSocket connected');
      reconnectAttempts = 0;
      updateState({ wsConnected: true, status: 'listening', errorMessage: null });
      // Send config
      ws!.send(JSON.stringify({
        type: 'config',
        targetLanguage: state.targetLanguage,
        settings: state.subtitleSettings,
      }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as BackendMessage;
        handleBackendMessage(msg);
      } catch (e) {
        console.error('[LingoLive] Parse error:', e);
      }
    };

    ws.onerror = (err) => {
      console.error('[LingoLive] WebSocket error:', err);
      updateState({ wsConnected: false, errorMessage: 'WebSocket connection error' });
    };

    ws.onclose = (evt) => {
      console.log('[LingoLive] WebSocket closed:', evt.code, evt.reason);
      ws = null;
      updateState({ wsConnected: false });
      if (state.isActive && reconnectAttempts < MAX_RECONNECT) {
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
        reconnectAttempts++;
        updateState({ status: 'disconnected', errorMessage: `Reconnecting (${reconnectAttempts}/${MAX_RECONNECT})…` });
        reconnectTimer = setTimeout(() => connectWebSocket(), delay);
      } else if (state.isActive) {
        updateState({ status: 'error', errorMessage: 'Could not connect to backend. Is it running?' });
      }
    };
  } catch (e) {
    console.error('[LingoLive] Failed to create WebSocket:', e);
    updateState({ wsConnected: false, status: 'error', errorMessage: String(e) });
  }
}

function disconnectWebSocket() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  if (ws) { ws.close(); ws = null; }
  reconnectAttempts = 0;
}

function sendAudioChunk(audioData: ArrayBuffer | Blob) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    if (audioData instanceof ArrayBuffer) {
      ws.send(audioData);
    } else {
      audioData.arrayBuffer().then(buf => ws && ws.readyState === WebSocket.OPEN && ws.send(buf));
    }
  }
}

// ─── Handle backend messages ──────────────────────────────────────────────────
function handleBackendMessage(msg: BackendMessage) {
  switch (msg.type) {
    case 'subtitle': {
      const sub = msg as SubtitleMessage;
      if (!sub.text || !sub.text.trim()) return;
      if (state.subtitleSettings.enabled && state.currentTabId) {
        sendToContentScript(state.currentTabId, {
          action: 'SHOW_SUBTITLE',
          payload: sub,
        });
      }
      updateState({
        status: 'active',
        detectedLanguage: sub.detectedLanguage || state.detectedLanguage,
        lastSubtitle: sub.text,
      });
      break;
    }
    case 'status': {
      updateState({
        status: msg.status,
        detectedLanguage: msg.detectedLanguage || state.detectedLanguage,
        errorMessage: msg.message || null,
      });
      break;
    }
    case 'error': {
      updateState({ status: 'error', errorMessage: msg.message });
      break;
    }
  }
}

// ─── Offscreen document for audio processing ──────────────────────────────────
async function ensureOffscreenDocument() {
  const existing = await chrome.offscreen.hasDocument();
  if (!existing) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA' as chrome.offscreen.Reason],
      justification: 'Process tab audio and encode to chunks for speech recognition',
    });
  }
}

// ─── Tab Capture ──────────────────────────────────────────────────────────────
async function startCapture(tabId: number): Promise<boolean> {
  try {
    updateState({ status: 'initializing', errorMessage: null });

    // Get stream ID via tabCapture
    const streamId = await new Promise<string>((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId(
        { targetTabId: tabId },
        (id) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(id);
          }
        }
      );
    });

    // Ensure offscreen doc exists and content script is injected in the active tab
    await ensureOffscreenDocument();
    await ensureContentScript(tabId);

    // Tell offscreen to start processing
    chrome.runtime.sendMessage({
      action: 'START_AUDIO_PROCESSING',
      payload: { streamId },
    }).catch(() => {});

    return true;
  } catch (err) {
    console.error('[LingoLive] startCapture error:', err);
    updateState({
      status: 'error',
      errorMessage: `Capture failed: ${(err as Error).message}`,
    });
    return false;
  }
}

async function stopCapture() {
  chrome.runtime.sendMessage({ action: 'STOP_AUDIO_PROCESSING' }).catch(() => {});
  if (state.currentTabId) {
    sendToContentScript(state.currentTabId, { action: 'HIDE_SUBTITLE' });
  }
}

// ─── Message handler ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message: ChromeMessage, sender, sendResponse) => {
  const msg = message;

  switch (msg.action) {
    case 'START_CAPTURE': {
      chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
        const tab = tabs[0];
        if (!tab?.id) {
          updateState({ status: 'error', errorMessage: 'No active tab found' });
          sendResponse({ success: false });
          return;
        }

        updateState({ currentTabId: tab.id, isActive: true });
        connectWebSocket();
        const ok = await startCapture(tab.id);
        sendResponse({ success: ok });
      });
      return true; // async response
    }

    case 'STOP_CAPTURE': {
      updateState({ isActive: false, status: 'idle', lastSubtitle: null });
      stopCapture();
      disconnectWebSocket();
      broadcastToContent({ action: 'CLEAR_SUBTITLE' });
      sendResponse({ success: true });
      break;
    }

    case 'GET_STATE': {
      sendResponse(state);
      break;
    }

    case 'UPDATE_SETTINGS': {
      const settings = msg.payload as SubtitleSettings;
      updateState({ subtitleSettings: settings });
      chrome.storage.local.set({ subtitleSettings: settings });
      if (state.currentTabId) {
        sendToContentScript(state.currentTabId, {
          action: 'UPDATE_SETTINGS',
          payload: settings,
        });
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'config', settings }));
      }
      sendResponse({ success: true });
      break;
    }

    case 'UPDATE_BACKEND_URL': {
      const { backendUrl } = msg.payload as { backendUrl: string };
      state.backendUrl = backendUrl;
      chrome.storage.local.set({ backendUrl });
      sendResponse({ success: true });
      break;
    }

    // From offscreen document: audio chunk ready
    case 'AUDIO_CHUNK': {
      const { chunk } = msg.payload as { chunk: number[] };
      if (chunk && state.isActive) {
        sendAudioChunk(new Int16Array(chunk).buffer);
      }
      break;
    }

    case 'OFFSCREEN_READY': {
      updateState({ status: 'capturing' });
      break;
    }

    case 'OFFSCREEN_ERROR': {
      const { error } = msg.payload as { error: string };
      updateState({ status: 'error', errorMessage: error });
      break;
    }
  }

  return false;
});

// ─── Tab closed/updated handling ─────────────────────────────────────────────
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === state.currentTabId) {
    updateState({ isActive: false, status: 'idle', currentTabId: null });
    stopCapture();
    disconnectWebSocket();
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === state.currentTabId && changeInfo.status === 'loading') {
    // Tab navigated away - stop capture
    updateState({ status: 'idle', isActive: false });
    stopCapture();
    disconnectWebSocket();
  }
});

// ─── Init ─────────────────────────────────────────────────────────────────────
loadState().then(() => {
  console.log('[LingoLive] Background service worker initialized');
});

interface ChromeMessage {
  action: string;
  payload?: unknown;
}
