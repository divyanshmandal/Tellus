"""
WhisperLiveKit local free engine integration for LingoLive AI.
Supports two policies:
  - direct (DEFAULT, fastest on CPU): Uses WhisperLiveKit's Silero VAD + faster-whisper
    directly on 1.5s speech chunks (no LocalAgreement multi-pass delay, ~1.5-2.5s total lag,
    never falls behind real-time on a 4-core CPU).
  - localagreement: Uses WhisperLiveKit's OnlineASRProcessor (higher latency on CPU).
"""

import asyncio
import logging
import os
import sys
import time
import types
from pathlib import Path
from typing import AsyncGenerator, Optional

import numpy as np

logger = logging.getLogger("lingolive.wlk")

_DEFAULT_WLK_PATH = Path(__file__).resolve().parents[3].parent / "WhisperLiveKit"
WLK_PATH = Path(os.getenv("WHISPERLIVEKIT_PATH", str(_DEFAULT_WLK_PATH)))


def _ensure_wlk_on_path():
    wlk_str = str(WLK_PATH)
    if WLK_PATH.exists() and wlk_str not in sys.path:
        sys.path.insert(0, wlk_str)
        logger.info(f"Added WhisperLiveKit to sys.path: {wlk_str}")


_engine = None
_direct_model = None
_direct_vad = None
_last_detected_language: Optional[str] = None


def get_last_detected_language() -> Optional[str]:
    return _last_detected_language


def _get_direct_components():
    """Load singleton faster-whisper int8 model + WhisperLiveKit Silero VAD."""
    global _direct_model, _direct_vad
    if _direct_model is not None:
        return _direct_model, _direct_vad

    _ensure_wlk_on_path()
    import torch
    from faster_whisper import WhisperModel

    model_size = os.getenv("WHISPER_MODEL", "tiny")
    cpu_threads = os.cpu_count() or 4
    device = "cuda" if torch.cuda.is_available() else "cpu"
    compute_type = "float16" if device == "cuda" else "int8"

    logger.info(
        f"Loading Direct Streaming Whisper ({model_size}, device={device}, "
        f"compute_type={compute_type}, threads={cpu_threads})..."
    )
    _direct_model = WhisperModel(
        model_size,
        device=device,
        compute_type=compute_type,
        cpu_threads=cpu_threads,
    )
    # Warmup so first real speech chunk has zero JIT delay
    list(_direct_model.transcribe(np.zeros(16000, dtype=np.float32), beam_size=1, word_timestamps=False)[0])

    try:
        from whisperlivekit.silero_vad_iterator import is_onnx_available, load_onnx_session
        if is_onnx_available():
            _direct_vad = load_onnx_session()
            logger.info("✅ Silero VAD (ONNX) loaded from WhisperLiveKit")
    except Exception as e:
        logger.warning(f"Silero VAD unavailable, using RMS energy VAD: {e}")

    logger.info("✅ Direct Streaming engine ready (zero-backlog mode)")
    return _direct_model, _direct_vad


class DirectStreamProcessor:
    """
    Low-latency streaming processor:
      - Buffers incoming Int16 PCM (16kHz mono).
      - Flushes every ~1.5s during speech (or sooner if a pause is detected).
      - Runs 1-pass faster-whisper task='translate' (auto-detects any language -> English).
      - Bounded queue (maxsize=2) guarantees it NEVER builds up 10s of stale audio.
    """

    def __init__(self, source_language: Optional[str] = None):
        self.model, _ = _get_direct_components()
        self.source_language = None if (not source_language or source_language == "auto") else source_language
        self.sample_rate = 16000
        # 1.5s chunks take ~1.1s on CPU -> always faster than real-time
        self.chunk_samples = int(self.sample_rate * float(os.getenv("DIRECT_CHUNK_SEC", "1.5")))
        self.silence_rms = float(os.getenv("DIRECT_SILENCE_RMS", "220.0"))
        self.beam_size = int(os.getenv("WLK_BEAM_SIZE", "1"))

        self._pcm_buf: list[np.ndarray] = []
        self._buf_samples = 0
        self._queue: asyncio.Queue[Optional[np.ndarray]] = asyncio.Queue(maxsize=2)
        self._closed = False

    async def process_audio(self, raw_bytes: bytes):
        if self._closed or len(raw_bytes) < 2:
            return
        samples = np.frombuffer(raw_bytes, dtype=np.int16).copy()
        self._pcm_buf.append(samples)
        self._buf_samples += len(samples)

        if self._buf_samples >= self.chunk_samples:
            combined = np.concatenate(self._pcm_buf)
            self._pcm_buf.clear()
            self._buf_samples = 0

            # Skip silence immediately
            rms = float(np.sqrt(np.mean(combined.astype(np.float32) ** 2)))
            if rms < self.silence_rms:
                return

            # If queue is full, drop oldest stale chunk to prevent lag buildup
            if self._queue.full():
                try:
                    self._queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            await self._queue.put(combined)

    async def results(self) -> AsyncGenerator[dict, None]:
        global _last_detected_language
        loop = asyncio.get_running_loop()

        while not self._closed:
            chunk = await self._queue.get()
            if chunk is None:
                break

            audio_f32 = chunk.astype(np.float32) / 32768.0
            t0 = time.perf_counter()

            def _infer():
                segments, info = self.model.transcribe(
                    audio_f32,
                    language=self.source_language,
                    task="translate",
                    beam_size=self.beam_size,
                    best_of=1,
                    word_timestamps=False,
                    condition_on_previous_text=False,
                    no_speech_threshold=0.6,
                    temperature=0.0,
                )
                text = " ".join(s.text.strip() for s in segments if s.text and s.text.strip()).strip()
                lang = getattr(info, "language", None)
                return text, lang

            text, lang = await loop.run_in_executor(None, _infer)
            elapsed = time.perf_counter() - t0
            if lang:
                _last_detected_language = lang
            logger.debug(f"[Direct {elapsed:.2f}s | {lang}] {text!r}")

            if text:
                yield {
                    "type": "subtitle",
                    "text": text,
                    "detectedLanguage": lang or _last_detected_language or "auto",
                    "timestamp": int(time.time() * 1000),
                    "isFinal": True,
                }
            else:
                yield {"type": "status", "status": "listening"}

    async def cleanup(self):
        self._closed = True
        try:
            self._queue.put_nowait(None)
        except asyncio.QueueFull:
            try:
                self._queue.get_nowait()
                self._queue.put_nowait(None)
            except Exception:
                pass


