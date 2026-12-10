import { ArrowUpRight, Cloud, CloudUpload, Gauge, LockKeyhole, ScanLine, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/button'
import Wordmark from '../../../components/Wordmark'
import { CtaPanel } from '../components/cta-panel'
import DashboardPreview from '../components/DashboardPreview'
import { FeatureBento } from '../components/feature-bento'
import { Footer } from '../components/footer'
import { Hero } from '../components/hero'
import { Navbar } from '../components/navbar'
import { HowItWorks, SecuritySection, UpcomingFeatures } from '../components/ProductSections'
import { SectionHead } from '../components/section-head'
import '../sections.css'

const productLinks = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Security', href: '#security' },
]

const getStarted = { label: 'Get started', href: '/register' }
const signIn = { label: 'Sign in', href: '/login' }

const features = [
  { Icon: Cloud, title: 'Secure cloud storage', description: 'Store uploaded files in a private Amazon S3 bucket.' },
  { Icon: CloudUpload, title: 'Direct-to-cloud uploads', description: 'Your browser sends the file straight to cloud storage using a temporary link.' },
  { Icon: LockKeyhole, title: 'Private file access', description: 'File requests require a valid session, and the API checks who owns each file.' },
  { Icon: Gauge, title: 'Storage limits', description: 'Each upload reserves space against your account’s storage limit before it starts.' },
  { Icon: ScanLine, title: 'Live upload progress', description: 'See how much of your file has transferred as it uploads.' },
  { Icon: ShieldCheck, title: 'Verified uploads', description: 'CloudVault checks the stored file’s size and declared type before marking it complete.' },
]

const footerSections = [
  { title: 'Product', links: [...productLinks, { label: 'Roadmap', href: '#roadmap' }] },
  { title: 'Account', links: [signIn, getStarted] },
]

function HeaderActions() {
  return (
    <>
      <Link className="vault-sign-in" to={signIn.href}>{signIn.label}</Link>
      <Button asChild variant="outline" iconRight={<ArrowUpRight aria-hidden="true" />}>
        <Link to={getStarted.href}>{getStarted.label}</Link>
      </Button>
    </>
  )
}

export default function LandingPage() {
  return (
    <div className="vault-landing">
      <a className="vault-skip-link" href="#main-content">Skip to content</a>
      <Navbar logo={<Wordmark />} groups={productLinks} actions={<HeaderActions />} />
      <main id="main-content" tabIndex={-1}>
        <Hero
          title={<><span className="vault-hero-title">Your files. Securely stored.</span>{' '}<span className="vault-hero-highlight">Effortlessly managed.</span></>}
          primary={getStarted}
          secondary={{ label: 'Explore features', href: '#features' }}
          media={<DashboardPreview />}
        >
          Upload directly to private cloud storage, track your progress, and know when your file has been verified.
        </Hero>
        <section className="vault-section" id="features" aria-labelledby="features-title">
          <SectionHead title="Built for secure uploads" id="features-title">
            See each step, from choosing a file to confirming it in storage.
          </SectionHead>
          <FeatureBento features={features} />
        </section>
        <HowItWorks />
        <SecuritySection />
        <UpcomingFeatures />
        <CtaPanel className="vault-section" heading="Give your files a better home." action={getStarted} />
      </main>
      <Footer className="vault-footer" logo={<Wordmark />} owner="CloudVault" sections={footerSections} />
    </div>
  )
}
