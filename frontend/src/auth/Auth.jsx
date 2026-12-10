import AuthLayout from './components/AuthLayout'
import AccountPage from './pages/AccountPage'
import LoginPage from './pages/LoginPage'
import LogoutPage from './pages/LogoutPage'
import RegisterPage from './pages/RegisterPage'
import UploadPage from '../features/files/pages/UploadPage'
import './auth.css'

const pages = {
  '/account': AccountPage,
  '/login': LoginPage,
  '/register': RegisterPage,
  '/logout': LogoutPage,
  '/files/upload': UploadPage,
}

export default function Auth() {
  const path = window.location.pathname.replace(/\/$/, '')
  const Page = pages[path] ?? AccountPage

  return <AuthLayout><Page /></AuthLayout>
}
