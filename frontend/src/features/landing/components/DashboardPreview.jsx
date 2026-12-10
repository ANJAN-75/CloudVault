import { Archive, Check, Cloud, FileImage, FileText, HardDrive, UploadCloud } from 'lucide-react'
import { createElement } from 'react'
import { Progress } from '../../../components/ui/progress'

const recentFiles = [
  { name: 'Project brief.pdf', size: '2.4 MB', Icon: FileText },
  { name: 'Cover image.png', size: '1.8 MB', Icon: FileImage },
  { name: 'Meeting notes.txt', size: '14 KB', Icon: FileText },
]

export default function DashboardPreview() {
  return (
    <figure className="vault-preview" aria-labelledby="preview-caption">
      <figcaption className="vault-preview-bar" id="preview-caption">
        <span><Cloud size={18} aria-hidden="true" /> CloudVault workspace</span>
        <span className="vault-preview-label">Illustrative preview</span>
      </figcaption>
      <div className="vault-preview-grid">
        <div className="vault-preview-panel vault-preview-upload">
          <h2><UploadCloud size={17} aria-hidden="true" /> File upload</h2>
          <div className="vault-preview-drop">
            <UploadCloud size={24} aria-hidden="true" />
            <span>Drop a file here</span>
            <small>PDF, JPG, PNG or TXT · Up to 25 MiB</small>
          </div>
          <div className="vault-preview-file">
            <span><FileText size={16} aria-hidden="true" /> Workspace guide.pdf</span>
            <strong>68%</strong>
          </div>
          <Progress value={68} aria-label="Example upload progress" />
        </div>
        <div className="vault-preview-storage">
          <div className="vault-preview-panel">
            <h2><HardDrive size={17} aria-hidden="true" /> Storage usage</h2>
            <p className="vault-preview-usage"><strong>320 MiB</strong> / 1 GiB</p>
            <Progress value={31} aria-label="Example storage used" />
          </div>
          <div className="vault-preview-panel">
            <h2><Archive size={17} aria-hidden="true" /> Recent files</h2>
            <ul className="vault-preview-list">
              {recentFiles.map(({ name, size, Icon: icon }) => (
                <li key={name}>
                  <span>{createElement(icon, { size: 15, 'aria-hidden': true })} {name}</span>
                  <small>{size}<Check size={14} aria-hidden="true" /></small>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </figure>
  )
}

