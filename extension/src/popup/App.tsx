import React, { useState, useEffect, useCallback } from 'react';
import {
  ExtensionState,
  SubtitleSettings,
  DEFAULT_STATE,
  DEFAULT_SUBTITLE_SETTINGS,
  LANGUAGE_NAMES,
  ExtensionStatus,
} from '../types/index.js';

// ─── Icons ────────────────────────────────────────────────────────────────────
const IconMic = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
    <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
    <line x1="12" y1="19" x2="12" y2="23"/>
    <line x1="8" y1="23" x2="16" y2="23"/>
  </svg>
);

const IconSettings = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);

const IconGlobe = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/>
    <line x1="2" y1="12" x2="22" y2="12"/>
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
  </svg>
);

const IconSubtitles = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="20" height="12" rx="2"/>
    <line x1="6" y1="12" x2="18" y2="12"/>
    <line x1="6" y1="16" x2="14" y2="16"/>
  </svg>
);

const IconWifi = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.55a11 11 0 0 1 14.08 0"/>
    <path d="M1.42 9a16 16 0 0 1 21.16 0"/>
    <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/>
    <line x1="12" y1="20" x2="12.01" y2="20"/>
  </svg>
);

const IconWifiOff = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="1" y1="1" x2="23" y2="23"/>
    <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/>
    <path d="M5 12.55a11 11 0 0 1 5.17-2.39"/>
    <path d="M10.71 5.05A16 16 0 0 1 22.56 9"/>
    <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/>
    <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/>
    <line x1="12" y1="20" x2="12.01" y2="20"/>
  </svg>
);

const IconArrowLeft = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="19" y1="12" x2="5" y2="12"/>
    <polyline points="12 19 5 12 12 5"/>
  </svg>
);

// ─── Status helpers ───────────────────────────────────────────────────────────
const STATUS_LABELS: Record<ExtensionStatus, string> = {
  idle: 'Waiting for audio…',
  initializing: 'Initializing…',
  capturing: 'Capturing audio…',
  listening: 'Listening…',
  detecting: 'Detecting language…',
  translating: 'Translating…',
  active: 'Subtitles active ✓',
  error: 'Connection error',
  disconnected: 'Reconnecting…',
};

const STATUS_CLASS: Record<ExtensionStatus, string> = {
  idle: 'status-idle',
  initializing: 'status-listening',
  capturing: 'status-listening',
  listening: 'status-listening',
  detecting: 'status-translating',
  translating: 'status-translating',
  active: 'status-active',
  error: 'status-error',
  disconnected: 'status-disconnected',
};

function getStatusDot(status: ExtensionStatus) {
  const colors: Record<ExtensionStatus, string> = {
    idle: '#64748b',
    initializing: '#3b82f6',
    capturing: '#3b82f6',
    listening: '#3b82f6',
    detecting: '#a855f7',
    translating: '#a855f7',
    active: '#10b981',
    error: '#ef4444',
    disconnected: '#f59e0b',
  };
  return colors[status] || '#64748b';
}

// ─── Main App ─────────────────────────────────────────────────────────────────
type View = 'main' | 'settings' | 'subtitles';

