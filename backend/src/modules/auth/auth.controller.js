export function createAuthController(authService, { cookieName, cookieOptions }) {
  async function register(req, res) {
    await authService.register(req.body)
    res.status(201).json({ message: 'Account created.' })
  }

  async function login(req, res) {
    const { token, expiresAt, user } = await authService.login(req.body, req.get('cookie'))
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: expiresAt.getTime() - Date.now() })
    res.json({ user })
  }

  async function logout(req, res) {
    await authService.revokeSession(req.get('cookie'))
    res.clearCookie(cookieName, cookieOptions)
    res.sendStatus(204)
  }

  function session(req, res) {
    res.json({ user: req.user })
  }

  return { register, login, logout, session }
}

