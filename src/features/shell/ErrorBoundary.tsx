/* ErrorBoundary — the seatbelt. Any render/effect error below the router
   used to unmount the whole React tree and leave a black page that only
   a manual reload could recover from. React error boundaries DO catch
   errors thrown during render and inside useEffect bodies, so one
   boundary at the app root turns every future crash into a readable
   screen with a Reload button instead. Event-handler and async errors
   are not caught (React rule), but those don't unmount the tree. */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from '../../ui/icons/Icon';
import { Button } from '../../ui/Button';
import './ErrorBoundary.css';

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI crashed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="eboundary" role="alert">
          <Icon name="shuffle" size={28} />
          <h1 className="eboundary-h">Something glitched.</h1>
          <p className="eboundary-p">
            The screen broke, not your match. Reload picks up where the
            server left off.
          </p>
          <p className="eboundary-detail num">{this.state.error.message}</p>
          <Button
            variant="primary"
            onClick={() => window.location.reload()}
          >
            Reload
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
