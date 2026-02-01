import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  turbopack: {
    // Ensure Next doesn't accidentally treat a parent directory as the workspace root.
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
