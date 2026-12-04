import { gzipSync } from "node:zlib";
import { Header } from "tar";

export interface TarEntry {
  path: string;
  body?: string;
  type?: "File" | "Directory" | "SymbolicLink" | "Link";
  linkpath?: string;
}

// Raw headers allow malicious paths/links without creating them on the host.
export function makeTarball(entries: TarEntry[]): Uint8Array {
  const chunks: Buffer[] = [];
  for (const entry of entries) {
    const body = Buffer.from(entry.body ?? "");
    const header = new Header({
      path: entry.path,
      type: entry.type ?? "File",
      size: body.length,
      mode: 0o755,
      mtime: new Date(0),
      ...(entry.linkpath ? { linkpath: entry.linkpath } : {}),
    });
    header.encode();
    chunks.push(Buffer.from(header.block!), body);
    if (body.length % 512) chunks.push(Buffer.alloc(512 - (body.length % 512)));
  }
  chunks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(chunks));
}

export function tarResponse(entries: TarEntry[]): Response {
  return new Response(Buffer.from(makeTarball(entries)));
}
