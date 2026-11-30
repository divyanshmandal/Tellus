// Content Script for LingoLive AI
// Injects subtitle overlay onto video pages

import { ContentMessage, SubtitleSettings, SubtitleMessage } from '../types/index.js';

const CONTAINER_ID = 'lingolive-subtitle-container';
const SUBTITLE_ID = 'lingolive-subtitle-text';
const SOURCE_ID = 'lingolive-source-text';

let settings: SubtitleSettings | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let container: HTMLElement | null = null;
let isFullscreen = false;

// ─── Create Overlay ───────────────────────────────────────────────────────────
function createOverlay() {
  const existing = document.getElementById(CONTAINER_ID);
  if (existing) return existing;

  const div = document.createElement('div');
  div.id = CONTAINER_ID;
  div.innerHTML = `
    <div id="${SUBTITLE_ID}" class="lingolive-main-text"></div>
    <div id="${SOURCE_ID}" class="lingolive-source-text"></div>
  `;
  const mountTarget = document.fullscreenElement || document.body;
  mountTarget.appendChild(div);
  container = div;
  applySettings();
  return div;
}

function getContainer(): HTMLElement {
  return document.getElementById(CONTAINER_ID) || createOverlay();
}

// ─── Style ────────────────────────────────────────────────────────────────────
function applySettings() {
  const s = settings;
  if (!s) return;

  const c = getContainer();
  const mainText = c.querySelector(`#${SUBTITLE_ID}`) as HTMLElement;
  const sourceText = c.querySelector(`#${SOURCE_ID}`) as HTMLElement;

  // Position
  c.style.bottom = s.position === 'bottom' ? '8%' : s.position === 'top' ? 'auto' : '50%';
  c.style.top = s.position === 'top' ? '8%' : s.position === 'center' ? '50%' : 'auto';
  c.style.transform = s.position === 'center' ? 'translate(-50%, -50%)' : 'translateX(-50%)';

  // Font size
  const sizePx = s.fontSizePx || (s.fontSize === 'small' ? 16 : s.fontSize === 'large' ? 26 : 20);
  if (mainText) {
    mainText.style.fontSize = `${sizePx}px`;
    mainText.style.color = s.textColor || '#ffffff';
    mainText.style.backgroundColor = `rgba(0,0,0,${s.bgOpacity})`;
  }
  if (sourceText) {
    sourceText.style.display = s.showSourceText ? 'block' : 'none';
    sourceText.style.fontSize = `${Math.max(12, sizePx - 4)}px`;
  }
}

// ─── Show/Hide ────────────────────────────────────────────────────────────────
function showSubtitle(msg: SubtitleMessage) {
  const c = getContainer();
  const mainText = c.querySelector(`#${SUBTITLE_ID}`) as HTMLElement;
  const sourceText = c.querySelector(`#${SOURCE_ID}`) as HTMLElement;

  if (!mainText) return;

  // Clear previous hide timer
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }

  mainText.textContent = msg.text;
  if (sourceText && msg.sourceText) {
    sourceText.textContent = msg.sourceText;
  }

  c.style.opacity = '1';
  c.style.display = 'flex';

  // Auto-hide after 5 seconds if no new subtitle
  hideTimer = setTimeout(() => {
    c.style.opacity = '0';
  }, 5000);
}

function hideSubtitle() {
  const c = document.getElementById(CONTAINER_ID);
  if (c) {
    c.style.opacity = '0';
    setTimeout(() => { if (c) c.style.display = 'none'; }, 400);
  }
}

function clearSubtitle() {
  const mainText = document.getElementById(SUBTITLE_ID);
  if (mainText) mainText.textContent = '';
  hideSubtitle();
}

// ─── Fullscreen handling ──────────────────────────────────────────────────────
document.addEventListener('fullscreenchange', () => {
  isFullscreen = !!document.fullscreenElement;
  const c = document.getElementById(CONTAINER_ID);
  if (!c) return;

  if (isFullscreen && document.fullscreenElement) {
    // Move subtitle into the fullscreen element
    document.fullscreenElement.appendChild(c);
  } else {
    document.body.appendChild(c);
  }
});

// ─── Message handler ──────────────────────────────────────────────────────────
if (!(window as unknown as { __lingoliveInitialized?: boolean }).__lingoliveInitialized) {
  (window as unknown as { __lingoliveInitialized?: boolean }).__lingoliveInitialized = true;
  chrome.runtime.onMessage.addListener((message: ContentMessage) => {
    switch (message.action) {
      case 'SHOW_SUBTITLE':
        createOverlay();
        showSubtitle(message.payload as SubtitleMessage);
        break;
      case 'HIDE_SUBTITLE':
        hideSubtitle();
        break;
      case 'CLEAR_SUBTITLE':
        clearSubtitle();
        break;
      case 'UPDATE_SETTINGS':
        settings = message.payload as SubtitleSettings;
        applySettings();
        break;
      case 'SHOW_STATUS': {
        const { status } = message.payload as { status: string };
        const c = getContainer();
        const mainText = c.querySelector(`#${SUBTITLE_ID}`) as HTMLElement;
        if (mainText) mainText.textContent = status;
        c.style.opacity = '0.6';
        c.style.display = 'flex';
        break;
      }
    }
  });
}

// ─── Inject styles ────────────────────────────────────────────────────────────
function injectStyles() {
  if (document.getElementById('lingolive-styles')) return;
  const style = document.createElement('style');
  style.id = 'lingolive-styles';
  style.textContent = `
    #lingolive-subtitle-container {
      position: fixed;
      bottom: 8%;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147483647;
      display: none;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      max-width: 85vw;
      pointer-events: none;
      transition: opacity 0.12s ease;
      opacity: 0;
      font-family: 'Inter', 'Segoe UI', Arial, sans-serif;
    }

    #lingolive-subtitle-text {
      display: inline-block;
      max-width: 85vw;
      padding: 6px 18px 8px;
      border-radius: 6px;
      font-size: 20px;
      font-weight: 600;
      color: #ffffff;
      background-color: rgba(0, 0, 0, 0.75);
      text-shadow: 1px 1px 3px rgba(0,0,0,0.9);
      text-align: center;
      line-height: 1.4;
      word-break: break-word;
      letter-spacing: 0.01em;
    }

    #lingolive-source-text {
      display: none;
      padding: 3px 12px;
      border-radius: 4px;
      font-size: 14px;
      color: rgba(255,255,255,0.65);
      background-color: rgba(0,0,0,0.5);
      text-align: center;
    }

    /* Ensure subtitles work in YouTube fullscreen */
    .ytp-player-content #lingolive-subtitle-container,
    :fullscreen #lingolive-subtitle-container {
      position: absolute;
      bottom: 8%;
    }
  `;
  document.head.appendChild(style);
}

injectStyles();
chrome.storage.local.get(['subtitleSettings'], (res) => {
  if (res.subtitleSettings) {
    settings = res.subtitleSettings as SubtitleSettings;
  }
});
console.log('[LingoLive] Content script initialized');
