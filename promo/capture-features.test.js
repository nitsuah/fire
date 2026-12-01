const { test } = require('node:test');
const assert = require('node:assert');
const {
    parseCaptureFeatures,
    SUPPORTED_FEATURES,
} = require('./capture-features.js');

test('missing --features flag returns all supported features and filtered=false', () => {
    const result = parseCaptureFeatures(['node', 'script.js']);
    assert.deepStrictEqual(result.features, SUPPORTED_FEATURES);
    assert.strictEqual(result.filtered, false);
});

test('--features=net-worth-history returns single feature and filtered=true', () => {
    const result = parseCaptureFeatures([
        'node',
        'script.js',
        '--features=net-worth-history',
    ]);
    assert.deepStrictEqual(result.features, ['net-worth-history']);
    assert.strictEqual(result.filtered, true);
});

test('--features=quick-start-hub returns single feature and filtered=true', () => {
    const result = parseCaptureFeatures([
        'node',
        'script.js',
        '--features=quick-start-hub',
    ]);
    assert.deepStrictEqual(result.features, ['quick-start-hub']);
    assert.strictEqual(result.filtered, true);
});

test('--features=net-worth-history,quick-start-hub returns both features', () => {
    const result = parseCaptureFeatures([
        'node',
        'script.js',
        '--features=net-worth-history,quick-start-hub',
    ]);
    assert.deepStrictEqual(result.features, [
        'net-worth-history',
        'quick-start-hub',
    ]);
    assert.strictEqual(result.filtered, true);
});

test('--features with duplicates deduplicates silently', () => {
    const result = parseCaptureFeatures([
        'node',
        'script.js',
        '--features=net-worth-history,net-worth-history,quick-start-hub',
    ]);
    assert.deepStrictEqual(result.features, [
        'net-worth-history',
        'quick-start-hub',
    ]);
    assert.strictEqual(result.filtered, true);
});

test('--features= (empty value) throws clear error', () => {
    assert.throws(
        () => parseCaptureFeatures(['node', 'script.js', '--features=']),
        /--features= value is empty/,
    );
});

test('--features=unknown-key throws clear error listing supported keys', () => {
    assert.throws(
        () =>
            parseCaptureFeatures([
                'node',
                'script.js',
                '--features=unknown-key',
            ]),
        /unknown feature key: unknown-key; supported: net-worth-history, quick-start-hub/,
    );
});

test('--features= with whitespace-only value throws clear error', () => {
    assert.throws(
        () => parseCaptureFeatures(['node', 'script.js', '--features=   ']),
        /--features= value must include at least one feature key/,
    );
});

test('--features= with delimiter-only value throws clear error', () => {
    assert.throws(
        () => parseCaptureFeatures(['node', 'script.js', '--features=, ,']),
        /--features= value must include at least one feature key/,
    );
});

test('--features= preserves additional equals signs for unknown-key validation', () => {
    assert.throws(
        () =>
            parseCaptureFeatures([
                'node',
                'script.js',
                '--features=net-worth-history=unknown',
            ]),
        /unknown feature key: net-worth-history=unknown/,
    );
});
