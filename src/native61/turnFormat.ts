export function turns(rows: readonly { question: string; answer: string }[]): string {
  const cleaned = rows.filter((row) => row.question.trim() !== "" && row.answer.trim() !== "");
  return cleaned
    .slice(-2)
    .map((row) => {
      const q = row.question.replace(/\r\n|\r|\n/g, " ").slice(0, 180);
      const a = row.answer.replace(/\r\n|\r|\n/g, " ").slice(0, 180);
      return `教师：${q}\n助手：${a}`;
    })
    .join("\n");
}
