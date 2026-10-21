import { defineCloudflareConfig } from "@opennextjs/cloudflare/config";

/**
 * R1 University runs on Next.js 16.4.2 with @opennextjs/cloudflare 1.20.12.
 * Next.js 14 and 15 are both past their support windows, so the adapter's
 * build-time support check would reject them.
 *
 * The default overrides use OpenNext's in-memory/dummy incremental cache, tag
 * cache, and revalidation queue. That keeps the first deployment free of R2,
 * D1, and Queues resources. The application currently has no ISR pages, so
 * persistent incremental caching is not required.
 *
 * If ISR, on-demand revalidation, or `unstable_cache` is added later, switch
 * `incrementalCache` to the R2 override and provision the matching R2 binding
 * in wrangler.jsonc before deploying.
 */
export default defineCloudflareConfig();