export default function App() {
  const [appState, setAppState] = useState<ExtensionState>(DEFAULT_STATE);
  const [view, setView] = useState<View>('main');
  const [backendUrlInput, setBackendUrlInput] = useState('ws://localhost:8000');
  const [localSettings, setLocalSettings] = useState<SubtitleSettings>(DEFAULT_SUBTITLE_SETTINGS);
  const [isToggling, setIsToggling] = useState(false);

  // Load state on mount
  useEffect(() => {
    chrome.runtime.sendMessage({ action: 'GET_STATE' }, (state: ExtensionState) => {
      if (state) {
        setAppState(state);
        setLocalSettings(state.subtitleSettings);
        setBackendUrlInput(state.backendUrl || 'ws://localhost:8000');
      }
    });

    // Listen for state updates from background
    const listener = (message: { action: string; payload: Partial<ExtensionState> }) => {
      if (message.action === 'STATE_UPDATE') {
        setAppState(prev => ({ ...prev, ...message.payload }));
        if (message.payload.subtitleSettings) {
          setLocalSettings(message.payload.subtitleSettings);
        }
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const handleToggle = useCallback(async () => {
    if (isToggling) return;
    setIsToggling(true);
    try {
      if (appState.isActive) {
        await chrome.runtime.sendMessage({ action: 'STOP_CAPTURE' });
      } else {
        await chrome.runtime.sendMessage({ action: 'START_CAPTURE' });
      }
    } finally {
      setTimeout(() => setIsToggling(false), 800);
    }
  }, [appState.isActive, isToggling]);

  const handleSettingChange = useCallback(<K extends keyof SubtitleSettings>(key: K, value: SubtitleSettings[K]) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    chrome.runtime.sendMessage({ action: 'UPDATE_SETTINGS', payload: updated });
  }, [localSettings]);

  const handleBackendUrlSave = useCallback(() => {
    chrome.runtime.sendMessage({ action: 'UPDATE_BACKEND_URL', payload: { backendUrl: backendUrlInput } });
  }, [backendUrlInput]);

  if (view === 'settings') {
    return <SettingsView
      backendUrl={backendUrlInput}
      onBackendUrlChange={setBackendUrlInput}
      onSave={handleBackendUrlSave}
      onBack={() => setView('main')}
    />;
  }

  if (view === 'subtitles') {
    return <SubtitleSettingsView
      settings={localSettings}
      onChange={handleSettingChange}
      onBack={() => setView('main')}
    />;
  }

  return <MainView
    state={appState}
    isToggling={isToggling}
    onToggle={handleToggle}
    onOpenSettings={() => setView('settings')}
    onOpenSubtitles={() => setView('subtitles')}
  />;
}

// ─── Main View ────────────────────────────────────────────────────────────────
function MainView({
  state,
  isToggling,
  onToggle,
  onOpenSettings,
  onOpenSubtitles,
}: {
  state: ExtensionState;
  isToggling: boolean;
  onToggle: () => void;
  onOpenSettings: () => void;
  onOpenSubtitles: () => void;
}) {
  const isOn = state.isActive;

  return (
    <div className="flex flex-col h-full bg-[#0a0a0f] min-h-[520px]" style={{ width: 380 }}>
      {/* Header */}
      <div className="relative overflow-hidden px-5 pt-5 pb-4" style={{
        background: 'linear-gradient(135deg, #0d0d16 0%, #13131a 50%, #0d0d16 100%)'
      }}>
        {/* Background glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-24 opacity-20 rounded-full blur-3xl"
          style={{ background: 'radial-gradient(ellipse, #7c3aed, transparent)' }} />

        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* Logo */}
            <div className="relative w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, #7c3aed, #3b82f6)' }}>
              <span className="text-white font-bold text-lg" style={{ fontFamily: 'serif' }}>L</span>
              {isOn && (
                <span className="absolute -top-1 -right-1 w-3 h-3 bg-green-400 rounded-full border-2 border-[#0a0a0f]" />
              )}
            </div>
            <div>
              <h1 className="text-white font-bold text-base tracking-tight">LingoLive AI</h1>
              <p className="text-[#64748b] text-xs">Multilingual Subtitle Engine</p>
            </div>
          </div>
          <button
            onClick={onOpenSettings}
            className="p-2 rounded-lg text-[#64748b] hover:text-white hover:bg-[#1a1a24] transition-colors"
          >
            <IconSettings />
          </button>
        </div>
      </div>

      {/* Divider */}
      <div className="h-px mx-5 bg-[#1a1a24]" />

      {/* Main content */}
      <div className="flex-1 px-5 py-4 flex flex-col gap-4 tab-content">

        {/* Toggle Card */}
        <div className="rounded-2xl p-4" style={{ background: '#13131a', border: '1px solid #1a1a24' }}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-white font-semibold text-sm">Live Subtitles</p>
              <p className="text-[#64748b] text-xs mt-0.5">
                {isOn ? 'Capturing tab audio' : 'Enable to start translating'}
              </p>
            </div>
            <label className="toggle-switch cursor-pointer">
              <input
                type="checkbox"
                checked={isOn}
                onChange={onToggle}
                disabled={isToggling}
              />
              <span className="toggle-slider" />
            </label>
          </div>

          {/* Status pill */}
          <div className={`status-pill ${STATUS_CLASS[state.status]}`}>
            <span style={{
              width: 6, height: 6, borderRadius: '50%',
              background: getStatusDot(state.status),
              display: 'inline-block',
              ...(state.status === 'active' ? { animation: 'pulseRing 2s infinite' } : {}),
            }} />
            {state.errorMessage && state.status === 'error'
              ? state.errorMessage.slice(0, 50)
              : STATUS_LABELS[state.status]}
          </div>
        </div>

        {/* Info Cards Row */}
        <div className="grid grid-cols-2 gap-3">
          {/* Detected Language */}
          <div className="rounded-xl p-3" style={{ background: '#13131a', border: '1px solid #1a1a24' }}>
            <div className="flex items-center gap-1.5 mb-1.5 text-[#64748b]">
              <IconGlobe />
              <span className="text-xs">Detected</span>
            </div>
            <p className="text-white font-semibold text-sm truncate">
              {state.detectedLanguage
                ? LANGUAGE_NAMES[state.detectedLanguage] || state.detectedLanguage.toUpperCase()
                : '—'}
            </p>
          </div>

          {/* WebSocket status */}
          <div className="rounded-xl p-3" style={{ background: '#13131a', border: '1px solid #1a1a24' }}>
            <div className="flex items-center gap-1.5 mb-1.5 text-[#64748b]">
              {state.wsConnected ? <IconWifi /> : <IconWifiOff />}
              <span className="text-xs">Backend</span>
            </div>
            <p className={`font-semibold text-sm ${state.wsConnected ? 'text-green-400' : 'text-red-400'}`}>
              {state.wsConnected ? 'Connected' : 'Offline'}
            </p>
          </div>
        </div>

        {/* Last Subtitle Preview */}
        {state.lastSubtitle && (
          <div className="rounded-xl p-3" style={{ background: '#13131a', border: '1px solid #1a1a24' }}>
            <p className="text-xs text-[#64748b] mb-1.5">Last subtitle</p>
            <p className="text-white text-sm italic leading-relaxed line-clamp-2">
              "{state.lastSubtitle}"
            </p>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-1 gap-2">
          <button
            onClick={onOpenSubtitles}
            className="flex items-center justify-between w-full px-4 py-3 rounded-xl transition-colors text-left"
            style={{ background: '#13131a', border: '1px solid #1a1a24' }}
            onMouseEnter={e => (e.currentTarget.style.background = '#1a1a24')}
            onMouseLeave={e => (e.currentTarget.style.background = '#13131a')}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ background: 'rgba(124,58,237,0.15)' }}>
                <IconSubtitles />
              </div>
              <div>
                <p className="text-white text-sm font-medium">Subtitle Settings</p>
                <p className="text-[#64748b] text-xs">Size, color, position</p>
              </div>
            </div>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
        </div>

        {/* Error message */}
        {state.errorMessage && state.status === 'error' && (
          <div className="rounded-xl p-3 text-xs text-red-300" style={{
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.2)',
          }}>
            <strong>Error:</strong> {state.errorMessage}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 pb-4 pt-2 border-t border-[#1a1a24]">
        <p className="text-center text-[#2a2a3a] text-xs">
          LingoLive AI v1.0 · AI-powered subtitles
        </p>
      </div>
    </div>
  );
}

// ─── Subtitle Settings View ───────────────────────────────────────────────────
function SubtitleSettingsView({
  settings,
  onChange,
  onBack,
}: {
  settings: SubtitleSettings;
  onChange: <K extends keyof SubtitleSettings>(key: K, value: SubtitleSettings[K]) => void;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col bg-[#0a0a0f] min-h-[520px]" style={{ width: 380 }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-4" style={{ background: '#13131a', borderBottom: '1px solid #1a1a24' }}>
        <button onClick={onBack} className="text-[#64748b] hover:text-white transition-colors">
          <IconArrowLeft />
        </button>
        <h2 className="text-white font-semibold text-sm">Subtitle Settings</h2>
      </div>

      <div className="flex-1 px-5 py-4 flex flex-col gap-5 tab-content overflow-y-auto">

        {/* Enable Subtitles */}
        <Row label="Show Subtitles" desc="Display subtitles on the video">
          <label className="toggle-switch">
            <input type="checkbox" checked={settings.enabled}
              onChange={e => onChange('enabled', e.target.checked)} />
            <span className="toggle-slider" />
          </label>
        </Row>

        {/* Show Source Text */}
        <Row label="Show Source Text" desc="Show original language below translation">
          <label className="toggle-switch">
            <input type="checkbox" checked={settings.showSourceText}
              onChange={e => onChange('showSourceText', e.target.checked)} />
            <span className="toggle-slider" />
          </label>
        </Row>

        <Divider />

        {/* Font Size */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-white text-sm font-medium">Font Size</p>
            <span className="text-[#64748b] text-xs">{settings.fontSizePx}px</span>
          </div>
          <input
            type="range"
            min={12} max={36} step={1}
            value={settings.fontSizePx}
            onChange={e => onChange('fontSizePx', Number(e.target.value))}
          />
          <div className="flex justify-between mt-1">
            {(['small', 'medium', 'large'] as const).map(size => (
              <button
                key={size}
                onClick={() => onChange('fontSize', size)}
                className={`text-xs px-3 py-1 rounded-lg transition-colors ${
                  settings.fontSize === size
                    ? 'text-white'
                    : 'text-[#64748b] hover:text-white'
                }`}
                style={settings.fontSize === size
                  ? { background: 'linear-gradient(135deg, #7c3aed, #3b82f6)' }
                  : { background: '#13131a' }}
              >
                {size.charAt(0).toUpperCase() + size.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Background Opacity */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-white text-sm font-medium">Background Opacity</p>
            <span className="text-[#64748b] text-xs">{Math.round(settings.bgOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0} max={1} step={0.05}
            value={settings.bgOpacity}
            onChange={e => onChange('bgOpacity', Number(e.target.value))}
          />
        </div>

        <Divider />

        {/* Text Color */}
        <div>
          <p className="text-white text-sm font-medium mb-2">Text Color</p>
          <div className="flex gap-2 flex-wrap">
            {['#ffffff', '#ffffcc', '#ccffcc', '#cce5ff', '#ffcccc', '#ffd700'].map(color => (
              <button
                key={color}
                onClick={() => onChange('textColor', color)}
                className="w-8 h-8 rounded-full transition-transform hover:scale-110"
                style={{
                  background: color,
                  border: settings.textColor === color ? '2px solid #7c3aed' : '2px solid transparent',
                  boxShadow: settings.textColor === color ? '0 0 0 2px rgba(124,58,237,0.4)' : 'none',
                }}
              />
            ))}
            <div className="flex items-center gap-1.5 ml-auto">
              <input
                type="color"
                value={settings.textColor}
                onChange={e => onChange('textColor', e.target.value)}
                className="w-8 h-8 rounded-full cursor-pointer border-0 p-0"
                style={{ background: 'transparent' }}
              />
            </div>
          </div>
        </div>

        {/* Position */}
        <div>
          <p className="text-white text-sm font-medium mb-2">Subtitle Position</p>
          <div className="grid grid-cols-3 gap-2">
            {(['bottom', 'center', 'top'] as const).map(pos => (
              <button
                key={pos}
                onClick={() => onChange('position', pos)}
                className={`py-2 rounded-xl text-xs font-medium transition-colors ${
                  settings.position === pos ? 'text-white' : 'text-[#64748b] hover:text-white'
                }`}
                style={settings.position === pos
                  ? { background: 'linear-gradient(135deg, #7c3aed, #3b82f6)' }
                  : { background: '#13131a', border: '1px solid #1a1a24' }}
              >
                {pos.charAt(0).toUpperCase() + pos.slice(1)}
              </button>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── Settings View ────────────────────────────────────────────────────────────
function SettingsView({
  backendUrl,
  onBackendUrlChange,
  onSave,
  onBack,
}: {
  backendUrl: string;
  onBackendUrlChange: (url: string) => void;
  onSave: () => void;
  onBack: () => void;
}) {
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    onSave();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="flex flex-col bg-[#0a0a0f] min-h-[520px]" style={{ width: 380 }}>
      <div className="flex items-center gap-3 px-5 py-4" style={{ background: '#13131a', borderBottom: '1px solid #1a1a24' }}>
        <button onClick={onBack} className="text-[#64748b] hover:text-white transition-colors">
          <IconArrowLeft />
        </button>
        <h2 className="text-white font-semibold text-sm">Settings</h2>
      </div>

      <div className="flex-1 px-5 py-5 flex flex-col gap-5 tab-content">

        {/* Backend URL */}
        <div>
          <label className="block text-white text-sm font-medium mb-1.5">Backend WebSocket URL</label>
          <p className="text-[#64748b] text-xs mb-2">The FastAPI backend server address</p>
          <input
            type="text"
            value={backendUrl}
            onChange={e => onBackendUrlChange(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl text-sm text-white outline-none focus:ring-1 focus:ring-purple-500"
            style={{ background: '#13131a', border: '1px solid #1a1a24' }}
            placeholder="ws://localhost:8000"
          />
        </div>

        <button
          onClick={handleSave}
          className="w-full py-2.5 rounded-xl text-sm font-semibold text-white transition-all"
          style={{ background: saved ? '#10b981' : 'linear-gradient(135deg, #7c3aed, #3b82f6)' }}
        >
          {saved ? '✓ Saved!' : 'Save Settings'}
        </button>

        <div className="rounded-xl p-4" style={{ background: '#13131a', border: '1px solid #1a1a24' }}>
          <h3 className="text-white text-sm font-semibold mb-2">About</h3>
          <div className="space-y-1 text-xs text-[#64748b]">
            <p>• Audio is processed locally and sent only to your backend</p>
            <p>• No audio is permanently stored</p>
            <p>• Extension uses Chrome tabCapture API</p>
            <p>• Works on YouTube and HTML5 video sites</p>
          </div>
        </div>

        <div className="rounded-xl p-4" style={{ background: 'rgba(124,58,237,0.08)', border: '1px solid rgba(124,58,237,0.2)' }}>
          <h3 className="text-purple-300 text-sm font-semibold mb-2">Setup Instructions</h3>
          <div className="space-y-1 text-xs text-purple-200/60">
            <p>1. Start the Python backend server</p>
            <p>2. Add your OPENAI_API_KEY to backend/.env</p>
            <p>3. Enable this extension on a video tab</p>
            <p>4. Press the toggle to start capturing</p>
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── Helper components ────────────────────────────────────────────────────────
function Row({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <p className="text-white text-sm font-medium">{label}</p>
        {desc && <p className="text-[#64748b] text-xs mt-0.5">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

function Divider() {
  return <div className="h-px bg-[#1a1a24]" />;
}
