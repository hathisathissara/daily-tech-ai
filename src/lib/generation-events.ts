/**
 * Client-side refresh signal used by the dashboard AI engine card.
 * Broadcasts to the current tab, other tabs, and same-origin frames without
 * storing any post content or secrets.
 */
export const GENERATION_EVENT_NAME = "ai-generation-completed";
export const GENERATION_EVENT_KEY = "daily-tech-ai:generation-completed";
export const GENERATION_CHANNEL_NAME = "daily-tech-ai-generation";

export function notifyGenerationComplete(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(GENERATION_EVENT_NAME));
    window.localStorage.setItem(GENERATION_EVENT_KEY, String(Date.now()));
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(GENERATION_CHANNEL_NAME);
      channel.postMessage({ type: "generation-completed" });
      channel.close();
    }
  } catch {
    // Non-critical cross-component refresh hint.
  }
}
