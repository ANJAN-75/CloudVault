import AuthLayout from './components/AuthLayout'
import AccountPage from './pages/AccountPage'
import LoginPage from './pages/LoginPage'
import LogoutPage from './pages/LogoutPage'
import RegisterPage from './pages/RegisterPage'
import './auth.css'

const pages = { '/login': LoginPage, '/register': RegisterPage, '/logout': LogoutPage }

export default function Auth() {
  const path = window.location.pathname.replace(/\/$/, '')
  const Page = pages[path] ?? AccountPage

  return <AuthLayout><Page /></AuthLayout>
}
