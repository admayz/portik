import { Component, type ReactNode } from "react";

/** Around every window: windows are kept alive, so without this one failed render leaves a blank one until the app restarts. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  private tries = 0;

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Window failed to render:", error);
    // A few fresh starts first; after that the button, so a permanent fault does not loop.
    if (++this.tries <= 3) setTimeout(() => this.setState({ failed: false }), 2000);
    else this.forceUpdate();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.tries <= 3) return null;
    return <button style={{ margin: 12 }} onClick={() => location.reload()}>Yeniden başlat</button>;
  }
}
