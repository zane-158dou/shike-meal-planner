import { jsonResponse, runtimeSecret } from "@/lib/server-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const [deepseek, qwen, amap, googleServer, googleEmbed] = await Promise.all([
    runtimeSecret("DEEPSEEK_API_KEY"),
    runtimeSecret("DASHSCOPE_API_KEY"),
    runtimeSecret("AMAP_WEB_KEY"),
    runtimeSecret("GOOGLE_MAPS_SERVER_KEY"),
    runtimeSecret("GOOGLE_MAPS_EMBED_KEY"),
  ]);
  const publicEmbedKey = googleEmbed && googleEmbed !== googleServer ? googleEmbed : undefined;
  return jsonResponse({ deepseek: Boolean(deepseek), qwen: Boolean(qwen), amap: Boolean(amap),
    googleMaps: { serverConfigured: Boolean(googleServer && googleServer !== googleEmbed), embedConfigured: Boolean(publicEmbedKey), publicEmbedKey },
  });
}
