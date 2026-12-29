import { provider, json } from "@/lib/server";
import { hasClaude } from "@/lib/llm";
import { SAMPLE_ADS } from "@/modules/company-intelligence";

export async function GET() {
  const p = provider();
  return json({
    mode: p.mode,
    claude: hasClaude(),
    credits: { profile: p.creditsEstimate("profile"), full: p.creditsEstimate("full") },
    samples: p.mode === "demo" ? SAMPLE_ADS : [],
  });
}
