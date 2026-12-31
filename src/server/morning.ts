import { extractImplicitAction } from "../domain/classification.ts";
import { morningState, type FollowUp, type MorningAction } from "../domain/morning.ts";
import { collections, liveThought, type StoredDigest } from "./mongodb.ts";

function decisions(digest: Pick<StoredDigest, "actions" | "previousDecisions">) {
  return [...digest.actions, ...digest.previousDecisions ?? []];
}

export async function morningActions(workspaceId: string, today: string): Promise<MorningAction[]> {
  const { digests, thoughts } = await collections();
  const approved = {
    $elemMatch: {
      status: "approved" as const,
      $or: [{ "followUp.status": { $ne: "done" as const } }, { "followUp.day": today }],
    },
  };
  const days = await digests.find({
    workspaceId,
    day: { $lt: today },
    $or: [{ actions: approved }, { previousDecisions: approved }],
  }, { projection: { day: 1, actions: 1, previousDecisions: 1 } }).sort({ day: -1 }).toArray();

  const due = [];
  for (const digest of days) {
    for (const action of decisions(digest)) {
      const state = morningState(action, today);
      if (!state) continue;
      const sourceId = action.sourceThoughtId ?? action.id.replace(/^action:/, "");
      due.push({ action, state, sourceId, sourceDay: digest.day });
    }
  }
  if (!due.length) return [];

  const sources = await thoughts.find({
    workspaceId, id: { $in: due.map(item => item.sourceId) }, ...liveThought,
  }, { projection: { _id: 0 } }).toArray();
  const byId = new Map(sources.map(thought => [thought.id, thought]));
  return due.flatMap(({ action, state, sourceId, sourceDay }) => {
    const thought = byId.get(sourceId);
    if (!thought) return [];
    const text = action.text ?? extractImplicitAction(thought)?.text ?? thought.text;
    return [{ id: action.id, sourceDay, text, quote: thought.text, state }];
  });
}

export async function saveFollowUp(workspaceId: string, sourceDay: string, id: string, change: FollowUp) {
  if (sourceDay >= change.day) return "missing";
  const { digests } = await collections();
  const filter = { workspaceId, day: sourceDay };
  // The same version guards approval, regeneration and follow-up writes.
  for (let attempt = 0; attempt < 8; attempt++) {
    const digest = await digests.findOne(filter);
    if (!digest) return "missing";
    const action = decisions(digest).find(item => item.id === id);
    if (!action || action.status !== "approved") return "missing";
    const state = morningState(action, change.day);
    if (state === change.status) return "saved";
    if (state !== "open") return "conflict";

    action.followUp = change;
    const result = await digests.replaceOne(
      { ...filter, version: digest.version ?? { $exists: false } },
      { ...digest, version: (digest.version ?? 0) + 1 },
    );
    if (result.matchedCount) return "saved";
  }
  return "conflict";
}
