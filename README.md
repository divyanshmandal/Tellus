# LingoLive AI 🌍

> **Real-Time Multilingual English Subtitle Generator — Chrome Extension + AI Backend**

LingoLive AI is a Chrome browser extension that captures audio from any browser tab, automatically detects the spoken language, and displays synchronized English subtitles directly on the video using AI-powered speech recognition (OpenAI Whisper) and translation (GPT-4o-mini).

---

## ✨ Features

| Feature | Details |
|---|---|
| 🎙️ Tab Audio Capture | Chrome `tabCapture` API — no microphone needed |
| 🧠 AI Speech Recognition | OpenAI Whisper — 18+ languages |
| 🌍 Auto Language Detection | No manual selection required |
| 📝 Real-Time Translation | GPT-4o-mini for natural, contextual translation |
| 🎬 Live Subtitle Overlay | Netflix-style subtitles on the video |
| ⚙️ Subtitle Customization | Size, color, opacity, position |
| 🔄 Fullscreen Support | Subtitles stay visible in fullscreen |
| 🔁 Auto-Reconnect | Handles WebSocket drops gracefully |
| 🛡️ Privacy-First | Audio never stored; only transcribed & discarded |

### Supported Source Languages
English · Hindi · Urdu · Spanish · Korean · Japanese · Chinese · Arabic · French · German · Portuguese · Russian · Italian · Turkish · Bengali · Nepali · Indonesian · Thai *(auto-detected by Whisper)*

---

## 📁 Project Structure

```
lingolive-ai/
├── extension/              # Chrome extension (React + TypeScript + Vite)
│   ├── src/
│   │   ├── background/     # Service worker: tab capture, WebSocket, state
│   │   ├── content/        # Content script: subtitle overlay on pages
│   │   ├── offscreen/      # Offscreen doc: audio processing (PCM encoding)
│   │   ├── popup/          # React popup UI
│   │   └── types/          # Shared TypeScript types
│   ├── public/
│   │   ├── manifest.json   # Chrome MV3 manifest
│   │   └── icons/          # Extension icons
│   └── dist/               # Built extension (load this into Chrome)
│
└── backend/                # Python FastAPI backend
    ├── app/
    │   ├── main.py         # FastAPI app + CORS
    │   ├── routers/
    │   │   └── transcribe.py  # WebSocket endpoint
    │   └── services/
    │       ├── audio.py    # PCM buffering, WAV encoding, VAD
    │       ├── transcription.py  # Whisper (API or local)
    │       └── translation.py   # GPT translation
    ├── requirements.txt
    ├── run.py              # Backend entry point
    └── .env.example        # Environment variables template
```

---

## 🚀 Setup Instructions

### Prerequisites

- **Chrome** browser (v109+)
- **Node.js** v18+ and npm v8+
- **Python** 3.10+
- **OpenAI API key** (for Whisper + GPT-4o-mini)

---

### Step 1: Configure the Backend

```bash
cd lingolive-ai/backend

# Copy the example env file
cp .env.example .env
```

Open `backend/.env` in a text editor and add your OpenAI API key:

```env
OPENAI_API_KEY=sk-your-actual-openai-api-key-here
```

> **Get an API key:** https://platform.openai.com/api-keys

Install Python dependencies:

```bash
pip install -r requirements.txt
```

Start the backend:

```bash
python run.py
```

You should see:
```
============================================================
  LingoLive AI Backend
============================================================
  Host:          0.0.0.0:8000
  API Key:       ✅ Set
============================================================
INFO: Uvicorn running on http://0.0.0.0:8000
```

Verify it's working: http://localhost:8000/health

---

### Step 2: Build the Chrome Extension

```bash
cd lingolive-ai/extension

# Install dependencies
npm install

# Build the extension
npm run build
```

This creates the `extension/dist/` folder with all built files.

---

### Step 3: Load the Extension in Chrome

1. Open Chrome and go to: **`chrome://extensions`**
2. Enable **"Developer mode"** (top-right toggle)
3. Click **"Load unpacked"**
4. Select the folder: `lingolive-ai/extension/dist`
5. The **LingoLive AI** extension will appear in your toolbar

---

### Step 4: Use LingoLive AI

