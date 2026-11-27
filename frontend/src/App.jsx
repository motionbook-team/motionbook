import { useEffect } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router";
import StatusView from "./components/errors/StatusView.jsx";
import PageErrorBoundary from "./components/errors/PageErrorBoundary.jsx";
import { AppProvider } from "./context/AppContext.jsx";
import AuthProvider from "./context/AuthProvider.jsx";
import ExpertQualificationProvider from "./context/ExpertQualificationProvider.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import MemberGate from "./components/members/MemberGate.jsx";
import RoleAccountPage from "./pages/RoleAccountPage.jsx";
import AdminMembersPage from "./pages/AdminMembersPage.jsx";
import AdminMemberDetailPage from "./pages/AdminMemberDetailPage.jsx";
import {
  AdminExpertApplicationDetailPage,
  AdminExpertApplicationsPage,
} from "./pages/AdminExpertApplicationsPage.jsx";
import SiteHeader from "./components/layout/SiteHeader.jsx";
import DevPreviewDock from "./components/layout/DevPreviewDock.jsx";
import SiteFooter from "./components/layout/SiteFooter.jsx";
import HomePage from "./pages/HomePage.jsx";
import LibraryPage from "./pages/LibraryPage.jsx";
import ReferenceDetailPage from "./pages/ReferenceDetailPage.jsx";
import ComparePage from "./pages/ComparePage.jsx";
import ExerciseDetailPage from "./pages/ExerciseDetailPage.jsx";
import StudioPage from "./pages/StudioPage.jsx";
import StudioPushupLabPage from "./pages/StudioPushupLabPage.jsx";
import StudioEngineReport from "./pages/StudioEngineReport.jsx";
import { getPageTitle } from "./services/pageTitles.js";
import ReportPage from "./pages/ReportPage.jsx";
import ExpertsPage from "./pages/ExpertsPage.jsx";
import ExpertDetailPage from "./pages/ExpertDetailPage.jsx";
import ExpertManagePage from "./pages/ExpertManagePage.jsx";
import SalesPanel from "./pages/SalesPanel.jsx";
import PackageDetailPage from "./pages/PackageDetailPage.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";
import MyPage from "./pages/MyPage.jsx";
import {
  expertApplicationsPath,
  expertProfileEditorPath,
} from "./pages/memberNavigation.js";
import MockCheckoutPage from "./pages/MockCheckoutPage.jsx";
import KakaoPaymentPage from "./pages/KakaoPaymentPage.jsx";
import "./App.css";
import "./CameraUpload.css";

/**
 * 앱 조립 지점: 공통 레이아웃과 URL별 페이지를 연결합니다.
 * 각 페이지 구현은 pages/에 있으므로 App.jsx는 화면 추가 시에만 수정합니다.
 * 현재 역할 전환은 UI 시연이며 서버 인증에 따른 권한 제한은 아닙니다.
 */
export default function App() {
  const location = useLocation();

  useEffect(() => {
    document.title = getPageTitle(location.pathname, location.search);
  }, [location.pathname, location.search]);

  return (
    <AppProvider>
      <AuthProvider>
        <ExpertQualificationProvider>
          <SiteHeader />
          <DevPreviewDock />
          <PageErrorBoundary key={location.pathname}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route
                path="/login"
                element={<AuthPage key="login" mode="login" />}
              />
              <Route
                path="/signup"
                element={<AuthPage key="signup" mode="signup" />}
              />
              <Route
                path="/account"
                element={
                  <MemberGate>
                    <AccountPage />
                  </MemberGate>
                }
              />
              <Route
                path="/account/sales"
                element={
                  <MemberGate>
                    <main
                      className="shell commerce-page"
                      aria-label="판매 내역"
                    >
                      <SalesPanel />
                    </main>
                  </MemberGate>
                }
              />
              <Route
                path="/expert/account"
                element={
                  <MemberGate role="EXPERT">
                    <RoleAccountPage role="EXPERT" />
                  </MemberGate>
                }
              />
              <Route
                path="/admin/account"
                element={
                  <MemberGate role="ADMIN">
                    <RoleAccountPage role="ADMIN" />
                  </MemberGate>
                }
              />
              <Route
                path="/admin/members"
                element={
                  <MemberGate role="ADMIN">
                    <AdminMembersPage />
                  </MemberGate>
                }
              />
              <Route
                path="/admin/members/:memberId"
                element={
                  <MemberGate role="ADMIN">
                    <AdminMemberDetailPage />
                  </MemberGate>
                }
              />
              <Route
                path={expertApplicationsPath}
                element={
                  <MemberGate role="ADMIN">
                    <AdminExpertApplicationsPage />
                  </MemberGate>
                }
              />
              <Route
                path={expertApplicationsPath + "/:applicationId"}
                element={
                  <MemberGate role="ADMIN">
                    <AdminExpertApplicationDetailPage />
                  </MemberGate>
                }
              />
              <Route
                path="/payments/kakaopay/:orderId"
                element={<KakaoPaymentPage />}
              />
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/videos/:id" element={<ReferenceDetailPage />} />
              <Route
                path="/compare"
                element={<ComparePage key={location.search} />}
              />
              <Route
                path="/exercises/:exerciseId"
                element={<ExerciseDetailPage />}
              />
              <Route path="/studio" element={<StudioPage />} />
              {import.meta.env.DEV && (
                <>
                  <Route
                    path="/studio/pushup-lab"
                    element={<StudioPushupLabPage />}
                  />
                  <Route
                    path="/studio/pushup-report"
                    element={<StudioEngineReport />}
                  />
                </>
              )}
              <Route
                path="/precision"
                element={<Navigate to="/studio" replace />}
              />
              <Route path="/report" element={<ReportPage />} />
              <Route path="/experts" element={<ExpertsPage />} />
              <Route path="/experts/:expertId" element={<ExpertDetailPage />} />
              <Route
                path="/expert/manage"
                element={
                  <MemberGate role="EXPERT">
                    <ExpertManagePage />
                  </MemberGate>
                }
              />
              <Route
                path={expertProfileEditorPath}
                element={
                  <MemberGate role="EXPERT">
                    <ExpertManagePage initialSection="profile" />
                  </MemberGate>
                }
              />
              <Route path="/packages/:id" element={<PackageDetailPage />} />
              <Route
                path="/my-learning"
                element={
                  <MemberGate>
                    <Navigate to="/history?tab=learning" replace />
                  </MemberGate>
                }
              />
              <Route
                path="/admin"
                element={
                  <MemberGate role="ADMIN">
                    <AdminPage />
                  </MemberGate>
                }
              />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/mypage" element={<MyPage />} />
              <Route
                path="/checkout/:referenceId"
                element={<MockCheckoutPage />}
              />
              <Route path="*" element={<StatusView status={404} />} />
            </Routes>
          </PageErrorBoundary>
          <SiteFooter />
        </ExpertQualificationProvider>
      </AuthProvider>
    </AppProvider>
  );
}
