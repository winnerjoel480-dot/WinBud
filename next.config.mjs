/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // create-next-app would add an ESLint config; keep builds unblocked until then.
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
