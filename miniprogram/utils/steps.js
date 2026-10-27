let sequence = 0;
function rows(texts, images = []) {
  return (texts.length ? texts : [""]).map((text, index) => ({
    key: "step-" + ++sequence,
    text,
    coverFile: (images[index] && images[index].coverFile) || "",
    coverLocal: (images[index] && images[index].coverLocal) || "",
  }));
}
// Bulk transcription changes keep photos only for unchanged step text, never by a shifted index.
function reconcile(previous, texts) {
  const remaining = [...previous];
  return texts.map((text) => {
    const index = remaining.findIndex((row) => row.text.trim() === text.trim());
    if (index < 0) return rows([text])[0];
    return { ...remaining.splice(index, 1)[0], text };
  });
}
module.exports = { rows, reconcile };
