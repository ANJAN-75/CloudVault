import { FolderClosed, HardDrive, LogOut, UploadCloud } from 'lucide-react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement, useState } from 'react'
import { Link } from 'react-router'
import SessionGate from '../../../auth/components/SessionGate'
import Wordmark from '../../../components/Wordmark'
import ThemeToggle from '../../../components/theme/ThemeToggle.jsx'
import { Button } from '../../../components/ui/button'
import { Card } from '../../../components/ui/card'
import { StatusMessage } from '../../../components/ui/status-message'
import { useHasScrolled } from '../../../hooks/useHasScrolled.js'
import FileList from '../../files/components/FileList'
import FileUpload from '../../files/components/FileUpload'
import { useFileList } from '../../files/hooks/useFileList.js'
import StorageOverview from '../components/StorageOverview.jsx'
import UserProfile from '../components/UserProfile'
import { useStorageQuota } from '../hooks/useStorageQuota.js'
import '../dashboard.css'

export default function DashboardPage() {
  const [queryClient] = useState(() => new QueryClient())

  return (
    <div className="dashboard">
      <SessionGate renderError={(message, retry) => (
        <main className="dashboard-container dashboard-session">
          <Wordmark />
          <StatusMessage tone="error">{message}</StatusMessage>
          <Button variant="outline" onClick={retry}>Retry session check</Button>
        </main>
      )}>
        {(user) => (
          <QueryClientProvider client={queryClient}>
            <DashboardContent user={user} />
          </QueryClientProvider>
        )}
      </SessionGate>
    </div>
  )
}

function DashboardContent({ user }) {
  const scrolled = useHasScrolled()
  const { query, refreshFiles } = useFileList(user.id)
  const { query: quotaQuery, refreshQuota } = useStorageQuota(user.id)
  const name = user.name?.trim()
  const firstName = name?.split(/\s+/u)[0]

  function refreshFileData() {
    return Promise.all([refreshFiles(), refreshQuota()])
  }

  return (
    <>
      <header className="vault-sticky-header" data-scrolled={scrolled}>
        <div className="dashboard-container dashboard-header-inner">
          <Wordmark />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild variant="outline" iconRight={<LogOut aria-hidden="true" />} className="min-h-11">
              <Link to="/logout">Log out</Link>
            </Button>
          </div>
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
              <FileUpload onUploadConfirmed={refreshFileData} onQuotaChanged={refreshQuota} />
            </div>
          </DashboardCard>
          <DashboardCard title="Storage overview" icon={HardDrive}>
            <StorageOverview query={quotaQuery} />
          </DashboardCard>
          <DashboardCard title="My files" icon={FolderClosed} className="col-span-full">
            <FileList query={query} onDeleted={refreshFileData} />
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
