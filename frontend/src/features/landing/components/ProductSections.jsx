import { Bell, CheckCircle2, CloudUpload, FolderTree, Link2, LockKeyhole, ShieldCheck, Sparkles, UserRoundPlus } from 'lucide-react'
import { createElement } from 'react'
import { SectionHead } from './section-head'

const steps = [
  { Icon: UserRoundPlus, title: 'Create your account', text: 'Sign up with your email and sign in to your private account.' },
  { Icon: CloudUpload, title: 'Upload a file', text: 'Choose or drop a file and watch it transfer directly to cloud storage.' },
  { Icon: CheckCircle2, title: 'Verify your upload', text: 'CloudVault checks that the stored file matches the size and type you selected.' },
]

const security = [
  'Authenticated file access',
  'Private Amazon S3 storage',
  'Temporary presigned upload URLs',
  'Server-side file ownership checks',
  'Upload size and type verification',
  'Storage quota enforcement',
]

const roadmap = [
  { Icon: Bell, title: 'Email notifications', text: 'Get an email when your files change.', status: 'Planned' },
  { Icon: FolderTree, title: 'File organization', text: 'Group related files in folders.', status: 'Planned' },
  { Icon: Link2, title: 'File sharing', text: 'Give others access to selected files.', status: 'Future idea' },
  { Icon: Sparkles, title: 'Intelligent automation', text: 'Automate routine tasks around your files.', status: 'Future idea' },
]

export function HowItWorks() {
  return (
    <section className="vault-section" id="how-it-works" aria-labelledby="how-title">
      <SectionHead title="How it works" id="how-title">
        Three steps from your first sign-in to a verified upload.
      </SectionHead>
      <ol className="vault-step-grid">
        {steps.map(({ Icon: icon, title, text }) => (
          <li className="vault-step" key={title}>
            {createElement(icon, { size: 22, 'aria-hidden': true })}
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function SecuritySection() {
  return (
    <section className="vault-section" id="security" aria-labelledby="security-title">
      <div className="vault-security">
        <div>
          <ShieldCheck size={32} aria-hidden="true" />
          <h2 id="security-title">Private by design.</h2>
          <p>CloudVault checks who owns a file and verifies each upload before it marks it complete.</p>
        </div>
        <ul>
          {security.map((item) => <li key={item}><LockKeyhole size={15} aria-hidden="true" />{item}</li>)}
        </ul>
      </div>
    </section>
  )
}

export function UpcomingFeatures() {
  return (
    <section className="vault-section" id="roadmap" aria-labelledby="roadmap-title">
      <SectionHead title="What’s next" id="roadmap-title">
        Planned updates and ideas for the future of CloudVault.
      </SectionHead>
      <ul className="vault-roadmap-grid">
        {roadmap.map(({ Icon: icon, title, text, status }) => (
          <li key={title}>
            <div>{createElement(icon, { size: 20, 'aria-hidden': true })}<small>{status}</small></div>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
