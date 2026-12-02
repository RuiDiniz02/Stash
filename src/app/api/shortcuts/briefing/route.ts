import { briefingData } from "@/lib/shortcut-server";
import { weeklyBriefing } from "@/lib/briefing";
import { timeZoneOrDefault } from "@/lib/voice";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const url = new URL(request.url);
    const zone = timeZoneOrDefault(url.searchParams.get("timezone") ?? undefined);
    const result = weeklyBriefing(await briefingData(request), zone);
    return url.searchParams.get("format") === "json" ? Response.json(result, { headers }) : new Response(result.text, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível preparar o resumo.";
    return new Response(message, { status: /sess[aã]o|liga[cç][aã]o/i.test(message) ? 401 : 400, headers });
  }
}
