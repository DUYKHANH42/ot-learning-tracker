import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { DashboardPage } from './pages/DashboardPage'
import { RoadmapPage } from './pages/RoadmapPage'
import { StudyPlannerPage } from './pages/StudyPlannerPage'
import { JournalPage } from './pages/JournalPage'
import { LabsPage } from './pages/LabsPage'
import { ReviewsPage } from './pages/ReviewsPage'
import { SkillsPage } from './pages/SkillsPage'
import { EvidencePage } from './pages/EvidencePage'
import { ReportsPage } from './pages/ReportsPage'
import { BackupPage } from './pages/BackupPage'
import { SettingsPage } from './pages/SettingsPage'
import { LoginPage } from './pages/LoginPage'

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="roadmap" element={<RoadmapPage />} />
          <Route path="planner" element={<StudyPlannerPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="labs" element={<LabsPage />} />
          <Route path="reviews" element={<ReviewsPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="evidence" element={<EvidencePage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="backup" element={<BackupPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
