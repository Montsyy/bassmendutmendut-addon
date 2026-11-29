import type {
  ApiErrorPayload,
  DownloadMetadataResponse,
  NormalizedTrack,
  UiQualityTier,
} from "./types";

const encoder = new TextEncoder();

function writeUint32LE(value: number): Uint8Array {
  const buf = new Uint8Array(4);
  const view = new DataView(buf.buffer);
  view.setUint32(0, value >>> 0, true);
  return buf;
}

function writeUint32BE(value: number): Uint8Array {
  const buf = new Uint8Array(4);
  const view = new DataView(buf.buffer);
  view.setUint32(0, value >>> 0, false);
  return buf;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function buildVorbisCommentPayload(track: NormalizedTrack): Uint8Array {
  const comments: string[] = [];
  if (track.title) comments.push(`TITLE=${track.title}`);
  if (track.artists.length > 0) {
    for (const artist of track.artists) {
      if (artist) comments.push(`ARTIST=${artist}`);
    }
  } else if (track.artist) {
    comments.push(`ARTIST=${track.artist}`);
  }
  if (track.album) comments.push(`ALBUM=${track.album}`);
  if (track.albumArtist) comments.push(`ALBUMARTIST=${track.albumArtist}`);
  if (track.releaseDate) comments.push(`DATE=${track.releaseDate}`);
  if (track.year) comments.push(`YEAR=${String(track.year)}`);
  if (track.trackNumber) {
    comments.push(`TRACKNUMBER=${String(track.trackNumber)}`);
  }
  if (track.discNumber) {
    comments.push(`DISCNUMBER=${String(track.discNumber)}`);
  }
  if (track.isrc) comments.push(`ISRC=${track.isrc}`);

  const vendorBytes = encoder.encode("bassnyamendutmendut");
  const parts: Uint8Array[] = [
    writeUint32LE(vendorBytes.byteLength),
    vendorBytes,
    writeUint32LE(comments.length),
  ];

  for (const comment of comments) {
    const bytes = encoder.encode(comment);
    parts.push(writeUint32LE(bytes.byteLength), bytes);
  }

  return concatUint8Arrays(parts);
}

function buildFlacPicturePayload(
  imageBytes: Uint8Array,
  mimeType: string
): Uint8Array {
  const mimeBytes = encoder.encode(mimeType);
  const descBytes = new Uint8Array(0);

  return concatUint8Arrays([
    writeUint32BE(3), // Front cover
    writeUint32BE(mimeBytes.byteLength),
    mimeBytes,
    writeUint32BE(descBytes.byteLength),
    descBytes,
    writeUint32BE(0), // width unknown
    writeUint32BE(0), // height unknown
    writeUint32BE(0), // color depth unknown
    writeUint32BE(0), // indexed colors
    writeUint32BE(imageBytes.byteLength),
    imageBytes,
  ]);
}

function buildMetadataBlockHeader(
  blockType: number,
  length: number,
  isLast: boolean
): Uint8Array {
  const header = new Uint8Array(4);
  header[0] = (isLast ? 0x80 : 0x00) | (blockType & 0x7f);
  header[1] = (length >> 16) & 0xff;
  header[2] = (length >> 8) & 0xff;
  header[3] = length & 0xff;
  return header;
}

export function embedFlacTags(
  buffer: ArrayBuffer,
  track: NormalizedTrack,
  coverArt?: { bytes: Uint8Array; mimeType: string } | null
): Blob {
  const bytes = new Uint8Array(buffer);
  // Check "fLaC" magic bytes
  if (
    bytes.byteLength < 8 ||
    bytes[0] !== 0x66 ||
    bytes[1] !== 0x4c ||
    bytes[2] !== 0x61 ||
    bytes[3] !== 0x43
  ) {
    return new Blob([bytes], { type: "audio/flac" });
  }

  const keptBlocks: Array<{ blockType: number; payload: Uint8Array }> = [];
  let offset = 4;
  let foundLast = false;

  while (offset + 4 <= bytes.byteLength) {
    const headerByte = bytes[offset];
    const isLast = (headerByte & 0x80) !== 0;
    const blockType = headerByte & 0x7f;
    const length =
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3];
    offset += 4;

    if (offset + length > bytes.byteLength) {
      return new Blob([bytes], { type: "audio/flac" });
    }

    const payload = bytes.subarray(offset, offset + length);
    offset += length;

    const skipForNewTags =
      blockType === 4 || (coverArt && blockType === 6);

    if (!skipForNewTags) {
      keptBlocks.push({ blockType, payload });
    }

    if (isLast) {
      foundLast = true;
      break;
    }
  }

  if (!foundLast) {
    return new Blob([bytes], { type: "audio/flac" });
  }

  const vorbisPayload = buildVorbisCommentPayload(track);
  if (vorbisPayload.byteLength <= 0xffffff) {
    keptBlocks.push({ blockType: 4, payload: vorbisPayload });
  }

  if (coverArt && coverArt.bytes.byteLength <= 0xffffff - 128) {
    const picPayload = buildFlacPicturePayload(
      coverArt.bytes,
      coverArt.mimeType
    );
    if (picPayload.byteLength <= 0xffffff) {
      keptBlocks.push({ blockType: 6, payload: picPayload });
    }
  }

  const outputParts: Array<Uint8Array<ArrayBuffer>> = [
    new Uint8Array([0x66, 0x4c, 0x61, 0x43]),
  ];

  keptBlocks.forEach((block, idx) => {
    const isLast = idx === keptBlocks.length - 1;
    const header = buildMetadataBlockHeader(
      block.blockType,
      block.payload.byteLength,
      isLast
    );
    outputParts.push(
      new Uint8Array(header),
      new Uint8Array(block.payload)
    );
  });

  outputParts.push(new Uint8Array(bytes.subarray(offset)));

  return new Blob(outputParts, { type: "audio/flac" });
}

