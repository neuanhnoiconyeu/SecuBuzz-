const { authProxyRewrites, socialProxyRewrites, messagingProxyRewrites, groupsProxyRewrites, realtimeProxyRewrites, aiProxyRewrites } = require('./authProxy.cjs');
const { callingRewrites } = require('./dev/callingProxy.cjs');
const developmentCallingRoutes = callingRewrites();
const realtimeRoutes = realtimeProxyRewrites();
const cloudProject = /^wss:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.livekit\.cloud)\/?$/i
  .exec(process.env.NEXT_PUBLIC_LIVEKIT_URL ?? '');
const liveKitEnabled = process.env.NEXT_PUBLIC_LIVEKIT_ENABLED === 'true' ||
  process.env.NEXT_PUBLIC_DIRECT_CALLS_ENABLED === 'true';
const connectSources = ["'self'", 'blob:', 'wss:', 'ws:'];
if (liveKitEnabled && cloudProject) {
  // The Cloud SDK uses HTTPS for region discovery and regional reconnect probes.
  connectSources.push(`https://${cloudProject[1].toLowerCase()}`, 'https://*.production.livekit.cloud');
}
const isolatedDist = process.env.CLIENT_TEST_DIST_DIR;
if (isolatedDist && !/^\.next-e2ee-[a-z0-9-]+$/.test(isolatedDist)) throw new Error('Invalid isolated build directory.');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep a running dev server's assets separate from `next build` output.
  // This prevents production builds from replacing stylesheets used by `next dev`.
  distDir: isolatedDist || (process.env.NODE_ENV === 'development' ? '.next-dev' : '.next'),
  reactStrictMode: true,
  swcMinify: true,
  experimental: { externalDir: true },
  typescript: {
    // Strict type checking
    tsconfigPath: isolatedDist ? require('./scripts/e2ee-build-config.cjs').isolatedTsconfig(isolatedDist) : './tsconfig.json',
  },
  compress: true,
  poweredByHeader: false,
  // Engine.IO uses /socket.io/ for polling and upgrades; proxy it without a 308.
  ...(developmentCallingRoutes.length || realtimeRoutes.length ? { skipTrailingSlashRedirect: true } : {}),
  async rewrites() {
    const dataRoutes = [...authProxyRewrites(), ...socialProxyRewrites(), ...messagingProxyRewrites(), ...groupsProxyRewrites(), ...realtimeRoutes, ...aiProxyRewrites()];
    if (!developmentCallingRoutes.length) return dataRoutes;
    // The explicitly enabled loopback harness owns only its exact overlapping routes.
    const callingPaths = new Set(developmentCallingRoutes.map(route => route.source));
    return { beforeFiles: developmentCallingRoutes, afterFiles: dataRoutes.filter(route => !callingPaths.has(route.source)), fallback: [] };
  },
  // Security headers
  async headers() {
    const noCacheIcon = { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' };
    const iconPaths = ['/favicon.ico', '/branding/favicon.ico', '/branding/favicon-16.png', '/branding/favicon-32.png', '/branding/apple-touch-icon.png'];
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src ${connectSources.join(' ')}`,
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      ...iconPaths.map(source => ({ source, headers: [noCacheIcon] })),
    ];
  },
};

module.exports = nextConfig;
