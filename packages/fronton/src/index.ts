// Node-side entry point — everything here is meant to be imported from
// vite.config.ts (or another build-time context), never from application
// source that ends up in the browser bundle. For the browser-safe runtime
// helper, see "@mednours/fronton/client".
export { obfuscateTailwind } from "./obfuscate/plugin";
export type { ObfuscateTailwindOptions } from "./obfuscate/plugin";
export { frontonCompression } from "./compression/index";
export type { FrontonCompressionOptions } from "./compression/index";
export { backonProxy } from "./backon/index";
export type { BackonProxyOptions } from "./backon/index";
export { bundleReport } from "./bundle-report/index";
export type { BundleReportOptions, BundleAssetReport } from "./bundle-report/index";
// compressImages/compressVideos are opt-in, unlike the three above — their
// dependencies (sharp, fluent-ffmpeg + ffmpeg-static) are large native
// binaries not every project needs, so create-fronton doesn't wire these
// into a generated vite.config.ts by default. Add them yourself once the
// peer dependencies they need are installed — see media/images.ts and
// media/videos.ts for what each one requires.
export { compressImages } from "./media/images";
export type { CompressImagesOptions } from "./media/images";
export { compressVideos } from "./media/videos";
export type { CompressVideosOptions } from "./media/videos";
