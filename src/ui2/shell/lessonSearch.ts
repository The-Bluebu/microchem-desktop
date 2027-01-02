export function normalizeLesson(value: string) {
  return value.normalize('NFKC').replace(/−/g, '-').replace(/\^/g, '').replace(/\s+/g, ' ').trim()
}

export function lessonMatch(text: string, query: string) {
  const hay = normalizeLesson(text)
  return normalizeLesson(query).split(' ').every(word => {
    if (!/^[A-Za-z0-9+-]+$/.test(word)) return hay.includes(word)
    const escaped = word.replace(/\+/g, '\\+')
    return new RegExp('(?:^|[^A-Za-z0-9])' + escaped + '(?![A-Za-z0-9+-])').test(hay)
  })
}

