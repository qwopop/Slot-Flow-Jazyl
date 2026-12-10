import { randomBytes } from "node:crypto";
import { runGraph } from "./graph";
import type { RunOptions } from "./graph";
import type { Deps } from "./nodes";
import { GRAPH, approveRun } from "./nodes";
import type { RunStore } from "./store";
import type { RunInput, RunState } from "./types";

export function newRun(input: RunInput): RunState {
  const now = new Date().toISOString();
  return { id: `run-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`, input, status: "running", node: GRAPH.start, attempts: {}, usage: { tokensIn: 0, tokensOut: 0, costUsd: 0 }, steps: [], createdAt: now, updatedAt: now };
}

/** Starts a run for a request and drives it until it finishes, waits for approval, or stops. */
export function startRun(input: RunInput, deps: Deps, opts: Omit<RunOptions, "budget">) {
  return runGraph(GRAPH, newRun(input), deps, { ...opts, budget: deps.budget });
}

/** Continues a run that was interrupted (a crash, a restart) from the node it was on. */
export async function resumeRun(id: string, deps: Deps, opts: Omit<RunOptions, "budget">) {
  const state = opts.store.load(id);
  if (!state) throw new Error(`no such run: ${id}`);
  if (state.status !== "running") return state;
  return runGraph(GRAPH, state, deps, { ...opts, budget: deps.budget });
}

export async function approve(id: string, deps: Pick<Deps, "promoteProd">, store: RunStore) {
  const state = store.load(id);
  if (!state) throw new Error(`no such run: ${id}`);
  const done = await approveRun(state, deps);
  store.save(done);
  return done;
}
