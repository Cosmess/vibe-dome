import { type CommandReading, type ReadOptions, readCommand } from "../src/index.ts";

export const read = (command: string, options: Partial<ReadOptions> = {}): CommandReading =>
  readCommand(command, {
    shell: "bash",
    cwd: "/work/app",
    home: "/home/ana",
    platform: "linux",
    ...options,
  });

/** Resumo de uma leitura: `npm:axios@^1`, `projeto`, ou `CÓDIGO/motivo`. */
export function summary(reading: CommandReading): string[] {
  return [
    ...reading.installs.flatMap((i) => [
      ...i.packages.map((p) => {
        const range = p.range === undefined ? "" : `@${p.range}`;
        const source = p.source === "registry" ? "" : `(${p.source})`;
        return `${p.ecosystem}:${p.name}${range}${source}`;
      }),
      ...i.requirements.map((r) => `req:${r}`),
      ...i.localProjects.map((r) => `dir:${r}`),
      ...i.scriptFiles.map((r) => `py:${r}`),
      ...(i.project ? [i.implicit ? "projeto?" : "projeto"] : []),
      ...(i.scriptsEnabled ? ["scripts"] : []),
    ]),
    ...reading.denials.map((d) => `${d.code}/${d.reason}`),
  ];
}
