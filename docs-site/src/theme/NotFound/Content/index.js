import Link from '@docusaurus/Link'
import Heading from '@theme/Heading'

export default function NotFoundContent() {
  return (
    <main className="container dc-404">
      <p className="dc-eyebrow">404 · Off the board</p>
      <Heading as="h1">Bounce out</Heading>
      <p>This page doesn't exist, or it moved. Try the search, or start from the top.</p>
      <div className="dc-ctas" style={{ justifyContent: 'center' }}>
        <Link className="button button--primary" to="/">
          Docs home
        </Link>
        <Link className="button button--secondary" to="/faq">
          FAQ
        </Link>
      </div>
    </main>
  )
}
