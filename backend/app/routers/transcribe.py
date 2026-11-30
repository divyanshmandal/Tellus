"""
WebSocket transcription router for LingoLive AI.
Supports:
  - ENGINE_MODE=whisperlivekit (default, 100% free local via WhisperLiveKit)
  - ENGINE_MODE=openai (OpenAI Whisper + GPT API, requires paid credits)
"""

import asyncio
import json
import logging
import os
import time
from typing import Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.websockets import WebSocketState

from app.services.audio import AudioProcessor as LegacyAudioProcessor
from app.services.transcription import get_transcription_service
from app.services.translation import get_translation_service
from app.services.wlk_service import create_wlk_audio_processor, get_last_detected_language

logger = logging.getLogger("lingolive.ws")

router = APIRouter()

ENGINE_MODE = os.getenv("ENGINE_MODE", "whisperlivekit").lower()
CHUNK_DURATION = float(os.getenv("CHUNK_DURATION", "2.0"))
TARGET_LANGUAGE = os.getenv("TARGET_LANGUAGE", "en")
DEDUP_WINDOW_SECONDS = 8.0


def _format_subtitle_tail(lines, buffer_text: str, max_chars: int = 130) -> tuple[str, Optional[str]]:
    """
    Build a concise 1-2 line English subtitle from WhisperLiveKit FrontData
    and extract the latest detected language if available.
    """
    detected_lang: Optional[str] = None
    parts: list[str] = []

    for seg in lines or []:
        if getattr(seg, "speaker", None) == -2:
            continue
        txt = (getattr(seg, "text", None) or "").strip()
        if txt:
            parts.append(txt)
        lang = getattr(seg, "detected_language", None)
        if lang:
            detected_lang = lang

    buf = (buffer_text or "").strip()
    if buf:
        parts.append(buf)

    if not parts:
        return "", detected_lang

    # Take the most recent text up to max_chars for clean 2-line overlay
    combined = " ".join(parts).strip()
    if len(combined) > max_chars:
        # Keep the last sentence/phrase boundary within max_chars
        tail = combined[-max_chars:]
        space_idx = tail.find(" ")
        if space_idx != -1 and space_idx < 30:
            tail = tail[space_idx + 1:]
        combined = tail.strip()

    return combined, detected_lang


class LegacySubtitleSession:
    """Manages one OpenAI-mode WebSocket session."""

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.audio_processor = LegacyAudioProcessor(min_chunk_seconds=CHUNK_DURATION)
        self.transcription_service = get_transcription_service()
        self.translation_service = get_translation_service()
        self.target_language = TARGET_LANGUAGE
        self.last_text: Optional[str] = None
        self.last_text_time: float = 0
        self.is_running = False

    async def send_json(self, data: dict):
        if self.ws.client_state == WebSocketState.CONNECTED:
            try:
                await self.ws.send_text(json.dumps(data))
            except Exception as e:
                logger.debug(f"send_json error: {e}")

    async def send_status(self, status: str, message: Optional[str] = None, language: Optional[str] = None):
        payload: dict = {"type": "status", "status": status}
        if message:
            payload["message"] = message
        if language:
            payload["detectedLanguage"] = language
        await self.send_json(payload)

    async def send_subtitle(self, text: str, source_text: Optional[str], detected_language: str, is_final: bool = True):
        await self.send_json({
            "type": "subtitle",
            "text": text,
            "sourceText": source_text,
            "detectedLanguage": detected_language,
            "timestamp": int(time.time() * 1000),
            "isFinal": is_final,
        })

    def is_duplicate(self, text: str) -> bool:
        now = time.time()
        return bool(
            self.last_text
            and self.last_text.strip().lower() == text.strip().lower()
            and (now - self.last_text_time) < DEDUP_WINDOW_SECONDS
        )

    async def process_audio(self, raw_bytes: bytes):
        wav_bytes = self.audio_processor.add_chunk(raw_bytes)
        if not wav_bytes or self.audio_processor.is_mostly_silence(wav_bytes):
            return

        await self.send_status("detecting")
        result = await self.transcription_service.transcribe(wav_bytes, self.target_language)
        if not result or not result.text.strip():
            await self.send_status("listening")
            return

        await self.send_status("translating", language=result.language)
        translated_text = result.text
        if not result.is_english or self.target_language != "en":
            translated = await self.translation_service.translate(result.text, result.language, self.target_language)
            if translated:
                translated_text = translated

        translated_text = translated_text.strip()
        if not translated_text or self.is_duplicate(translated_text):
            await self.send_status("active", language=result.language)
            return

        source_text = result.text if result.text != translated_text else None
        self.last_text = translated_text
        self.last_text_time = time.time()

        await self.send_subtitle(translated_text, source_text, result.language, True)
        await self.send_status("active", language=result.language)


