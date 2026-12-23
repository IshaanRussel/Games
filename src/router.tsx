import { lazy, Suspense } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { AppLayout } from './features/shell/AppLayout';
import { AuthedRoute } from './features/auth/AuthedRoute';
import { Spinner } from './ui/Spinner';

/* Everything is lazy, Play included — the grid pulls query-core which
   must stay off the first paint (§15 ≤120 KB). */
const Play = lazy(() =>
  import('./features/play/Play').then((m) => ({ default: m.Play }))
);

/* Everything past the Play shell is lazy — including the auth screens,
   which keeps zod and the signup/avatar code off the first paint. */
const SignIn = lazy(() => import('./features/auth/SignIn'));
const SignUp = lazy(() => import('./features/auth/SignUp'));
const Reset = lazy(() => import('./features/auth/Reset'));
const Friends = lazy(() => import('./features/friends/Friends'));
const FriendPage = lazy(() => import('./features/friends/FriendPage'));
const Chat = lazy(() => import('./features/chat/Thread'));
const ChatHome = lazy(() => import('./features/chat/ChatHome'));
const Profile = lazy(() => import('./features/profile/Profile'));

/* Phase 2: game hub, matchmaking, solo, match. All full-screen with
   their own skin; they live OUTSIDE AppLayout (§6: no app chrome in a
   game). Play grid + hub shell stay inside. */
const GameHub = lazy(() =>
  import('./features/play/Play').then((m) => ({ default: m.GameHub }))
);
const Matchmaking = lazy(() =>
  import('./features/match/Matchmaking').then((m) => ({ default: m.Matchmaking }))
);
const SoloScreen = lazy(() =>
  import('./features/match/SoloScreen').then((m) => ({ default: m.SoloScreen }))
);
const MatchScreen = lazy(() =>
  import('./features/match/MatchScreen').then((m) => ({ default: m.MatchScreen }))
);

function ScrollTop() {
  useLocation();
  if (typeof window !== 'undefined') {
    window.scrollTo(0, 0);
  }
  return null; // keep route changes side-effect-only; rendering pathname leaked into the page
}

export function Router() {
  return (
    <HashRouter>
      <ScrollTop />
      <Routes>
        <Route element={<AppLayout />}>
          <Route
            path="/"
            element={
              <AuthedRoute>
                <Suspense fallback={<Load />}>
                  <Play />
                </Suspense>
              </AuthedRoute>
            }
          />
          <Route
            path="/friends"
            element={
              <AuthedRoute>
                <Suspense fallback={<Load />}>
                  <Friends />
                </Suspense>
              </AuthedRoute>
            }
          />
          <Route
            path="/friends/:username"
            element={
              <AuthedRoute>
                <Suspense fallback={<Load />}>
                  <FriendPage />
                </Suspense>
              </AuthedRoute>
            }
          />
          <Route
            path="/chat"
            element={
              <AuthedRoute>
                <Suspense fallback={<Load />}>
                  <ChatHome />
                </Suspense>
              </AuthedRoute>
            }
          />
          <Route
            path="/chat/:threadId"
            element={
              <AuthedRoute>
                <Suspense fallback={<Load />}>
                  <Chat />
                </Suspense>
              </AuthedRoute>
            }
          />
          <Route
            path="/me"
            element={
              <AuthedRoute>
                <Suspense fallback={<Load />}>
                  <Profile />
                </Suspense>
              </AuthedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
        <Route
          path="/sign-in"
          element={
            <Suspense fallback={<Load />}>
              <SignIn />
            </Suspense>
          }
        />
        <Route
          path="/sign-up"
          element={
            <Suspense fallback={<Load />}>
              <SignUp />
            </Suspense>
          }
        />
        <Route
          path="/reset"
          element={
            <Suspense fallback={<Load />}>
              <Reset />
            </Suspense>
          }
        />
        {/* Keep the app navigation available while playing and chatting. */}
        <Route element={<AppLayout />}>
        <Route
          path="/play/:gameId"
          element={
            <AuthedRoute>
              <Suspense fallback={<Load />}>
                <GameHub />
              </Suspense>
            </AuthedRoute>
          }
        />
        <Route
          path="/play/:gameId/random"
          element={
            <AuthedRoute>
              <Suspense fallback={<Load />}>
                <Matchmaking />
              </Suspense>
            </AuthedRoute>
          }
        />
        <Route
          path="/solo/:gameId"
          element={
            <AuthedRoute>
              <Suspense fallback={<Load />}>
                <SoloScreen />
              </Suspense>
            </AuthedRoute>
          }
        />
        <Route
          path="/match/:id"
          element={
            <AuthedRoute>
              <Suspense fallback={<Load />}>
                <MatchScreen />
              </Suspense>
            </AuthedRoute>
          }
        />
        </Route>
      </Routes>
    </HashRouter>
  );
}

function Load() {
  return (
    <div className="page-load">
      <Spinner size={28} />
    </div>
  );
}
