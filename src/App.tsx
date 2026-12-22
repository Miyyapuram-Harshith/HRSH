import { useEffect, Suspense, lazy } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { usePlayerStore } from './stores/playerStore';
import { PageMetadata } from './components/shared/PageMetadata';
import { AppShell } from './components/layout/AppShell';
import { Onboarding } from './components/shared/Onboarding';
import { AchievementToast } from './components/shared/AchievementToast';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

// Lazy-loaded pages
const Home = lazy(() => import('./pages/Home'));
const Games = lazy(() => import('./pages/Games'));
const GamePage = lazy(() => import('./pages/GamePage'));
const Multiplayer = lazy(() => import('./pages/Multiplayer'));
const CreateRoom = lazy(() => import('./pages/multiplayer/CreateRoom'));
const RoomLobby = lazy(() => import('./pages/multiplayer/RoomLobby'));
const Challenges = lazy(() => import('./pages/Challenges'));
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const Profile = lazy(() => import('./pages/Profile'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Terms = lazy(() => import('./pages/Terms'));
const Accessibility = lazy(() => import('./pages/Accessibility'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-hrsh-accent border-t-transparent rounded-full animate-spin" />
        <span className="text-text-muted text-sm">Loading...</span>
      </div>
    </div>
  );
}

export default function App() {
  const { initialize, showOnboarding, isLoading, setPendingDestination } = usePlayerStore();
  const location = useLocation();

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    // If arriving at a specific route (like /room/XYZ) while needing onboarding, preserve it
    if (showOnboarding && location.pathname && location.pathname !== '/') {
      setPendingDestination(`${location.pathname}${location.search}`);
    }
  }, [showOnboarding, location.pathname, location.search, setPendingDestination]);

  return (
    <ErrorBoundary>
      <PageMetadata />
      {isLoading ? (
        <div className="flex items-center justify-center min-h-screen bg-surface-base">
          <div className="flex flex-col items-center gap-4 animate-[fade-in_0.3s_ease-out]">
            <h1 className="text-4xl font-black tracking-tighter gradient-text">HRSH</h1>
            <div className="w-8 h-8 border-2 border-hrsh-accent border-t-transparent rounded-full animate-spin" />
          </div>
        </div>
      ) : showOnboarding && !['/privacy','/terms','/about','/accessibility','/contact'].includes(location.pathname) ? (
        <Onboarding />
      ) : (
        <>
          <AppShell>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/games" element={<Games />} />
                <Route path="/games/:slug" element={<GamePage />} />
                <Route path="/multiplayer" element={<Multiplayer />} />
                <Route path="/room/create" element={<CreateRoom />} />
                <Route path="/room/:roomId" element={<RoomLobby />} />
                <Route path="/challenges" element={<Challenges />} />
                <Route path="/leaderboard" element={<Leaderboard />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/about" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/terms" element={<Terms />} />
                <Route path="/accessibility" element={<Accessibility />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AppShell>
          <AchievementToast />
        </>
      )}
    </ErrorBoundary>
  );
}

