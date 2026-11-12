import { Component } from "react";
import StatusView from "./StatusView.jsx";

export default class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { crashed: false };
  }

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error, details) {
    console.error("페이지 렌더링 오류", error, details.componentStack);
  }

  render() {
    if (this.state.crashed) return <StatusView status={500} />;
    return this.props.children;
  }
}
