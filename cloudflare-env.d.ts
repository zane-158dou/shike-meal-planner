declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    SHIKE_PROCUREMENT_API_ORIGIN?: string;
    BUCKET?: R2Bucket;
  }
}
