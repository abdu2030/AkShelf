/** Reads the body of a request, or returns null as soon as it is larger than allowed. */
export async function readLimited(
  request: Request,
  maxBytes: number,
): Promise<Buffer<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length")) > maxBytes) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;
  // Counted while reading, because a client can leave out the length or lie about it.
  for await (const chunk of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
