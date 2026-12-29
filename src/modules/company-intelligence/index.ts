import { DemoProvider } from "./demo.ts";
import { CrustdataProvider } from "./crustdata.ts";
import type { CompanyProvider } from "./provider.ts";

export type { CompanyProvider, CompanyMatch } from "./provider.ts";
export { DemoProvider, SAMPLE_ADS } from "./demo.ts";
export { CrustdataProvider, CrustdataError } from "./crustdata.ts";

/** Demo unless a key is set AND the deployment is not forced into demo mode. */
export function getProvider(env: Record<string, string | undefined>): CompanyProvider {
  const forceDemo = (env.READYHIRE_MODE ?? "demo") !== "live";
  if (!forceDemo && env.CRUSTDATA_API_KEY) return new CrustdataProvider(env.CRUSTDATA_API_KEY);
  return new DemoProvider();
}
