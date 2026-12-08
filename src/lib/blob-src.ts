/** Free the blob URL an element holds, if any. Call before replacing or dropping its source. */
export function releaseBlobSrc({ src }: { src: string }): void {
  if (src.startsWith("blob:")) URL.revokeObjectURL(src);
}
