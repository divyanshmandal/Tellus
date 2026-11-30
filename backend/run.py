#!/usr/bin/env python3
"""
LingoLive AI Backend - Entry Point
Run with: python run.py
Or:        uvicorn app.main:app --reload
"""

import os
import sys

import uvicorn
from dotenv import load_dotenv

load_dotenv()


def main():
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    reload = "--reload" in sys.argv or os.getenv("RELOAD", "false").lower() == "true"
    log_level = os.getenv("LOG_LEVEL", "info").lower()
    engine_mode = os.getenv("ENGINE_MODE", "whisperlivekit").lower()

    print("=" * 60)
    print("  LingoLive AI Backend")
    print("=" * 60)
    print(f"  Host:          {host}:{port}")
    print(f"  Reload:        {reload}")
    print(f"  Engine Mode:   {engine_mode} {'(Free Local)' if engine_mode == 'whisperlivekit' else '(OpenAI API)'}")
    print(f"  Whisper Model: {os.getenv('WHISPER_MODEL', 'tiny')}")
    if engine_mode == "openai":
        openai_key = os.getenv("OPENAI_API_KEY", "")
        key_status = "✅ Set" if openai_key and not openai_key.startswith("sk-your") else "❌ NOT SET"
        print(f"  API Key:       {key_status}")
    else:
        print("  API Key:       Not required (100% Free Local WhisperLiveKit)")
    print("=" * 60)

    uvicorn.run(
        "app.main:app",
        host=host,
        port=port,
        reload=reload,
        log_level=log_level,
        ws_ping_interval=20,
        ws_ping_timeout=20,
    )


if __name__ == "__main__":
    main()
