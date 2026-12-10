import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunState, Step } from "./types";

/** Durable run state: one folder per run with the latest state and an append-only trace. Survives a crash; a run can be resumed by id. */
export class RunStore {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  private runDir(id: string) {
    return join(this.dir, id);
  }

  save(state: RunState) {
    mkdirSync(this.runDir(state.id), { recursive: true });
    state.updatedAt = new Date().toISOString();
    const file = join(this.runDir(state.id), "state.json");
    writeFileSync(file + ".tmp", JSON.stringify(state, null, 2));
    renameSync(file + ".tmp", file); // atomic: a crash never leaves half a file
  }

  trace(id: string, step: Step) {
    mkdirSync(this.runDir(id), { recursive: true });
    appendFileSync(join(this.runDir(id), "trace.jsonl"), JSON.stringify(step) + "\n");
  }

  load(id: string): RunState | null {
    const file = join(this.runDir(id), "state.json");
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as RunState) : null;
  }

  list(): RunState[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir).map((id) => this.load(id)).filter((s): s is RunState => !!s);
  }
}
