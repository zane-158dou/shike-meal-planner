import { jsonResponse, runtimeSecret } from "@/lib/server-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const [deepseek, qwen, amap] = await Promise.all([
    runtimeSecret("DEEPSEEK_API_KEY"),
    runtimeSecret("DASHSCOPE_API_KEY"),
    runtimeSecret("AMAP_WEB_KEY"),
  ]);
  return jsonResponse({ deepseek: Boolean(deepseek), qwen: Boolean(qwen), amap: Boolean(amap) });
}
