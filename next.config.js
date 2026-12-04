/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  // `next dev` otherwise writes an AGENTS.md (agent rules and upgrade reminders) into the repo.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

// Production uses Firebase Hosting rewrites (see firebase.json). `next dev` has no
// equivalent, so serve the single page for deep links like /browse or /pair/<id>.
// Added only in development because rewrites are not supported with `output: 'export'`.
if (process.env.NODE_ENV === 'development') {
  nextConfig.rewrites = async () => [{ source: '/:path*', destination: '/' }];
}

module.exports = nextConfig;