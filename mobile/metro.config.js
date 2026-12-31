const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);
// The data/domain modules are shared with the existing application.
config.watchFolders = [...new Set([...(config.watchFolders || []), path.resolve(__dirname, '../src')])];
// Resolve the shared spreadsheet engine against the mobile app's own SheetJS
// dependency (the ES module build avoids Node-only filesystem/stream imports).
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const target = moduleName === 'xlsx'
    ? path.join(__dirname, 'node_modules', 'xlsx', 'xlsx.mjs')
    : moduleName;
  return resolveRequest
    ? resolveRequest(context, target, platform)
    : context.resolveRequest(context, target, platform);
};
// The web view is only for looking at screens while developing. Its database is a wasm file and needs these headers.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = middleware => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};
module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './uniwind-types.d.ts',
});
