// AudioWorkletProcessor for LingoLive AI
// Captures Float32 mono audio frames and posts them to the offscreen document.
class LingoLivePCMProcessor extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];

    if (input && input.length > 0 && input[0]) {
      const channelData = input[0];
      // Pass audio through to speakers so tab playback isn't muted
      if (output && output.length > 0 && output[0]) {
        output[0].set(channelData);
      }
      // Copy and send to offscreen thread
      this.port.postMessage(new Float32Array(channelData));
    }
    return true;
  }
}

registerProcessor('lingolive-pcm-processor', LingoLivePCMProcessor);
