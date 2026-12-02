import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { AppLayout } from './components/layout/AppLayout'
import { DashboardPage } from './pages/DashboardPage'
import { RoadmapPage } from './pages/RoadmapPage'
import { LearningLibraryPage } from './pages/LearningLibraryPage'
import { StudyPlannerPage } from './pages/StudyPlannerPage'
import { JournalPage } from './pages/JournalPage'
import { LabsPage } from './pages/LabsPage'
import { ReviewsPage } from './pages/ReviewsPage'
import { QuizBankPage } from './pages/QuizBankPage'
import { SkillsPage } from './pages/SkillsPage'
import { EvidencePage } from './pages/EvidencePage'
import { ReportsPage } from './pages/ReportsPage'
import { BackupPage } from './pages/BackupPage'
import { SettingsPage } from './pages/SettingsPage'
import { LoginPage } from './pages/LoginPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Các tuyến xác thực công khai */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Toàn bộ 11 module nghiệp vụ được bảo vệ bởi ProtectedRoute */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="roadmap" element={<RoadmapPage />} />
              <Route path="library" element={<LearningLibraryPage />} />
              <Route path="planner" element={<StudyPlannerPage />} />
              <Route path="journal" element={<JournalPage />} />
              <Route path="labs" element={<LabsPage />} />
              <Route path="reviews" element={<ReviewsPage />} />
              <Route path="quizzes" element={<QuizBankPage />} />
              <Route path="skills" element={<SkillsPage />} />
              <Route path="evidence" element={<EvidencePage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="backup" element={<BackupPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Route>

          {/* Chuyển hướng các đường dẫn không tồn tại */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
