/**
 * Splits long text into overlapping chunks, trying to break on paragraph
 * or sentence boundaries rather than mid-word, so each chunk stays
 * semantically coherent for embedding.
 */
export function chunkText(text, { chunkSize = 1000, overlap = 150 } = {}) {
  // Normalize whitespace but keep paragraph breaks
  const cleaned = text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  const paragraphs = cleaned.split(/\n\s*\n/).filter((p) => p.trim().length > 0);

  const chunks = [];
  let current = "";

  const pushCurrent = () => {
    if (current.trim().length > 0) chunks.push(current.trim());
  };

  for (const para of paragraphs) {
    if ((current + "\n\n" + para).length <= chunkSize) {
      current = current ? current + "\n\n" + para : para;
      continue;
    }

    // Current chunk is full - flush it, then start new chunk with overlap
    if (current) {
      pushCurrent();
      const overlapText = current.slice(-overlap);
      current = overlapText;
    }

    if (para.length <= chunkSize) {
      current = current ? current + "\n\n" + para : para;
    } else {
      // Paragraph itself is too long - split on sentences
      const sentences = para.match(/[^.!?]+[.!?]+(\s|$)/g) || [para];
      for (const sentence of sentences) {
        if ((current + sentence).length > chunkSize) {
          pushCurrent();
          current = current.slice(-overlap) + sentence;
        } else {
          current += sentence;
        }
      }
    }
  }
  pushCurrent();

  return chunks;
}
