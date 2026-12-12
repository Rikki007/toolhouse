/**
 * Предзагружает изображения в браузер.
 * Вызывает decode() для каждого URL, чтобы они попали в кэш.
 */
export function preloadImages(urls: string[]): void {
  urls.forEach(url => {
    const img = new Image()
    img.src = url
    img.decode().catch(() => {})
  })
}

/**
 * Загружает и декодирует все изображения, чтобы к моменту отрисовки экрана
 * они уже лежали в кэше браузера.
 * Дубликаты и пустые значения пропускаются, ошибка отдельной картинки не
 * мешает остальным — в худшем случае она покажется заглушкой.
 * @param urls - список URL изображений
 * @returns Promise, который разрешается после загрузки всех картинок
 */
export function preloadImagesAll(urls: string[]): Promise<void> {
  const unique = [...new Set(urls.filter(Boolean))]
  return Promise.all(
    unique.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image()
          img.onload = () => resolve()
          img.onerror = () => resolve()
          img.src = url
        }),
    ),
  ).then(() => undefined)
}
