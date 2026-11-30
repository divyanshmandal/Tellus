// Shared types for LingoLive AI extension

export type ExtensionStatus =
  | 'idle'
  | 'initializing'
  | 'capturing'
  | 'listening'
  | 'detecting'
  | 'translating'
  | 'active'
  | 'error'
  | 'disconnected';

export interface SubtitleSettings {
  enabled: boolean;
  fontSize: 'small' | 'medium' | 'large';
  fontSizePx: number;
  textColor: string;
  bgOpacity: number;
  position: 'bottom' | 'top' | 'center';
  showSourceText: boolean;
  targetLanguage: string;
}

export interface ExtensionState {
  isActive: boolean;
  status: ExtensionStatus;
  detectedLanguage: string | null;
  targetLanguage: string;
  subtitleSettings: SubtitleSettings;
  wsConnected: boolean;
  currentTabId: number | null;
  errorMessage: string | null;
  lastSubtitle: string | null;
  backendUrl: string;
}

export interface SubtitleMessage {
  type: 'subtitle';
  text: string;
  sourceText?: string;
  detectedLanguage?: string;
  timestamp: number;
  isFinal: boolean;
}

export interface StatusMessage {
  type: 'status';
  status: ExtensionStatus;
  message?: string;
  detectedLanguage?: string;
}

export interface ErrorMessage {
  type: 'error';
  message: string;
  code?: string;
}

export type BackendMessage = SubtitleMessage | StatusMessage | ErrorMessage;

export interface ChromeMessage {
  action: string;
  payload?: unknown;
}

export interface PopupToBackgroundMessage extends ChromeMessage {
  action:
    | 'START_CAPTURE'
    | 'STOP_CAPTURE'
    | 'GET_STATE'
    | 'UPDATE_SETTINGS'
    | 'UPDATE_BACKEND_URL';
  payload?: SubtitleSettings | { backendUrl: string } | null;
}

export interface BackgroundToPopupMessage extends ChromeMessage {
  action: 'STATE_UPDATE' | 'SUBTITLE_UPDATE' | 'ERROR';
  payload: Partial<ExtensionState> | SubtitleMessage | ErrorMessage;
}

export interface ContentMessage extends ChromeMessage {
  action:
    | 'SHOW_SUBTITLE'
    | 'HIDE_SUBTITLE'
    | 'UPDATE_SETTINGS'
    | 'CLEAR_SUBTITLE'
    | 'SHOW_STATUS';
  payload?: SubtitleMessage | SubtitleSettings | { status: string };
}

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  enabled: true,
  fontSize: 'medium',
  fontSizePx: 20,
  textColor: '#ffffff',
  bgOpacity: 0.75,
  position: 'bottom',
  showSourceText: false,
  targetLanguage: 'en',
};

export const DEFAULT_STATE: ExtensionState = {
  isActive: false,
  status: 'idle',
  detectedLanguage: null,
  targetLanguage: 'en',
  subtitleSettings: DEFAULT_SUBTITLE_SETTINGS,
  wsConnected: false,
  currentTabId: null,
  errorMessage: null,
  lastSubtitle: null,
  backendUrl: 'ws://localhost:8000',
};

export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ur: 'Urdu',
  es: 'Spanish',
  ko: 'Korean',
  ja: 'Japanese',
  zh: 'Chinese',
  ar: 'Arabic',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  ru: 'Russian',
  it: 'Italian',
  tr: 'Turkish',
  bn: 'Bengali',
  ne: 'Nepali',
  id: 'Indonesian',
  th: 'Thai',
  auto: 'Auto Detect',
};