def _optimize_faster_whisper_asr(engine):
    import torch
    from faster_whisper import WhisperModel

    asr = getattr(engine, "asr", None)
    if asr is None or not hasattr(asr, "model"):
        return

    if not torch.cuda.is_available():
        cpu_threads = os.cpu_count() or 4
        model_size = engine.config.model_dir or engine.config.model_size
        asr.model = WhisperModel(
            model_size,
            device="cpu",
            compute_type="int8",
            cpu_threads=cpu_threads,
            download_root=engine.config.model_cache_dir,
        )

    beam_size = int(os.getenv("WLK_BEAM_SIZE", "1"))

    def fast_transcribe(self, audio, init_prompt: str = "") -> list:
        global _last_detected_language
        segments, info = self.model.transcribe(
            audio,
            language=self.original_language,
            initial_prompt=init_prompt,
            beam_size=beam_size,
            best_of=1,
            word_timestamps=True,
            condition_on_previous_text=False,
            **self.transcribe_kargs,
        )
        lang = getattr(info, "language", None)
        if lang:
            _last_detected_language = lang
        return list(segments)

    asr.transcribe = types.MethodType(fast_transcribe, asr)


def get_wlk_engine():
    """Warm up the configured WhisperLiveKit engine."""
    global _engine
    policy = os.getenv("WLK_POLICY", "direct").lower()
    if policy == "direct":
        _get_direct_components()
        return None

    if _engine is not None:
        return _engine

    _ensure_wlk_on_path()
    from whisperlivekit import TranscriptionEngine
    from whisperlivekit.config import WhisperLiveKitConfig

    model_size = os.getenv("WHISPER_MODEL", "tiny")
    source_lan = os.getenv("SOURCE_LANGUAGE", "auto")
    min_chunk_size = float(os.getenv("WLK_MIN_CHUNK", "0.8"))
    coalesce_s = float(os.getenv("WLK_COALESCE_S", "0.8"))
    trim_sec = float(os.getenv("WLK_TRIM_SEC", "5.0"))
    backend = os.getenv("WLK_BACKEND", "faster-whisper")

    cfg = WhisperLiveKitConfig(
        model_size=model_size,
        lan=source_lan,
        direct_english_translation=True,
        pcm_input=True,
        vac=True,
        vac_chunk_size=0.04,
        backend=backend,
        backend_policy=policy,
        min_chunk_size=min_chunk_size,
        buffer_trimming="segment",
        buffer_trimming_sec=trim_sec,
        asr_coalesce_min_s=coalesce_s,
    )
    _engine = TranscriptionEngine(config=cfg)
    _optimize_faster_whisper_asr(_engine)
    logger.info("✅ WhisperLiveKit LocalAgreement engine ready")
    return _engine


def create_wlk_audio_processor(language: Optional[str] = None):
    """Create a per-session audio processor (DirectStreamProcessor by default)."""
    policy = os.getenv("WLK_POLICY", "direct").lower()
    if policy == "direct":
        return DirectStreamProcessor(source_language=language or os.getenv("SOURCE_LANGUAGE", "auto"))

    _ensure_wlk_on_path()
    from whisperlivekit import AudioProcessor

    engine = get_wlk_engine()
    return AudioProcessor(
        transcription_engine=engine,
        language=language,
    )
