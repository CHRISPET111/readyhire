/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The analytics modules import each other with .ts extensions so plain Node can test them.
  experimental: {},
};
export default nextConfig;
