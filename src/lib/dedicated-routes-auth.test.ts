import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type * as ManifestTokenModule from "./manifest-token";

const manifestToken = (await import(
  new URL("./manifest-token.ts", import.meta.url).href
)) as typeof ManifestTokenModule;

const REPO_ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../.."
);

test("isValidManifestToken enforces fail-closed timingSafeEqual against ADMIN_MANIFEST_KEY or derived ADMIN_PASSWORD", () => {
  const prevKey = process.env.ADMIN_MANIFEST_KEY;
  const prevPass = process.env.ADMIN_PASSWORD;

  try {
    delete process.env.ADMIN_MANIFEST_KEY;
    delete process.env.ADMIN_PASSWORD;
    assert.equal(manifestToken.resolveAdminManifestKey(), null);
    assert.equal(manifestToken.isValidManifestToken("anything"), false);

    process.env.ADMIN_PASSWORD = "super-secret-password";
    const derived = manifestToken.resolveAdminManifestKey();
    assert.ok(derived);
    assert.equal(derived.source, "derived");
    assert.equal(derived.key.length, 32);
    assert.equal(manifestToken.isValidManifestToken(derived.key), true);
    assert.equal(manifestToken.isValidManifestToken("wrong-token"), false);
    assert.equal(
      manifestToken.isValidManifestToken(derived.key.slice(0, -1) + "0"),
      derived.key.endsWith("0")
    );

    process.env.ADMIN_MANIFEST_KEY = "explicit-manifest-key-123";
    const explicit = manifestToken.resolveAdminManifestKey();
    assert.deepEqual(explicit, {
      key: "explicit-manifest-key-123",
      source: "env",
    });
    assert.equal(
      manifestToken.isValidManifestToken("explicit-manifest-key-123"),
      true
    );
    assert.equal(manifestToken.isValidManifestToken(derived.key), false);
    assert.equal(manifestToken.isValidManifestToken(""), false);
    assert.equal(manifestToken.isValidManifestToken(null), false);
  } finally {
    if (prevKey === undefined) delete process.env.ADMIN_MANIFEST_KEY;
    else process.env.ADMIN_MANIFEST_KEY = prevKey;
    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;
  }
});

test("single unified BitChord manifest routes enforce isValidManifestToken and 403 guard", () => {
  const routeFiles = [
    "src/app/u/[token]/manifest.json/route.ts",
    "src/app/u/[token]/search/route.ts",
    "src/app/u/[token]/stream/[id]/route.ts",
    "src/app/u/[token]/dash/[id]/route.ts",
  ];

  for (const relPath of routeFiles) {
    const fullPath = path.join(REPO_ROOT, relPath);
    assert.ok(fs.existsSync(fullPath), `Missing unified route: ${relPath}`);
    const source = fs.readFileSync(fullPath, "utf8");
    assert.match(
      source,
      /isValidManifestToken\(/,
      `${relPath} must call isValidManifestToken`
    );
    assert.match(
      source,
      /privateAddonForbiddenResponse\(/,
      `${relPath} must return privateAddonForbiddenResponse on GET`
    );
    assert.match(
      source,
      /privateAddonForbiddenHeadResponse\(/,
      `${relPath} must return privateAddonForbiddenHeadResponse on HEAD`
    );
  }

  const removedSeparateRoutes = [
    "src/app/u/[token]/netease/manifest.json/route.ts",
    "src/app/u/[token]/archive/manifest.json/route.ts",
  ];
  for (const relPath of removedSeparateRoutes) {
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, relPath)),
      false,
      `Separate manifest route should be removed: ${relPath}`
    );
  }

  const unifiedManifest = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/u/[token]/manifest.json/route.ts"),
    "utf8"
  );
  assert.match(unifiedManifest, /tech\.mendut\.bassnyamendutmendut/);
  assert.match(unifiedManifest, /name:\s*"bassnyamendutmendut"/);
  assert.match(unifiedManifest, /version:\s*"5\.5\.0"/);
});

test("unified BitChord search and stream routes integrate Tidal, NetEase, and Archive", () => {
  const searchSource = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/u/[token]/search/route.ts"),
    "utf8"
  );
  assert.match(searchSource, /searchTracks/);
  assert.match(searchSource, /searchNetEaseBitChordTracks/);
  assert.match(searchSource, /searchArchiveBitChordTracks/);
  assert.match(searchSource, /mergeUnifiedSearchTracks/);

  const streamSource = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/u/[token]/stream/[id]/route.ts"),
    "utf8"
  );
  assert.match(streamSource, /parseUnifiedTrackId/);
  assert.match(streamSource, /resolveNetEaseStream/);
  assert.match(streamSource, /resolveArchiveStream/);
  assert.match(streamSource, /resolveStream/);
});
