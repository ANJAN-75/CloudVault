import { FolderClosed, HardDrive, LogOut, UploadCloud } from 'lucide-react'
import { createElement } from 'react'
import { Link } from 'react-router'
import SessionGate from '../../../auth/components/SessionGate'
import Wordmark from '../../../components/Wordmark'
import { Button } from '../../../components/ui/button'
import { Card } from '../../../components/ui/card'
import { StatusMessage } from '../../../components/ui/status-message'
import FileList from '../../files/components/FileList'
import FileUpload from '../../files/components/FileUpload'
import { useFileList } from '../../files/hooks/useFileList.js'
import UserProfile from '../components/UserProfile'
import '../dashboard.css'

export default function DashboardPage() {
  return (
    <div className="dashboard">
      <SessionGate renderError={(message, retry) => (
        <main className="dashboard-container dashboard-session">
          <Wordmark />
          <StatusMessage tone="error">{message}</StatusMessage>
          <Button variant="outline" onClick={retry}>Retry session check</Button>
        </main>
      )}>
        {(user) => <DashboardContent user={user} />}
      </SessionGate>
    </div>
  )
}

function DashboardContent({ user }) {
  const { query, refreshFiles, refreshAfterDeletion } = useFileList(user.id)
  const name = user.name?.trim()
  const firstName = name?.split(/\s+/u)[0]

  return (
    <>
      <header className="dashboard-header">
        <div className="dashboard-container dashboard-header-inner">
          <Wordmark />
          <Button asChild variant="outline" iconRight={<LogOut aria-hidden="true" />} className="min-h-11">
            <Link to="/logout">Log out</Link>
          </Button>
        </div>
      </header>
      <main className="dashboard-container dashboard-main">
        <section className="dashboard-welcome vault-grid" aria-labelledby="dashboard-title">
          <h1 id="dashboard-title">
            Welcome{firstName ? <>, <span>{firstName}</span></> : null}
          </h1>
          <UserProfile name={name} email={user.email} />
        </section>
        <div className="dashboard-sections">
          <DashboardCard title="File upload" icon={UploadCloud}>
            <div className="w-full min-w-0">
              <FileUpload onUploadConfirmed={refreshFiles} />
            </div>
          </DashboardCard>
          <DashboardCard title="Storage overview" icon={HardDrive}>
            <p>Storage usage is coming soon.</p>
          </DashboardCard>
          <DashboardCard title="My files" icon={FolderClosed} className="col-span-full">
            <FileList query={query} onDeleted={refreshAfterDeletion} />
          </DashboardCard>
        </div>
      </main>
    </>
  )
}

function DashboardCard({ title, icon, children, className = '' }) {
  return (
    <Card as="section" aria-label={title} className={`dashboard-card ${className}`}>
      {createElement(icon, { className: 'dashboard-card-icon', size: 19, 'aria-hidden': true })}
      <h2>{title}</h2>
      {children}
    </Card>
  )
}
