import type { NextConfig } from "next";

const config: NextConfig = {
  // Internal packages export TypeScript source.
  transpilePackages: ["@track/core", "@track/db", "@track/server", "@track/sync"],
};

export default config;
