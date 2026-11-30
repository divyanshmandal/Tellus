"""
Audio processing service for LingoLive AI.
Handles: PCM audio buffering, noise detection, VAD-lite logic.
"""

import logging
import struct
from typing import Optional

import numpy as np

logger = logging.getLogger("lingolive.audio")

# Audio format constants
SAMPLE_RATE = 16000
CHANNELS = 1
BIT_DEPTH = 16  # int16 PCM from extension


class AudioProcessor:
    """
    Accumulates raw Int16 PCM audio chunks from the browser extension,
    applies simple voice-activity-detection (energy-based), and returns
    WAV bytes ready for Whisper.
    """

    def __init__(
        self,
        sample_rate: int = SAMPLE_RATE,
        min_chunk_seconds: float = 2.0,
        silence_threshold: float = 300.0,
        silence_ratio: float = 0.95,
    ):
        self.sample_rate = sample_rate
        self.min_chunk_seconds = min_chunk_seconds
        self.silence_threshold = silence_threshold
        self.silence_ratio = silence_ratio

        self._buffer: list[np.ndarray] = []
        self._buffer_samples: int = 0
        self._min_samples = int(sample_rate * min_chunk_seconds)

    def add_chunk(self, raw_bytes: bytes) -> Optional[bytes]:
        """
        Add raw Int16 PCM bytes to the buffer.
        Returns WAV bytes when enough audio has accumulated, else None.
        """
        if len(raw_bytes) < 2:
            return None

        # Parse Int16 PCM
        num_samples = len(raw_bytes) // 2
        samples = np.frombuffer(raw_bytes, dtype=np.int16).copy()
        self._buffer.append(samples)
        self._buffer_samples += num_samples

        # Check if we have enough audio
        if self._buffer_samples >= self._min_samples:
            return self._flush()
        return None

    def _flush(self) -> bytes:
        """Concatenate buffer and encode as WAV."""
        all_samples = np.concatenate(self._buffer)
        self._buffer = []
        self._buffer_samples = 0
        return self._encode_wav(all_samples)

    def flush_remaining(self) -> Optional[bytes]:
        """Flush whatever is left in the buffer (called on session end)."""
        min_samples = int(self.sample_rate * 0.5)
        if self._buffer_samples < min_samples:
            self._buffer = []
            self._buffer_samples = 0
            return None
        return self._flush()

    def is_mostly_silence(self, wav_bytes: bytes) -> bool:
        """Check if audio is mostly silence (skip transcription)."""
        try:
            # Skip WAV header (44 bytes)
            if len(wav_bytes) <= 44:
                return True
            pcm = np.frombuffer(wav_bytes[44:], dtype=np.int16)
            if len(pcm) == 0:
                return True
            rms = float(np.sqrt(np.mean(pcm.astype(np.float32) ** 2)))
            return rms < self.silence_threshold
        except Exception:
            return False

    def _encode_wav(self, samples: np.ndarray) -> bytes:
        """Encode Int16 PCM array as standard WAV."""
        num_samples = len(samples)
        byte_rate = self.sample_rate * CHANNELS * BIT_DEPTH // 8
        block_align = CHANNELS * BIT_DEPTH // 8
        data_size = num_samples * block_align
        header_size = 44

        header = struct.pack(
            "<4sI4s4sIHHIIHH4sI",
            b"RIFF",
            header_size + data_size - 8,
            b"WAVE",
            b"fmt ",
            16,              # Subchunk1Size (PCM)
            1,               # AudioFormat (PCM)
            CHANNELS,
            self.sample_rate,
            byte_rate,
            block_align,
            BIT_DEPTH,
            b"data",
            data_size,
        )
        return header + samples.tobytes()

    def reset(self):
        """Clear the buffer."""
        self._buffer = []
        self._buffer_samples = 0
