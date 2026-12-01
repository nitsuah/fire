const SUPPORTED_FEATURES = ['net-worth-history', 'quick-start-hub'];

function parseCaptureFeatures(argv = process.argv) {
    const featuresArg = argv.find((a) => a.startsWith('--features='));
    if (!featuresArg) {
        return { features: SUPPORTED_FEATURES, filtered: false };
    }
    const value = featuresArg.slice('--features='.length);
    if (!value) {
        throw new Error('--features= value is empty; provide comma-separated feature keys');
    }
    const requested = value.split(',').map((s) => s.trim()).filter(Boolean);
    if (requested.length === 0) {
        throw new Error('--features= value must include at least one feature key');
    }
    const unknown = requested.find((f) => !SUPPORTED_FEATURES.includes(f));
    if (unknown) {
        throw new Error(`unknown feature key: ${unknown}; supported: ${SUPPORTED_FEATURES.join(', ')}`);
    }
    const uniq = [...new Set(requested)];
    if (uniq.length !== requested.length) {
        // duplicates present; we deduplicate silently per spec
    }
    return { features: uniq, filtered: true };
}

module.exports = { parseCaptureFeatures, SUPPORTED_FEATURES };
