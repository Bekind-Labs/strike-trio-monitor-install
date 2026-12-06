// Every line the runner writes to its log starts with the local time (#200039345), so the log can be lined
// up with `pmset -g log`, the Dev session hooks and the phone:
//   2026-12-02 08:41:53 +0900 Setup: http://localhost:8787/setup
// main.ts stamps stdout and stderr — launchd sends both to the log file — so every console.log/error,
// including ones added later, gets a timestamp without each call site knowing about it.
type Write = (chunk: string) => string;

const pad = (n: number) => String(n).padStart(2, "0");

export function logTimestamp(date: Date): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const east = -date.getTimezoneOffset(); // minutes ahead of UTC
  const zone = `${east < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(east) / 60))}${pad(Math.abs(east) % 60)}`;
  return `${day} ${time} ${zone}`;
}

// Writes can split a line in pieces, so remember whether the next character starts a new line.
export function createLineStamper(now: () => Date = () => new Date()): Write {
  let atLineStart = true;
  return (chunk) => {
    if (chunk === "") return chunk;
    const stamp = `${logTimestamp(now())} `;
    const stamped = (atLineStart ? stamp : "") + chunk.replace(/\n(?=.)/gs, `\n${stamp}`);
    atLineStart = chunk.endsWith("\n");
    return stamped;
  };
}

// Stamp everything that goes through the stream's write(). Text only — the runner never writes bytes.
export function stampStream(stream: NodeJS.WriteStream, now?: () => Date): void {
  const stamp = createLineStamper(now);
  const write = stream.write.bind(stream) as (chunk: unknown, ...rest: unknown[]) => boolean;
  stream.write = ((chunk: unknown, ...rest: unknown[]) =>
    write(typeof chunk === "string" ? stamp(chunk) : chunk, ...rest)) as typeof stream.write;
}
