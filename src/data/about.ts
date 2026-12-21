export interface AboutRow {
  label: string
  value: string
}

export interface AboutIconLink {
  href: string
  icon: string
  alt: string
}

export interface AboutRowIcons {
  label: string
  icons: AboutIconLink[]
}

export type AboutRowOrIcons = AboutRow | AboutRowIcons

export const aboutRows: AboutRowOrIcons[] = [
  { label: 'Разработчик', value: 'Oreshkevich K.' },
  { label: 'Описание', value: 'Pet-проект, вдохновлённый реальной работой на складе.' },
  {
    label: 'Стэк',
    icons: [
      { href: 'https://vitejs.dev', icon: 'vite', alt: 'Vite' },
      { href: 'https://www.typescriptlang.org', icon: 'typeScript', alt: 'TypeScript' },
      { href: 'https://pixijs.com', icon: 'pixiJS', alt: 'PixiJS' },
    ],
  },
  {
    label: 'ИИ-ассистенты',
    icons: [
      { href: 'https://chat.openai.com', icon: 'chatGPT', alt: 'ChatGPT' },
      { href: 'https://www.deepseek.com', icon: 'deepSeek', alt: 'DeepSeek' },
      { href: 'https://chat.z.ai', icon: 'zAi', alt: 'Z.ai' },
      { href: 'https://chat.qwen.ai', icon: 'qwen', alt: 'Qwen' },
    ],
  },
  { label: 'Благодарности', value: 'Nikolaychikov P., Ivanov A., Zhuk V.' },
]