1. Open a video tab (YouTube, any HTML5 video site)
2. Click the **LingoLive AI** icon in the Chrome toolbar
3. Click the **toggle** to enable live subtitles
4. The extension will:
   - Start capturing tab audio
   - Connect to your backend via WebSocket
   - Transcribe and translate speech
   - Display English subtitles on the video

---

## ⚙️ Environment Variables

| Variable | Default | Description |
|---|---|---|
| `OPENAI_API_KEY` | *(required)* | Your OpenAI API key |
| `HOST` | `0.0.0.0` | Backend host |
| `PORT` | `8000` | Backend port |
| `WHISPER_MODEL` | `base` | Whisper model: `tiny`, `base`, `small`, `medium`, `large-v3` |
| `TARGET_LANGUAGE` | `en` | Subtitle language (ISO 639-1) |
| `CHUNK_DURATION` | `2.0` | Audio buffer seconds (lower = faster, more API calls) |
| `USE_OPENAI_API` | `true` | `true` = Whisper API, `false` = local whisper model |
| `CORS_ORIGINS` | `*` | Allowed origins |
| `LOG_LEVEL` | `INFO` | Log verbosity |

---

## 🎛️ Subtitle Customization

Click the **"Subtitle Settings"** button in the popup to customize:

- **Font Size**: 12–36px slider + Small/Medium/Large presets
- **Text Color**: 6 preset colors + custom color picker
- **Background Opacity**: 0–100% slider
- **Position**: Bottom / Center / Top
- **Show Source Text**: Display original language below translation

---

## 🏗️ Audio Pipeline

```
Browser Tab Audio
      ↓
Chrome tabCapture API
      ↓
Offscreen Document (getUserMedia with stream ID)
      ↓
ScriptProcessorNode (Float32 PCM @ 16kHz)
      ↓
Int16 PCM conversion + 2-second buffering
      ↓
ArrayBuffer → WebSocket → FastAPI backend
      ↓
WAV encoding + Voice Activity Detection (energy-based)
      ↓
OpenAI Whisper API (transcription + language detection)
      ↓
GPT-4o-mini translation (non-English → English)
      ↓
Duplicate filter (8-second dedup window)
      ↓
WebSocket → Background SW → Content Script
      ↓
Subtitle overlay rendered on video
```

---

## 🔧 Development

### Rebuild on changes:
```bash
cd extension
npm run dev    # Watch mode
```

### Backend with auto-reload:
```bash
cd backend
python run.py --reload
```

### Type check extension:
```bash
cd extension
npm run type-check
```

---

## ⚠️ Known Limitations

| Limitation | Details |
|---|---|
| **DRM Content** | Netflix, Disney+, and other DRM-protected platforms block tab audio capture |
| **Latency** | ~2–5 seconds inherent delay (Whisper API processing time) |
| **API Costs** | Each 2-second chunk uses Whisper + GPT API tokens |
| **Background Tabs** | Chrome may throttle audio capture in background tabs |
| **Local Whisper** | Local model requires `pip install openai-whisper` + significant RAM/CPU |

---

## 🌐 Tested On

- ✅ YouTube
- ✅ HTML5 video players
- ✅ Vimeo
- ✅ Educational platforms (Coursera, Udemy, Khan Academy)
- ✅ News sites with video
- ❌ Netflix (DRM restrictions)
- ❌ Amazon Prime Video (DRM restrictions)

---

## 🛡️ Privacy & Security

- Audio chunks are processed and **immediately discarded** after transcription
- No audio is permanently stored on the backend
- API keys are stored **only in the backend `.env` file**, never in the extension
- The extension communicates only with your locally-running backend
- All WebSocket communication is local (`ws://localhost:8000`)

---

## 🤝 Troubleshooting

**"Backend Offline" in popup:**
→ Make sure `python run.py` is running in `backend/`
→ Check `http://localhost:8000/health` in your browser

**No subtitles appearing:**
→ Verify the tab has video/audio playing
→ Check the backend terminal for error messages
→ Ensure your `OPENAI_API_KEY` is valid

**"Capture failed" error:**
→ Chrome requires audio to be playing in the tab
→ Try reloading the video tab, then click the toggle again

**Subtitles not visible in fullscreen:**
→ The subtitle overlay repositions itself when fullscreen changes
→ If not visible, exit and re-enter fullscreen
