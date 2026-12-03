import { extractImplicitAction } from "./classification.ts";
import type { DailyDigest, ImplicitAction, Thought } from "./models.ts";

type DigestInput = Pick<DailyDigest, "workspaceId" | "day" | "generatedAt">;

export function generateDailyDigest(
  input: DigestInput,
  thoughts: readonly Thought[],
): DailyDigest {
  const { workspaceId, day } = input;
  const dayThoughts = thoughts
    .filter((thought) => thought.workspaceId === workspaceId && thought.day === day && /\S/.test(thought.text))
    .sort((first, second) => Date.parse(first.capturedAt) - Date.parse(second.capturedAt));

  const moments: DailyDigest["moments"] = {};
  const actions: ImplicitAction[] = [];
  for (const thought of dayThoughts) {
    (moments[thought.category] ??= []).push(thought.id);
    const action = extractImplicitAction(thought);
    if (action) actions.push(action);
  }

  // Sort is stable, so confidence ties retain the chronological capture order.
  actions.sort((first, second) => second.confidence - first.confidence);
  return { ...input, id: "digest:" + workspaceId + ":" + day, moments, actions: actions.slice(0, 3) };
}
