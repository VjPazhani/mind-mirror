// One key per capture lets tabs append independently without overwriting a shared array.
const prefix = "mind-mirror:pending:";
export const diaryKey = "mind-mirror:personal";

export function pendingNotes(workspaceId) {
  return Object.keys(localStorage)
    .filter(key => key.startsWith(prefix + workspaceId + ":"))
    .map(key => JSON.parse(localStorage.getItem(key)))
    .filter(Boolean)
    .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
}

export function queueNote(workspaceId, value) {
  const text = value.trim();
  if (!workspaceId || !text || text.length > 5000) throw new Error("Open your diary and enter 1–5000 characters.");
  const note = { id: crypto.randomUUID(), workspaceId, text, capturedAt: new Date().toISOString() };
  localStorage.setItem(prefix + workspaceId + ":" + note.id, JSON.stringify(note));
}

export async function syncNotes(workspaceId) {
  async function drain() {
    const saved = [];
    for (const note of pendingNotes(workspaceId)) {
      const response = await fetch("/api/thoughts", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(note),
      });
      if (!response.ok) throw new Error("Sync paused. Your thought is still on this device.");
      const thought = await response.json();
      if (thought?.id !== note.id || thought.workspaceId !== workspaceId) throw new Error("Unexpected save response.");
      localStorage.removeItem(prefix + workspaceId + ":" + note.id);
      if (!thought.deleted) saved.push(thought);
    }
    return saved;
  }
  return navigator.locks ? navigator.locks.request("mind-mirror:sync:" + workspaceId, drain) : drain();
}
