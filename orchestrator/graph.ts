import type { Budget, RunState, Step, Usage } from "./types";
import { NO_USAGE } from "./types";
import type { RunStore } from "./store";

export interface NodeResult {
  /** The next node, or null to stop (finished, waiting for a human, or escalated). */
  next: string | null;
  note?: string;
  usage?: Usage;
}
type NodeFn<D> = (state: RunState, deps: D) => Promise<NodeResult>;

export interface GraphDef<D> {
  start: string;
  nodes: Record<string, NodeFn<D>>;
  /** Allowed transitions. A node that returns anything else fails the run: the graph is explicit, not implied by prompts. */
  edges: Record<string, string[]>;
}

export interface RunOptions {
  budget: Budget;
  store: RunStore;
  now?: () => number;
  onStep?: (state: RunState, step: Step) => void | Promise<void>;
}

const add = (a: Usage, b: Usage): Usage => ({ tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, costUsd: a.costUsd + b.costUsd });

/** Which budget, if any, the run has used up. Checked before every node, so a loop can never run away. */
function budgetExceeded(state: RunState, budget: Budget, startedAt: number, now: number): string | null {
  if (state.steps.length >= budget.maxSteps) return `step budget (${budget.maxSteps}) used up`;
  if (state.usage.tokensIn + state.usage.tokensOut >= budget.maxTokens) return `token budget (${budget.maxTokens}) used up`;
  if (state.usage.costUsd >= budget.maxCostUsd) return `cost budget ($${budget.maxCostUsd}) used up`;
  if (now - startedAt >= budget.maxWallMs) return `time budget (${Math.round(budget.maxWallMs / 60000)} min) used up`;
  return null;
}

/** Runs (or resumes) the graph from `state.node` until a node returns null, the budget runs out, or a node throws. State is saved after every step. */
export async function runGraph<D>(def: GraphDef<D>, state: RunState, deps: D, opts: RunOptions): Promise<RunState> {
  const now = opts.now ?? Date.now;
  const startedAt = now();
  state.status = "running";
  opts.store.save(state);

  while (true) {
    const over = budgetExceeded(state, opts.budget, startedAt, now());
    if (over) {
      state.status = "budget_exceeded";
      state.message = `Stopped: ${over}. A human needs to look at this run.`;
      break;
    }
    const fn = def.nodes[state.node];
    if (!fn) {
      state.status = "failed";
      state.message = `Unknown node "${state.node}"`;
      break;
    }
    const t0 = now();
    let result: NodeResult;
    try {
      result = await fn(state, deps);
    } catch (e) {
      state.status = "failed";
      state.message = `Node "${state.node}" failed: ${(e as Error).message}`;
      const step: Step = { node: state.node, startedAt: new Date(t0).toISOString(), ms: now() - t0, next: null, note: state.message, usage: NO_USAGE };
      state.steps.push(step);
      opts.store.trace(state.id, step);
      break;
    }
    const usage = result.usage ?? NO_USAGE;
    state.usage = add(state.usage, usage);
    const step: Step = { node: state.node, startedAt: new Date(t0).toISOString(), ms: now() - t0, next: result.next, note: result.note, usage };
    state.steps.push(step);
    opts.store.trace(state.id, step);

    if (result.next !== null && !(def.edges[state.node] ?? []).includes(result.next)) {
      state.status = "failed";
      state.message = `Illegal transition ${state.node} -> ${result.next}`;
      break;
    }
    if (result.next === null) {
      opts.store.save(state);
      await opts.onStep?.(state, step);
      return state;
    }
    state.node = result.next;
    opts.store.save(state);
    await opts.onStep?.(state, step);
  }
  opts.store.save(state);
  return state;
}
