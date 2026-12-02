import React, { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  LayoutDashboard,
  Map,
  BookMarked,
  CalendarDays,
  BookOpen,
  FlaskConical,
  ClipboardCheck,
  HelpCircle,
  Award,
  Archive,
  BarChart3,
  HardDriveDownload,
  Settings,
  ShieldCheck,
  Menu,
  X,
  LogOut,
  User as UserIcon
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { ProfileSettingsProvider } from '../../contexts/ProfileSettingsContext'

interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const navItems: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/roadmap', label: 'Roadmap', icon: Map },
  { to: '/library', label: 'Learning Library', icon: BookMarked },
  { to: '/planner', label: 'Study Planner', icon: CalendarDays },
  { to: '/journal', label: 'Learning Journal', icon: BookOpen },
  { to: '/labs', label: 'Lab Records', icon: FlaskConical },
  { to: '/reviews', label: 'Review System', icon: ClipboardCheck },
  { to: '/quizzes', label: 'Quiz Bank', icon: HelpCircle },
  { to: '/skills', label: 'Skill Tracker', icon: Award },
  { to: '/evidence', label: 'Evidence Vault', icon: Archive },
  { to: '/reports', label: 'Progress Reports', icon: BarChart3 },
  { to: '/backup', label: 'Backup & Restore', icon: HardDriveDownload },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export const AppLayout: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { user, signOut } = useAuth()

  const handleLogout = async () => {
    await signOut()
  }

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans">
      {/* Sidebar Desktop */}
      <aside className="hidden md:flex md:w-64 flex-col bg-slate-900 border-r border-slate-800">
        <div className="p-4 border-b border-slate-800 flex items-center space-x-3">
          <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg border border-emerald-500/20">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-wide text-white uppercase">OT Tracker</h1>
            <p className="text-xs text-slate-400 font-mono">Cybersecurity 24m</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 mr-3 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        {/* User Card & Logout Button */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center space-x-2 px-2 py-1 text-xs text-slate-400 truncate">
            <UserIcon className="w-4 h-4 shrink-0 text-slate-500" />
            <span className="truncate" title={user?.email || 'Người học'}>
              {user?.email || 'Chưa đăng nhập'}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 mr-2" />
            Đăng xuất
          </button>
        </div>
      </aside>

      {/* Mobile Menu Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Mobile Drawer */}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 border-r border-slate-800 transform transition-transform duration-200 ease-in-out md:hidden flex flex-col ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <span className="font-semibold text-white">OT Tracker</span>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                    isActive
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 mr-3 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center space-x-2 px-2 py-1 text-xs text-slate-400 truncate">
            <UserIcon className="w-4 h-4 shrink-0 text-slate-500" />
            <span className="truncate">{user?.email || 'Chưa đăng nhập'}</span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 mr-2" />
            Đăng xuất
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar on Mobile */}
        <header className="md:hidden flex items-center justify-between p-4 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
            <span className="font-semibold text-white">OT Learning Tracker</span>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-slate-950">
          <ProfileSettingsProvider>
            <Outlet />
          </ProfileSettingsProvider>
        </main>
      </div>
    </div>
  )
}
