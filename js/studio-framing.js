// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
export const FRAME = Object.freeze({ SOF: 0xab, ESC: 0xac, EOF: 0xad });

export function encodeFrame(payload) {
  const bytes = [FRAME.SOF];
  for (const byte of payload) {
    if (byte === FRAME.SOF || byte === FRAME.ESC || byte === FRAME.EOF) bytes.push(FRAME.ESC);
    bytes.push(byte);
  }
  bytes.push(FRAME.EOF);
  return Uint8Array.from(bytes);
}

export class FrameDecoder {
  constructor(onFrame, maxFrameSize = 65536) {
    this.onFrame = onFrame;
    this.maxFrameSize = maxFrameSize;
    this.reset();
  }

  reset() {
    this.inFrame = false;
    this.escaped = false;
    this.buffer = [];
  }

  push(chunk) {
    for (const byte of chunk) {
      if (!this.inFrame) {
        if (byte === FRAME.SOF) {
          this.inFrame = true;
          this.escaped = false;
          this.buffer = [];
        }
        continue;
      }
      if (this.escaped) {
        this.buffer.push(byte);
        this.escaped = false;
      } else if (byte === FRAME.ESC) {
        this.escaped = true;
      } else if (byte === FRAME.EOF) {
        this.onFrame(Uint8Array.from(this.buffer));
        this.reset();
      } else if (byte === FRAME.SOF) {
        this.buffer = [];
        this.escaped = false;
      } else {
        this.buffer.push(byte);
      }
      if (this.buffer.length > this.maxFrameSize) this.reset();
    }
  }
}
