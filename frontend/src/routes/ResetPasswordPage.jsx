import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AuthApi } from '../lib/api.js'

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    if (!token) setError('Reset link is missing or invalid.')
  }, [token])

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      const res = await AuthApi.resetPassword(token, password)
      setSuccess(res.message)
      setTimeout(() => navigate('/login'), 2000)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <h1 className="title">Reset password</h1>
      <p className="subtitle">Choose a new password for your account.</p>
      <div className="card">
        <form onSubmit={onSubmit}>
          <div className="field">
            <label>New password</label>
            <input
              type="password"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!token || !!success}
              required
            />
          </div>
          <div className="field">
            <label>Confirm new password</label>
            <input
              type="password"
              placeholder="Re-enter new password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={!token || !!success}
              required
            />
          </div>
          {error && (
            <div className="badge status invalid" style={{ marginBottom: 12 }}>{error}</div>
          )}
          {success && (
            <div
              style={{
                marginBottom: 12,
                padding: 12,
                borderRadius: 8,
                background: '#ecfdf5',
                border: '1px solid #10b981',
                color: '#065f46',
                fontSize: 14,
              }}
            >
              {success} Redirecting to login…
            </div>
          )}
          <button className="btn" disabled={loading || !token || !!success}>
            {loading ? 'Resetting...' : 'Reset password'}
          </button>
        </form>
        <div style={{ marginTop: 16, fontSize: 14 }}>
          <a
            onClick={() => navigate('/login')}
            style={{ color: '#2563eb', cursor: 'pointer', textDecoration: 'underline' }}
          >
            Back to login
          </a>
        </div>
      </div>
    </div>
  )
}