export interface DownloadProgress {
  phase: "resolving" | "downloading" | "tagging" | "saving";
  percent: number | null;
  note?: string;
}

export interface DownloadResult {
  filename: string;
  usedFallbackQuality: boolean;
  tagged: boolean;
  directFallbackRedirect: boolean;
}

function triggerBrowserSave(blobOrUrl: Blob | string, filename: string): void {
  const href =
    typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (typeof blobOrUrl !== "string") {
    setTimeout(() => URL.revokeObjectURL(href), 15_000);
  }
}

async function fetchCoverBytes(
  coverUrl: string | null | undefined
): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  if (!coverUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(coverUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/jpeg";
    const buf = await res.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      mimeType: contentType.split(";")[0].trim() || "image/jpeg",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDownloadMetadata(
  trackId: string,
  quality: UiQualityTier
): Promise<DownloadMetadataResponse> {
  const res = await fetch(
    `/api/download?id=${encodeURIComponent(trackId)}&quality=${encodeURIComponent(quality)}&mode=json`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as ApiErrorPayload;
    throw new Error(err.message || `Download metadata failed (${res.status})`);
  }
  return (await res.json()) as DownloadMetadataResponse;
}

export async function downloadTrackDirect(
  track: NormalizedTrack,
  quality: UiQualityTier,
  onProgress?: (progress: DownloadProgress) => void
): Promise<DownloadResult> {
  onProgress?.({ phase: "resolving", percent: null });

  let meta = await fetchDownloadMetadata(track.id, quality);
  let usedFallbackQuality = false;
  let effectiveQuality: UiQualityTier = quality;

  // Segmented MPD cannot be saved as a single audio file directly; switch to LOSSLESS BTS direct URL.
  if (meta.isDash) {
    meta = await fetchDownloadMetadata(track.id, "LOSSLESS");
    effectiveQuality = "LOSSLESS";
    usedFallbackQuality = true;
    if (meta.isDash) {
      throw new Error(
        "This track is only available as a segmented MPEG-DASH stream."
      );
    }
  }

  onProgress?.({
    phase: "downloading",
    percent: 0,
    note: usedFallbackQuality
      ? "Hi-Res uses DASH segments; downloading Lossless FLAC from CDN."
      : undefined,
  });

  try {
    const cdnRes = await fetch(meta.directUrl);
    if (!cdnRes.ok) {
      throw new Error(`CDN responded with ${cdnRes.status}`);
    }

    const totalHeader = cdnRes.headers.get("content-length");
    const totalBytes = totalHeader ? Number.parseInt(totalHeader, 10) : 0;

    let arrayBuffer: ArrayBuffer;
    if (cdnRes.body && totalBytes > 0) {
      const reader = cdnRes.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          const pct = Math.min(99, Math.round((received / totalBytes) * 100));
          onProgress?.({ phase: "downloading", percent: pct });
        }
      }
      const merged = concatUint8Arrays(chunks);
      arrayBuffer = merged.buffer.slice(
        merged.byteOffset,
        merged.byteOffset + merged.byteLength
      ) as ArrayBuffer;
    } else {
      arrayBuffer = await cdnRes.arrayBuffer();
    }

    let finalBlob: Blob;
    let tagged = false;

    if (meta.stream.container === "flac") {
      onProgress?.({ phase: "tagging", percent: 100 });
      const cover = await fetchCoverBytes(
        meta.track.coverArt?.md ?? track.coverArt?.md
      );
      finalBlob = embedFlacTags(arrayBuffer, meta.track, cover);
      tagged = true;
    } else {
      finalBlob = new Blob([arrayBuffer], {
        type:
          cdnRes.headers.get("content-type") ||
          (meta.stream.container === "m4a" ? "audio/mp4" : "audio/flac"),
      });
    }

    onProgress?.({ phase: "saving", percent: 100 });
    triggerBrowserSave(finalBlob, meta.filename);

    return {
      filename: meta.filename,
      usedFallbackQuality,
      tagged,
      directFallbackRedirect: false,
    };
  } catch {
    // If browser CORS blocks direct fetch from CDN, delegate directly via 302 redirect (still zero bytes through Vercel).
    const redirectUrl = `/api/download?id=${encodeURIComponent(track.id)}&quality=${encodeURIComponent(effectiveQuality)}&mode=redirect`;
    triggerBrowserSave(redirectUrl, meta.filename);
    return {
      filename: meta.filename,
      usedFallbackQuality,
      tagged: false,
      directFallbackRedirect: true,
    };
  }
}
