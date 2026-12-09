import test from "node:test";
import assert from "node:assert/strict";
import type * as AllowlistModule from "./tidal-cdn-allowlist";
import type * as DashAudioModule from "../components/dash-audio";

const { isAllowedTidalCdnUrl } = (await import(
  new URL("./tidal-cdn-allowlist.ts", import.meta.url).href
)) as typeof AllowlistModule;

const { computeSegmentRepeatCount, normalizeDashMimeCodec } = (await import(
  new URL("../components/dash-audio.ts", import.meta.url).href
)) as typeof DashAudioModule;

test("isAllowedTidalCdnUrl accepts valid HTTPS Tidal audio CDN hosts", () => {
  const validUrls = [
    "https://sp-ad-cf.audio.tidal.com/mediatracks/CAEaKRIn/0.mp4",
    "https://ab-pr-cf.audio.tidal.com/123/init.mp4?token=abc",
    "https://lg-pr-cf.audio.tidal.com:443/seg_0001.m4s",
  ];

  for (const url of validUrls) {
    const parsed = isAllowedTidalCdnUrl(url);
    assert.ok(parsed, `Expected URL to be allowed: ${url}`);
    assert.equal(parsed.protocol, "https:");
  }
});

test("isAllowedTidalCdnUrl rejects SSRF, non-HTTPS, credentials, ports, and lookalike hosts", () => {
  const blockedUrls = [
    "",
    "not-a-url",
    "http://sp-ad-cf.audio.tidal.com/0.mp4",
    "https://user:pass@sp-ad-cf.audio.tidal.com/0.mp4",
    "https://sp-ad-cf.audio.tidal.com:8443/0.mp4",
    "https://localhost/0.mp4",
    "https://127.0.0.1/0.mp4",
    "https://169.254.169.254/latest/meta-data/",
    "https://audio.tidal.com.evil.com/0.mp4",
    "https://api.tidal.com/v1/tracks/1",
    "https://audio.tidal.com/0.mp4",
  ];

  for (const url of blockedUrls) {
    assert.equal(
      isAllowedTidalCdnUrl(url),
      null,
      `Expected URL to be blocked: ${url}`
    );
  }
});

test("normalizeDashMimeCodec normalizes fLaC casing for browser MSE", () => {
  assert.equal(
    normalizeDashMimeCodec("audio/mp4", "fLaC"),
    'audio/mp4; codecs="flac"'
  );
  assert.equal(
    normalizeDashMimeCodec("audio/mp4", "mp4a.40.2"),
    'audio/mp4; codecs="mp4a.40.2"'
  );
});

test("computeSegmentRepeatCount handles r=-1 repeat-until-end-of-period", () => {
  assert.equal(
    computeSegmentRepeatCount({
      repeat: 4,
      durationSeconds: 200,
      timescale: 44100,
      segDuration: 176400,
      currentTime: 0,
    }),
    5
  );

  assert.equal(
    computeSegmentRepeatCount({
      repeat: -1,
      durationSeconds: 20,
      timescale: 44100,
      segDuration: 176400,
      currentTime: 0,
    }),
    5
  );
});