async def _handle_wlk_websocket(websocket: WebSocket):
    """Handle WebSocket session using free local WhisperLiveKit (direct or localagreement)."""
    audio_processor = create_wlk_audio_processor()
    is_direct = hasattr(audio_processor, "results")
    results_generator = audio_processor.results() if is_direct else await audio_processor.create_tasks()

    last_sent_text = ""
    last_lang: Optional[str] = None

    async def send_json_safe(data: dict):
        if websocket.client_state == WebSocketState.CONNECTED:
            try:
                await websocket.send_text(json.dumps(data))
            except Exception as e:
                logger.debug(f"send_json_safe error: {e}")

    async def consume_results():
        nonlocal last_sent_text, last_lang
        try:
            async for item in results_generator:
                if is_direct:
                    if item.get("type") == "subtitle":
                        text = (item.get("text") or "").strip()
                        if text and text != last_sent_text:
                            last_sent_text = text
                            await send_json_safe(item)
                    else:
                        await send_json_safe(item)
                    continue

                front_data = item
                if front_data.status == "error":
                    await send_json_safe({"type": "error", "message": front_data.error or "Transcription error"})
                    return

                text, detected_lang = _format_subtitle_tail(
                    front_data.lines,
                    front_data.buffer_transcription,
                )
                if not detected_lang:
                    detected_lang = get_last_detected_language()
                if detected_lang:
                    last_lang = detected_lang

                if text and text != last_sent_text:
                    last_sent_text = text
                    await send_json_safe({
                        "type": "subtitle",
                        "text": text,
                        "detectedLanguage": last_lang or "auto",
                        "timestamp": int(time.time() * 1000),
                        "isFinal": not bool((front_data.buffer_transcription or "").strip()),
                    })
                elif front_data.status == "no_audio_detected":
                    await send_json_safe({"type": "status", "status": "listening"})
        except asyncio.CancelledError:
            pass
        except Exception as e:
            logger.error(f"WhisperLiveKit results consumer error: {e}", exc_info=True)

    await send_json_safe({"type": "status", "status": "listening", "message": "WhisperLiveKit ready (Free Local)"})
    results_task = asyncio.create_task(consume_results())

    try:
        while True:
            try:
                message = await asyncio.wait_for(websocket.receive(), timeout=30.0)
                if message["type"] == "websocket.disconnect":
                    break
                if message["type"] == "websocket.receive":
                    if "bytes" in message and message["bytes"]:
                        await audio_processor.process_audio(message["bytes"])
                    elif "text" in message and message["text"]:
                        try:
                            data = json.loads(message["text"])
                            if data.get("type") == "ping":
                                await send_json_safe({"type": "pong"})
                            elif data.get("type") == "config":
                                await send_json_safe({"type": "status", "status": "listening"})
                        except json.JSONDecodeError:
                            pass
            except asyncio.TimeoutError:
                await send_json_safe({"type": "ping"})
    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: {websocket.client}")
    except Exception as e:
        logger.error(f"WhisperLiveKit WebSocket error: {e}", exc_info=True)
        await send_json_safe({"type": "error", "message": str(e)})
    finally:
        if not results_task.done():
            results_task.cancel()
        await asyncio.gather(results_task, return_exceptions=True)
        await audio_processor.cleanup()
        logger.info("WhisperLiveKit WebSocket session cleaned up")


async def _handle_openai_websocket(websocket: WebSocket):
    """Handle WebSocket session using OpenAI API."""
    session = LegacySubtitleSession(websocket)
    await session.send_status("listening", "Connected — waiting for audio")

    try:
        session.is_running = True
        while session.is_running:
            try:
                message = await asyncio.wait_for(websocket.receive(), timeout=30.0)
                if message["type"] == "websocket.disconnect":
                    break
                elif message["type"] == "websocket.receive":
                    if "bytes" in message and message["bytes"]:
                        await session.process_audio(message["bytes"])
                    elif "text" in message and message["text"]:
                        try:
                            data = json.loads(message["text"])
                            msg_type = data.get("type", "")
                            if msg_type == "config":
                                target = data.get("targetLanguage", TARGET_LANGUAGE)
                                session.target_language = target
                                chunk_dur = data.get("chunkDuration", CHUNK_DURATION)
                                session.audio_processor = LegacyAudioProcessor(min_chunk_seconds=float(chunk_dur))
                                await session.send_status("listening", f"Config applied: target={target}")
                            elif msg_type == "ping":
                                await session.send_json({"type": "pong"})
                        except json.JSONDecodeError:
                            logger.warning("Invalid JSON control message")
            except asyncio.TimeoutError:
                await session.send_json({"type": "ping"})
                continue
    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: {websocket.client}")
    except Exception as e:
        logger.error(f"WebSocket error: {e}", exc_info=True)
        await session.send_json({"type": "error", "message": str(e)})
    finally:
        session.is_running = False
        session.audio_processor.reset()
        logger.info("OpenAI WebSocket session cleaned up")


@router.websocket("/ws/transcribe")
async def websocket_transcribe(websocket: WebSocket):
    """Main WebSocket endpoint for audio streaming and subtitle delivery."""
    await websocket.accept()
    logger.info(f"WebSocket connected ({ENGINE_MODE} mode): {websocket.client}")

    if ENGINE_MODE == "openai":
        await _handle_openai_websocket(websocket)
    else:
        await _handle_wlk_websocket(websocket)
