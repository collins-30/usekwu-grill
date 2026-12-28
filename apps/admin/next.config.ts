import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Docker image (apps/admin/Dockerfile) sets NEXT_OUTPUT=standalone to get a small
  // self-contained server. Local builds keep the normal output.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone', outputFileTracingRoot: path.join(process.cwd(), '../..') }
    : {}),
};

export default nextConfig;
