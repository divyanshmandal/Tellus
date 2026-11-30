// Offscreen document for LingoLive AI
// Runs in a hidden page context that has access to getUserMedia (for tab stream)
// Captures audio stream via AudioWorkletNode, encodes to Int16 PCM chunks, and forwards to background SW

const CHUNK_DURATION_MS = 250; // 250ms chunks for smooth low-overhead streaming
const SAMPLE_RATE = 16000; // 16kHz for WhisperLiveKit

let mediaStream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let workletNode: AudioWorkletNode | null = null;
let source: MediaStreamAudioSourceNode | null = null;
let pcmBuffer: Float32Array[] = [];
let totalBufferedSamples = 0;
let isActive = false;

const SAMPLES_PER_CHUNK = Math.floor((SAMPLE_RATE * CHUNK_DURATION_MS) / 1000);

function sendMessage(action: string, payload?: unknown) {
  chrome.runtime.sendMessage({ action, payload }).catch(() => {});
}

async function startAudioProcessing(streamId: string) {
  try {
    stopAudioProcessing();

    // Get the tab's audio stream
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId,
        },
      } as MediaTrackConstraints,
      video: false,
    });

    audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    await audioContext.audioWorklet.addModule(chrome.runtime.getURL('pcm-processor.js'));

    source = audioContext.createMediaStreamSource(mediaStream);
    workletNode = new AudioWorkletNode(audioContext, 'lingolive-pcm-processor');

    workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (!isActive) return;
      const samples = event.data;
      pcmBuffer.push(samples);
      totalBufferedSamples += samples.length;

      if (totalBufferedSamples >= SAMPLES_PER_CHUNK) {
        flushBuffer();
      }
    };

    source.connect(workletNode);
    workletNode.connect(audioContext.destination);

    isActive = true;
    sendMessage('OFFSCREEN_READY');
    console.log('[LingoLive Offscreen] AudioWorklet processing started');
  } catch (err) {
    console.error('[LingoLive Offscreen] Error:', err);
    sendMessage('OFFSCREEN_ERROR', { error: (err as Error).message });
  }
}

function flushBuffer() {
  if (pcmBuffer.length === 0) return;

  const combined = new Float32Array(totalBufferedSamples);
  let offset = 0;
  for (const chunk of pcmBuffer) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }

  const int16 = float32ToInt16(combined);
  sendMessage('AUDIO_CHUNK', { chunk: Array.from(int16) });

  pcmBuffer = [];
  totalBufferedSamples = 0;
}

function float32ToInt16(float32Array: Float32Array): Int16Array {
  const int16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return int16;
}

function stopAudioProcessing() {
  isActive = false;
  if (pcmBuffer.length > 0) flushBuffer();

  if (workletNode) {
    workletNode.port.onmessage = null;
    workletNode.disconnect();
    workletNode = null;
  }
  if (source) {
    source.disconnect();
    source = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  if (audioContext) {
    audioContext.close().catch(() => {});
    audioContext = null;
  }
  pcmBuffer = [];
  totalBufferedSamples = 0;
}

chrome.runtime.onMessage.addListener((message) => {
  switch (message.action) {
    case 'START_AUDIO_PROCESSING':
      startAudioProcessing(message.payload.streamId);
      break;
    case 'STOP_AUDIO_PROCESSING':
      stopAudioProcessing();
      break;
  }
});

console.log('[LingoLive Offscreen] Ready');
