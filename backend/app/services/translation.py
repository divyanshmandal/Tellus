"""
Translation service for LingoLive AI.
Uses OpenAI GPT for high-quality contextual translation.
Falls back to returning original text if language is already English.
"""

import logging
import os
from typing import Optional

logger = logging.getLogger("lingolive.translate")

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
USE_OPENAI_API = os.getenv("USE_OPENAI_API", "true").lower() == "true"

# Language display names for prompt context
LANGUAGE_NAMES = {
    "en": "English", "hi": "Hindi", "ur": "Urdu", "es": "Spanish",
    "ko": "Korean", "ja": "Japanese", "zh": "Chinese", "ar": "Arabic",
    "fr": "French", "de": "German", "pt": "Portuguese", "ru": "Russian",
    "it": "Italian", "tr": "Turkish", "bn": "Bengali", "ne": "Nepali",
    "id": "Indonesian", "th": "Thai",
}

# Languages we don't need to translate (already English)
ENGLISH_VARIANTS = {"en", "english"}


class TranslationService:
    def __init__(self):
        self._client = None
        self._setup()

    def _setup(self):
        if OPENAI_API_KEY and USE_OPENAI_API:
            try:
                from openai import AsyncOpenAI
                self._client = AsyncOpenAI(api_key=OPENAI_API_KEY)
                logger.info("✅ Translation client (GPT) initialized")
            except ImportError:
                logger.error("openai package not installed")

    async def translate(
        self,
        text: str,
        source_language: str,
        target_language: str = "en",
    ) -> Optional[str]:
        """
        Translate text from source_language to target_language.
        Returns original text if already in target language.
        Returns None on failure.
        """
        if not text or not text.strip():
            return None

        # Skip translation if already in target language
        source_norm = source_language.lower().strip()
        if source_norm in ENGLISH_VARIANTS and target_language == "en":
            return text

        # If OpenAI is available, use GPT for translation
        if self._client:
            return await self._translate_with_gpt(text, source_language, target_language)

        # Fallback: return original text with a note
        logger.warning("No translation service available, returning original text")
        return text

    async def _translate_with_gpt(
        self,
        text: str,
        source_language: str,
        target_language: str,
    ) -> Optional[str]:
        """Translate using GPT-4o-mini for fast, accurate translation."""
        source_name = LANGUAGE_NAMES.get(source_language, source_language)
        target_name = LANGUAGE_NAMES.get(target_language, target_language)

        system_prompt = (
            f"You are a professional real-time subtitle translator. "
            f"Translate the following {source_name} speech into natural, fluent {target_name}. "
            f"Rules:\n"
            f"- Output ONLY the translation, nothing else\n"
            f"- Preserve meaning, tone, and conversational style\n"
            f"- Translate idioms and expressions naturally\n"
            f"- Keep it concise (this is for subtitles)\n"
            f"- Do NOT add explanations, notes, or quotation marks"
        )

        try:
            response = await self._client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": text},
                ],
                temperature=0.1,
                max_tokens=200,
            )
            translated = response.choices[0].message.content
            if translated:
                result = translated.strip()
                logger.debug(f"[Translation] {source_name}→{target_name}: {text[:40]!r} → {result[:40]!r}")
                return result
        except Exception as e:
            logger.error(f"GPT translation error: {e}")

        return text  # Return original on failure


# Singleton
_translation_service: Optional[TranslationService] = None


def get_translation_service() -> TranslationService:
    global _translation_service
    if _translation_service is None:
        _translation_service = TranslationService()
    return _translation_service
