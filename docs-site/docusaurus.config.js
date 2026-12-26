import prism from './src/prism.js'

const repo = 'https://github.com/W3D3/dartcade'

export default {
  title: 'Dartcade docs',
  tagline: 'Your dartboard, turned arcade.',
  favicon: 'img/favicon.svg',
  url: 'https://docs.dartca.de',
  baseUrl: '/',
  trailingSlash: false,
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  markdown: { hooks: { onBrokenMarkdownLinks: 'throw', onBrokenMarkdownImages: 'throw' } },
  i18n: { defaultLocale: 'en', locales: ['en'] },
  presets: [
    [
      'classic',
      {
        docs: {
          routeBasePath: '/',
          sidebarPath: './sidebars.js',
          editUrl: `${repo}/edit/main/docs-site/`,
        },
        blog: false,
        theme: { customCss: './src/css/custom.css' },
      },
    ],
  ],
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      { hashed: true, docsRouteBasePath: '/', indexBlog: false, highlightSearchTermsOnTargetPage: true },
    ],
  ],
  themeConfig: {
    image: 'img/social.png',
    colorMode: { defaultMode: 'dark', disableSwitch: true, respectPrefersColorScheme: false },
    navbar: {
      title: 'Dartcade',
      logo: { alt: 'Dartcade', src: 'img/logo.svg' },
      items: [
        { to: '/getting-started', label: 'Play', position: 'left' },
        { to: '/bridge', label: 'Your board', position: 'left' },
        { to: '/game-modes', label: 'Game modes', position: 'left' },
        { to: '/self-hosting', label: 'Self-hosting', position: 'left' },
        { href: 'https://play.dartca.de/', label: 'Open the app', position: 'right' },
        { href: repo, label: 'GitHub', position: 'right' },
      ],
    },
    footer: {
      links: [
        {
          title: 'Docs',
          items: [
            { label: 'Getting started', to: '/getting-started' },
            { label: 'Pair your board', to: '/bridge' },
            { label: 'FAQ', to: '/faq' },
          ],
        },
        {
          title: 'Dartcade',
          items: [
            { label: 'dartca.de', href: 'https://dartca.de/' },
            { label: 'Play', href: 'https://play.dartca.de/' },
            { label: 'Releases', href: `${repo}/releases` },
          ],
        },
      ],
      copyright:
        'Autodarts is a trademark of its owner. Dartcade is an independent project and is not affiliated with Autodarts. WLED is an open-source project.',
    },
    prism: { theme: prism, darkTheme: prism, additionalLanguages: ['bash', 'powershell', 'yaml', 'toml', 'nginx'] },
    tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
  },
}
