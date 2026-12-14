import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, ArrowLeftRight, Bell, Building2, ClipboardList, FileWarning,
  HandHeart, HeartPulse, LayoutDashboard, LogOut, MapPin, Menu, Pill, QrCode,
  ScanLine, ShieldAlert, ShieldCheck, Sparkles, Star, Timer, UserRound, Users, X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { authenticatedRequest } from '../api'
import '../styles/Sidebar.css'

const adminItems = [
  ['/admin', 'Admin Dashboard', LayoutDashboard],
  ['/safety/reviews', 'Safety Reviews', ShieldCheck],
  ['/admin/organizations', 'Organization Reviews', Building2],
  ['/admin/trust-reviews', 'Trust Reviews', Star],
  ['/admin/moderation', 'Abuse Moderation', ShieldAlert],
]

const sections = [
  { title: 'Main', items: [
    ['/dashboard', 'Dashboard', LayoutDashboard],
    ['/notifications', 'Notifications', Bell],
    ['/impact', 'Impact & Analytics', Activity],
  ] },
  { title: 'Medicine', items: [
    ['/medicines', 'My Medicines', Pill],
    ['/expiry', 'Expiry Management', Timer],
    ['/insights', 'Inventory Insights', Sparkles],
    ['/donations', 'Donations', HandHeart],
    ['/matches', 'Donation Matching', Sparkles],
    ['/requests', 'Medicine Requests', ArrowLeftRight],
    ['/reservations', 'Reservations', ClipboardList],
    ['/handovers', 'Donation Handovers', QrCode],
    ['/scanner', 'Scanner', ScanLine],
    ['/recalls', 'Recall Registry', ShieldAlert],
    ['/recall-alerts', 'Recall Alerts', Bell],
  ] },
  { title: 'Account', items: [
    ['/organization', 'Organization', Building2],
    ['/reports/mine', 'My Reports', FileWarning],
    ['/location', 'Location & Privacy', MapPin],
    ['/profile', 'Profile', UserRound],
  ] },
]

export function Sidebar() {
  const location = useLocation()
  const { logout, user } = useAuth()
  const navigate = useNavigate()
  const [notificationCount, setNotificationCount] = useState(null)
  const [notificationError, setNotificationError] = useState('')
  const [expanded, setExpanded] = useState(false)
  const toggleRef = useRef(null)

  useEffect(() => {
    if (!expanded) return
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setExpanded(false)
        toggleRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [expanded])

  useEffect(() => {
    let active = true
    let controller
    async function load() {
      controller?.abort()
      controller = new AbortController()
      try {
        const result = await authenticatedRequest('/notifications/unread-count', { signal: controller.signal })
        if (active) { setNotificationCount(result.unread); setNotificationError('') }
      } catch (error) {
        if (active && error.name !== 'AbortError') setNotificationError('Notification count unavailable')
      }
    }
    load()
    const timer = setInterval(load, 60000)
    const events = ['focus', 'notification-updated', 'request-updated', 'reservation-updated', 'request-notification-read', 'recall-alert-read']
    events.forEach((event) => window.addEventListener(event, load))
    return () => {
      active = false
      controller?.abort()
      clearInterval(timer)
      events.forEach((event) => window.removeEventListener(event, load))
    }
  }, [])

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  function renderItem([path, label, Icon]) {
    const active = location.pathname === path ||
      (['/medicines', '/donations', '/recalls'].includes(path) && location.pathname.startsWith(`${path}/`)) ||
      (path === '/reports/mine' && location.pathname.startsWith('/reports/')) ||
      (path.startsWith('/trust/users/') && location.pathname.startsWith('/trust/users/'))
    const text = path === '/notifications'
      ? notificationError ? `${label} (count unavailable)` : `${label}${notificationCount === null ? '' : ` (${notificationCount})`}`
      : label

    return (
      <Link key={path} to={path} className={`nav-item${active ? ' active' : ''}`}
        aria-label={text} aria-current={active ? 'page' : undefined} title={text}
        onClick={() => setExpanded(false)}>
        <Icon className="nav-icon" size={19} strokeWidth={1.7} aria-hidden="true" />
        <span className="nav-label">{text}</span>
      </Link>
    )
  }

  return (
    <aside className={`sidebar${expanded ? ' sidebar-expanded' : ''}`}>
      <div className="sidebar-header">
        <Link to="/dashboard" className="sidebar-logo" aria-label="MediCycle dashboard" onClick={() => setExpanded(false)}>
          <span className="sidebar-logo-mark"><HeartPulse size={21} aria-hidden="true" /></span>
          <span className="sidebar-brand">MediCycle<span>.</span></span>
        </Link>
        <button ref={toggleRef} type="button" className="sidebar-toggle"
          aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
          aria-expanded={expanded} aria-controls="sidebar-navigation" onClick={() => setExpanded((value) => !value)}>
          {expanded ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      <nav id="sidebar-navigation" className="sidebar-nav" aria-label="Main navigation">
        {['ADMIN', 'SUPERADMIN'].includes(user?.role) && (
          <div className="nav-section">
            <h3 className="nav-title">Administration</h3>
            {adminItems.map(renderItem)}
          </div>
        )}
        {sections.map((section) => (
          <div className="nav-section" key={section.title}>
            <h3 className="nav-title">{section.title}</h3>
            {section.items.map(renderItem)}
            {section.title === 'Account' && user?.id &&
              renderItem([`/trust/users/${user.id}`, 'My Trust Profile', Users])}
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        <button type="button" className="sidebar-logout" onClick={handleLogout} aria-label="Logout" title="Logout">
          <LogOut className="nav-icon" size={19} strokeWidth={1.7} aria-hidden="true" />
          <span className="nav-label">Logout</span>
        </button>
      </div>
    </aside>
  )
}
