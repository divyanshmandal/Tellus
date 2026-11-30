"""
Transcription service for LingoLive AI.
Supports: OpenAI Whisper API (default) and local openai-whisper.
"""

import io
import logging
import os
from dataclasses import dataclass
from typing import Optional

logger = logging.getLogger("lingolive.transcribe")

USE_OPENAI_API = os.getenv("USE_OPENAI_API", "true").lower() == "true"
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")


@dataclass
class TranscriptionResult:
    text: str
    language: str
    is_english: bool


class TranscriptionService:
    """
    Wraps Whisper transcription.
    Uses OpenAI API if USE_OPENAI_API=true, otherwise local whisper.
    """

    def __init__(self):
        self._local_model = None
        self._openai_client = None
        self._setup()

    def _setup(self):
        if USE_OPENAI_API:
            if not OPENAI_API_KEY:
                logger.warning(
                    "OPENAI_API_KEY not set! Transcription will fail. "
                    "Set it in backend/.env"
                )
            else:
                try:
                    from openai import AsyncOpenAI
                    self._openai_client = AsyncOpenAI(api_key=OPENAI_API_KEY)
                    logger.info("✅ OpenAI Whisper API client initialized")
                except ImportError:
                    logger.error("openai package not installed. Run: pip install openai")
        else:
            self._load_local_model()

    def _load_local_model(self):
        """Load the local Whisper model (requires openai-whisper package)."""
        try:
            import whisper  # type: ignore
            logger.info(f"Loading local Whisper model: {WHISPER_MODEL_SIZE}")
            self._local_model = whisper.load_model(WHISPER_MODEL_SIZE)
            logger.info(f"✅ Local Whisper model '{WHISPER_MODEL_SIZE}' loaded")
        except ImportError:
            logger.error(
                "openai-whisper not installed. Install with: pip install openai-whisper\n"
                "Or set USE_OPENAI_API=true in .env to use the API instead."
            )
        except Exception as e:
            logger.error(f"Failed to load Whisper model: {e}")

    async def transcribe(self, wav_bytes: bytes, target_language: str = "en") -> Optional[TranscriptionResult]:
        """
        Transcribe audio WAV bytes.
        Returns TranscriptionResult or None on failure.
        """
        if not wav_bytes or len(wav_bytes) < 100:
            return None

        if USE_OPENAI_API:
            return await self._transcribe_openai_api(wav_bytes)
        else:
            return await self._transcribe_local(wav_bytes)

    async def _transcribe_openai_api(self, wav_bytes: bytes) -> Optional[TranscriptionResult]:
        """Transcribe using OpenAI Whisper API."""
        if not self._openai_client:
            logger.error("OpenAI client not initialized")
            return None

        try:
            audio_file = io.BytesIO(wav_bytes)
            audio_file.name = "audio.wav"

            response = await self._openai_client.audio.transcriptions.create(
                model="whisper-1",
                file=audio_file,
                response_format="verbose_json",
                # Let Whisper auto-detect language
            )

            text = response.text.strip()
            language = getattr(response, "language", "unknown") or "unknown"

            if not text:
                return None

            logger.debug(f"[Whisper API] lang={language} text={text[:60]}")
            return TranscriptionResult(
                text=text,
                language=language,
                is_english=language.lower() in ("en", "english"),
            )
        except Exception as e:
            logger.error(f"OpenAI API transcription error: {e}")
            return None

    async def _transcribe_local(self, wav_bytes: bytes) -> Optional[TranscriptionResult]:
        """Transcribe using local Whisper model (runs in thread pool)."""
        if not self._local_model:
            logger.error("Local Whisper model not loaded")
            return None

        import asyncio
        import tempfile

        def _run():
            import numpy as np
            import io

            # Write WAV to temp file for whisper
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                tmp.write(wav_bytes)
                tmp_path = tmp.name

            try:
                result = self._local_model.transcribe(
                    tmp_path,
                    task="transcribe",
                    fp16=False,
                )
                return result
            finally:
                import os
                os.unlink(tmp_path)

        try:
            loop = asyncio.get_event_loop()
            result = await loop.run_in_executor(None, _run)
            text = (result.get("text") or "").strip()
            language = result.get("language") or "unknown"

            if not text:
                return None

            logger.debug(f"[Local Whisper] lang={language} text={text[:60]}")
            return TranscriptionResult(
                text=text,
                language=language,
                is_english=language.lower() in ("en", "english"),
            )
        except Exception as e:
            logger.error(f"Local transcription error: {e}")
            return None


# Singleton
_transcription_service: Optional[TranscriptionService] = None


def get_transcription_service() -> TranscriptionService:
    global _transcription_service
    if _transcription_service is None:
        _transcription_service = TranscriptionService()
    return _transcription_service
