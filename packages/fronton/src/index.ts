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
