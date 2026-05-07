import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AuthApi } from '../lib/api.js'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function onSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const res = await AuthApi.forgotPassword(email.trim().toLowerCase())
      setMessage(res.message)
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <h1 className="title">Forgot password</h1>
      <p className="subtitle">Enter your email and we'll send you a reset link.</p>
      <div className="card">
        <form onSubmit={onSubmit}>
          <div className="field">
            <label>Email</label>
            <input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error && (
            <div className="badge status invalid" style={{ marginBottom: 12 }}>{error}</div>
          )}
          {message && (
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
              {message}
            </div>
          )}
          <button className="btn" disabled={loading || !email}>
            {loading ? 'Sending...' : 'Send reset link'}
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
