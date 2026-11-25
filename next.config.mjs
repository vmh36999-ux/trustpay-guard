/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  experimental: {
    serverActions: {
      bodySizeLimit: "8mb",
    },

    // UPDATED: Không bundle Tesseract.js vào Route Handler.
    serverComponentsExternalPackages: ["tesseract.js"],
  },
};

export default nextConfig;