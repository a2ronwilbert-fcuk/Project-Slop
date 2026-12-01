/** Tiny event bus so any button can open the agent drawer (or seed a prompt). */
export const AGENT_OPEN_EVENT = "ledger:agent-open"

export function openAgent(prompt?: unknown) {
  window.dispatchEvent(
    new CustomEvent(AGENT_OPEN_EVENT, { detail: typeof prompt === "string" ? prompt : undefined })
  )
}
