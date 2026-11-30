"""
LingoLive AI Backend - Main FastAPI Application
"""

import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Load environment variables before importing routers/services
load_dotenv()

from app.routers import transcribe
from app.services.wlk_service import get_wlk_engine

LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("lingolive")


@asynccontextmanager
async def lifespan(app: FastAPI):
    engine_mode = os.getenv("ENGINE_MODE", "whisperlivekit").lower()
    logger.info("🚀 LingoLive AI Backend starting up")
    logger.info(f"   Engine mode:   {engine_mode}")
    logger.info(f"   Whisper model: {os.getenv('WHISPER_MODEL', 'tiny')}")

    if engine_mode == "whisperlivekit":
        try:
            get_wlk_engine()
        except Exception as e:
            logger.error(f"Failed to warm up WhisperLiveKit engine: {e}", exc_info=True)
    yield
    logger.info("🛑 LingoLive AI Backend shutting down")


app = FastAPI(
    title="LingoLive AI Backend",
    description="Real-time multilingual speech recognition and translation API",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins_raw = os.getenv("CORS_ORIGINS", "*")
cors_origins = ["*"] if cors_origins_raw == "*" else [o.strip() for o in cors_origins_raw.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(transcribe.router)


@app.get("/")
async def root():
    return {
        "name": "LingoLive AI Backend",
        "version": "1.0.0",
        "status": "running",
        "engine_mode": os.getenv("ENGINE_MODE", "whisperlivekit"),
        "endpoints": {
            "websocket": "ws://host:port/ws/transcribe",
            "health": "/health",
        },
    }


@app.get("/health")
async def health():
    engine_mode = os.getenv("ENGINE_MODE", "whisperlivekit").lower()
    return {
        "status": "healthy",
        "engine_mode": engine_mode,
        "whisper_model": os.getenv("WHISPER_MODEL", "tiny"),
        "free_local_mode": engine_mode == "whisperlivekit",
    }
