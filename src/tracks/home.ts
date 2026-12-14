import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyHomeSummary, homeSummary, type HomeSummary } from "../../supabase/functions/_shared/mcp/tracks-logic";
import { loadDemoTracks } from "./demo";
import { fetchBundle } from "./remote";
import { todayTokyo } from "../time";

export type { HomeSummary };

export async function loadHomeSummary(client: SupabaseClient | null, mode: "demo" | "live"): Promise<HomeSummary> {
  const today = todayTokyo();
  if (mode === "demo") {
    const bundle = loadDemoTracks();
    return homeSummary(bundle.projects, bundle.milestones, bundle.habits, bundle.logs, today);
  }
  if (!client) return emptyHomeSummary();
  const loaded = await fetchBundle(client);
  if (!loaded.ok) return { ...emptyHomeSummary(), missing: loaded.missing };
  return homeSummary(loaded.data.projects, loaded.data.milestones, loaded.data.habits, loaded.data.logs, today);
}
